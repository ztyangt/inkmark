/**
 * 轻量浮层焦点管理：Tab / Shift+Tab 在容器内循环，关闭时把焦点归还给打开前的元素。
 * 适配 Shadow DOM：在事件源所在根节点监听 keydown，通过事件目标在容器内判断。
 */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface FocusTrap {
  /** 激活焦点陷阱，可选指定初始聚焦元素 */
  activate(container: HTMLElement, initialFocus?: HTMLElement | null): void;
  /** 关闭并归还焦点（restoreFocus=false 时由调用方自行处理焦点） */
  deactivate(restoreFocus?: boolean): void;
  isActive(): boolean;
}

function focusableWithin(container: HTMLElement): HTMLElement[] {
  const root = container.getRootNode() as Document | ShadowRoot;
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    // offsetParent 在 position: fixed 浮层中可能为 null，改用 getClientRects 判断可见性
    return el.getClientRects().length > 0 || el === root.activeElement;
  });
}

/** 穿透多层 Shadow DOM 获取真正持有焦点的元素 */
function getDeepActiveElement(): HTMLElement | null {
  let active: Element | null = typeof document !== 'undefined' ? document.activeElement : null;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active instanceof HTMLElement ? active : null;
}

export function createFocusTrap(root: Document | ShadowRoot | HTMLElement): FocusTrap {
  let container: HTMLElement | null = null;
  let previous: HTMLElement | null = null;

  const onKeyDown = (event: Event) => {
    if (!container) return;
    const e = event as KeyboardEvent;
    if (e.key !== 'Tab') return;
    const target = e.target as Node | null;
    if (!target || !container.contains(target)) return;
    const items = focusableWithin(container);
    if (!items.length) {
      e.preventDefault();
      container.focus?.();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = getDeepActiveElement();
    if (e.shiftKey && (active === first || !container.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return {
    activate(el, initialFocus) {
      if (!container) root.addEventListener('keydown', onKeyDown, true);
      container = el;
      const active = getDeepActiveElement();
      previous = active && active !== el ? active : previous;
      if (initialFocus) initialFocus.focus();
    },
    deactivate(restoreFocus = true) {
      if (container) root.removeEventListener('keydown', onKeyDown, true);
      container = null;
      if (restoreFocus && previous && previous.isConnected) {
        previous.focus?.();
      }
      previous = null;
    },
    isActive() {
      return container !== null;
    },
  };
}
