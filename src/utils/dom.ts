/** DOM / 通用小工具（无外部依赖，保持可 tree-shake） */
import { writeClipboard } from './clipboard';

export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

/** 转义 HTML */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 判断 Enter 是否来自输入法组合确认（CJK 候选词确认等）。
 * 同时使用 isComposing 与 keyCode 229，兼容 Safari 组合事件顺序异常的回退场景。
 */
export function isImeComposing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** 防抖 */
export function debounce<Args extends unknown[]>(
  fn: (...args: Args) => void,
  wait = 120,
): ((...args: Args) => void) & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const wrapped = ((...args: Args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, wait);
  }) as ((...args: Args) => void) & { cancel: () => void };
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return wrapped;
}

/** 节流（基于 requestAnimationFrame） */
export function rafThrottle<Args extends unknown[]>(
  fn: (...args: Args) => void,
): ((...args: Args) => void) & { cancel: () => void } {
  let frame = 0;
  let lastArgs: Args | null = null;
  const run = () => {
    frame = 0;
    if (lastArgs) {
      const args = lastArgs;
      lastArgs = null;
      fn(...args);
    }
  };
  const wrapped = ((...args: Args) => {
    lastArgs = args;
    if (!frame) frame = requestAnimationFrame(run);
  }) as ((...args: Args) => void) & { cancel: () => void };
  wrapped.cancel = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastArgs = null;
  };
  return wrapped;
}

/** 规范化 baseURL：去掉末尾斜杠；若已包含 /chat/completions 则原样使用 */
export function normalizeAiEndpoint(baseURL: string): string {
  const trimmed = (baseURL || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  return `${trimmed}/chat/completions`;
}

/** 用系统剪贴板复制文本，失败时回退到 execCommand（统一复用 utils/clipboard 实现） */
export function copyText(text: string): Promise<boolean> {
  return writeClipboard(text);
}

/** 判断平台是否为 macOS（用于快捷键提示） */
export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
}

/** 把命令里的 Mod 转为 ⌘ 或 Ctrl 以便显示 */
export function formatHotkey(hotkey?: string): string {
  if (!hotkey) return '';
  const mod = isMac() ? '⌘' : 'Ctrl';
  const trailingDash = hotkey.endsWith('--');
  const body = trailingDash ? hotkey.slice(0, -2) : hotkey;
  const parts = body
    .split('-')
    .filter(Boolean)
    .map((part) => {
      if (part === 'Mod') return mod;
      if (part === 'Alt') return isMac() ? '⌥' : 'Alt';
      if (part === 'Shift') return isMac() ? '⇧' : 'Shift';
      if (part === 'Ctrl') return isMac() ? '⌃' : 'Ctrl';
      return part;
    });
  if (trailingDash) parts.push('-');
  return parts.join(isMac() ? '' : '+');
}

/** 生成短 id */
export function uid(prefix = 'ink'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
