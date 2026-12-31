/**
 * 实时预览行内 Widget：链接打开按钮、双链胶囊、嵌入卡片、图片卡片。
 */
import { WidgetType, type EditorView } from '@codemirror/view';
import DOMPurify from 'dompurify';
import { escapeHtml } from '../utils/dom';
import type { WidgetCallbacks } from './widget-types';

/* ------------------------------------------------------------------ */
/* 双链胶囊                                                             */
/* ------------------------------------------------------------------ */

/** 链接右侧「打开」按钮 */
export class LinkOpenWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly callbacks: WidgetCallbacks,
  ) {
    super();
  }
  eq(other: LinkOpenWidget) {
    return other.target === this.target;
  }
  toDOM() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-link-open-btn';
    btn.title = '打开';
    btn.setAttribute('aria-label', '打开');
    btn.tabIndex = -1;
    btn.innerHTML =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"></path></svg>';
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onLinkClick?.(this.target, event);
    });
    return btn;
  }
  ignoreEvent() {
    return true;
  }
}

export class WikiLinkWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly alias: string,
    readonly from: number,
    readonly callbacks: WidgetCallbacks,
  ) {
    super();
  }
  eq(other: WikiLinkWidget) {
    return other.target === this.target && other.alias === this.alias && other.from === this.from;
  }
  toDOM(view: EditorView) {
    const el = document.createElement('span');
    el.className = 'ink-wikilink-widget';
    el.textContent = this.alias || this.target;
    el.title = `双链：${this.target}`;
    el.setAttribute('role', 'link');
    el.tabIndex = 0;
    const activate = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onLinkClick?.(this.target, event);
    };
    el.addEventListener('mousedown', (event) => {
      event.stopPropagation();
      // 防止 tabIndex=0 的双链 pill 在鼠标按下时抢走焦点导致 CodeMirror 失焦、选区滞留在旧位置；
      // 同时不移动选区，避免 mousedown 重渲染替换掉 widget 使随后的 click（跳转链接）丢失。
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        view.focus();
      }
    });
    el.addEventListener('click', activate);
    el.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') activate(event as unknown as MouseEvent);
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 嵌入块 ![[...]]                                                      */
/* ------------------------------------------------------------------ */

export class EmbedWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly alias: string,
    readonly from: number,
    readonly callbacks: WidgetCallbacks,
  ) {
    super();
  }
  eq(other: EmbedWidget) {
    return other.target === this.target && other.alias === this.alias && other.from === this.from;
  }
  toDOM(view: EditorView) {
    const el = document.createElement('span');
    el.className = 'ink-embed-widget';
    el.title = '点击编辑嵌入源码';
    el.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ selection: { anchor: this.from }, scrollIntoView: true });
      view.focus();
    });
    const resolved = this.callbacks.resolveEmbed?.(this.target);
    const isImageExt = /\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?.*)?$/i.test(this.target);
    if (resolved?.url || isImageExt) {
      const img = document.createElement('img');
      img.className = 'ink-embed-widget-image';
      img.loading = 'lazy';
      img.alt = this.alias || resolved?.title || this.target;
      img.src = resolved?.url || this.callbacks.resolveLink?.(this.target) || this.target;
      img.onerror = () => {
        el.textContent = `🖼 ${this.alias || this.target}`;
      };
      el.appendChild(img);
      if (this.alias || resolved?.title) {
        const cap = document.createElement('span');
        cap.className = 'ink-embed-widget-caption';
        cap.textContent = this.alias || resolved?.title || '';
        el.appendChild(cap);
      }
      return el;
    }
    if (resolved?.html) {
      const inner = document.createElement('span');
      inner.className = 'ink-embed-widget-html';
      inner.innerHTML = DOMPurify.sanitize(resolved.html);
      el.appendChild(inner);
      return el;
    }
    el.innerHTML = `<span class="ink-embed-widget-icon">▣</span><span class="ink-embed-widget-title">${escapeHtml(
      this.alias || resolved?.title || this.target,
    )}</span>`;
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 图片                                                                 */
/* ------------------------------------------------------------------ */

export class EmojiImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly callbacks: WidgetCallbacks,
  ) {
    super();
  }
  eq(other: EmojiImageWidget) {
    return other.src === this.src && other.alt === this.alt;
  }
  toDOM() {
    const wrap = document.createElement('span');
    wrap.className = 'ink-emoji-image-widget';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = this.alt;
    img.draggable = false;
    const resolved = /^(https?:|data:|blob:|\/\/)/i.test(this.src)
      ? this.src
      : this.callbacks.resolveLink?.(this.src) || this.src;
    img.src = resolved;
    // 编辑模式（实时预览）不打开灯箱：点击图片进入源码编辑
    img.onerror = () => {
      wrap.classList.add('is-error');
      wrap.textContent = `🖼 ${this.alt || this.src}`;
    };
    wrap.appendChild(img);
    return wrap;
  }
  ignoreEvent() {
    return false;
  }
}

export class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly title: string,
    readonly callbacks: WidgetCallbacks,
  ) {
    super();
  }
  eq(other: ImageWidget) {
    return other.src === this.src && other.alt === this.alt;
  }
  toDOM() {
    const wrap = document.createElement('span');
    wrap.className = 'ink-image-widget';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = this.alt;
    img.draggable = false;
    if (this.title) img.title = this.title;
    const resolved = /^(https?:|data:|blob:|\/\/)/i.test(this.src)
      ? this.src
      : this.callbacks.resolveLink?.(this.src) || this.src;
    img.src = resolved;
    // 编辑模式（实时预览）不打开灯箱：保留 CodeMirror 原生点击行为，点击图片进入源码编辑
    img.onerror = () => {
      wrap.classList.add('is-error');
      wrap.textContent = `🖼 ${this.alt || this.src}`;
    };
    wrap.appendChild(img);
    if (this.title) {
      const cap = document.createElement('span');
      cap.className = 'ink-image-caption';
      cap.textContent = this.title;
      wrap.appendChild(cap);
    }
    return wrap;
  }
  ignoreEvent() {
    return false;
  }
}

