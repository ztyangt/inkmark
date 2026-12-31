import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatCompletion, streamChatCompletion } from '../../src/ai/client';
import { AiRequestError, formatAiError, isAbortLike } from '../../src/ai/errors';
import { registerAiProvider, resolveAiProvider, DEFAULT_AI_PROVIDER } from '../../src/ai/provider';
import { executeEditorTool, getEditorToolDefinitions, getToolConfirmation, type AiToolHost } from '../../src/ai/editor-tools';
import { AiController } from '../../src/core/ai-controller';
import { DEFAULT_AI_CONFIG, DEFAULT_AI_SYSTEM_PROMPT, resolveAiSystemPrompt } from '../../src/config/defaults';
import { clearMcpClients, discoverMcpTools, callMcpTool } from '../../src/ai/mcp';
import type { InkMarkAiConfig, InkMarkAiProvider, InkMarkEventMap } from '../../src/types';
import type { InkAiPanelElement } from '../../src/elements/ink-ai-panel';

function mockResponse(
  chunks: string[],
  init: { status?: number; contentType?: string; headers?: Record<string, string> } = {},
): Response {
  const encoder = new TextEncoder();
  let index = 0;
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => {
        const lower = name.toLowerCase();
        if (lower === 'content-type') return init.contentType ?? 'text/event-stream';
        const custom = init.headers || {};
        const found = Object.keys(custom).find((k) => k.toLowerCase() === lower);
        return found ? custom[found] : null;
      },
    },
    body: {
      getReader: () => ({
        read: async () =>
          index < chunks.length ? { done: false, value: encoder.encode(chunks[index++]) } : { done: true, value: undefined },
        releaseLock: () => {},
      }),
    },
    text: async () => chunks.join(''),
    json: async () => JSON.parse(chunks.join('')),
  } as unknown as Response;
}

function mockJsonResponse(payload: unknown, status = 200): Response {
  return mockResponse([JSON.stringify(payload)], { status, contentType: 'application/json' });
}

