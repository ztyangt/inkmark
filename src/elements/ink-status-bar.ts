/**
 * <ink-status-bar> 底部页脚（状态栏）：字数、行列、模式、专注徽标，以及插件自定义页脚项。
 * - 支持通过 footer / footerItems 配置显示或隐藏、选择展示哪些内置内容
 * - 支持通过 registerFooterItem 自定义插件项（按 align / order 排布）
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import type {
  InkMarkFooterItem,
  InkMarkFooterItemKey,
  InkMarkFooterRenderContext,
  InkMarkLocale,
  InkMarkMode,
} from '../types';
import { DEFAULT_FOOTER_ITEMS, t } from '../config/defaults';
import statusCss from '../styles/components/status.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';
import { reportError } from '../utils/errors';

export interface StatusStats {
  words: number;
  chars: number;
  line: number;
  col: number;
  mode: InkMarkMode;
  focusMode: boolean;
}

export class InkStatusBarElement extends HTMLElementBase {
  private root: ShadowRoot;
  private locale: InkMarkLocale = 'zh-CN';
  private items: InkMarkFooterItemKey[] = [...DEFAULT_FOOTER_ITEMS];
  private customItems: InkMarkFooterItem[] = [];
  private customContext: InkMarkFooterRenderContext | null = null;
  private customSignature = '';
  onToggleMode?: (mode: 'focus') => void;
  private stats: StatusStats = {
    words: 0,
    chars: 0,
    line: 1,
    col: 1,
    mode: 'live',
    focusMode: false,
  };

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(statusCss));
    this.root.innerHTML = `
      <div class="statusbar" part="statusbar-root">
        <span class="status-left" part="statusbar-left">
          <span class="status-dot" part="statusbar-dot"></span>
          <span class="status-text" part="statusbar-text"></span>
          <button type="button" class="status-badge status-focus" part="statusbar-badge" data-mode="focus" hidden></button>
        </span>
        <span class="status-right" part="statusbar-right">
          <span class="status-item status-position" part="statusbar-item"></span>
          <span class="status-item status-mode" part="statusbar-item"></span>
        </span>
      </div>`;
    // 事件委托：支持页脚重渲染后徽标仍可点击
    this.root.addEventListener('mousedown', (event) => {
      const btn = (event.target as HTMLElement).closest?.('button[data-mode]');
      if (btn) event.preventDefault();
    });
    this.root.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest?.<HTMLButtonElement>('button[data-mode]');
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      if (btn.dataset.mode === 'focus') this.onToggleMode?.('focus');
    });
    this.render();
  }

  setLocale(locale: InkMarkLocale) {
    this.locale = locale;
    this.render();
  }

  setStats(partial: Partial<StatusStats>) {
    this.stats = { ...this.stats, ...partial };
    this.render();
  }

  /** 配置页脚展示哪些内置内容项（按数组顺序排列） */
  setItems(items: InkMarkFooterItemKey[]) {
    this.items = [...items];
    this.render();
  }

  /** 配置页脚自定义项与渲染上下文 */
  setCustomItems(items: InkMarkFooterItem[], context: InkMarkFooterRenderContext) {
    const signature = `${context.locale}|${items
      .map((item) => `${item.id}:${item.align || 'left'}:${item.order ?? ''}`)
      .join(',')}`;
    const sameContext = this.customContext?.editor === context.editor && this.customContext?.locale === context.locale;
    if (sameContext && signature === this.customSignature) return;
    this.customItems = [...items];
    this.customContext = context;
    this.customSignature = signature;
    this.renderCustomItems();
  }

  /** 注入仅作用于页脚 Shadow DOM 的样式（供插件页脚自定义内容使用） */
  addExtraCss(css: string): () => void {
    const style = document.createElement('style');
    style.dataset.ink = 'footer-plugin-style';
    style.textContent = css;
    this.root.appendChild(style);
    return () => style.remove();
  }

  private q<T extends Element = HTMLElement>(sel: string): T {
    return this.root.querySelector(sel) as unknown as T;
  }

  private setOrder(el: HTMLElement, key: InkMarkFooterItemKey) {
    const index = this.items.indexOf(key);
    el.style.order = index >= 0 ? String(index) : '';
  }

  private render() {
    const enabled = new Set(this.items);
    const modeLabel: Record<InkMarkMode, string> = {
      live: t('实时预览', 'Live Preview', this.locale),
      source: t('源码模式', 'Source', this.locale),
      reading: t('阅读模式', 'Reading', this.locale),
    };
    const dot = this.q('.status-dot');
    const text = this.q('.status-text');
    const statsEnabled = enabled.has('stats');
    dot.hidden = !statsEnabled;
    text.hidden = !statsEnabled;
    this.setOrder(dot, 'stats');
    this.setOrder(text, 'stats');
    text.textContent = t(
      `${this.stats.words} 词 · ${this.stats.chars} 字符`,
      `${this.stats.words} words · ${this.stats.chars} chars`,
      this.locale,
    );

    const position = this.q('.status-position');
    position.hidden = !enabled.has('position');
    position.textContent = t(
      `行 ${this.stats.line} · 列 ${this.stats.col}`,
      `Ln ${this.stats.line} · Col ${this.stats.col}`,
      this.locale,
    );
    this.setOrder(position, 'position');

    const mode = this.q('.status-mode');
    mode.hidden = !enabled.has('mode');
    mode.textContent = modeLabel[this.stats.mode];
    this.setOrder(mode, 'mode');

    const focusBtn = this.q<HTMLButtonElement>('.status-focus');
    const focusEnabled = enabled.has('focus');
    focusBtn.hidden = !focusEnabled || !this.stats.focusMode;
    focusBtn.textContent = t('专注', 'Focus', this.locale);
    focusBtn.classList.toggle('active', this.stats.focusMode);
    focusBtn.title = t('专注模式已开启，点击关闭 (F8)', 'Focus mode · click to turn off (F8)', this.locale);
    this.setOrder(focusBtn, 'focus');
  }

  private renderCustomItems() {
    // 移除旧的插件项
    this.root.querySelectorAll('.status-custom-item').forEach((el) => el.remove());
    if (!this.customContext || !this.customItems.length) return;
    const left = this.q('.status-left');
    const right = this.q('.status-right');
    this.customItems.forEach((item, index) => {
      let content: string | HTMLElement | null | undefined;
      try {
        content = item.render(this.customContext!);
      } catch (error) {
        reportError(`footer item "${item.id}"`, error);
        return;
      }
      if (content == null || content === '') return;
      const wrapper = document.createElement('span');
      wrapper.className = 'status-custom-item';
      wrapper.setAttribute('part', 'statusbar-custom');
      wrapper.dataset.footerItem = item.id;
      wrapper.style.order = String(item.order ?? 1000 + index);
      if (typeof content === 'string') wrapper.textContent = content;
      else wrapper.appendChild(content);
      (item.align === 'right' ? right : left).appendChild(wrapper);
    });
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-status-bar')) {
  customElements.define('ink-status-bar', InkStatusBarElement);
}
