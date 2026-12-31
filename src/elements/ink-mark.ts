/**
 * <ink-mark> 自定义元素（主入口 Web Component）
 * 原生自定义元素：可直接在 HTML 或 React / Vue / Svelte / Angular 等项目中通过标签使用。
 *
 * 常用 HTML 属性：
 *   value / theme / mode / readonly / placeholder / toolbar / outline / outline-rail / focus / typewriter
 *   ai-base-url / ai-api-key / ai-model / ai-temperature / locale / custom-css
 *   live-preview / chinese-typography / smart-punctuation / auto-pair / auto-pair-chinese
 * 复杂配置请使用 JS：element.configure({...}) 或直接操作 element.editor
 */
import { HTMLElementBase } from '../utils/ssr';
import type {
  InkMarkAiConfig,
  InkMarkCustomBlockDefinition,
  InkMarkCommand,
  InkMarkEditorApi,
  InkMarkEventMap,
  InkMarkFooterItem,
  InkMarkLineWidth,
  InkMarkLocale,
  InkMarkMode,
  InkMarkOptions,
  InkMarkOutlineMode,
  InkMarkPartialOptions,
  InkMarkPlugin,
  InkMarkRailSide,
  InkMarkSlashCommand, InkMarkStyleTarget } from '../types';
import { InkMarkEditor } from '../core/editor';
import { t } from '../config/defaults';

const OBSERVED_ATTRIBUTES = [
  'value',
  'theme',
  'mode',
  'readonly',
  'placeholder',
  'outline',
  'outline-mode',
  'outline-collapsed',
  'outline-rail',
  'outline-rail-side',
  'outline-rail-length',
  'footer',
  'footer-items',
  'focus',
  'typewriter',
  'typewriter-ratio',
  'toolbar',
  'title-block',
  'title',
  'abstract-block',
  'abstract',
  'abstract-collapsed',
  'locale',
  'custom-css',
  'live-preview',
  'chinese-typography',
  'smart-punctuation',
  'auto-pair',
  'auto-pair-chinese',
  'justify',
  'line-numbers',
  'line-wrapping',
  'line-width',
  'context-menu',
  'highlight-active-line',
  'spellcheck',
  'font-size',
  'ai-base-url',
  'ai-api-key',
  'ai-model',
  'ai-temperature',
  'ai-system-prompt',
  'ai-provider',
  'ai-timeout',
  'ai-retries',
  'ai-tools',
  'ai-open',
  'mermaid-theme',
];

function parseBoolAttr(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  if (value === '' || value === 'true' || value === '1' || value === 'on' || value === 'yes') return true;
  if (value === 'false' || value === '0' || value === 'off' || value === 'no') return false;
  return Boolean(value);
}

export class InkMarkElement extends HTMLElementBase {
  static get observedAttributes(): string[] {
    return OBSERVED_ATTRIBUTES;
  }