function config(extra: Partial<InkMarkAiConfig> = {}): InkMarkAiConfig {
  return { ...DEFAULT_AI_CONFIG, baseURL: 'https://api.example.com/v1', provider: 'openai', ...extra };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('AI system prompt', () => {
  it('用户自定义 systemPrompt 优先，留空/纯空白回退内置默认', () => {
    expect(resolveAiSystemPrompt({ systemPrompt: '  自定义提示词  ' })).toBe('自定义提示词');
    expect(resolveAiSystemPrompt({ systemPrompt: '' })).toBe(DEFAULT_AI_SYSTEM_PROMPT);
    expect(resolveAiSystemPrompt({ systemPrompt: '   ' })).toBe(DEFAULT_AI_SYSTEM_PROMPT);
    expect(resolveAiSystemPrompt(null)).toBe(DEFAULT_AI_SYSTEM_PROMPT);
    expect(DEFAULT_AI_SYSTEM_PROMPT.length).toBeGreaterThan(10);
    expect(DEFAULT_AI_CONFIG.systemPrompt).toBe(DEFAULT_AI_SYSTEM_PROMPT);
    expect(resolveAiSystemPrompt(DEFAULT_AI_CONFIG)).toBe(DEFAULT_AI_SYSTEM_PROMPT);
    expect(resolveAiSystemPrompt({ systemPrompt: '' })).toBe(DEFAULT_AI_SYSTEM_PROMPT);
    for (const token of ['==🔴', '<u>', '> [!type]', '> [!FILE]', '@video[', '@emoji[', '[[目标]]', '![[目标]]', '$$', '```math', '```mermaid', '[^1]', '[TOC]', '---']) {
      expect(DEFAULT_AI_SYSTEM_PROMPT).toContain(token);
    }
  });
});

describe('AI client transport', () => {
  it('解析 SSE 流式文本与分片 tool_calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse([
        'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"read_selection","arguments":"{\\"a\\":"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"1}"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n',
        'data: [DONE]\n\n',
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const deltas: string[] = [];
    const result = await chatCompletion(
      config(),
      [{ role: 'user', content: 'hi' }],
      {
        onDelta: (delta) => deltas.push(delta),
        tools: [
          {
            type: 'function',
            function: { name: 'read_selection', description: 'read', parameters: { type: 'object', properties: {} } },
          },
        ],
      },
    );
    expect(deltas).toEqual(['你好']);
    expect(result.content).toBe('你好');
    expect(result.finishReason).toBe('tool_calls');
    expect(result.toolCalls).toEqual([
      { id: 'call_1', type: 'function', function: { name: 'read_selection', arguments: '{"a":1}' } },
    ]);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.stream).toBe(true);
    expect(body.tool_choice).toBe('auto');
    expect(body.tools).toHaveLength(1);
  });

  it('解析思考过程 reasoning_content（流式增量与非流式结果）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse([
          'data: {"choices":[{"delta":{"reasoning_content":"先分析"}}]}\n\n',
          'data: {"choices":[{"delta":{"reasoning_content":"再总结"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"最终答案"}}]}\n\n',
          'data: [DONE]\n\n',
        ]),
      ),
    );
    const reasoningDeltas: string[] = [];
    const contentDeltas: string[] = [];
    const result = await chatCompletion(config(), [{ role: 'user', content: 'hi' }], {
      onReasoning: (delta) => reasoningDeltas.push(delta),
      onDelta: (delta) => contentDeltas.push(delta),
    });
    expect(reasoningDeltas).toEqual(['先分析', '再总结']);
    expect(contentDeltas).toEqual(['最终答案']);
    expect(result.reasoning).toBe('先分析再总结');
    expect(result.content).toBe('最终答案');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockJsonResponse({
          choices: [{ message: { reasoning_content: '非流式思考', content: '非流式答案' }, finish_reason: 'stop' }],
        }),
      ),
    );
    const nonStreamReasoning: string[] = [];
    const nonStream = await chatCompletion(config(), [{ role: 'user', content: 'hi' }], {
      onReasoning: (delta) => nonStreamReasoning.push(delta),
    });
    expect(nonStreamReasoning).toEqual(['非流式思考']);
    expect(nonStream.reasoning).toBe('非流式思考');
    expect(nonStream.content).toBe('非流式答案');
  });

  it('兼容非流式 JSON 响应与工具调用', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockJsonResponse({
        choices: [
          {
            message: {
              content: '结果',
              tool_calls: [
                { id: 'c2', type: 'function', function: { name: 'insert_at_cursor', arguments: '{"text":"x"}' } },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await streamChatCompletion(config(), [{ role: 'user', content: 'hi' }], {});
    expect(result).toBe('结果');
  });

  it('5xx 在未输出内容前自动重试，4xx 不重试', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockResponse(['Service Unavailable'], { status: 503, contentType: 'text/plain' }))
      .mockResolvedValueOnce(mockResponse(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n', 'data: [DONE]\n\n']));
    vi.stubGlobal('fetch', fetchMock);
    const text = await chatCompletion(config({ maxRetries: 1 }), [{ role: 'user', content: 'hi' }], {});
    expect(text.content).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const badMock = vi.fn().mockResolvedValue(mockResponse(['bad'], { status: 400, contentType: 'text/plain' }));
    vi.stubGlobal('fetch', badMock);
    const error = await chatCompletion(config({ maxRetries: 2 }), [{ role: 'user', content: 'hi' }], {}).catch((e) => e);
    expect(error).toBeInstanceOf(AiRequestError);
    expect(error.code).toBe('http');
    expect(error.status).toBe(400);
    expect(error.retryable).toBe(false);
    expect(badMock).toHaveBeenCalledTimes(1);
  });

  it('超时抛出可重试 timeout 错误，外部中止保留 AbortError', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const pending = chatCompletion(config({ timeoutMs: 1000, maxRetries: 0 }), [{ role: 'user', content: 'hi' }], {}).catch(
      (e) => e,
    );
    await vi.advanceTimersByTimeAsync(1000);
    const err = await pending;
    expect(err).toBeInstanceOf(AiRequestError);
    expect(err.code).toBe('timeout');
    expect(err.retryable).toBe(true);
    expect(formatAiError(err, 'zh-CN')).toContain('超时');
    vi.useRealTimers();

    const abortFetch = vi.fn().mockImplementation(
      (_url: string, init: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    vi.stubGlobal('fetch', abortFetch);
    const controller = new AbortController();
    const aborted = chatCompletion(config(), [{ role: 'user', content: 'hi' }], { signal: controller.signal }).catch(
      (e) => e,
    );
    controller.abort();
    const abortErr = await aborted;
    expect(isAbortLike(abortErr)).toBe(true);
    expect(abortFetch).toHaveBeenCalledTimes(1);
  });
});

describe('AI provider registry', () => {
  it('可注册/取消自定义 Provider，未注册时报 provider 错误', async () => {
    expect(DEFAULT_AI_PROVIDER).toBe('openai');
    const provider: InkMarkAiProvider = { chat: vi.fn().mockResolvedValue({ content: 'from-custom' }) };
    const off = registerAiProvider('unit-custom', provider);
    const result = await resolveAiProvider('unit-custom').chat({
      config: config(),
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(result.content).toBe('from-custom');
    off();
    expect(() => resolveAiProvider('unit-custom')).toThrowError(AiRequestError);
  });
});

describe('AI editor tools', () => {
  function createHost(overrides: Partial<AiToolHost> = {}) {
    const calls = { replace: [] as string[], insert: [] as string[], append: [] as string[], modes: [] as string[] };
    const host: AiToolHost = {
      isReadonly: () => false,
      getMode: () => 'live',
      setMode: (mode) => calls.modes.push(mode),
      getValue: () => '# 文档\n正文',
      getSelection: () => ({ from: 0, to: 2, text: '选中' }),
      replaceSelection: (text) => calls.replace.push(text),
      insertText: (text) => calls.insert.push(text),
      appendText: (text) => calls.append.push(text),
      ...overrides,
    };
    return { host, calls };
  }

  it('只读模式仅暴露读取类工具', () => {
    expect(getEditorToolDefinitions(false).map((t) => t.function.name)).toEqual([
      'read_document',
      'read_selection',
      'read_document_title',
      'read_document_abstract',
      'search_document',
      'check_document',
      'list_document_blocks',
      'read_block',
      'list_emojis',
      'replace_selection',
      'insert_at_cursor',
      'append_to_document',
      'replace_document',
      'replace_block',
      'replace_in_document',
      'tidy_document',
      'set_document_title',
      'set_document_abstract',
    ]);
    expect(getEditorToolDefinitions(true).map((t) => t.function.name)).toEqual([
      'read_document',
      'read_selection',
      'read_document_title',
      'read_document_abstract',
      'search_document',
      'check_document',
      'list_document_blocks',
      'read_block',
      'list_emojis',
    ]);
  });

  it('执行读取/写入工具并处理参数、选区与只读错误', () => {
    const { host, calls } = createHost({ getMode: () => 'reading' });
    const read = executeEditorTool(
      { id: '1', type: 'function', function: { name: 'read_document', arguments: '{}' } },
      host,
    );
    expect(JSON.parse(read.content)).toMatchObject({ content: '# 文档\n正文', truncated: false });
    const replace = executeEditorTool(
      { id: '2', type: 'function', function: { name: 'replace_selection', arguments: '{"text":"新文本"}' } },
      host,
    );
    expect(replace.isError).toBe(false);
    expect(calls.modes).toEqual(['live']);
    expect(calls.replace).toEqual(['新文本']);
    executeEditorTool({ id: '3', type: 'function', function: { name: 'insert_at_cursor', arguments: '{"text":"A"}' } }, host);
    executeEditorTool({ id: '4', type: 'function', function: { name: 'append_to_document', arguments: '{"text":"B"}' } }, host);
    expect(calls.insert).toEqual(['A']);
    expect(calls.append).toEqual(['B']);
    const invalid = executeEditorTool(
      { id: '5', type: 'function', function: { name: 'insert_at_cursor', arguments: 'not-json' } },
      host,
    );
    expect(invalid.isError).toBe(true);

    const readonlyHost = createHost({ isReadonly: () => true }).host;
    const denied = executeEditorTool(
      { id: '6', type: 'function', function: { name: 'insert_at_cursor', arguments: '{"text":"x"}' } },
      readonlyHost,
    );
    expect(denied.isError).toBe(true);
    expect(JSON.parse(denied.content).error).toContain('read-only');

    const noSelection = createHost({ getSelection: () => ({ from: 0, to: 0, text: '' }) }).host;
    const noSelResult = executeEditorTool(
      { id: '7', type: 'function', function: { name: 'replace_selection', arguments: '{"text":"x"}' } },
      noSelection,
    );
    expect(noSelResult.isError).toBe(true);

    let title = '旧标题';
    let abstract = '旧摘要';
    const metaHost = createHost({
      getTitle: () => title,
      setTitle: (next) => { title = next; },
      getAbstract: () => abstract,
      setAbstract: (next) => { abstract = next; },
    }).host;
    const readTitle = JSON.parse(
      executeEditorTool(
        { id: '8r', type: 'function', function: { name: 'read_document_title', arguments: '{}' } },
        metaHost,
      ).content,
    );
    expect(readTitle).toMatchObject({ title: '旧标题', length: 3, truncated: false });
    const readAbstract = JSON.parse(
      executeEditorTool(
        { id: '8ra', type: 'function', function: { name: 'read_document_abstract', arguments: '{}' } },
        metaHost,
      ).content,
    );
    expect(readAbstract).toMatchObject({ abstract: '旧摘要', length: 3, truncated: false });
    const readonlyRead = executeEditorTool(
      { id: '8rr', type: 'function', function: { name: 'read_document_title', arguments: '{}' } },
      createHost({ isReadonly: () => true, getTitle: () => '只读标题' }).host,
    );
    expect(readonlyRead.isError).toBe(false);
    expect(JSON.parse(readonlyRead.content).title).toBe('只读标题');
    const unavailable = executeEditorTool(
      { id: '8u', type: 'function', function: { name: 'read_document_abstract', arguments: '{}' } },
      createHost().host,
    );
    expect(unavailable.isError).toBe(true);
    const titleResult = executeEditorTool(
      { id: '8', type: 'function', function: { name: 'set_document_title', arguments: '{"title":"## 新标题"}' } },
      metaHost,
    );
    expect(titleResult.isError).toBe(false);
    expect(title).toBe('新标题');
    const abstractResult = executeEditorTool(
      { id: '9', type: 'function', function: { name: 'set_document_abstract', arguments: '{"abstract":"  摘要正文  "}' } },
      metaHost,
    );
    expect(abstractResult.isError).toBe(false);
    expect(abstract).toBe('摘要正文');
    const readonlyMeta = executeEditorTool(
      { id: '10', type: 'function', function: { name: 'set_document_title', arguments: '{"title":"x"}' } },
      createHost({ isReadonly: () => true }).host,
    );
    expect(readonlyMeta.isError).toBe(true);
  });

  it('支持列出/读取/替换/清空指定内容块与整篇文档', () => {
    let doc = '# 第一章 起\n\n第一段内容。\n\n## 小节\n\n- 条目一\n- 条目二\n\n> [!TIP] 提示\n> 提示正文\n\n# 第二章\n\n结尾段落。';
    const ops: string[] = [];
    const host = createHost({
      getValue: () => doc,
      replaceDocument: (content) => {
        ops.push('doc:' + content.length);
        doc = content;
      },
      replaceRange: (from, to, text) => {
        ops.push('range');
        doc = doc.slice(0, from) + text + doc.slice(to);
      },
    }).host;

    const listed = JSON.parse(
      executeEditorTool(
        { id: 'l', type: 'function', function: { name: 'list_document_blocks', arguments: '{}' } },
        host,
      ).content,
    );
    expect(listed.totalBlocks).toBeGreaterThanOrEqual(6);
    expect(listed.blocks[0]).toMatchObject({ index: 0, kind: 'heading', level: 1, title: '第一章 起' });
    expect(listed.blocks.map((b: { kind: string }) => b.kind)).toContain('list');
    expect(listed.blocks.map((b: { kind: string }) => b.kind)).toContain('callout');

    const section = JSON.parse(
      executeEditorTool(
        { id: 'r', type: 'function', function: { name: 'read_block', arguments: '{"heading":"第一章 起"}' } },
        host,
      ).content,
    );
    expect(section.section).toBe(true);
    expect(section.content).toContain('## 小节');
    expect(section.content).not.toContain('第二章');

    const byIndex = JSON.parse(
      executeEditorTool(
        { id: 'ri', type: 'function', function: { name: 'read_block', arguments: '{"index":1}' } },
        host,
      ).content,
    );
    expect(byIndex.content).toBe('第一段内容。');

    const replaced = executeEditorTool(
      {
        id: 'rb',
        type: 'function',
        function: { name: 'replace_block', arguments: '{"heading":"第一章 起","content":"# 新第一章\\n\\n新的正文。"}' },
      },
      host,
    );
    expect(replaced.isError).toBe(false);
    expect(doc).toContain('# 新第一章');
    expect(doc).toContain('新的正文。');
    expect(doc).not.toContain('## 小节');
    expect(doc).toContain('# 第二章');

    const deleted = executeEditorTool(
      { id: 'db', type: 'function', function: { name: 'replace_block', arguments: '{"index":1,"content":""}' } },
      host,
    );
    expect(deleted.isError).toBe(false);
    expect(JSON.parse(deleted.content).action).toBe('delete_block');

    const cleared = executeEditorTool(
      { id: 'rd', type: 'function', function: { name: 'replace_document', arguments: '{"content":""}' } },
      host,
    );
    expect(cleared.isError).toBe(false);
    expect(JSON.parse(cleared.content).cleared).toBe(true);
    expect(doc).toBe('');
    expect(ops.length).toBeGreaterThan(0);

    const readonly = executeEditorTool(
      { id: 'ro', type: 'function', function: { name: 'replace_document', arguments: '{"content":"x"}' } },
      createHost({ isReadonly: () => true }).host,
    );
    expect(readonly.isError).toBe(true);
  });

  it('支持查询内置与外部表情包列表（list_emojis）', () => {
    const host = createHost({
      getEmojiGroups: () => [
        {
          id: 'pack1',
          name: '测试表情包',
          items: [{ name: '开心', code: 'happy', url: 'https://example.com/happy.png', keywords: '微笑' }],
        },
      ],
    }).host;
    const packs = JSON.parse(
      executeEditorTool({ id: 'p', type: 'function', function: { name: 'list_emojis', arguments: '{}' } }, host).content,
    );
    expect(packs.totalPacks).toBe(2);
    expect(packs.packs.map((p: { id: string }) => p.id)).toEqual(['builtin', 'pack1']);
    expect(packs.packs[1]).toMatchObject({ name: '测试表情包', kind: 'image', count: 1 });

    const found = JSON.parse(
      executeEditorTool(
        { id: 'q', type: 'function', function: { name: 'list_emojis', arguments: '{"pack":"测试表情包","query":"微笑"}' } },
        host,
      ).content,
    );
    expect(found.matchedPacks).toEqual(['pack1']);
    expect(found.emojis[0]).toMatchObject({
      kind: 'image',
      name: '开心',
      markdown: '@emoji[开心](https://example.com/happy.png)',
    });

    const builtin = JSON.parse(
      executeEditorTool(
        { id: 'b', type: 'function', function: { name: 'list_emojis', arguments: '{"pack":"builtin","query":"smile","limit":5}' } },
        host,
      ).content,
    );
    expect(builtin.emojis.length).toBeGreaterThan(0);
    expect(builtin.emojis.every((e: { pack: string; markdown: string }) => e.pack === 'builtin' && e.markdown.startsWith('@emoji['))).toBe(true);

    const readonly = executeEditorTool(
      { id: 'r', type: 'function', function: { name: 'list_emojis', arguments: '{}' } },
      createHost({ isReadonly: () => true }).host,
    );
    expect(readonly.isError).toBe(false);
  });

  it('支持搜索 / 文档检查 / 批量替换 / 整理工具与高风险操作确认', () => {
    let doc = '# 标题\n\n# 标题\n\n中文English   段落\n\n\nfoo foo bar\n\n```js\nconst a = 1;';
    const rangeOps: Array<[number, number, string]> = [];
    const host = createHost({
      getValue: () => doc,
      replaceRange: (from, to, text) => {
        rangeOps.push([from, to, text]);
        doc = doc.slice(0, from) + text + doc.slice(to);
      },
    }).host;

    const searched = JSON.parse(
      executeEditorTool(
        { id: 's', type: 'function', function: { name: 'search_document', arguments: '{"query":"foo","limit":1}' } },
        host,
      ).content,
    );
    expect(searched.total).toBe(2);
    expect(searched.matches[0]).toMatchObject({ line: 8, match: 'foo' });
    expect(executeEditorTool({ id: 'si', type: 'function', function: { name: 'search_document', arguments: '{"query":"(" ,"regex":true}' } }, host).isError).toBe(true);

    const checked = JSON.parse(
      executeEditorTool({ id: 'c', type: 'function', function: { name: 'check_document', arguments: '{}' } }, host).content,
    );
    expect(checked.issueCount).toBeGreaterThan(0);
    expect(checked.counts['duplicate-heading']).toBe(1);

    const replaced = JSON.parse(
      executeEditorTool(
        { id: 'r', type: 'function', function: { name: 'replace_in_document', arguments: '{"query":"foo","replacement":"baz"}' } },
        host,
      ).content,
    );
    expect(replaced.replacements).toBe(2);
    expect(doc).toContain('baz baz bar');

    const tidied = JSON.parse(
      executeEditorTool({ id: 't', type: 'function', function: { name: 'tidy_document', arguments: '{}' } }, host).content,
    );
    expect(tidied.changed).toBe(true);
    expect(doc).toContain('中文 English 段落');
    expect(doc).not.toContain('\n\n\n');

    const readonlyReplace = executeEditorTool(
      { id: 'rr', type: 'function', function: { name: 'replace_in_document', arguments: '{"query":"baz","replacement":"x"}' } },
      createHost({ isReadonly: () => true }).host,
    );
    expect(readonlyReplace.isError).toBe(true);
    const readonlyTidy = executeEditorTool(
      { id: 'rt', type: 'function', function: { name: 'tidy_document', arguments: '{}' } },
      createHost({ isReadonly: () => true }).host,
    );
    expect(readonlyTidy.isError).toBe(true);
    expect(rangeOps.length).toBeGreaterThanOrEqual(2);

    expect(getToolConfirmation('replace_document', { content: '' }).required).toBe(true);
    expect(getToolConfirmation('replace_in_document', { query: 'a', replacement: 'b' }).required).toBe(true);
    expect(getToolConfirmation('tidy_document', {}).required).toBe(true);
    expect(getToolConfirmation('replace_block', { index: 1, content: '' }).required).toBe(true);
    expect(getToolConfirmation('replace_block', { heading: 'H', content: 'x' }).required).toBe(true);
    expect(getToolConfirmation('replace_block', { index: 1, content: 'x' }).required).toBe(false);
    expect(getToolConfirmation('insert_at_cursor', { text: 'x' }).required).toBe(false);
  });

  it('长文档截断到 60000 字符', () => {
    const { host } = createHost({ getValue: () => 'a'.repeat(60_123) });
    const result = executeEditorTool(
      { id: '1', type: 'function', function: { name: 'read_document', arguments: '{}' } },
      host,
    );
    const payload = JSON.parse(result.content);
    expect(payload.truncated).toBe(true);
    expect(payload.content.length).toBe(60_000);
  });
});

describe('AiController tool loop', () => {
  it('自动执行工具调用并把工具结果回填后继续请求，最终流式显示回答', async () => {
    const calls: Record<string, unknown[]> = { replace: [], insert: [], append: [] };
    const emitted: Array<{ type: string; detail: unknown }> = [];
    const panelState = { user: [] as string[], assistant: '', ended: false, errors: [] as string[] };
    const panel = {
      onSend: undefined as unknown,
      onStop: undefined as unknown,
      onApply: undefined as unknown,
      onClear: undefined as unknown,
      onNewSession: undefined as unknown,
      onMessagesChange: undefined as unknown,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      addUserMessage: (text: string) => panelState.user.push(text),
      beginAssistantMessage: () => 0,
      appendAssistantChunk: (delta: string) => {
        panelState.assistant += delta;
      },
      endAssistantMessage: () => {
        panelState.ended = true;
      },
      showError: (message: string) => panelState.errors.push(message),
      abort: () => {},
      focusInput: () => {},
    } as unknown as InkAiPanelElement;

    let round = 0;
    const provider: InkMarkAiProvider = {
      chat: vi.fn(async (request) => {
        round++;
        if (round === 1) {
          expect(request.tools?.length).toBe(18);
          return {
            content: '',
            toolCalls: [
              {
                id: 'call_1',
                type: 'function' as const,
                function: { name: 'insert_at_cursor', arguments: JSON.stringify({ text: '补充内容' }) },
              },
            ],
          };
        }
        const toolMessage = request.messages[request.messages.length - 1];
        expect(toolMessage.role).toBe('tool');
        expect(JSON.parse(toolMessage.content)).toMatchObject({ ok: true, action: 'insert_at_cursor' });
        return { content: '已为你插入内容。' };
      }),
    };
    const off = registerAiProvider('unit-loop', provider);
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '正文',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: (text: string) => calls.replace.push(text),
      insertText: (text: string) => calls.insert.push(text),
      appendText: (text: string) => calls.append.push(text),
      getAiConfig: (): InkMarkAiConfig => config({ provider: 'unit-loop', baseURL: 'https://unit.test/v1' }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => true,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(type: K, detail: InkMarkEventMap[K]) => {
        emitted.push({ type: String(type), detail });
      },
    };
    const controller = new AiController(panel, host);
    try {
      await controller.send('请插入补充内容', { includeDocument: false, includeSelection: false });
    } finally {
      off();
    }
    expect(calls.insert).toEqual(['补充内容']);
    expect(panelState.user).toEqual(['请插入补充内容']);
    expect(panelState.assistant).toBe('已为你插入内容。');
    expect(panelState.ended).toBe(true);
    expect(panelState.errors).toEqual([]);
    expect(emitted.some((e) => e.type === 'ai-tool-call')).toBe(true);
    expect(emitted.some((e) => e.type === 'ai-tool-result')).toBe(true);
    expect(provider.chat).toHaveBeenCalledTimes(2);
  });

  it('关闭 aiTools 时不发送 tools 定义', async () => {
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onClear: undefined,
      onNewSession: undefined,
      onMessagesChange: undefined,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      addUserMessage: () => {},
      beginAssistantMessage: () => 0,
      appendAssistantChunk: () => {},
      endAssistantMessage: () => {},
      showError: () => {},
      abort: () => {},
      focusInput: () => {},
    } as unknown as InkAiPanelElement;
    let sawTools: unknown = 'unset';
    const off = registerAiProvider('unit-notools', {
      chat: vi.fn(async (request) => {
        sawTools = request.tools;
        return { content: 'ok' };
      }),
    });
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig => config({ provider: 'unit-notools', baseURL: 'https://unit.test/v1' }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => false,
      toggleAi: () => {},
      emit: () => {},
    };
    const controller = new AiController(panel, host);
    try {
      await controller.send('hi', { includeDocument: false, includeSelection: false });
    } finally {
      off();
    }
    expect(sawTools).toBeUndefined();
  });
});


describe('HTTP MCP tools', () => {
  it('握手、发现工具（SSE 响应）并调用远端工具', async () => {
    clearMcpClients();
    const requests: Array<{ method: string; headers: Record<string, string>; body: any }> = [];
    const fetchMock = vi.fn(async (_url: string, init: { body?: string; headers?: Record<string, string> }) => {
      const body = JSON.parse(String(init.body));
      const headers = init.headers || {};
      requests.push({ method: body.method, headers, body });
      if (body.method === 'initialize') {
        return mockResponse(
          [
            JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'demo', version: '1.0' } },
            }),
          ],
          { contentType: 'application/json', headers: { 'mcp-session-id': 'sess-1' } },
        );
      }
      if (body.method === 'notifications/initialized') {
        return mockResponse([], { status: 202 });
      }
      if (body.method === 'tools/list') {
        return mockResponse(
          [
            'event: message\n',
            'data: {"jsonrpc":"2.0","id":' + body.id + ',"result":{"tools":[{"name":"search","description":"Search docs","inputSchema":{"type":"object","properties":{"q":{"type":"string"}},"required":["q"]}}]}}\n\n',
          ],
          { contentType: 'text/event-stream' },
        );
      }
      if (body.method === 'tools/call') {
        return mockResponse(
          [
            'data: {"jsonrpc":"2.0","id":' + body.id + ',"result":{"content":[{"type":"text","text":"结果：' + body.params.arguments.q + '"}]}}\n\n',
          ],
          { contentType: 'text/event-stream' },
        );
      }
      return mockResponse([], { status: 404, contentType: 'text/plain' });
    });
    vi.stubGlobal('fetch', fetchMock);
    const discovered = await discoverMcpTools([
      { name: 'demo', url: 'https://mcp.example.test/mcp', headers: { Authorization: 'Bearer token-1' }, timeoutMs: 5000 },
    ]);
    expect(discovered.errors).toEqual([]);
    expect(discovered.tools).toHaveLength(1);
    const tool = discovered.tools[0];
    expect(tool.definition.function.name).toBe('mcp__demo__search');
    expect(tool.definition.function.description).toBe('Search docs');
    expect(tool.definition.function.parameters).toMatchObject({ type: 'object' });
    expect(tool.remoteName).toBe('search');
    expect(requests[0].headers.Authorization).toBe('Bearer token-1');
    expect(requests.find((r) => r.method === 'tools/list')?.headers['mcp-session-id']).toBe('sess-1');

    const result = await callMcpTool(tool, JSON.stringify({ q: 'hello' }));
    expect(result.isError).toBe(false);
    expect(result.content).toBe('结果：hello');
    const callReq = requests.find((r) => r.method === 'tools/call');
    expect(callReq?.body.params).toEqual({ name: 'search', arguments: { q: 'hello' } });
  });

  it('MCP 服务失败时记录错误且不影响其他工具', async () => {
    clearMcpClients();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse(['boom'], { status: 500, contentType: 'text/plain' })));
    const discovered = await discoverMcpTools([{ name: 'broken', url: 'https://broken.example.test/mcp' }]);
    expect(discovered.tools).toEqual([]);
    expect(discovered.errors).toHaveLength(1);
    expect(discovered.errors[0].server).toBe('broken');
    expect(discovered.errors[0].message).toContain('HTTP 500');
  });

  it('AiController 将 MCP 工具合并进工具循环并回填结果', async () => {
    clearMcpClients();
    const fetchMock = vi.fn(async (_url: string, init: { body?: string }) => {
      const body = JSON.parse(String(init.body));
      if (body.method === 'initialize') {
        return mockResponse(
          [JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } })],
          { contentType: 'application/json' },
        );
      }
      if (body.method === 'notifications/initialized') return mockResponse([], { status: 202 });
      if (body.method === 'tools/list') {
        return mockResponse(
          [JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'echo', description: 'Echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] } })],
          { contentType: 'application/json' },
        );
      }
      if (body.method === 'tools/call') {
        return mockResponse(
          [JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'echo:' + body.params.arguments.text }] } })],
          { contentType: 'application/json' },
        );
      }
      return mockResponse([], { status: 404, contentType: 'text/plain' });
    });
    vi.stubGlobal('fetch', fetchMock);

    let round = 0;
    const provider: InkMarkAiProvider = {
      chat: vi.fn(async (request) => {
        round++;
        expect(request.tools?.map((t) => t.function.name)).toContain('mcp__remote__echo');
        if (round === 1) {
          return {
            content: '',
            toolCalls: [
              { id: 'm1', type: 'function', function: { name: 'mcp__remote__echo', arguments: '{"text":"hi"}' } },
            ],
          };
        }
        const last = request.messages[request.messages.length - 1];
        expect(last.role).toBe('tool');
        expect(last.content).toBe('echo:hi');
        return { content: '外部工具已完成' };
      }),
    };
    const off = registerAiProvider('unit-mcp', provider);
    const emitted: Array<{ type: string; detail: unknown }> = [];
    const panelState = { assistant: '', errors: [] as string[] };
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onClear: undefined,
      onNewSession: undefined,
      onMessagesChange: undefined,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      addUserMessage: () => {},
      beginAssistantMessage: () => 0,
      appendAssistantChunk: (delta: string) => {
        panelState.assistant += delta;
      },
      endAssistantMessage: () => {},
      showError: (message: string) => panelState.errors.push(message),
      abort: () => {},
      focusInput: () => {},
    } as unknown as InkAiPanelElement;
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig =>
        config({ provider: 'unit-mcp', baseURL: 'https://unit.test/v1', mcpServers: [{ name: 'remote', url: 'https://mcp.example.test/mcp' }] }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => true,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(type: K, detail: InkMarkEventMap[K]) => {
        emitted.push({ type: String(type), detail });
      },
    };
    const controller = new AiController(panel, host);
    try {
      await controller.send('调用外部工具', { includeDocument: false, includeSelection: false });
    } finally {
      off();
    }
    expect(panelState.errors).toEqual([]);
    expect(panelState.assistant).toBe('外部工具已完成');
    expect(provider.chat).toHaveBeenCalledTimes(2);
    expect(emitted.find((e) => e.type === 'ai-tool-result')?.detail).toMatchObject({
      name: 'mcp__remote__echo',
      result: 'echo:hi',
      error: false,
    });
  });
});

