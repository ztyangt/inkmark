/**
 * <ink-mark-reader> 纯展示阅读器 Web Component：
 * - 传入编辑好的 Markdown 内容即可在页面 / 预览界面纯展示（不加载 CodeMirror 编辑器）；
 * - 复用阅读模式渲染器（代码高亮 / 数学公式 / Mermaid / 标注 / 表格 / 文件卡片 / 脚注等）；
 * - 可选实时联动大纲：默认内置大纲完全由 CSS 变量与 ::part() 驱动，也可通过 outline.render 或
 *   light DOM `slot="outline"` 完全自定义结构与样式；
 * - 作为 `inkmark-editor/reader` 独立入口按需加载，与主编辑器入口分离以利于 tree shaking / 分包。
 */
import { applyShadowStyles, createStyleSheet, getSharedStyleSheet } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import { createMarkdownRenderer, type MarkdownRenderer, type RenderMarkdownOptions } from '../renderer/markdown';
import { renderReadingDocument } from '../renderer/reading-document';
import { handleReadingClick } from '../renderer/reading-interactions';
import { closeImageLightbox } from '../renderer/image-lightbox';
import { extractHeadings } from '../utils/markdown-text';
import { triggerFileDownload } from '../utils/file';
import type { InkMarkCustomBlockDefinition, InkMarkHeading, InkMarkLocale } from '../types';
import { CUSTOM_BLOCK_NAME_RE } from '../utils/custom-block';
import type {
  InkMarkReaderOptions,
  InkMarkReaderOutlineOptions,
  InkMarkReaderOutlineRenderContext,
  InkMarkReaderScrollOptions,
} from './types';
import themesCss from '../styles/themes.css?inline';
import readingCss from '../styles/reading.css?inline';
import readerCss from '../styles/reader.css?inline';

export const INK_MARK_READER_TAG = 'ink-mark-reader';

interface ResolvedOutlineOptions {
  enabled: boolean;
  mode: 'left' | 'right';
  title: string;
  showCount: boolean;
  minLevel: number;
  maxLevel: number;
  sticky: boolean;
  scrollBehavior: ScrollBehavior;
  className: string;
  itemClassName: string;
  activeItemClassName: string;
  render?: InkMarkReaderOutlineOptions['render'];
  onSelect?: InkMarkReaderOutlineOptions['onSelect'];
}

interface HeadingEntry {
  heading: InkMarkHeading;
  index: number;
  el: HTMLElement;
}

interface PendingScroll {
  target: number | string | InkMarkHeading;
  options?: InkMarkReaderScrollOptions;
}

