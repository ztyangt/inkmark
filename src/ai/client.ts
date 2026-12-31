/**
 * OpenAI 兼容协议客户端（支持自定义 baseURL / apiKey / model / provider）
 * - 默认走流式 SSE（stream: true），自动兼容非流式 JSON 响应
 * - 支持 OpenAI 风格 tool_calls（流式增量累积 / 非流式一次性返回）
 * - 请求级超时与可重试错误退避重试（仅在尚未输出任何内容前重试）
 * - 不依赖任何 SDK，保持零额外体积
 * - 不把 API Key 写入日志或错误消息
 */
import type {
  InkMarkAiConfig,
  InkMarkAiMessage,
  InkMarkAiProviderResult,
  InkMarkAiToolCall,
  InkMarkAiToolDefinition,
} from '../types';
import { normalizeAiEndpoint } from '../utils/dom';
import { AiRequestError, isAbortLike, toAiRequestError } from './errors';

export interface ChatStreamCallbacks {
  onDelta?: (delta: string, full: string) => void;
  /** 思考过程（reasoning_content / reasoning）流式回调 */
  onReasoning?: (delta: string, full: string) => void;
  signal?: AbortSignal;
  tools?: InkMarkAiToolDefinition[];
}

interface AiContentPart {
  text?: string;
}

interface AiMessagePart {
  content?: string | Array<string | AiContentPart>;
}

interface RawToolCallPart {
  index?: number;
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: unknown;
  };
}

interface SseToolChunk {
  index: number;
  id?: string;
  type?: string;
  name?: string;
  arguments?: string;
}

interface ParsedSseLine {
  done?: boolean;
  delta?: string;
  reasoning?: string;
  toolCalls?: SseToolChunk[];
  finishReason?: string;
}

const DEFAULT_AI_TIMEOUT_MS = 60_000;
const DEFAULT_AI_MAX_RETRIES = 1;
const RETRYABLE_HTTP_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

/** 提取思考过程（兼容 DeepSeek reasoning_content / OpenRouter reasoning / thinking 字段） */
function extractReasoning(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const record = message as { reasoning_content?: unknown; reasoning?: unknown; thinking?: unknown };
  for (const value of [record.reasoning_content, record.reasoning, record.thinking]) {
    if (typeof value === 'string' && value) return value;
    if (Array.isArray(value)) {
      const text = value
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as AiContentPart).text === 'string') {
            return (part as AiContentPart).text;
          }
          return '';
        })
        .join('');
      if (text) return text;
    }
  }
  return '';
}

function extractContent(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const content = (message as AiMessagePart).content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .filter(Boolean)
      .join('');
  }
  return '';
}

function extractErrorMessage(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object') {
    const record = error as { message?: unknown };
    if (typeof record.message === 'string') return record.message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function normalizeToolChunks(raw: unknown): SseToolChunk[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return undefined;
  const out: SseToolChunk[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const part = item as RawToolCallPart;
    const fn = part.function && typeof part.function === 'object' ? part.function : {};
    let args: string | undefined;
    if (typeof fn.arguments === 'string') args = fn.arguments;
    else if (fn.arguments != null) {
      try {
        args = JSON.stringify(fn.arguments);
      } catch {
        args = undefined;
      }
    }
    out.push({
      index: typeof part.index === 'number' && Number.isFinite(part.index) ? part.index : index,
      id: typeof part.id === 'string' ? part.id : undefined,
      type: typeof part.type === 'string' ? part.type : undefined,
      name: typeof fn.name === 'string' ? fn.name : undefined,
      arguments: args,
    });
  });
  return out.length ? out : undefined;
}

/** 解析 SSE 行并提取增量文本 / 工具调用 / 结束原因 */
function parseSseLine(line: string): ParsedSseLine | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(':')) return null;
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (payload === '[DONE]') return { done: true };
  let json: any;
  try {
    json = JSON.parse(payload);
  } catch {
    return null;
  }
  if (json?.error) {
    throw new AiRequestError('provider', extractErrorMessage(json.error) || 'AI provider error', { retryable: false });
  }
  const choice = json?.choices?.[0];
  if (!choice) return { delta: '' };
  const delta = extractContent(choice.delta);
  const text = extractContent(choice.message);
  const reasoning = extractReasoning(choice.delta) || extractReasoning(choice.message);
  const toolCalls = normalizeToolChunks(choice.delta?.tool_calls) || normalizeToolChunks(choice.message?.tool_calls);
  return {
    delta: delta || text,
    reasoning: reasoning || undefined,
    toolCalls,
    finishReason: typeof choice.finish_reason === 'string' ? choice.finish_reason : undefined,
  };
}

