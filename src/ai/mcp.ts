/**
 * 外接 HTTP MCP 客户端（Streamable HTTP / JSON-RPC 2.0）。
 * - 自动 initialize 握手 + notifications/initialized
 * - tools/list（支持 nextCursor 分页）转换为 OpenAI 风格工具定义
 * - tools/call 执行并把 MCP content 转为文本结果
 * - 端点同时兼容普通 JSON 响应与 text/event-stream SSE 响应
 * - 每个服务按 url + headers 缓存会话；会话失效时自动重新握手一次
 */
import type { InkMarkAiMcpServer } from '../types';

export const MCP_PROTOCOL_VERSION = '2025-06-18';
const DEFAULT_MCP_TIMEOUT_MS = 15_000;

export interface McpDiscoveredTool {
  /** 暴露给模型的 OpenAI 风格工具定义（名称已命名空间化） */
  definition: {
    type: 'function';
    function: {
      name: string;
      description?: string;
      parameters?: Record<string, unknown>;
    };
  };
  /** 配置中的服务名 */
  server: string;
  /** 服务端点 */
  url: string;
  /** 远端原始工具名 */
  remoteName: string;
  headers?: Record<string, string>;
  timeoutMs: number;
}

export interface McpDiscoveryResult {
  tools: McpDiscoveredTool[];
  errors: Array<{ server: string; message: string }>;
}

export interface McpCallResult {
  content: string;
  isError: boolean;
}

interface RawMcpTool {
  name?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

class McpHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'McpHttpError';
  }
}

function createAbortSignal(timeoutMs: number, external?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
  timedOut: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    Math.max(1000, Math.min(120_000, timeoutMs || DEFAULT_MCP_TIMEOUT_MS)),
  );
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    },
  };
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function parseSseLines(text: string): unknown[] {
  const messages: unknown[] = [];
  let buffer = text;
  let idx = buffer.indexOf('\n');
  const handleLine = (line: string) => {
    const trimmed = line.replace(/\r$/, '').trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      messages.push(JSON.parse(payload));
    } catch {
      /* ignore malformed event line */
    }
  };
  while (idx >= 0) {
    handleLine(buffer.slice(0, idx));
    buffer = buffer.slice(idx + 1);
    idx = buffer.indexOf('\n');
  }
  if (buffer.trim()) handleLine(buffer);
  return messages;
}

async function readJsonRpcResponse(response: Response, expectedId: number | undefined): Promise<any> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/event-stream')) {
    try {
      return await response.json();
    } catch (error) {
      throw new Error(`MCP 响应不是合法 JSON：${extractErrorMessage(error)}`, { cause: error });
    }
  }
  if (!response.body) {
    const text = await response.text();
    const messages = parseSseLines(text);
    return pickJsonRpcMessage(messages, expectedId);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const messages: unknown[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        handleLine(line, messages);
        newline = buffer.indexOf('\n');
      }
      const picked = pickJsonRpcMessage(messages, expectedId);
      if (picked !== undefined) {
        try {
          await reader.cancel();
        } catch {
          /* ignore */
        }
        return picked;
      }
    }
    if (buffer.trim()) handleLine(buffer, messages);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
  return pickJsonRpcMessage(messages, expectedId);
}

function handleLine(line: string, messages: unknown[]): void {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === '[DONE]') return;
  try {
    messages.push(JSON.parse(payload));
  } catch {
    /* ignore malformed event line */
  }
}

function pickJsonRpcMessage(messages: unknown[], expectedId: number | undefined): any {
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue;
    const record = message as { id?: unknown; result?: unknown; error?: unknown };
    if (expectedId !== undefined && record.id !== expectedId) continue;
    if ('result' in record || 'error' in record) return message;
  }
  return messages.length ? messages[messages.length - 1] : undefined;
}

class McpHttpClient {
  private sessionId: string | undefined;
  private protocolVersion = MCP_PROTOCOL_VERSION;
  private initPromise: Promise<void> | null = null;
  private nextId = 1;

  constructor(private readonly server: InkMarkAiMcpServer) {}

