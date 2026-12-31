/**
 * AI Provider 注册表与默认 OpenAI 兼容适配器。
 * 通过 `registerAiProvider(name, provider)` 可接入 Anthropic / Gemini 等非 OpenAI 协议，
 * 在 `aiConfig.provider` 中指定名称即可切换，无需修改控制器或面板。
 */
import { chatCompletion } from './client';
import { AiRequestError } from './errors';
import type { InkMarkAiProvider, InkMarkAiProviderRequest, InkMarkAiProviderResult } from '../types';

export const DEFAULT_AI_PROVIDER = 'openai';

const providers = new Map<string, InkMarkAiProvider>();

/** 内置默认 Provider：OpenAI 兼容 /chat/completions（支持 SSE、工具调用、超时重试） */
const openAiProvider: InkMarkAiProvider = {
  chat(request: InkMarkAiProviderRequest): Promise<InkMarkAiProviderResult> {
    return chatCompletion(request.config, request.messages, {
      signal: request.signal,
      tools: request.tools,
      onDelta: request.onDelta,
      onReasoning: request.onReasoning,
    });
  },
};
providers.set(DEFAULT_AI_PROVIDER, openAiProvider);

/**
 * 注册（或临时替换）AI Provider 适配器，返回取消函数。
 * 取消时仅当当前注册项仍是该 provider 时才删除，避免误删后续覆盖。
 */
export function registerAiProvider(name: string, provider: InkMarkAiProvider): () => void {
  const key = name.trim();
  if (!key) throw new Error('[ink-mark] registerAiProvider: provider name is required');
  if (!provider || typeof provider.chat !== 'function') {
    throw new Error('[ink-mark] registerAiProvider: provider.chat must be a function');
  }
  const previous = providers.get(key);
  providers.set(key, provider);
  return () => {
    if (providers.get(key) === provider) {
      if (previous) providers.set(key, previous);
      else providers.delete(key);
    }
  };
}

/** 解析当前配置使用的 Provider；未注册时抛出 provider 错误 */
export function resolveAiProvider(name?: string): InkMarkAiProvider {
  const key = (name || DEFAULT_AI_PROVIDER).trim() || DEFAULT_AI_PROVIDER;
  const provider = providers.get(key);
  if (!provider) {
    throw new AiRequestError('provider', `未注册的 AI Provider：${key}（请先调用 registerAiProvider）`, {
      retryable: false,
    });
  }
  return provider;
}

/** 列出已注册的 Provider 名称（用于调试/文档） */
export function listAiProviders(): string[] {
  return [...providers.keys()];
}