  /** 内部控制器实例（挂载后可用） */
  editor: InkMarkEditor | null = null;
  private shadow: ShadowRoot;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
  }

  private disconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** 断开连接时保存的完整生效配置（含通过 configure() 设置的选项），重挂载时恢复 */
  private savedState: InkMarkPartialOptions | null = null;

  connectedCallback(): void {
    if (this.disconnectTimer) {
      clearTimeout(this.disconnectTimer);
      this.disconnectTimer = null;
    }
    if (this.editor) return;
    const attrs = this.readAttributes();
    let initial = attrs;
    if (this.savedState) {
      // 以断开前的完整配置为基线，再叠加当前 HTML 属性（断开期间显式修改的属性优先生效）
      const saved = this.savedState;
      initial = this.mergePartial(saved, attrs);
      if (!this.hasAttribute('value')) initial.value = saved.value ?? '';
      this.savedState = null;
    }
    // 让组件在 Shadow DOM 内自带完整样式
    this.editor = new InkMarkEditor(this, this.shadow, initial);
  }

  disconnectedCallback(): void {
    if (this.disconnectTimer) clearTimeout(this.disconnectTimer);
    // 延迟到下一宏任务再销毁：React/Vue 或原生 DOM 移动节点会同步触发 disconnect→connect，
    // 延迟判断 isConnected 可避免误判销毁导致内容与撤销栈丢失；真正移除后也能在重挂载时恢复完整配置。
    this.disconnectTimer = setTimeout(() => {
      this.disconnectTimer = null;
      if (this.isConnected || !this.editor) return;
      const current = this.editor.options;
      this.savedState = {
        ...current,
        aiConfig: { ...current.aiConfig, ...(current.aiConfig.headers ? { headers: { ...current.aiConfig.headers } } : {}) },
        aiPrompts: [...current.aiPrompts],
        value: this.editor.getValue(),
      };
      this.editor.destroy();
      this.editor = null;
      this.shadow.replaceChildren();
    }, 0);
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
    if (!this.editor) return;
    const partial = this.attributeToOptions(name, newValue);
    if (!partial) return;
    // 避免 setTheme/setMode 等已更新时重复触发
    if ('theme' in partial && partial.theme === this.editor.getTheme()) return;
    if ('mode' in partial && partial.mode === this.editor.getMode()) return;
    if ('title' in partial && partial.title === this.editor.getTitle()) return;
    if ('abstract' in partial && partial.abstract === this.editor.getAbstract()) return;
    this.editor.configure(partial);
  }

  private readAttributes(): InkMarkPartialOptions {
    let partial: InkMarkPartialOptions = {};
    for (const name of OBSERVED_ATTRIBUTES) {
      if (!this.hasAttribute(name)) continue;
      const opts = this.attributeToOptions(name, this.getAttribute(name));
      if (opts) partial = this.mergePartial(partial, opts);
    }
    return partial;
  }

  private mergePartial(a: InkMarkPartialOptions, b: InkMarkPartialOptions): InkMarkPartialOptions {
    return {
      ...a,
      ...b,
      aiConfig: { ...(a.aiConfig || {}), ...(b.aiConfig || {}) },
    };
  }

  private attributeToOptions(name: string, value: string | null): InkMarkPartialOptions | null {
    switch (name) {
      case 'value':
        return { value: value ?? '' };
      case 'theme':
        return { theme: value || '' };
      case 'mode':
        if (value === 'live' || value === 'source' || value === 'reading') return { mode: value };
        return null;
      case 'readonly':
        return { readonly: parseBoolAttr(value) ?? false };
      case 'placeholder':
        return { placeholder: value ?? '' };
      case 'outline':
        return { outline: parseBoolAttr(value) ?? true };
      case 'outline-rail':
        return { outlineRail: parseBoolAttr(value) ?? true };
      case 'outline-mode':
        if (value === 'left' || value === 'right' || value === 'floating') return { outlineMode: value };
        return null;
      case 'outline-collapsed':
        return { outlineCollapsed: parseBoolAttr(value) ?? false };
      case 'outline-rail-length':
        if (value === 'uniform' || value === 'level') return { outlineRailLength: value };
        return null;
      case 'outline-rail-side':
        if (value === 'left' || value === 'right') return { outlineRailSide: value };
        return null;
      case 'footer':
        return { footer: parseBoolAttr(value) ?? true };
      case 'footer-items':
        return {
          footerItems: (value || '')
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean) as InkMarkOptions['footerItems'],
        };
      case 'focus':
        return { focusMode: parseBoolAttr(value) ?? false };
      case 'typewriter':
        return { typewriter: parseBoolAttr(value) ?? false };
      case 'typewriter-ratio': {
        const n = Number(value);
        return Number.isFinite(n) ? { typewriterRatio: Math.max(0.1, Math.min(0.9, n)) } : null;
      }
      case 'toolbar': {
        if (value === null || value === '' || value === 'true' || value === 'default') return { toolbar: true };
        if (value === 'false' || value === 'none' || value === 'hidden') return { toolbar: false };
        return { toolbar: value.split(',').map((s) => s.trim()).filter(Boolean) };
      }
      case 'title-block':
        return { titleBlock: parseBoolAttr(value) ?? false };
      case 'title':
        return { title: value ?? '' };
      case 'abstract-block':
        return { abstractBlock: parseBoolAttr(value) ?? false };
      case 'abstract':
        return { abstract: value ?? '' };
      case 'abstract-collapsed':
        return { abstractCollapsed: parseBoolAttr(value) ?? false };
      case 'locale':
        if (value === 'zh-CN' || value === 'en-US') return { locale: value as InkMarkLocale };
        return null;
      case 'custom-css':
        return { customCss: value ?? '' };
      case 'live-preview':
        return { livePreview: parseBoolAttr(value) ?? true };
      case 'chinese-typography':
        return { chineseTypography: parseBoolAttr(value) ?? true };
      case 'smart-punctuation':
        return { smartPunctuation: parseBoolAttr(value) ?? true };
      case 'auto-pair':
        return { autoPair: parseBoolAttr(value) ?? true };
      case 'auto-pair-chinese':
        return { autoPairChinese: parseBoolAttr(value) ?? true };
      case 'justify':
        return { justify: parseBoolAttr(value) ?? false };
      case 'line-numbers':
        return { lineNumbers: parseBoolAttr(value) ?? false };
      case 'line-wrapping':
        return { lineWrapping: parseBoolAttr(value) ?? true };
      case 'line-width':
        if (value === 'narrow' || value === 'standard' || value === 'wide' || value === 'full') return { lineWidth: value };
        return null;
      case 'context-menu':
        return { contextMenu: parseBoolAttr(value) ?? true };
      case 'highlight-active-line':
        return { highlightActiveLine: parseBoolAttr(value) ?? false };
      case 'spellcheck':
        return { spellcheck: parseBoolAttr(value) ?? false };
      case 'font-size': {
        const n = Number(value);
        return Number.isFinite(n) && n > 0 ? { fontSize: n } : null;
      }
      case 'ai-base-url':
        return { aiConfig: { baseURL: value ?? '' } };
      case 'ai-api-key':
        return { aiConfig: { apiKey: value ?? '' } };
      case 'ai-model':
        return { aiConfig: { model: value ?? '' } };
      case 'ai-temperature': {
        const n = Number(value);
        return Number.isFinite(n) ? { aiConfig: { temperature: Math.max(0, Math.min(2, n)) } } : null;
      }
      case 'ai-system-prompt':
        return { aiConfig: { systemPrompt: value ?? '' } };
      case 'ai-provider':
        return { aiConfig: { provider: (value || '').trim() || 'openai' } };
      case 'ai-timeout': {
        const n = Number(value);
        return Number.isFinite(n) ? { aiConfig: { timeoutMs: Math.max(1000, Math.min(600_000, n)) } } : null;
      }
      case 'ai-retries': {
        const n = Number(value);
        return Number.isFinite(n) ? { aiConfig: { maxRetries: Math.round(Math.max(0, Math.min(5, n))) } } : null;
      }
      case 'ai-tools':
        return { aiTools: parseBoolAttr(value) ?? true };
      case 'ai-open':
        return { aiOpen: parseBoolAttr(value) ?? false };
      case 'mermaid-theme':
        return { mermaidTheme: value || 'default' };
      default:
        return null;
    }
  }

  /* -------------------- 属性反射 -------------------- */

  get value(): string {
    return this.editor?.getValue() ?? this.getAttribute('value') ?? '';
  }
  set value(v: string) {
    if (this.editor) this.editor.setValue(v ?? '', true);
    else this.setAttribute('value', v ?? '');
  }

  get theme(): string {
    return this.editor?.getTheme() ?? this.getAttribute('theme') ?? '';
  }
  set theme(v: string) {
    if (this.editor) this.editor.setTheme(v);
    else this.setAttribute('theme', v);
  }

  get mode(): InkMarkMode {
    return this.editor?.getMode() ?? ((this.getAttribute('mode') as InkMarkMode) || 'live');
  }
  set mode(v: InkMarkMode) {
    if (this.editor) this.editor.setMode(v);
    else this.setAttribute('mode', v);
  }

  get readonly(): boolean {
    if (this.editor) return Boolean(this.editor.options.readonly);
    return parseBoolAttr(this.getAttribute('readonly')) ?? false;
  }
  set readonly(v: boolean) {
    const next = Boolean(v);
    if (this.editor) this.editor.configure({ readonly: next });
    else if (next) this.setAttribute('readonly', '');
    else this.removeAttribute('readonly');
  }

  /** 当前生效配置的只读快照副本（修改配置请使用 configure() / 专用 setter） */
  get options(): Readonly<InkMarkOptions> | null {
    const current = this.editor?.options;
    if (!current) return null;
    return {
      ...current,
      aiConfig: { ...current.aiConfig },
      aiPrompts: [...current.aiPrompts],
      footerItems: [...current.footerItems],
      ...(Array.isArray(current.toolbar) ? { toolbar: [...current.toolbar] } : {}),
    };
  }

  get aiConfig(): InkMarkAiConfig | null {
    return this.editor?.getAiConfig() ?? null;
  }
  set aiConfig(config: Partial<InkMarkAiConfig>) {
    this.editor?.setAiConfig(config);
  }

  /* -------------------- 公共方法 -------------------- */

  configure(options: InkMarkPartialOptions): void {
    this.editor?.configure(options);
  }

  setValue(value: string, emit = true): void {
    this.editor?.setValue(value, emit);
  }
  getValue(): string {
    return this.editor?.getValue() ?? '';
  }
  /** 获取文章标题块内容（与正文 value 分离） */
  getTitle(): string {
    return this.editor?.getTitle() ?? '';
  }
  /** 设置文章标题块内容；emit=false 时不触发 ink:title-change / onTitleChange */
  setTitle(title: string, emit = true): void {
    this.editor?.setTitle(title, emit);
  }
  /** 获取文章摘要区内容（与正文 value 分离） */
  getAbstract(): string {
    return this.editor?.getAbstract() ?? '';
  }
  /** 设置文章摘要区内容；emit=false 时不触发 ink:abstract-change / onAbstractChange */
  setAbstract(abstract: string, emit = true): void {
    this.editor?.setAbstract(abstract, emit);
  }
  /** 设置文章摘要区收起/展开状态 */
  setAbstractCollapsed(collapsed: boolean): void {
    this.editor?.setAbstractCollapsed(collapsed);
  }
  /** 切换文章摘要区收起/展开状态；不传 force 时取反 */
  toggleAbstractCollapsed(force?: boolean): void {
    this.editor?.toggleAbstractCollapsed(force);
  }
  setTheme(theme: string): void {
    this.editor?.setTheme(theme);
  }
  setMode(mode: InkMarkMode): void {
    this.editor?.setMode(mode);
  }
  setLineWidth(width: InkMarkLineWidth): void {
    this.editor?.setLineWidth(width);
  }
  getSelection(): { from: number; to: number; text: string } {
    return this.editor?.getSelection() ?? { from: 0, to: 0, text: '' };
  }
  replaceSelection(text: string): void {
    this.editor?.replaceSelection(text);
  }
  insertText(text: string): void {
    this.editor?.insertText(text);
  }
  appendText(text: string): void {
    this.editor?.appendText(text);
  }
  focus(): void {
    this.editor?.focus();
  }
  executeCommand(id: string, payload?: unknown): Promise<void> | void {
    return this.editor?.executeCommand(id, payload);
  }
  registerCommand(command: InkMarkCommand): () => void {
    return this.editor?.registerCommand(command) ?? (() => undefined);
  }
  unregisterCommand(id: string): void {
    this.editor?.unregisterCommand(id);
  }
  getCommands(): InkMarkCommand[] {
    return this.editor?.getCommands() ?? [];
  }
  registerSlashCommand(command: InkMarkSlashCommand): () => void {
    return this.editor?.registerSlashCommand(command) ?? (() => undefined);
  }
  registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void {
    return this.editor?.registerCustomBlock(block) ?? (() => undefined);
  }
  registerPlugin(plugin: InkMarkPlugin): () => void {
    return this.editor?.registerPlugin(plugin) ?? (() => undefined);
  }
  openSearch(withReplace = false): void {
    this.editor?.openSearch(withReplace);
  }
  closeSearch(): void {
    this.editor?.closeSearch();
  }
  openCommandPalette(): void {
    this.editor?.openCommandPalette();
  }
  closeCommandPalette(): void {
    this.editor?.closeCommandPalette();
  }
  toggleFocusMode(force?: boolean): void {
    this.editor?.toggleFocusMode(force);
  }
  toggleTypewriter(force?: boolean): void {
    this.editor?.toggleTypewriter(force);
  }
  toggleActiveLineHighlight(force?: boolean): void {
    this.editor?.toggleActiveLineHighlight(force);
  }
  toggleOutline(force?: boolean): void {
    this.editor?.toggleOutline(force);
  }
  setOutlineMode(mode: InkMarkOutlineMode): void {
    this.editor?.setOutlineMode(mode);
  }
  setOutlineCollapsed(collapsed: boolean): void {
    this.editor?.setOutlineCollapsed(collapsed);
  }
  toggleOutlineCollapsed(force?: boolean): void {
    this.editor?.toggleOutlineCollapsed(force);
  }
  setOutlineRailSide(side: InkMarkRailSide): void {
    this.editor?.setOutlineRailSide(side);
  }
  registerFooterItem(item: InkMarkFooterItem): () => void {
    return this.editor?.registerFooterItem(item) ?? (() => undefined);
  }
  toggleAi(force?: boolean): void {
    this.editor?.toggleAi(force);
  }
  toggleFullscreen(force?: boolean): Promise<void> | void {
    return this.editor?.toggleFullscreen(force);
  }
  promptText(options?: { title?: string; placeholder?: string; value?: string; confirmLabel?: string }): Promise<string | null> {
    return this.editor?.promptText(options) ?? Promise.resolve(null);
  }
  openTablePicker(): Promise<{ rows: number; cols: number } | null> {
    return this.editor?.openTablePicker() ?? Promise.resolve(null);
  }
  openEmojiPicker(): Promise<string | null> {
    return this.editor?.openEmojiPicker() ?? Promise.resolve(null);
  }
  pickLocalImages(): Promise<File[]> {
    return this.editor?.pickLocalImages() ?? Promise.resolve([]);
  }
  uploadImage(file: File, onProgress?: (percent: number) => void): Promise<string> {
    return this.editor
      ? this.editor.uploadImage(file, onProgress)
      : Promise.reject(new Error('InkMark editor is not ready'));
  }
  uploadFile(file: File, onProgress?: (percent: number) => void): Promise<string> {
    return this.editor
      ? this.editor.uploadFile(file, onProgress)
      : Promise.reject(new Error('InkMark editor is not ready'));
  }
  uploadVideo(file: File, onProgress?: (percent: number) => void): Promise<string> {
    return this.editor
      ? this.editor.uploadVideo(file, onProgress)
      : Promise.reject(new Error('InkMark editor is not ready'));
  }
  pickLocalFiles(): Promise<File[]> {
    return this.editor?.pickLocalFiles() ?? Promise.resolve([]);
  }
  pickLocalVideos(): Promise<File[]> {
    return this.editor?.pickLocalVideos() ?? Promise.resolve([]);
  }
  aiChat(
    prompt: string,
    options?: {
      includeDocument?: boolean;
      includeSelection?: boolean;
      signal?: AbortSignal;
      mentions?: import('../types').InkMarkAiMention[];
      attachments?: import('../types').InkMarkAiAttachment[];
    },
  ): Promise<string> {
    if (!this.editor) {
      const locale = this.getAttribute('locale') === 'en-US' ? 'en-US' : 'zh-CN';
      return Promise.reject(new Error(t('InkMark 尚未挂载', 'InkMark is not mounted yet', locale)));
    }
    return this.editor.aiChat(prompt, options);
  }
  setAiConfig(config: Partial<InkMarkAiConfig>): void {
    this.editor?.setAiConfig(config);
  }
  /** 读取当前 AI 快捷指令配置副本 */
  getAiPrompts(): import('../types').InkMarkAiPrompt[] {
    return this.editor?.getAiPrompts() ?? [];
  }
  /** 覆盖设置 AI 快捷指令 */
  setAiPrompts(prompts: import('../types').InkMarkAiPrompt[]): void {
    this.editor?.setAiPrompts(prompts);
  }
  /** 新增一条快捷指令 */
  addAiPrompt(prompt: import('../types').InkMarkAiPrompt, index?: number): void {
    this.editor?.addAiPrompt(prompt, index);
  }
  /** 更新指定下标快捷指令 */
  updateAiPrompt(index: number, patch: Partial<import('../types').InkMarkAiPrompt>): void {
    this.editor?.updateAiPrompt(index, patch);
  }
  /** 删除指定下标快捷指令 */
  removeAiPrompt(index: number): void {
    this.editor?.removeAiPrompt(index);
  }
  /** 上移 / 下移指定下标快捷指令 */
  moveAiPrompt(index: number, delta: number): void {
    this.editor?.moveAiPrompt(index, delta);
  }
  /** 恢复默认快捷指令 */
  resetAiPrompts(): void {
    this.editor?.resetAiPrompts();
  }
  refreshOutline(): void {
    this.editor?.refreshOutline();
  }
  /** 运行时追加自定义样式（默认注入主 Shadow DOM 与全部子组件 Shadow DOM），返回取消函数 */
  addStyle(css: string, target?: InkMarkStyleTarget | InkMarkStyleTarget[]): () => void {
    return this.editor?.addStyle(css, target) ?? (() => undefined);
  }
  getEditorApi(): InkMarkEditorApi | null {
    return this.editor;
  }
  get cmView() {
    return this.editor?.getView() ?? null;
  }
  on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void {
    return this.editor?.on(type, handler) ?? (() => undefined);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-mark')) {
  customElements.define('ink-mark', InkMarkElement);
}

/** 便于在 React/Vue 模板中读取的标签名 */
export const INK_MARK_TAG = 'ink-mark';
