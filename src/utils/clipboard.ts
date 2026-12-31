/**
 * 剪贴板读写工具：优先使用异步 Clipboard API，失败时降级到临时 textarea + execCommand。
 */

/** 获取当前最深聚焦元素（穿透 Shadow DOM），用于 execCommand 降级复制后恢复焦点 */
function deepActiveElement(): HTMLElement | null {
  let el: Element | null = typeof document !== 'undefined' ? document.activeElement : null;
  while (el && el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement ? el : null;
}

/** 写入纯文本到剪贴板 */
export async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 无权限或非安全上下文时降级 */
  }
  if (typeof document === 'undefined' || !document.body) return false;
  const previous = deepActiveElement();
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    return ok;
  } catch {
    return false;
  } finally {
    textarea?.remove();
    if (previous && previous !== document.body && previous.isConnected) {
      try {
        previous.focus({ preventScroll: true });
      } catch {
        /* ignore focus restore errors */
      }
    }
  }
}

/** 读取剪贴板纯文本；无权限或读取失败时返回空字符串 */
export async function readClipboard(): Promise<string> {
  try {
    if (navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
  } catch {
    /* 无权限时返回空字符串 */
  }
  return '';
}