describe('AiController 生成标题与摘要', () => {
  it('读取全文生成并清理结果后写入标题块与摘要区', async () => {
    let response = '# "模型生成的标题"';
    const provider: InkMarkAiProvider = {
      chat: vi.fn(async (request) => {
        expect(request.messages[request.messages.length - 1].content).toContain('<document>');
        return { content: response };
      }),
    };
    const off = registerAiProvider('unit-meta', provider);
    let title = '';
    let abstract = '';
    const prompts: string[] = [];
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onNewSession: undefined,
      onGenerate: undefined,
      onMessagesChange: undefined,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      addUserMessage: (text: string) => prompts.push(text),
      beginAssistantMessage: () => 0,
      appendAssistantChunk: () => {},
      endAssistantMessage: () => {},
      showError: () => {},
      abort: () => {},
      focusInput: () => {},
    } as unknown as InkAiPanelElement;
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '# 文档标题\n\n正文内容',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getTitle: () => title,
      setTitle: (next: string) => { title = next; },
      getAbstract: () => abstract,
      setAbstract: (next: string) => { abstract = next; },
      getAiConfig: (): InkMarkAiConfig => config({ provider: 'unit-meta', baseURL: 'https://unit.test/v1' }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => true,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(_type: K, _detail: InkMarkEventMap[K]) => {},
    };
    const controller = new AiController(panel, host);
    try {
      await controller.generateDocumentMeta('title');
      expect(title).toBe('模型生成的标题');
      response = '摘要：这是一段摘要。';
      await controller.generateDocumentMeta('abstract');
      expect(abstract).toBe('这是一段摘要。');
    } finally {
      off();
    }
  });
});