// 主题变量默认值声明在 :host(.ink-theme-default) 上：既保留默认主题变量，又允许在宿主内联样式/全局 class 上覆盖（内联优先级更高）
const READER_THEMES_CSS = themesCss.replace(/\.ink-theme-default\s*\{/, ':host(.ink-theme-default) {');
const BASE_CSS = `${READER_THEMES_CSS}\n${readingCss}\n${readerCss}`;
const OBSERVED_ATTRIBUTES = [
  'content',
  'theme',
  'locale',
  'outline',
  'outline-mode',
  'outline-title',
  'justify',
  'highlight-code',
  'custom-css',
] as const;

function parseBoolAttr(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  if (value === '' || value === 'true' || value === '1' || value === 'on' || value === 'yes') return true;
  if (value === 'false' || value === '0' || value === 'off' || value === 'no') return false;
  return undefined;
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/["\\]/g, '\\$&');
}

/** 校验并规范化自定义块定义列表（与编辑器侧同样的最小校验 + 名称去重，首个生效） */
function normalizeReaderCustomBlocks(defs: unknown): InkMarkCustomBlockDefinition[] {
  if (!Array.isArray(defs)) return [];
  const out: InkMarkCustomBlockDefinition[] = [];
  const seen = new Set<string>();
  for (const raw of defs as unknown[]) {
    const def = raw as Partial<InkMarkCustomBlockDefinition> | null;
    if (
      !def ||
      typeof def !== 'object' ||
      typeof def.name !== 'string' ||
      !CUSTOM_BLOCK_NAME_RE.test(def.name) ||
      typeof def.match !== 'function' ||
      (typeof def.render !== 'function' && typeof def.renderReading !== 'function') ||
      (def.endLine != null && typeof def.endLine !== 'function')
    ) {
      console.warn('[ink-mark] reader 自定义块定义无效，已忽略');
      continue;
    }
    if (seen.has(def.name)) {
      console.warn(`[ink-mark] reader 自定义块 "${def.name}" 已存在，忽略重复定义`);
      continue;
    }
    seen.add(def.name);
    out.push(def as InkMarkCustomBlockDefinition);
  }
  return out;
}

function sameCustomBlockList(a: readonly InkMarkCustomBlockDefinition[], b: readonly InkMarkCustomBlockDefinition[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

export class InkMarkReaderElement extends HTMLElementBase {
  static get observedAttributes(): readonly string[] {
    return OBSERVED_ATTRIBUTES;
  }

  private root: ShadowRoot;
  private shellEl!: HTMLElement;
  private outlineEl!: HTMLElement;
  private outlineBuiltinEl!: HTMLElement;
  private outlineTitleEl!: HTMLElement;
  private outlineCountEl!: HTMLElement;
  private outlineListEl!: HTMLElement;
  private outlineEmptyEl!: HTMLElement;
  private contentEl!: HTMLElement;

  private baseStyleSheet: CSSStyleSheet | null = null;
  private customStyleSheet: CSSStyleSheet | null = null;
  private extraStyles: Array<{ css: string; sheet: CSSStyleSheet | null }> = [];
  private renderer: MarkdownRenderer | null = null;

  private contentValue = '';
  private themeValue = 'ink-theme-default';
  private localeValue: InkMarkLocale = 'zh-CN';
  private highlightCode = true;
  private justifyValue = false;
  private mermaidTheme = 'default';
  private customCssValue = '';
  private customBlocksValue: InkMarkCustomBlockDefinition[] = [];
  private scrollOffset = 24;
  private activeOffset = 80;
  private rawOutline: boolean | 'left' | 'right' | InkMarkReaderOutlineOptions = false;
  private outlineSettings: ResolvedOutlineOptions;
  private callbacks: Pick<
    InkMarkReaderOptions,
    | 'resolveEmbed'
    | 'resolveLink'
    | 'resolveFile'
    | 'onOutlineChange'
    | 'onHeadingClick'
    | 'onLinkClick'
    | 'onFileDownload'
    | 'onFileClick'
    | 'onRender'
  > = {};

  private headings: InkMarkHeading[] = [];
  private headingEls = new Map<string, HTMLElement>();
  private headingEntries: HeadingEntry[] = [];
  private outlineButtons = new Map<number, HTMLButtonElement>();
  private activeIndex = -1;
  private customOutlineEl: HTMLElement | null = null;
  private pendingScroll: PendingScroll | null = null;

  private connected = false;
  private destroyed = false;
  private needsRender = true;
  private rendering = false;
  private renderDirty = false;
  private renderPromise: Promise<void> | null = null;

  private scrollRaf = 0;
  private resizeObserver: ResizeObserver | null = null;
  private boundTargets: Array<{ target: EventTarget; type: string; listener: EventListener }> = [];
  private appliedTheme = '';

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.outlineSettings = this.resolveOutline(this.rawOutline);
    this.setupStyles();
    this.root.innerHTML = `
      <div class="ink-reader-shell" part="shell">
        <aside class="ink-reader-outline" part="outline">
          <slot name="outline">
            <div class="ink-reader-outline-builtin" part="outline-builtin">
              <div class="ink-reader-outline-head" part="outline-head">
                <span class="ink-reader-outline-title" part="outline-title"></span>
                <span class="ink-reader-outline-count" part="outline-count"></span>
              </div>
              <nav class="ink-reader-outline-list" part="outline-list"></nav>
              <div class="ink-reader-outline-empty" part="outline-empty" hidden></div>
            </div>
          </slot>
        </aside>
        <div class="ink-reading-host ink-reader-content" part="content" tabindex="-1"></div>
      </div>`;
    this.shellEl = this.root.querySelector('.ink-reader-shell')!;
    this.outlineEl = this.root.querySelector('.ink-reader-outline')!;
    this.outlineBuiltinEl = this.root.querySelector('.ink-reader-outline-builtin')!;
    this.outlineTitleEl = this.root.querySelector('.ink-reader-outline-title')!;
    this.outlineCountEl = this.root.querySelector('.ink-reader-outline-count')!;
    this.outlineListEl = this.root.querySelector('.ink-reader-outline-list')!;
    this.outlineEmptyEl = this.root.querySelector('.ink-reader-outline-empty')!;
    this.contentEl = this.root.querySelector('.ink-reader-content')!;

    this.outlineListEl.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.ink-reader-outline-item');
      if (!target) return;
      const index = Number(target.dataset.index);
      if (!Number.isFinite(index)) return;
      event.preventDefault();
      this.selectHeading(index, event);
    });
    this.contentEl.addEventListener('click', (event) => this.onContentClick(event));
    // 注意：自定义元素 constructor 内不能给宿主元素添加属性/class（会触发 NotSupportedError 导致升级失败），
    // 主题 class 等宿主状态延后到 connectedCallback / configure 中应用。
    this.applyOutlineOptions();
  }

  /* ------------------------------ 生命周期 ------------------------------ */

  connectedCallback(): void {
    this.connected = true;
    this.applyTheme();
    this.bindViewportListeners();
    if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(() => this.scheduleActiveUpdate());
      this.resizeObserver.observe(this.contentEl);
    }
    if (this.needsRender || !this.contentEl.childNodes.length) {
      this.needsRender = false;
      void this.renderContent();
    } else {
      this.scheduleActiveUpdate();
    }
  }

  disconnectedCallback(): void {
    this.connected = false;
    this.unbindViewportListeners();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.scrollRaf) cancelAnimationFrame(this.scrollRaf);
    this.scrollRaf = 0;
  }

  attributeChangedCallback(name: string, _oldValue: string | null, value: string | null): void {
    if (!this.shellEl) return;
    switch (name) {
      case 'content':
        this.configure({ content: value ?? '' });
        break;
      case 'theme':
        this.configure({ theme: value || 'ink-theme-default' });
        break;
      case 'locale':
        if (value === 'en-US' || value === 'zh-CN') this.configure({ locale: value });
        break;
      case 'outline': {
        if (value === 'false' || value === 'none' || value === 'off') this.configure({ outline: false });
        else if (value === 'right') this.configure({ outline: 'right' });
        else if (value === 'left') this.configure({ outline: 'left' });
        else if (value === 'true' || value === '') this.configure({ outline: true });
        break;
      }
      case 'outline-mode':
        if (value === 'left' || value === 'right') {
          const prev = typeof this.rawOutline === 'object' && this.rawOutline ? this.rawOutline : {};
          this.configure({ outline: { ...prev, enabled: true, mode: value } });
        }
        break;
      case 'outline-title': {
        const prev = typeof this.rawOutline === 'object' && this.rawOutline ? this.rawOutline : {};
        this.configure({ outline: { ...prev, enabled: true, title: value ?? '' } });
        break;
      }
      case 'justify':
        this.configure({ justify: parseBoolAttr(value) ?? false });
        break;
      case 'highlight-code':
        this.configure({ highlightCode: parseBoolAttr(value) ?? true });
        break;
      case 'custom-css':
        this.configure({ customCss: value ?? '' });
        break;
    }
  }

  /* ------------------------------ 公共 API ------------------------------ */

  get content(): string {
    return this.contentValue;
  }

  set content(value: string) {
    void this.setContent(value ?? '');
  }

  get theme(): string {
    return this.themeValue;
  }

  set theme(value: string) {
    this.configure({ theme: value || 'ink-theme-default' });
  }

  get locale(): InkMarkLocale {
    return this.localeValue;
  }

  set locale(value: InkMarkLocale) {
    this.configure({ locale: value });
  }

  /** 更新配置（局部合并；大纲对象为整体替换） */
  configure(partial: InkMarkReaderOptions): void {
    if (this.destroyed) return;
    let renderChanged = false;
    let themeChanged = false;
    let stylesChanged = false;
    let outlineChanged = false;
    let outlineLanguageChanged = false;

    if (partial.content !== undefined) {
      const next = String(partial.content ?? '');
      if (next !== this.contentValue) {
        this.contentValue = next;
        this.pendingScroll = null;
        renderChanged = true;
      }
    }
    if (partial.theme !== undefined) {
      const next = (partial.theme || 'ink-theme-default').trim();
      if (next !== this.themeValue) {
        this.themeValue = next;
        themeChanged = true;
      }
    }
    if (partial.locale !== undefined && partial.locale !== this.localeValue) {
      this.localeValue = partial.locale;
      renderChanged = true;
      outlineLanguageChanged = true;
    }
    if (partial.highlightCode !== undefined && partial.highlightCode !== this.highlightCode) {
      this.highlightCode = partial.highlightCode;
      renderChanged = true;
    }
    if (partial.justify !== undefined && partial.justify !== this.justifyValue) {
      this.justifyValue = partial.justify;
      this.contentEl.classList.toggle('ink-reading-justify', this.justifyValue);
    }
    if (partial.mermaidTheme !== undefined && partial.mermaidTheme !== this.mermaidTheme) {
      this.mermaidTheme = partial.mermaidTheme;
      renderChanged = true;
    }
    if (partial.customCss !== undefined && partial.customCss !== this.customCssValue) {
      this.customCssValue = partial.customCss || '';
      stylesChanged = true;
    }
    if (partial.customBlocks !== undefined) {
      const next = normalizeReaderCustomBlocks(partial.customBlocks);
      if (!sameCustomBlockList(next, this.customBlocksValue)) {
        this.customBlocksValue = next;
        // 自定义块变化会改变 markdown-it 规则与 DOMPurify 放行列表，需重建实例级渲染器
        this.renderer = null;
        renderChanged = true;
      }
    }
    if (partial.resolveEmbed !== undefined) {
      this.callbacks.resolveEmbed = partial.resolveEmbed;
      renderChanged = true;
    }
    if (partial.resolveLink !== undefined) {
      this.callbacks.resolveLink = partial.resolveLink;
      renderChanged = true;
    }
    if (partial.resolveFile !== undefined) {
      this.callbacks.resolveFile = partial.resolveFile;
      renderChanged = true;
    }
    if (partial.scrollOffset !== undefined && Number.isFinite(partial.scrollOffset)) {
      this.scrollOffset = Math.max(0, Number(partial.scrollOffset));
    }
    if (partial.activeOffset !== undefined && Number.isFinite(partial.activeOffset)) {
      this.activeOffset = Math.max(0, Number(partial.activeOffset));
    }
    if (partial.onOutlineChange !== undefined) this.callbacks.onOutlineChange = partial.onOutlineChange;
    if (partial.onHeadingClick !== undefined) this.callbacks.onHeadingClick = partial.onHeadingClick;
    if (partial.onLinkClick !== undefined) this.callbacks.onLinkClick = partial.onLinkClick;
    if (partial.onFileDownload !== undefined) this.callbacks.onFileDownload = partial.onFileDownload;
    if (partial.onFileClick !== undefined) this.callbacks.onFileClick = partial.onFileClick;
    if (partial.onRender !== undefined) this.callbacks.onRender = partial.onRender;
    if (partial.outline !== undefined) {
      this.rawOutline = partial.outline ?? false;
      this.outlineSettings = this.resolveOutline(this.rawOutline);
      outlineChanged = true;
    } else if (outlineLanguageChanged) {
      this.outlineSettings = this.resolveOutline(this.rawOutline);
    }

    if (themeChanged) this.applyTheme();
    if (stylesChanged) this.applyStyleSheets();
    if (outlineChanged || outlineLanguageChanged) this.applyOutlineOptions();
    if (renderChanged) {
      if (this.connected) {
        void this.renderContent();
      } else {
        this.needsRender = true;
        this.buildOutline();
      }
    } else if (outlineChanged && this.headings.length) {
      this.buildOutline();
      this.scheduleActiveUpdate();
    }
  }

  /** 设置 Markdown 内容并重新渲染，返回渲染完成 Promise */
  async setContent(content: string): Promise<void> {
    this.configure({ content });
    return this.whenRendered();
  }

  getContent(): string {
    return this.contentValue;
  }

  /** 重新渲染当前内容 */
  refresh(): Promise<void> {
    this.needsRender = true;
    return this.whenRendered();
  }

  /** 等待当前渲染（如未连接则在挂载后渲染时返回） */
  async whenRendered(): Promise<void> {
    if (!this.connected) return;
    if (this.rendering && this.renderPromise) return this.renderPromise;
    if (this.needsRender || !this.contentEl.childNodes.length) {
      this.needsRender = false;
      return this.renderContent();
    }
    return Promise.resolve();
  }

  /** 获取全文标题列表（按文档顺序） */
  getHeadings(): InkMarkHeading[] {
    return this.headings.map((h) => ({ ...h }));
  }

  /** 获取当前激活标题 */
  getActiveHeading(): InkMarkHeading | null {
    if (this.activeIndex < 0 || this.activeIndex >= this.headings.length) return null;
    return { ...this.headings[this.activeIndex] };
  }

  /** 获取当前激活标题索引 */
  getActiveHeadingIndex(): number {
    return this.activeIndex;
  }

  /** 获取当前生效的大纲配置（只读副本） */
  getOutline(): ResolvedOutlineOptions {
    return { ...this.outlineSettings };
  }

  /** 注入额外自定义 CSS（追加在基础样式与 customCss 之后），返回取消函数 */
  addStyle(css: string): () => void {
    if (!css.trim()) return () => {};
    const entry = {
      css,
      sheet: this.baseStyleSheet ? createStyleSheet(css) : null,
    };
    this.extraStyles.push(entry);
    this.applyStyleSheets();
    return () => {
      const index = this.extraStyles.indexOf(entry);
      if (index >= 0) this.extraStyles.splice(index, 1);
      this.applyStyleSheets();
    };
  }

  /** 选择并滚动到指定标题（不触发 heading-click/onSelect） */
  scrollToHeading(target: number | string | InkMarkHeading, options?: InkMarkReaderScrollOptions): boolean {
    let heading: InkMarkHeading | null = null;
    let index = -1;
    let el: HTMLElement | null = null;

    if (typeof target === 'number') {
      if (!Number.isInteger(target) || target < 0 || target >= this.headings.length) return false;
      heading = this.headings[target];
      index = target;
    } else if (typeof target === 'string') {
      index = this.headings.findIndex((h) => h.id === target);
      if (index < 0) index = this.headings.findIndex((h) => h.text === target);
      heading = index >= 0 ? this.headings[index] : null;
      el =
        this.headingEls.get(target) ||
        this.contentEl.querySelector<HTMLElement>(`[id="${cssEscape(target)}"]`);
    } else if (target) {
      index = this.headings.findIndex((h) => h.id === target.id || (target.pos >= 0 && h.pos === target.pos));
      heading = index >= 0 ? this.headings[index] : target;
      el = this.headingEls.get(target.id) || null;
    }

    if (heading && !el) {
      el =
        this.headingEls.get(heading.id) ||
        this.contentEl.querySelector<HTMLElement>(`[id="${cssEscape(heading.id)}"]`);
    }
    if (!el) {
      this.pendingScroll = { target, options };
      return false;
    }
    this.scrollToElement(el, options);
    if (index >= 0) this.setActiveIndex(index);
    return true;
  }

  /** 选择标题：触发大纲/点击回调并滚动跳转 */
  selectHeading(target: number | string | InkMarkHeading, event: Event | null = null): boolean {
    let heading: InkMarkHeading | null = null;
    let index = -1;
    if (typeof target === 'number') {
      if (Number.isInteger(target) && target >= 0 && target < this.headings.length) {
        heading = this.headings[target];
        index = target;
      }
    } else if (typeof target === 'string') {
      index = this.headings.findIndex((h) => h.id === target);
      if (index < 0) index = this.headings.findIndex((h) => h.text === target);
      heading = index >= 0 ? this.headings[index] : null;
    } else if (target) {
      index = this.headings.findIndex((h) => h.id === target.id || (target.pos >= 0 && h.pos === target.pos));
      heading = index >= 0 ? this.headings[index] : target;
    }
    if (!heading) {
      if (typeof target === 'string') return this.scrollToHeading(target);
      return false;
    }
    const detail = { heading: { ...heading }, index, event };
    this.outlineSettings.onSelect?.(heading, index, this);
    this.callbacks.onHeadingClick?.(heading, index, event, this);
    this.emit('heading-click', detail);
    return this.scrollToHeading(heading);
  }

  /** 销毁事件监听、中止进行中的渲染并释放自定义样式 */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.renderDirty = true;
    closeImageLightbox();
    this.unbindViewportListeners();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.scrollRaf) cancelAnimationFrame(this.scrollRaf);
    this.scrollRaf = 0;
    this.customOutlineEl?.remove();
    this.customOutlineEl = null;
  }

  /* ------------------------------ 样式与主题 ------------------------------ */

  private setupStyles(): void {
    this.baseStyleSheet = getSharedStyleSheet(BASE_CSS);
    this.customStyleSheet = this.baseStyleSheet ? createStyleSheet('') : null;
    if (this.baseStyleSheet) {
      this.root.adoptedStyleSheets = [this.baseStyleSheet];
    } else {
      applyShadowStyles(this.root, BASE_CSS);
    }
  }

  private applyStyleSheets(): void {
    if (this.baseStyleSheet) {
      const sheets: CSSStyleSheet[] = [this.baseStyleSheet];
      if (this.customStyleSheet) {
        this.customStyleSheet.replaceSync(this.customCssValue || '');
        if (this.customCssValue) sheets.push(this.customStyleSheet);
      }
      for (const entry of this.extraStyles) {
        if (entry.sheet) {
          entry.sheet.replaceSync(entry.css);
          sheets.push(entry.sheet);
        }
      }
      this.root.adoptedStyleSheets = sheets;
      return;
    }
    // 回退路径：无构造样式表时用 <style> 重建
    this.root.querySelectorAll('style[data-ink-reader]').forEach((el) => el.remove());
    const appendStyle = (css: string) => {
      const style = document.createElement('style');
      style.dataset.inkReader = '';
      style.textContent = css;
      this.root.appendChild(style);
    };
    if (this.customCssValue) appendStyle(this.customCssValue);
    for (const entry of this.extraStyles) appendStyle(entry.css);
  }

  private applyTheme(): void {
    if (this.appliedTheme) {
      this.classList.remove(this.appliedTheme);
      this.shellEl.classList.remove(this.appliedTheme);
    }
    if (this.themeValue) {
      this.classList.add(this.themeValue);
      this.shellEl.classList.add(this.themeValue);
    }
    this.appliedTheme = this.themeValue;
  }

  /* ------------------------------ 大纲 ------------------------------ */

  private resolveOutline(input: boolean | 'left' | 'right' | InkMarkReaderOutlineOptions): ResolvedOutlineOptions {
    const defaults: ResolvedOutlineOptions = {
      enabled: false,
      mode: 'left',
      title: this.localeValue === 'en-US' ? 'Contents' : '大纲',
      showCount: true,
      minLevel: 1,
      maxLevel: 6,
      sticky: true,
      scrollBehavior: 'smooth',
      className: '',
      itemClassName: '',
      activeItemClassName: '',
    };
    if (input === true) return { ...defaults, enabled: true };
    if (input === 'left' || input === 'right') return { ...defaults, enabled: true, mode: input };
    if (input && typeof input === 'object') {
      return {
        ...defaults,
        enabled: input.enabled !== false,
        mode: input.mode === 'right' ? 'right' : 'left',
        title: input.title ?? defaults.title,
        showCount: input.showCount !== false,
        minLevel: Math.min(6, Math.max(1, input.minLevel ?? 1)),
        maxLevel: Math.min(6, Math.max(1, input.maxLevel ?? 6)),
        sticky: input.sticky !== false,
        scrollBehavior: input.scrollBehavior ?? 'smooth',
        className: input.className || '',
        itemClassName: input.itemClassName || '',
        activeItemClassName: input.activeItemClassName || '',
        render: input.render,
        onSelect: input.onSelect,
      };
    }
    return defaults;
  }

  private hasManualSlottedOutline(): boolean {
    for (const child of Array.from(this.children)) {
      if (child === this.customOutlineEl) continue;
      if (child.getAttribute('slot') === 'outline') return true;
    }
    return false;
  }

  private applyOutlineOptions(): void {
    const o = this.outlineSettings;
    const manual = this.hasManualSlottedOutline();
    this.shellEl.dataset.outlineMode = o.mode;
    this.shellEl.dataset.outlineSticky = o.sticky ? 'true' : 'false';
    this.shellEl.classList.toggle('ink-reader-no-outline', !o.enabled);
    this.outlineEl.hidden = !o.enabled;
    if (o.enabled && o.render) {
      if (!this.customOutlineEl) {
        this.customOutlineEl = document.createElement('div');
        this.customOutlineEl.className = 'ink-reader-outline-custom';
        this.customOutlineEl.setAttribute('slot', 'outline');
        this.appendChild(this.customOutlineEl);
      }
    } else if (this.customOutlineEl) {
      this.customOutlineEl.remove();
      this.customOutlineEl = null;
    }
    if (manual || (o.enabled && o.render)) {
      if (o.render) this.renderCustomOutline();
      return;
    }
    this.buildOutline();
  }

  private buildOutline(): void {
    const o = this.outlineSettings;
    const manual = this.hasManualSlottedOutline();
    this.outlineButtons.clear();
    if (manual || o.render) return;

    this.outlineBuiltinEl.className = 'ink-reader-outline-builtin' + (o.className ? ` ${o.className}` : '');
    this.outlineTitleEl.textContent = o.title;
    this.outlineListEl.setAttribute('aria-label', o.title);
    const visible: Array<{ heading: InkMarkHeading; index: number }> = [];
    this.headings.forEach((heading, index) => {
      if (heading.level >= o.minLevel && heading.level <= o.maxLevel) visible.push({ heading, index });
    });
    this.outlineCountEl.textContent = o.showCount && visible.length ? String(visible.length) : '';
    this.outlineEmptyEl.hidden = visible.length > 0;
    this.outlineEmptyEl.textContent = visible.length ? '' : this.localeValue === 'en-US' ? 'No headings yet' : '暂无标题';

    const fragment = document.createDocumentFragment();
    for (const { heading, index } of visible) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ink-reader-outline-item' + (o.itemClassName ? ` ${o.itemClassName}` : '');
      button.setAttribute('part', 'outline-item');
      button.dataset.index = String(index);
      button.dataset.level = String(Math.min(6, Math.max(1, heading.level)));
      button.dataset.headingId = heading.id;
      const label = heading.text || (this.localeValue === 'en-US' ? '(untitled)' : '(无标题)');
      button.textContent = label;
      button.title = label;
      fragment.appendChild(button);
      this.outlineButtons.set(index, button);
    }
    this.outlineListEl.replaceChildren(fragment);
    if (this.activeIndex >= 0) this.applyActiveToButton(this.activeIndex, true);
  }

  private applyActiveToButton(index: number, active: boolean): void {
    const button = this.outlineButtons.get(index);
    if (!button) return;
    const o = this.outlineSettings;
    button.classList.toggle('is-active', active);
    if (o.activeItemClassName) button.classList.toggle(o.activeItemClassName, active);
    button.setAttribute('part', active ? 'outline-item outline-item-active' : 'outline-item');
    if (active) button.setAttribute('aria-current', 'location');
    else button.removeAttribute('aria-current');
  }

  private createOutlineContext(): InkMarkReaderOutlineRenderContext {
    return {
      headings: this.headings.map((h) => ({ ...h })),
      activeHeading: this.getActiveHeading(),
      activeIndex: this.activeIndex,
      content: this.contentValue,
      reader: this,
      select: (target) => this.selectHeading(target),
    };
  }

  private renderCustomOutline(): void {
    const o = this.outlineSettings;
    if (!o.render || !o.enabled) return;
    if (!this.customOutlineEl) {
      this.customOutlineEl = document.createElement('div');
      this.customOutlineEl.className = 'ink-reader-outline-custom';
      this.customOutlineEl.setAttribute('slot', 'outline');
      this.appendChild(this.customOutlineEl);
    }
    const result = o.render(this.createOutlineContext());
    if (result == null) {
      this.customOutlineEl.replaceChildren();
    } else if (typeof result === 'string') {
      this.customOutlineEl.innerHTML = result;
    } else if (result instanceof DocumentFragment) {
      this.customOutlineEl.replaceChildren(result);
    } else {
      this.customOutlineEl.replaceChildren(result);
    }
  }

  private setActiveIndex(index: number, emit = true): void {
    if (index === this.activeIndex) return;
    const prev = this.activeIndex;
    this.activeIndex = index;
    if (prev >= 0) this.applyActiveToButton(prev, false);
    if (index >= 0) this.applyActiveToButton(index, true);
    if (this.outlineSettings.render && !this.hasManualSlottedOutline()) this.renderCustomOutline();
    if (!emit) return;
    const heading = index >= 0 && index < this.headings.length ? this.headings[index] : null;
    this.callbacks.onOutlineChange?.(heading ? { ...heading } : null, index, this);
    this.emit('outline-change', {
      heading: heading ? { ...heading } : null,
      index,
      headings: this.getHeadings(),
    });
  }

  /* ------------------------------ 渲染 ------------------------------ */

  private buildRenderOptions(): RenderMarkdownOptions {
    const c = this.callbacks;
    return {
      highlightCode: this.highlightCode,
      locale: this.localeValue,
      frontmatter: true,
      resolveEmbed: c.resolveEmbed ? (target) => c.resolveEmbed!(target, this) : undefined,
      resolveLink: c.resolveLink ? (target) => c.resolveLink!(target, this) : undefined,
      resolveFile: c.resolveFile ? (target) => c.resolveFile!(target, this) : undefined,
      // 纯展示阅读器只读：不注入 editor / updateSource，context.editor 为 undefined、update() 忽略
      __readOnly: true,
      __refreshCustomBlocks: () => {
        void this.refresh();
      },
      __customBlocks: this.customBlocksValue,
    };
  }

  private renderContent(): Promise<void> {
    if (!this.connected) {
      this.needsRender = true;
      return Promise.resolve();
    }
    if (this.destroyed) return Promise.resolve();
    if (this.rendering) {
      this.renderDirty = true;
      return this.renderPromise ?? Promise.resolve();
    }
    this.rendering = true;
    this.renderDirty = false;
    if (!this.renderer) this.renderer = createMarkdownRenderer([], this.customBlocksValue);
    const promise = (async () => {
      try {
        do {
          this.renderDirty = false;
          const content = this.contentValue;
          this.contentEl.classList.toggle('ink-reading-justify', this.justifyValue);
          const status = await renderReadingDocument(this.contentEl, {
            source: content,
            renderer: this.renderer!,
            renderOptions: this.buildRenderOptions(),
            mermaidTheme: this.mermaidTheme,
            shouldAbort: () => this.destroyed || this.renderDirty,
          });
          if (status === 'aborted') continue;
          this.collectHeadings(content);
          this.buildOutline();
          this.updateActiveFromScroll(true);
          const detail = { headings: this.getHeadings(), content };
          this.callbacks.onRender?.(detail, this);
          this.emit('render', detail);
          if (this.pendingScroll) {
            const pending = this.pendingScroll;
            this.pendingScroll = null;
            this.scrollToHeading(pending.target, pending.options);
          }
        } while (this.renderDirty && !this.destroyed && this.connected);
      } finally {
        this.rendering = false;
        this.renderPromise = null;
      }
    })();
    this.renderPromise = promise;
    return promise;
  }

  private collectHeadings(content: string): void {
    const domEls = Array.from(
      this.contentEl.querySelectorAll<HTMLElement>('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]'),
    );
    const sourceHeadings = extractHeadings(content);
    if (domEls.length === sourceHeadings.length) {
      this.headings = domEls.map((el, index) => {
        const source = sourceHeadings[index];
        const level = Number(el.tagName.slice(1)) || source.level;
        return {
          level,
          text: (el.textContent || '').trim() || source.text,
          pos: source.pos,
          id: el.id || source.id,
        };
      });
    } else {
      this.headings = domEls.map((el, index) => ({
        level: Number(el.tagName.slice(1)) || 1,
        text: (el.textContent || '').trim(),
        pos: index,
        id: el.id || `heading-${index}`,
      }));
    }
    this.headingEls.clear();
    for (const el of domEls) this.headingEls.set(el.id, el);
    this.headingEntries = [];
    this.headings.forEach((heading, index) => {
      const el = this.headingEls.get(heading.id);
      if (el) this.headingEntries.push({ heading, index, el });
    });
    if (this.activeIndex >= this.headings.length) this.activeIndex = -1;
  }

  /* ------------------------------ 滚动联动 ------------------------------ */

  private bindViewportListeners(): void {
    if (this.boundTargets.length) return;
    const onScroll = () => this.scheduleActiveUpdate();
    this.boundTargets = [
      { target: window, type: 'scroll', listener: onScroll },
      { target: window, type: 'resize', listener: onScroll },
      { target: this.contentEl, type: 'scroll', listener: onScroll },
    ];
    for (const { target, type, listener } of this.boundTargets) {
      target.addEventListener(type, listener, { passive: true });
    }
  }

  private unbindViewportListeners(): void {
    for (const { target, type, listener } of this.boundTargets) {
      target.removeEventListener(type, listener);
    }
    this.boundTargets = [];
  }

  private scheduleActiveUpdate(): void {
    if (!this.connected || this.destroyed || this.scrollRaf) return;
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0;
      this.updateActiveFromScroll();
    });
  }

  private isContentScrollable(): boolean {
    const el = this.contentEl;
    if (el.clientHeight <= 0) return false;
    if (el.scrollHeight <= el.clientHeight + 2) return false;
    const overflowY = getComputedStyle(el).overflowY;
    return overflowY === 'auto' || overflowY === 'scroll';
  }

  private updateActiveFromScroll(force = false): void {
    if (!this.headingEntries.length) {
      if (force) this.setActiveIndex(-1);
      return;
    }
    const innerScrollable = this.isContentScrollable();
    const contentTop = this.contentEl.getBoundingClientRect().top;
    const refY = innerScrollable ? contentTop + this.activeOffset : this.activeOffset;
    let lo = 0;
    let hi = this.headingEntries.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const entry = this.headingEntries[mid];
      const top = entry.el.getBoundingClientRect().top;
      // 加 1px 容差，避免滚动定位后的亚像素误差导致相邻标题判定失败
      if (top <= refY + 1) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const index = found >= 0 ? this.headingEntries[found].index : this.headingEntries[0].index;
    if (force) {
      if (index === this.activeIndex) {
        this.applyActiveToButton(index, true);
        if (this.outlineSettings.render && !this.hasManualSlottedOutline()) this.renderCustomOutline();
      } else {
        this.setActiveIndex(index);
      }
      return;
    }
    this.setActiveIndex(index);
  }

  private resolveScrollBehavior(behavior?: ScrollBehavior): ScrollBehavior {
    const requested = behavior ?? this.outlineSettings.scrollBehavior;
    if (requested === 'smooth' && typeof window.matchMedia === 'function') {
      try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'auto';
      } catch {
        /* ignore */
      }
    }
    return requested;
  }

  private scrollToElement(el: HTMLElement, options?: InkMarkReaderScrollOptions): void {
    const behavior = this.resolveScrollBehavior(options?.behavior);
    const offset = options?.offset ?? this.scrollOffset;
    const rect = el.getBoundingClientRect();
    if (this.isContentScrollable()) {
      const hostRect = this.contentEl.getBoundingClientRect();
      const top = Math.max(0, this.contentEl.scrollTop + rect.top - hostRect.top - offset);
      this.contentEl.scrollTo({ top, behavior });
    } else if (typeof window !== 'undefined') {
      const top = Math.max(0, window.scrollY + rect.top - offset);
      window.scrollTo({ top, behavior });
    }
  }

  /* ------------------------------ 交互 ------------------------------ */

  private onContentClick(event: MouseEvent): void {
    handleReadingClick(event, {
      getHost: () => this.contentEl,
      getLocale: () => this.localeValue,
      handleFileDownload: (file, ev) => {
        const result = this.callbacks.onFileDownload?.(file, ev, this);
        if (result === false) return false;
        if (file.url) triggerFileDownload(file.url, file.name);
        return true;
      },
      handleFileClick: (file, ev) => {
        const result = this.callbacks.onFileClick?.(file, ev, this);
        if (result === false) return false;
        if (file.url) {
          if (/^https?:\/\//i.test(file.url) && typeof window !== 'undefined') {
            window.open(file.url, '_blank', 'noopener,noreferrer');
          } else {
            triggerFileDownload(file.url, file.name);
          }
        }
        return true;
      },
      handleLinkClick: (target, ev) => {
        this.callbacks.onLinkClick?.(target, ev, this);
      },
      scrollToElement: (el) => this.scrollToElement(el, { offset: this.scrollOffset }),
    });
  }

  private emit(type: string, detail: unknown): void {
    if (typeof CustomEvent === 'undefined') return;
    try {
      this.dispatchEvent(
        new CustomEvent(`ink:${type}`, {
          detail,
          bubbles: true,
          composed: true,
        }),
      );
    } catch {
      /* ignore */
    }
  }
}

export function registerReaderElement(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(INK_MARK_READER_TAG)) {
    customElements.define(INK_MARK_READER_TAG, InkMarkReaderElement);
  }
}