  private get timeoutMs(): number {
    return this.server.timeoutMs || DEFAULT_MCP_TIMEOUT_MS;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(this.server.headers || {}),
    };
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId;
    headers['MCP-Protocol-Version'] = this.protocolVersion;
    return headers;
  }

  private async postJsonRpc(
    payload: Record<string, unknown>,
    expectedId: number | undefined,
    signal?: AbortSignal,
  ): Promise<{ message: any; headers: Headers }> {
    const { signal: requestSignal, cleanup, timedOut } = createAbortSignal(this.timeoutMs, signal);
    try {
      const response = await fetch(this.server.url, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify(payload),
        signal: requestSignal,
      });
      if (!response.ok) {
        let detail = '';
        try {
          detail = (await response.text()).slice(0, 300);
        } catch {
          /* ignore */
        }
        throw new McpHttpError(
          `MCP 服务 ${this.server.name || this.server.url} 请求失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`,
          response.status,
        );
      }
      // 通知类请求允许返回 202 空响应体
      if (expectedId === undefined && (response.status === 202 || response.status === 204)) {
        return { message: null, headers: response.headers };
      }
      const message = await readJsonRpcResponse(response, expectedId);
      return { message, headers: response.headers };
    } catch (error) {
      if (timedOut()) {
        throw new Error(`MCP 服务 ${this.server.name || this.server.url} 请求超时`, { cause: error });
      }
      if (signal?.aborted) {
        const abort = new Error('MCP request aborted');
        abort.name = 'AbortError';
        throw abort;
      }
      if (error instanceof McpHttpError) throw error;
      throw new Error(`MCP 服务 ${this.server.name || this.server.url} 连接失败：${extractErrorMessage(error)}`, { cause: error });
    } finally {
      cleanup();
    }
  }

  private resetSession(): void {
    this.sessionId = undefined;
    this.protocolVersion = MCP_PROTOCOL_VERSION;
    this.initPromise = null;
  }

  private async ensureInitialized(signal?: AbortSignal): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const id = this.nextId++;
      const { message, headers } = await this.postJsonRpc(
        {
          jsonrpc: '2.0',
          id,
          method: 'initialize',
          params: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: 'ink-mark', version: '0.1.0' },
          },
        },
        id,
        signal,
      );
      if (message?.error) {
        throw new Error(`MCP initialize 失败：${extractErrorMessage(message.error)}`);
      }
      const result = message?.result;
      if (result && typeof result === 'object') {
        if (typeof result.protocolVersion === 'string' && result.protocolVersion) {
          this.protocolVersion = result.protocolVersion;
        }
      }
      const sessionHeader = headers.get('mcp-session-id');
      if (sessionHeader) this.sessionId = sessionHeader;
      // notifications/initialized（无 id，允许 202/204；失败不阻塞后续工具发现）
      try {
        await this.postJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }, undefined, signal);
      } catch {
        /* ignore */
      }
    })();
    try {
      await this.initPromise;
    } catch (error) {
      this.initPromise = null;
      throw error;
    }
  }

  private async rpc(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<any> {
    await this.ensureInitialized(signal);
    const run = async () => {
      const id = this.nextId++;
      const { message } = await this.postJsonRpc({ jsonrpc: '2.0', id, method, params }, id, signal);
      if (!message) throw new Error(`MCP ${method} 无响应`);
      if (message.error) throw new Error(`MCP ${method} 失败：${extractErrorMessage(message.error)}`);
      return message.result;
    };
    try {
      return await run();
    } catch (error) {
      // Streamable HTTP 会话过期时服务端通常返回 404/400，重新握手后重试一次
      if (error instanceof McpHttpError && (error.status === 404 || error.status === 400)) {
        this.resetSession();
        await this.ensureInitialized(signal);
        return await run();
      }
      throw error;
    }
  }

  async listTools(signal?: AbortSignal): Promise<RawMcpTool[]> {
    const tools: RawMcpTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await this.rpc('tools/list', cursor ? { cursor } : {}, signal);
      if (Array.isArray(result?.tools)) {
        for (const tool of result.tools) {
          if (tool && typeof tool === 'object' && typeof tool.name === 'string' && tool.name.trim()) {
            tools.push(tool as RawMcpTool);
          }
        }
      }
      cursor = typeof result?.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
      if (!cursor) break;
    }
    return tools;
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<McpCallResult> {
    const result = await this.rpc('tools/call', { name, arguments: args }, signal);
    const isError = Boolean(result?.isError);
    const content = Array.isArray(result?.content) ? result.content : [];
    const parts: string[] = [];
    for (const part of content) {
      if (!part || typeof part !== 'object') continue;
      const record = part as { type?: string; text?: unknown; data?: unknown; mimeType?: unknown };
      if (record.type === 'text' && typeof record.text === 'string') parts.push(record.text);
      else if (record.type === 'image' || record.type === 'audio') {
        parts.push(`[${record.type}${record.mimeType ? ` ${String(record.mimeType)}` : ''}]`);
      } else {
        try {
          parts.push(JSON.stringify(part));
        } catch {
          parts.push(String(part));
        }
      }
    }
    let text = parts.join('\n');
    if (!text && result?.structuredContent !== undefined) {
      try {
        text = JSON.stringify(result.structuredContent);
      } catch {
        text = String(result.structuredContent);
      }
    }
    if (!text) {
      try {
        text = JSON.stringify(result ?? {});
      } catch {
        text = String(result);
      }
    }
    return { content: text, isError };
  }
}

