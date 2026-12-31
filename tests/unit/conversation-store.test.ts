import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_CONVERSATION_STORAGE_KEY,
  clearAiConversation,
  loadAiConversation,
  normalizeMessageTimestamp,
  saveAiConversation,
} from '../../src/ai/conversation-store';
import { AiController } from '../../src/core/ai-controller';
import { registerAiProvider } from '../../src/ai/provider';
import { DEFAULT_AI_CONFIG } from '../../src/config/defaults';
import type { InkMarkAiConfig, InkMarkAiProvider, InkMarkEventMap } from '../../src/types';
import type { InkAiPanelElement } from '../../src/elements/ink-ai-panel';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  } as Storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AI 会话本地存储', () => {
  it('规范化时间戳：仅接受正数、有限且 Date 可表示的值', () => {
    expect(normalizeMessageTimestamp(1700000000000)).toBe(1700000000000);
    expect(normalizeMessageTimestamp(0)).toBeUndefined();
    expect(normalizeMessageTimestamp(-1)).toBeUndefined();
    expect(normalizeMessageTimestamp(Number.NaN)).toBeUndefined();
    expect(normalizeMessageTimestamp(Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(normalizeMessageTimestamp(1e20)).toBeUndefined();
    expect(normalizeMessageTimestamp('1700000000000')).toBeUndefined();
  });

  it('保存 / 读取 / 清除会话记录并过滤非法数据', () => {
    const storage = memoryStorage();
    expect(loadAiConversation(storage)).toBeNull();
    const ok = saveAiConversation(
      {
        version: 1,
        updatedAt: 123,
        messages: [
          { role: 'user', content: '你好', createdAt: 1700000000000 },
          {
            role: 'assistant',
            content: '**回答**',
            toolSteps: [{ id: 't1', name: 'insert_at_cursor', arguments: '{"text":"x"}', result: '{"ok":true}' }],
            done: true,
          },
        ],
        history: [
          { role: 'user', content: '你好' },
          { role: 'assistant', content: '**回答**' },
        ],
      },
      storage,
    );
    expect(ok).toBe(true);
    const loaded = loadAiConversation(storage);
    expect(loaded).toMatchObject({
      version: 1,
      updatedAt: 123,
      messages: [
        { role: 'user', content: '你好', createdAt: 1700000000000, done: true },
        {
          role: 'assistant',
          content: '**回答**',
          toolSteps: [{ id: 't1', name: 'insert_at_cursor', arguments: '{"text":"x"}', result: '{"ok":true}' }],
          done: true,
        },
      ],
      history: [
        { role: 'user', content: '你好' },
        { role: 'assistant', content: '**回答**' },
      ],
    });
    // 非法字段 / 空内容被丢弃
    storage.setItem(
      AI_CONVERSATION_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        updatedAt: 1,
        messages: [
          { role: 'system', content: 'bad' },
          { role: 'user', content: '   ' },
          { role: 'user', content: '保留' },
        ],
        history: [{ role: 'tool', content: 'bad' }, { role: 'assistant', content: '记忆' }],
      }),
    );
    expect(loadAiConversation(storage)?.messages).toEqual([{ role: 'user', content: '保留', done: true }]);
    expect(loadAiConversation(storage)?.history).toEqual([{ role: 'assistant', content: '记忆' }]);
    clearAiConversation(storage);
    expect(loadAiConversation(storage)).toBeNull();
  });

  it('损坏 JSON / 版本不匹配 / 空会话返回 null，storage 抛错时静默降级', () => {
    const storage = memoryStorage();
    storage.setItem(AI_CONVERSATION_STORAGE_KEY, '{broken');
    expect(loadAiConversation(storage)).toBeNull();
    storage.setItem(AI_CONVERSATION_STORAGE_KEY, JSON.stringify({ version: 2, messages: [], history: [] }));
    expect(loadAiConversation(storage)).toBeNull();
    storage.setItem(AI_CONVERSATION_STORAGE_KEY, JSON.stringify({ version: 1, messages: [], history: [] }));
    expect(loadAiConversation(storage)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(loadAiConversation(broken)).toBeNull();
    expect(saveAiConversation({ version: 1, updatedAt: 1, messages: [], history: [] }, broken)).toBe(false);
    expect(() => clearAiConversation(broken)).not.toThrow();
  });
});