describe('AiController 并发健壮性', () => {
  it('新请求接管后旧请求的延迟中止不会覆盖当前面板状态', async () => {
    let call = 0;
    const provider: InkMarkAiProvider = {
      chat: vi.fn(async (request) => {
        call++;
        if (call === 1) {
          return new Promise<never>((_resolve, reject) => {
            request.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          });
        }
        request.onDelta?.('新的回复', '新的回复');
        return { content: '新的回复' };
      }),
    };
    const off = registerAiProvider('unit-race', provider);
    const state = { ended: 0, aborted: 0, errors: [] as string[], chunks: '' };
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onNewSession: undefined,
      onMessagesChange: undefined,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      addUserMessage: () => {},
      beginAssistantMessage: () => 0,
      appendAssistantChunk: (delta: string) => {
        state.chunks += delta;
      },
      endAssistantMessage: () => {
        state.ended++;
      },
      showError: (message: string) => state.errors.push(message),
      abort: () => {
        state.aborted++;
      },
      focusInput: () => {},
    } as unknown as InkAiPanelElement;
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig => config({ provider: 'unit-race', baseURL: 'https://unit.test/v1' }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => false,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(_type: K, _detail: InkMarkEventMap[K]) => {},
    };
    const controller = new AiController(panel, host);
    try {
      const first = controller.send('旧请求', { includeDocument: false, includeSelection: false }, false);
      // 等待旧请求越过工具解析并真正进入 Provider 请求
      await new Promise((resolve) => setTimeout(resolve, 0));
      const second = controller.send('新请求', { includeDocument: false, includeSelection: false }, false);
      await Promise.all([first, second]);
    } finally {
      off();
    }
    expect(state.ended).toBe(1);
    expect(state.aborted).toBe(0);
    expect(state.errors).toEqual([]);
    expect(state.chunks).toBe('新的回复');
  });
});