function parseToolCallsJson(raw: unknown): InkMarkAiToolCall[] {
  if (!Array.isArray(raw) || !raw.length) return [];
  const out: InkMarkAiToolCall[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const part = item as RawToolCallPart;
    const fn = part.function && typeof part.function === 'object' ? part.function : {};
    const args = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {});
    out.push({
      id: typeof part.id === 'string' && part.id ? part.id : `call_${index}`,
      type: 'function',
      function: {
        name: typeof fn.name === 'string' ? fn.name : '',
        arguments: args || '{}',
      },
    });
  });
  return out;
}

function normalizeTimeout(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(600_000, Math.max(1000, value))
    : DEFAULT_AI_TIMEOUT_MS;
}

function normalizeMaxRetries(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(5, Math.max(0, value)))
    : DEFAULT_AI_MAX_RETRIES;
}

function abortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason && typeof reason === 'object' && (reason as { name?: string }).name === 'AbortError') {
    return reason as Error;
  }
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function waitForRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function retryDelay(attempt: number): number {
  const base = 250 * 2 ** Math.max(0, attempt - 1);
  const jitter = Math.floor(Math.random() * 80);
  return base + jitter;
}

function buildRequestBody(
  config: InkMarkAiConfig,
  messages: InkMarkAiMessage[],
  tools?: InkMarkAiToolDefinition[],
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: config.model || 'gpt-4o-mini',
    messages,
    temperature: typeof config.temperature === 'number' ? config.temperature : 0.7,
    stream: true,
  };
  if (tools && tools.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }
  return body;
}

async function readJson(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch (error) {
    throw new AiRequestError('parse', 'AI 响应不是合法 JSON', { retryable: false, cause: error });
  }
}

