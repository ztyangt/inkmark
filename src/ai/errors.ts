/**
 * AI 请求错误分类与本地化文案。
 * 网络层/Provider 层统一抛出 AiRequestError，由客户端按 code/retryable 决策重试与提示；
 * 用户主动中止仍保留 AbortError 语义，便于调用方区分「停止生成」与真实失败。
 */
export type AiErrorCode = 'config' | 'network' | 'timeout' | 'aborted' | 'http' | 'parse' | 'provider' | 'unknown';

export interface AiRequestErrorOptions {
  status?: number;
  retryable?: boolean;
  cause?: unknown;
}

export class AiRequestError extends Error {
  readonly code: AiErrorCode;
  readonly status?: number;
  readonly retryable: boolean;
  declare readonly cause?: unknown;

  constructor(code: AiErrorCode, message: string, options: AiRequestErrorOptions = {}) {
    super(message);
    this.name = 'AiRequestError';
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export function isAiRequestError(error: unknown): error is AiRequestError {
  return error instanceof AiRequestError;
}

/** 是否为用户主动中止（AbortController.abort / DOMException AbortError / AiRequestError aborted） */
export function isAbortLike(error: unknown): boolean {
  if (error instanceof AiRequestError) return error.code === 'aborted';
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) return error.name === 'AbortError';
  return Boolean(error && typeof error === 'object' && (error as { name?: string }).name === 'AbortError');
}

export function isRetryableAiError(error: unknown): boolean {
  return isAiRequestError(error) && error.retryable;
}

/** 将任意异常归类为 AiRequestError（已归类则原样返回；用户中止返回 AbortError） */
export function toAiRequestError(error: unknown): AiRequestError {
  if (error instanceof AiRequestError) return error;
  if (isAbortLike(error)) {
    return new AiRequestError('aborted', 'AI request aborted', { retryable: false, cause: error });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new AiRequestError('unknown', message || 'AI request failed', { retryable: false, cause: error });
}

/** 面向面板展示的本地化错误文案（避免泄露 API Key） */
export function formatAiError(error: unknown, locale: 'zh-CN' | 'en-US' = 'zh-CN'): string {
  const en = locale === 'en-US';
  if (isAbortLike(error)) return en ? 'Generation stopped.' : '已停止生成。';
  if (isAiRequestError(error)) {
    switch (error.code) {
      case 'config':
        return en ? 'AI endpoint (baseURL) is not configured yet.' : '尚未配置 AI 接口地址（baseURL）。';
      case 'timeout':
        return en ? 'AI request timed out. Please try again.' : 'AI 请求超时，请重试。';
      case 'network':
        return en
          ? 'Network request failed. Check your connection, endpoint URL and CORS settings.'
          : '网络请求失败：请检查网络、接口地址或跨域（CORS）配置。';
      case 'http':
      case 'provider':
        return error.message;
      case 'parse':
        return en ? 'Failed to parse the AI response.' : 'AI 响应解析失败。';
      case 'aborted':
        return en ? 'Generation stopped.' : '已停止生成。';
      case 'unknown':
        return error.message;
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