describe('AiController 上下文引用 / 附件 / 全文任务', () => {
  function makePanel() {
    const state = {
      user: [] as string[],
      assistant: '',
      progress: [] as string[],
      ended: false,
      errors: [] as string[],
    };
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onNewSession: undefined,
      onMessagesChange: undefined,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      addUserMessage: (text: string) => state.user.push(text),
      beginAssistantMessage: () => 0,
      appendAssistantChunk: (delta: string) => {
        state.assistant += delta;
      },
      setProgress: (text: string | null) => {
        if (text) state.progress.push(text);
      },
      endAssistantMessage: () => {
        state.ended = true;
      },
      showError: (message: string) => state.errors.push(message),
      abort: () => {},
      focusInput: () => {},
    } as unknown as InkAiPanelElement;
    return { panel, state };
  }

  it('send 组装 @ 引用与文本/图片附件（多模态 content 数组）', async () => {
    const { panel } = makePanel();
    let captured: unknown = null;
    const off = registerAiProvider('unit-context', {
      chat: vi.fn(async (request) => {
        captured = request.messages[request.messages.length - 1].content;
        return { content: 'ok' };
      }),
    });
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '# 文档',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig => config({ provider: 'unit-context', baseURL: 'https://unit.test/v1' }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => false,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(_type: K, _detail: InkMarkEventMap[K]) => {},
    };
    const controller = new AiController(panel, host);
    try {
      await controller.send(
        '请看引用与附件',
        {
          includeDocument: false,
          includeSelection: false,
          mentions: [{ id: 'm1', label: '第一章', kind: 'heading', content: '# 第一章' }],
          attachments: [
            { id: 'a1', name: 'note.txt', kind: 'text', content: '附件正文' },
            { id: 'a2', name: 'dot.png', kind: 'image', content: 'data:image/png;base64,AAAA' },
          ],
        },
      );
    } finally {
      off();
    }
    expect(Array.isArray(captured)).toBe(true);
    const parts = captured as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(parts[0].type).toBe('text');
    expect(parts[0].text).toContain('<mention kind="heading"');
    expect(parts[0].text).toContain('<attachment name="note.txt">');
    expect(parts[0].text).toContain('附件正文');
    expect(parts[1]).toMatchObject({ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } });
  });

  it('runDocumentTask 按分块翻译并展示进度，结果输出为 AI 消息', async () => {
    const { panel, state } = makePanel();
    let calls = 0;
    const off = registerAiProvider('unit-full', {
      chat: vi.fn(async () => {
        calls++;
        return { content: `译文片段${calls}` };
      }),
    });
    const longDoc = ('# 标题\n\n段落内容。\n\n').repeat(700);
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => longDoc,
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig => config({ provider: 'unit-full', baseURL: 'https://unit.test/v1' }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => false,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(_type: K, _detail: InkMarkEventMap[K]) => {},
    };
    const controller = new AiController(panel, host);
    try {
      await controller.runDocumentTask('translate');
    } finally {
      off();
    }
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(state.progress.length).toBeGreaterThanOrEqual(2);
    expect(state.assistant).toContain('译文片段1');
    expect(state.assistant).toContain('译文片段2');
    expect(state.ended).toBe(true);
    expect(state.errors).toEqual([]);
  });
});
