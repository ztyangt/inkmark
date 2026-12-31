/**
 * <ink-outline> 大纲面板（Web Component）
 * 接收标题列表，点击派发选择事件；由宿主控制显示/隐藏与宽度。
 * 标题数量很多时启用窗口化渲染（仅渲染视口附近条目），避免百万字文档创建数千 DOM 节点导致卡顿。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import type { InkMarkHeading, InkMarkLocale, InkMarkOutlineMode } from '../types';
import { t } from '../config/defaults';
import outlineCss from '../styles/components/outline.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

/** 超过该标题数启用窗口化列表渲染 */
const VIRTUALIZE_THRESHOLD = 120;
/** 虚拟列表单行高度（与 outline.css 中 .outline-item 的固定高度一致） */
const ROW_HEIGHT = 29;
/** 视口上下额外渲染的缓冲行数 */
const OVERSCAN = 12;

export class InkOutlineElement extends HTMLElementBase {
  static get observedAttributes() {
    return ['locale'];
  }
  private root: ShadowRoot;
  private listEl: HTMLElement;
  private headings: InkMarkHeading[] = [];
  private locale: InkMarkLocale = 'zh-CN';
  private activePos = -1;
  private activeEl: HTMLElement | null = null;
  private itemsByPos = new Map<number, HTMLElement>();
  private minLevel = 6;
  private virtual = false;
  private renderStart = 0;
  private renderEnd = 0;
  private scrollFrame = 0;
  /** 缓存的列表视口高度：避免首次渲染读取 clientHeight 触发整页布局 */
  private viewportHeight = 960;
  private resizeObserver: ResizeObserver | null = null;
  private collapsed = false;
  private side: InkMarkOutlineMode = 'left';
  /** 点击标题回调 */
  onSelect?: (heading: InkMarkHeading) => void;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(outlineCss));
    this.root.innerHTML = `
      <div class="outline" part="outline-root">
        <div class="outline-head" part="outline-head">
          <span class="outline-title"></span>
          <span class="outline-count" part="outline-count"></span>
        </div>
        <nav class="outline-list" part="outline-list" aria-label="Outline"></nav>
        <div class="outline-empty" part="outline-empty"></div>`;
    this.listEl = this.root.querySelector('.outline-list')!;
    this.listEl.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-pos]');
      if (!target) return;
      const pos = Number(target.dataset.pos);
      const heading = this.headings.find((h) => h.pos === pos);
      if (heading) {
        this.activePos = heading.pos;
        this.updateActive();
        this.onSelect?.(heading);
      }
    });
    this.listEl.addEventListener(
      'scroll',
      () => {
        if (!this.virtual || this.scrollFrame) return;
        this.scrollFrame = requestAnimationFrame(() => {
          this.scrollFrame = 0;
          const h = this.listEl.clientHeight;
          if (h > 0) this.viewportHeight = h;
          this.renderWindow(false);
        });
      },
      { passive: true },
    );
  }

  connectedCallback() {
    this.render();
    if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(() => {
        const h = this.listEl.clientHeight;
        if (h > 0 && Math.abs(h - this.viewportHeight) > 1) {
          this.viewportHeight = h;
          if (this.virtual) this.renderWindow(false);
        }
      });
      this.resizeObserver.observe(this.listEl);
    }
  }

  disconnectedCallback() {
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  attributeChangedCallback() {
    this.locale = (this.getAttribute('locale') as InkMarkLocale) || 'zh-CN';
    this.render();
  }

  setLocale(locale: InkMarkLocale) {
    this.locale = locale;
    this.render();
  }

  setHeadings(headings: InkMarkHeading[]) {
    this.headings = headings;
    this.render();
  }

  setCollapsed(collapsed: boolean) {
    if (this.collapsed === collapsed) return;
    this.collapsed = collapsed;
    this.render();
  }

  setSide(side: InkMarkOutlineMode) {
    if (this.side === side) return;
    this.side = side;
    this.render();
  }

  setActive(pos: number) {
    if (this.activePos === pos) return;
    this.activePos = pos;
    this.updateActive();
  }

  private updateChrome() {
    const outline = this.root.querySelector('.outline')!;
    outline.classList.toggle('is-collapsed', this.collapsed);
    outline.setAttribute('data-side', this.side);
  }

  private createItem(heading: InkMarkHeading): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `outline-item level-${heading.level}`;
    button.setAttribute('part', 'outline-item');
    button.dataset.pos = String(heading.pos);
    button.style.paddingLeft = `${10 + (heading.level - this.minLevel) * 14}px`;
    button.textContent = heading.text || '(无标题)';
    button.title = heading.text;
    return button;
  }

  private render() {
    this.updateChrome();
    const title = this.root.querySelector('.outline-title')!;
    const count = this.root.querySelector('.outline-count')!;
    const list = this.listEl;
    const empty = this.root.querySelector<HTMLElement>('.outline-empty')!;
    title.textContent = t('大纲', 'Outline', this.locale);
    list.setAttribute('aria-label', t('大纲', 'Outline', this.locale));
    count.textContent = this.headings.length ? String(this.headings.length) : '';
    this.itemsByPos.clear();
    this.activeEl = null;
    this.renderStart = 0;
    this.renderEnd = 0;
    if (!this.headings.length) {
      this.virtual = false;
      list.classList.remove('is-virtual');
      list.replaceChildren();
      empty.textContent = t('暂无标题', 'No headings yet', this.locale);
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    let minLevel = 6;
    for (const h of this.headings) if (h.level < minLevel) minLevel = h.level;
    this.minLevel = minLevel;
    this.virtual = this.headings.length > VIRTUALIZE_THRESHOLD;
    list.classList.toggle('is-virtual', this.virtual);
    if (!this.virtual) {
      const fragment = document.createDocumentFragment();
      for (const heading of this.headings) {
        const button = this.createItem(heading);
        this.itemsByPos.set(heading.pos, button);
        fragment.appendChild(button);
      }
      list.replaceChildren(fragment);
      this.renderStart = 0;
      this.renderEnd = this.headings.length;
      this.updateActive();
      return;
    }
    // 窗口化：先按当前 activePos 调整 scrollTop，再只渲染视口附近条目
    this.renderWindow(true);
    this.updateActive();
  }

  /** 虚拟列表：计算当前 scrollTop 对应的可见区间，仅重建该区间 DOM */
  private renderWindow(force: boolean) {
    if (!this.virtual) return;
    const list = this.listEl;
    const total = this.headings.length;
    const viewportH = this.viewportHeight;
    let start = Math.max(0, Math.floor(list.scrollTop / ROW_HEIGHT) - OVERSCAN);
    let end = Math.min(total, Math.ceil((list.scrollTop + viewportH) / ROW_HEIGHT) + OVERSCAN);
    if (start >= end) end = Math.min(total, start + 1);
    if (!force && start === this.renderStart && end === this.renderEnd) return;
    this.renderStart = start;
    this.renderEnd = end;
    const fragment = document.createDocumentFragment();
    if (start > 0) {
      const spacer = document.createElement('div');
      spacer.className = 'outline-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.style.height = `${start * ROW_HEIGHT}px`;
      fragment.appendChild(spacer);
    }
    this.itemsByPos.clear();
    for (let i = start; i < end; i++) {
      const heading = this.headings[i];
      const button = this.createItem(heading);
      this.itemsByPos.set(heading.pos, button);
      fragment.appendChild(button);
    }
    if (end < total) {
      const spacer = document.createElement('div');
      spacer.className = 'outline-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.style.height = `${(total - end) * ROW_HEIGHT}px`;
      fragment.appendChild(spacer);
    }
    list.replaceChildren(fragment);
    this.applyActiveClass();
  }

  private headingIndexAt(pos: number): number {
    const headings = this.headings;
    let lo = 0;
    let hi = headings.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (headings[mid].pos <= pos) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return idx;
  }

  /** 仅切换当前项高亮（不会触发滚动/布局读取） */
  private applyActiveClass(): void {
    if (this.activeEl) {
      this.activeEl.classList.remove('active');
      this.activeEl = null;
    }
    const activeButton = this.itemsByPos.get(this.activePos) ?? null;
    if (!activeButton) return;
    activeButton.classList.add('active');
    this.activeEl = activeButton;
  }

  private updateActive() {
    if (!this.virtual) {
      // 小列表：只切换旧/新当前项的 class，避免标题较多时每次光标移动都遍历全部 DOM 节点
      this.applyActiveClass();
      if (this.activeEl) this.scrollActiveIntoView(this.activeEl);
      return;
    }
    const idx = this.headingIndexAt(this.activePos);
    if (idx < 0) {
      this.applyActiveClass();
      return;
    }
    // 当前章节不在已渲染窗口内时，按固定行高计算并调整 scrollTop，再重渲染窗口
    if (idx < this.renderStart || idx >= this.renderEnd) {
      const list = this.listEl;
      const viewportH = this.viewportHeight;
      const top = idx * ROW_HEIGHT;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (top + ROW_HEIGHT > list.scrollTop + viewportH) list.scrollTop = Math.max(0, top + ROW_HEIGHT - viewportH);
      this.renderWindow(true);
      return;
    }
    this.applyActiveClass();
  }

  /** 小列表：光标所在章节切换时，让大纲列表中的当前项自动保持在可视区域内 */
  private scrollActiveIntoView(button: HTMLElement) {
    const list = this.listEl;
    if (!list) return;
    const listRect = list.getBoundingClientRect();
    const itemRect = button.getBoundingClientRect();
    if (listRect.height <= 0 || itemRect.height <= 0) return;
    if (itemRect.top < listRect.top) {
      list.scrollTop -= listRect.top - itemRect.top + 6;
    } else if (itemRect.bottom > listRect.bottom) {
      list.scrollTop += itemRect.bottom - listRect.bottom + 6;
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-outline')) {
  customElements.define('ink-outline', InkOutlineElement);
}