describe('AiController 会话记忆与新会话', () => {
  it('初始化恢复本地会话与上下文历史，newSession 清空消息/历史/存储', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    saveAiConversation(
      {
        version: 1,
        updatedAt: 1,
        messages: [
          { role: 'user', content: '旧问题' },
          { role: 'assistant', content: '旧回答', done: true },
        ],
        history: [
          { role: 'user', content: '旧问题' },
          { role: 'assistant', content: '旧回答' },
        ],
      },
      storage,
    );
    let restored: unknown[] = [];
    let cleared = 0;
    let focused = 0;
    let currentMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [
      { role: 'user', content: '旧问题' },
      { role: 'assistant', content: '旧回答' },
    ];
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onNewSession: undefined,
      onMessagesChange: undefined,
      restoreConversation: (messages: unknown[]) => {
        restored = messages;
      },
      getConversationMessages: () => currentMessages.map((m) => ({ ...m, done: true })),
      clearConversation: () => {
        cleared++;
        currentMessages = [];
      },
      focusInput: () => {
        focused++;
      },
      addUserMessage: () => {},
      beginAssistantMessage: () => 0,
      appendAssistantChunk: () => {},
      endAssistantMessage: () => {},
      showError: () => {},
      abort: () => {},
    } as unknown as InkAiPanelElement;

    const requests: string[][] = [];
    const provider: InkMarkAiProvider = {
      chat: vi.fn(async (request) => {
        requests.push(request.messages.map((m) => `${m.role}:${m.content}`));
        return { content: '新回答' };
      }),
    };
    const off = registerAiProvider('unit-session', provider);
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '正文',
      getSelection: () => ({ from: 0, to: 0, text: '' }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig => ({
        ...DEFAULT_AI_CONFIG,
        provider: 'unit-session',
        baseURL: 'https://unit.test/v1',
        systemPrompt: '',
      }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => false,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(_type: K, _detail: InkMarkEventMap[K]) => {},
    };
    const controller = new AiController(panel, host);
    try {
      expect(restored).toHaveLength(2);
      await controller.send('新问题', { includeDocument: false, includeSelection: false });
      expect(requests[0].slice(-3)).toEqual(['user:旧问题', 'assistant:旧回答', 'user:新问题']);
      const saved = loadAiConversation(storage);
      expect(saved?.history.at(-2)).toEqual({ role: 'user', content: '新问题' });
      expect(saved?.history.at(-1)).toEqual({ role: 'assistant', content: '新回答' });

      (panel as unknown as { onNewSession: () => void }).onNewSession();
      expect(cleared).toBe(1);
      expect(focused).toBe(1);
      expect(loadAiConversation(storage)).toBeNull();

      await controller.send('再来一次', { includeDocument: false, includeSelection: false });
      expect(requests[1].some((line) => line.includes('旧问题'))).toBe(false);
      expect(requests[1].at(-1)).toBe('user:再来一次');
    } finally {
      off();
    }
  });

  it('发送时自动附带选区上下文，无选区时不附带', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const captured: string[] = [];
    const panel = {
      onSend: undefined,
      onStop: undefined,
      onApply: undefined,
      onNewSession: undefined,
      onMessagesChange: undefined,
      getConversationMessages: () => [],
      restoreConversation: () => {},
      clearConversation: () => {},
      focusInput: () => {},
      addUserMessage: () => {},
      beginAssistantMessage: () => 0,
      appendAssistantChunk: () => {},
      endAssistantMessage: () => {},
      showError: () => {},
      abort: () => {},
    } as unknown as InkAiPanelElement;
    let selection = '选中的文字';
    const provider: InkMarkAiProvider = {
      chat: vi.fn(async (request) => {
        captured.push(request.messages[request.messages.length - 1].content);
        return { content: 'ok' };
      }),
    };
    const off = registerAiProvider('unit-selection', provider);
    const host = {
      isReadonly: () => false,
      getMode: () => 'live' as const,
      setMode: () => {},
      getValue: () => '正文',
      getSelection: () => ({ from: 0, to: selection.length, text: selection }),
      replaceSelection: () => {},
      insertText: () => {},
      appendText: () => {},
      getAiConfig: (): InkMarkAiConfig => ({
        ...DEFAULT_AI_CONFIG,
        provider: 'unit-selection',
        baseURL: 'https://unit.test/v1',
        systemPrompt: '',
      }),
      getLocale: () => 'zh-CN' as const,
      areAiToolsEnabled: () => false,
      toggleAi: () => {},
      emit: <K extends keyof InkMarkEventMap>(_type: K, _detail: InkMarkEventMap[K]) => {},
    };
    const controller = new AiController(panel, host);
    try {
      await controller.send('润色', { includeDocument: false, includeSelection: true });
      expect(captured[0]).toContain('<selection>\n选中的文字\n</selection>');
      selection = '';
      await controller.send('再来', { includeDocument: false, includeSelection: true });
      expect(captured[1]).not.toContain('<selection>');
    } finally {
      off();
    }
  });
});