const clients = new Map<string, McpHttpClient>();

function serverKey(server: InkMarkAiMcpServer): string {
  const headers = Object.entries(server.headers || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join('\n');
  return `${server.url}\n${headers}`;
}

function getClient(server: InkMarkAiMcpServer): McpHttpClient {
  const key = serverKey(server);
  let client = clients.get(key);
  if (!client) {
    client = new McpHttpClient(server);
    clients.set(key, client);
  }
  return client;
}

/** 清空 MCP 会话缓存（配置重置 / 测试用） */
export function clearMcpClients(): void {
  clients.clear();
}

function sanitizeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || 'tool';
}

function buildExposedToolName(serverName: string, remoteName: string, used: Set<string>): string {
  const prefix = `mcp__${sanitizeSegment(serverName)}__${sanitizeSegment(remoteName)}`;
  let name = prefix.slice(0, 64);
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  let index = 2;
  while (used.has(name)) {
    const suffix = `_${index++}`;
    name = `${prefix.slice(0, 64 - suffix.length)}${suffix}`;
  }
  used.add(name);
  return name;
}

/** 并行发现所有 HTTP MCP 服务的工具；单个服务失败不影响其他服务 */
export async function discoverMcpTools(
  servers: InkMarkAiMcpServer[] | undefined,
  signal?: AbortSignal,
): Promise<McpDiscoveryResult> {
  const list = Array.isArray(servers) ? servers.filter((s) => s && typeof s.url === 'string' && s.url.trim()) : [];
  const tools: McpDiscoveredTool[] = [];
  const errors: Array<{ server: string; message: string }> = [];
  if (!list.length) return { tools, errors };
  const used = new Set<string>();
  const results = await Promise.all(
    list.map(async (server, index) => {
      const serverName = (server.name || `mcp-${index + 1}`).trim() || `mcp-${index + 1}`;
      try {
        const client = getClient(server);
        const remoteTools = await client.listTools(signal);
        return { server, serverName, remoteTools, error: null as string | null };
      } catch (error) {
        return { server, serverName, remoteTools: [] as RawMcpTool[], error: extractErrorMessage(error) };
      }
    }),
  );
  for (const bucket of results) {
    if (bucket.error) {
      errors.push({ server: bucket.serverName, message: bucket.error });
      continue;
    }
    for (const remote of bucket.remoteTools) {
      const remoteName = String(remote.name || '').trim();
      if (!remoteName) continue;
      const exposedName = buildExposedToolName(bucket.serverName, remoteName, used);
      tools.push({
        definition: {
          type: 'function',
          function: {
            name: exposedName,
            description: typeof remote.description === 'string' ? remote.description : undefined,
            parameters:
              remote.inputSchema && typeof remote.inputSchema === 'object'
                ? remote.inputSchema
                : { type: 'object', properties: {} },
          },
        },
        server: bucket.serverName,
        url: bucket.server.url,
        remoteName,
        headers: bucket.server.headers,
        timeoutMs: bucket.server.timeoutMs || DEFAULT_MCP_TIMEOUT_MS,
      });
    }
  }
  return { tools, errors };
}

/** 调用外部 MCP 工具（arguments 为模型生成的 JSON 字符串） */
export async function callMcpTool(tool: McpDiscoveredTool, argumentsJson: string, signal?: AbortSignal): Promise<McpCallResult> {
  let args: Record<string, unknown> = {};
  if (argumentsJson && argumentsJson.trim()) {
    try {
      const parsed = JSON.parse(argumentsJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { content: JSON.stringify({ error: 'Tool arguments must be a JSON object.' }), isError: true };
      }
      args = parsed as Record<string, unknown>;
    } catch {
      return { content: JSON.stringify({ error: 'Invalid JSON in tool arguments.' }), isError: true };
    }
  }
  try {
    const client = getClient({ name: tool.server, url: tool.url, headers: tool.headers, timeoutMs: tool.timeoutMs });
    return await client.callTool(tool.remoteName, args, signal);
  } catch (error) {
    return { content: JSON.stringify({ error: extractErrorMessage(error) }), isError: true };
  }
}