async function attemptCompletion(
  endpoint: string,
  config: InkMarkAiConfig,
  messages: InkMarkAiMessage[],
  callbacks: ChatStreamCallbacks,
  timeoutMs: number,
  state: { emitted: boolean },
): Promise<InkMarkAiProviderResult> {
  const controller = new AbortController();
  const external = callbacks.signal;
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) throw abortError(external);
    external.addEventListener('abort', onExternalAbort, { once: true });
  }
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  let totalContent = '';
  let totalReasoning = '';
  const emitDelta = (delta: string) => {
    if (!delta) return;
    state.emitted = true;
    totalContent += delta;
    callbacks.onDelta?.(delta, totalContent);
  };
  const emitReasoning = (delta: string) => {
    if (!delta) return;
    // 思考过程同样算已输出内容，避免超时/失败后重试重复追加
    state.emitted = true;
    totalReasoning += delta;
    callbacks.onReasoning?.(delta, totalReasoning);
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      ...(config.headers || {}),
    };
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(buildRequestBody(config, messages, callbacks.tools)),
    });

    if (!response.ok) {
      let detail = '';
      try {
        const text = await response.text();
        try {
          const json = JSON.parse(text);
          detail = extractErrorMessage(json?.error) || json?.message || text;
        } catch {
          detail = text;
        }
      } catch {
        /* ignore */
      }
      const snippet = detail ? `：${String(detail).slice(0, 300)}` : '';
      throw new AiRequestError('http', `AI 请求失败（HTTP ${response.status}）${snippet}`, {
        status: response.status,
        retryable: RETRYABLE_HTTP_STATUS.has(response.status),
      });
    }

    const contentType = response.headers.get('content-type') || '';
    const isEventStream = contentType.includes('text/event-stream');

    // 非流式 JSON 响应（含部分兼容接口忽略 stream 参数直接返回 JSON 的情况）
    if (!isEventStream) {
      if (!response.body && contentType && !contentType.includes('application/json')) {
        throw new AiRequestError('parse', 'AI 接口未返回可用响应体', { retryable: false });
      }
      const json = await readJson(response);
      const message = json?.choices?.[0]?.message;
      const content = extractContent(message) || json?.choices?.[0]?.text || '';
      const reasoning = extractReasoning(message);
      const toolCalls = parseToolCallsJson(message?.tool_calls);
      if (reasoning) emitReasoning(reasoning);
      if (content) emitDelta(content);
      return {
        content,
        reasoning: totalReasoning || undefined,
        toolCalls: toolCalls.length ? toolCalls : undefined,
        finishReason: typeof json?.choices?.[0]?.finish_reason === 'string' ? json.choices[0].finish_reason : undefined,
      };
    }

    if (!response.body) {
      throw new AiRequestError('parse', 'AI 接口未返回响应体', { retryable: false });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let done = false;
    let finishReason: string | undefined;
    const toolAcc = new Map<number, { id?: string; type?: string; name: string; arguments: string }>();

    const absorbToolChunks = (chunks?: SseToolChunk[]) => {
      if (!chunks) return;
      for (const chunk of chunks) {
        const slot = toolAcc.get(chunk.index) || { name: '', arguments: '' };
        if (chunk.id) slot.id = chunk.id;
        if (chunk.type) slot.type = chunk.type;
        if (chunk.name) slot.name += chunk.name;
        if (chunk.arguments) slot.arguments += chunk.arguments;
        toolAcc.set(chunk.index, slot);
      }
    };

    try {
      while (!done) {
        const { value, done: readerDone } = await reader.read();
        if (readerDone) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIndex = buffer.indexOf('\n');
        while (newlineIndex >= 0) {
          const line = buffer.slice(0, newlineIndex).replace(/\r$/, '');
          buffer = buffer.slice(newlineIndex + 1);
          const parsed = parseSseLine(line);
          if (parsed) {
            if (parsed.toolCalls) absorbToolChunks(parsed.toolCalls);
            if (parsed.finishReason) finishReason = parsed.finishReason;
            if (parsed.done) {
              done = true;
              break;
            }
            if (parsed.reasoning) emitReasoning(parsed.reasoning);
            if (parsed.delta) emitDelta(parsed.delta);
          }
          newlineIndex = buffer.indexOf('\n');
        }
      }
      // 处理最后一行可能没有换行符
      if (!done && buffer.trim()) {
        const parsed = parseSseLine(buffer);
        if (parsed) {
          if (parsed.toolCalls) absorbToolChunks(parsed.toolCalls);
          if (parsed.finishReason) finishReason = parsed.finishReason;
          if (!parsed.done && parsed.reasoning) emitReasoning(parsed.reasoning);
          if (!parsed.done && parsed.delta) emitDelta(parsed.delta);
        }
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        /* ignore */
      }
    }

    if (timedOut) {
      throw new AiRequestError('timeout', 'AI request timed out', { retryable: true });
    }
    if (external?.aborted) {
      throw abortError(external);
    }

    const toolCalls: InkMarkAiToolCall[] = [...toolAcc.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([index, slot]) => ({
        id: slot.id || `call_${index}`,
        type: 'function',
        function: {
          name: slot.name,
          arguments: slot.arguments || '{}',
        },
      }));

    return {
      content: totalContent,
      reasoning: totalReasoning || undefined,
      toolCalls: toolCalls.length ? toolCalls : undefined,
      finishReason,
    };
  } catch (error) {
    if (timedOut) {
      throw new AiRequestError('timeout', 'AI request timed out', { retryable: true, cause: error });
    }
    if (external?.aborted) {
      throw abortError(external);
    }
    if (error instanceof AiRequestError) throw error;
    if (isAbortLike(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new AiRequestError('network', message || 'Network request failed', { retryable: true, cause: error });
  } finally {
    if (timer) clearTimeout(timer);
    external?.removeEventListener('abort', onExternalAbort);
  }
}

/** 发起完整对话请求（含流式回调、工具调用、超时与重试），返回结构化结果 */
export async function chatCompletion(
  config: InkMarkAiConfig,
  messages: InkMarkAiMessage[],
  callbacks: ChatStreamCallbacks = {},
): Promise<InkMarkAiProviderResult> {
  const endpoint = normalizeAiEndpoint(config.baseURL);
  if (!endpoint) {
    throw new AiRequestError('config', 'AI baseURL is not configured', { retryable: false });
  }
  const timeoutMs = normalizeTimeout(config.timeoutMs);
  const maxRetries = normalizeMaxRetries(config.maxRetries);
  let attempt = 0;

  for (;;) {
    const state = { emitted: false };
    try {
      return await attemptCompletion(endpoint, config, messages, callbacks, timeoutMs, state);
    } catch (error) {
      if (callbacks.signal?.aborted) throw abortError(callbacks.signal);
      if (isAbortLike(error)) throw error;
      const normalized = toAiRequestError(error);
      if (state.emitted || !normalized.retryable || attempt >= maxRetries) {
        throw normalized;
      }
      attempt++;
      await waitForRetry(retryDelay(attempt), callbacks.signal);
    }
  }
}

/**
 * 发送对话请求并流式回调增量文本；返回完整回复内容。
 * （向后兼容封装：需要 tool_calls / finishReason 时改用 chatCompletion）
 */
export async function streamChatCompletion(
  config: InkMarkAiConfig,
  messages: InkMarkAiMessage[],
  callbacks: ChatStreamCallbacks = {},
): Promise<string> {
  const result = await chatCompletion(config, messages, callbacks);
  return result.content;
}
