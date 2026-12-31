/**
 * AI 配置判定助手：
 * - 配置已填写 baseURL，且提供了 API Key 或指向本地 Ollama/代理地址时，视为已开启/配置 AI 助手
 * - 供面板配置提示与右键菜单 AI 子菜单显隐复用，保证判定一致
 */
import type { InkMarkAiConfig } from '../types';

const LOCAL_AI_ENDPOINT_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i;

/** 是否为无需 API Key 的本地 AI 接口地址 */
export function isLocalAiEndpoint(baseURL?: string | null): boolean {
  return LOCAL_AI_ENDPOINT_RE.test((baseURL || '').trim());
}

/** AI 助手是否已配置（baseURL 非空，且有 API Key 或为本地地址） */
export function isAiConfigured(config?: Partial<InkMarkAiConfig> | null): boolean {
  if (!config) return false;
  const baseURL = (config.baseURL || '').trim();
  if (!baseURL) return false;
  return Boolean((config.apiKey || '').trim()) || isLocalAiEndpoint(baseURL);
}
