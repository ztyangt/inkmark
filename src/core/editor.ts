/**
 * InkMark 编辑器控制器
 * 负责：CodeMirror 6 实例、视图模式切换、主题系统、布局、命令/插件、搜索、AI、大纲与状态栏同步。
 * 对外仅通过 <ink-mark> 自定义元素或本类公开 API 交互。
 */
import { Compartment, EditorState, Transaction, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder,
  type ViewUpdate,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import { WikiLinkSyntax } from '../editor/markdown-syntax';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting } from '@codemirror/language';
import { search } from '@codemirror/search';

import type { MarkdownIt } from 'markdown-it';
import type {
  InkMarkAiConfig,
  InkMarkCommand,
  InkMarkCustomBlockDefinition,
  InkMarkEditorApi,
  InkMarkEventMap,
  InkMarkFileInfo,
  InkMarkFooterItem,
  InkMarkLineWidth,
  InkMarkMode,
  InkMarkOptions,
  InkMarkOutlineMode,
  InkMarkPartialOptions,
  InkMarkPlugin,
  InkMarkRailSide,
  InkMarkSlashCommand,
  InkMarkStyleTarget,
  InkMarkToolbarItem,
} from '../types';
import { DEFAULT_AI_PROMPTS, DEFAULT_TOOLBAR, t } from '../config/defaults';
import { formatHotkey } from '../utils/dom';
import { reportError } from '../utils/errors';
import { CUSTOM_BLOCK_NAME_RE } from '../utils/custom-block';
import { normalizeImageUrl } from '../utils/image-block';
import { iconSvg } from '../ui/icons';
import { safeFileUrl, triggerFileDownload } from '../utils/file';
import { safeVideoUrl } from '../utils/video';
import { applyShadowStyles, createStyleSheet, getSharedStyleSheet } from '../utils/styles';
import { inkEditorTheme, inkHighlightStyle } from '../editor/theme';
import { attachMainScrollbars, type MainScrollbars } from '../editor/scrollbar';
import { livePreviewExtension } from '../editor/live-preview';
import { paragraphLinesExtension } from '../editor/paragraph-lines';
import { getCachedBlockDescriptors, refreshBlockWidgets } from '../editor/live-preview-blocks';
import { headingFoldExtension } from '../editor/heading-fold';
import { searchHighlightExtension } from '../editor/search-highlight';
import { typographyExtension } from '../editor/typography';
import { focusModeExtension } from '../editor/focus-mode';
import { typewriterExtension } from '../editor/typewriter';
import { computeEditorContext, type InlineFormatKind } from '../editor/context-state';
import { buildContextMenuItems } from '../editor/context-menu';
import { isAiConfigured } from '../ai/config';
import type { AiPresetKind } from './ai-controller';
import { deleteSourceBlock, type DiagramContextMenuPayload } from '../editor/diagram-widget';
import { closeMathPopover } from '../editor/math-popover';
import { closeVideoPopover } from '../editor/video-popover';
import { closeMediaInsertDialog } from '../editor/media-insert-dialog';
import { closeImagePopover } from '../editor/image-popover';
import { closeFilePopover } from '../editor/file-popover';
import { closeImageLightbox } from '../renderer/image-lightbox';
import {
  closeDiagramViewer,
  copyDiagramImage,
  diagramLabels,
  downloadDiagramPng,
  downloadDiagramSvg,
  showDiagramToast,
} from '../editor/diagram-controls';
import { writeClipboard } from '../utils/clipboard';
import { BlockOperationsController } from '../editor/block-ops';
import { SlashController } from '../editor/slash';
import { CommandRegistry } from './command-registry';
import { normalizeOptions, sanitizeAiPrompts } from './options';
import { PluginHost } from './plugin-host';
import { SearchController } from './search-controller';
import { AiController } from './ai-controller';
import { buildAiMentionCandidates } from '../ai/mentions';
import { expandAiPromptTemplate } from '../ai/prompt-template';
import { ReadingViewController } from './reading-view-controller';
import { OutlineController } from './outline-controller';
import { registerDefaultCommands, registerDefaultSlashCommands } from '../editor/commands';
import { createMarkdownRenderer, type MarkdownRenderer } from '../renderer/markdown';
import { HIGHLIGHT_COLORS } from '../utils/highlight';

import editorCss from '../styles/editor.css?inline';
import readingCss from '../styles/reading.css?inline';
import themesCss from '../styles/themes.css?inline';
import scrollbarCss from '../styles/scrollbar.css?inline';
import nativeControlsCss from '../styles/native-controls.css?inline';

// 以下副作用导入确保所有子 Web Components 在 <ink-mark> 构造前完成注册
import '../elements/ink-toolbar';
import '../elements/ink-outline';
import '../elements/ink-outline-rail';
import '../elements/ink-search-panel';
import '../elements/ink-command-palette';
import '../elements/ink-ai-panel';
import '../elements/ink-slash-menu';
import '../elements/ink-status-bar';
import '../elements/ink-pickers';
import '../elements/ink-context-menu';
import type { InkToolbarElement, ToolbarRenderItem, ToolbarSubmenuItem } from '../elements/ink-toolbar';
import type { InkContextMenuElement, ContextMenuItem } from '../elements/ink-context-menu';
import type { InkOutlineElement } from '../elements/ink-outline';
import type { InkOutlineRailElement } from '../elements/ink-outline-rail';
import type { InkSearchPanelElement } from '../elements/ink-search-panel';
import type { InkCommandPaletteElement, PaletteItem } from '../elements/ink-command-palette';
import type { InkAiPanelElement } from '../elements/ink-ai-panel';
import type { InkSlashMenuElement } from '../elements/ink-slash-menu';
import type { InkStatusBarElement } from '../elements/ink-status-bar';
import type { InkEmojiPickerElement, InkTablePickerElement, InkPromptDialogElement, PromptOptions } from '../elements/ink-pickers';

type ListenerMap = { [K in keyof InkMarkEventMap]?: Set<(detail: InkMarkEventMap[K]) => void> };

/** 超过该字符数的文档视为大文档：首屏/输入时把大纲、字数统计等全文辅助刷新延后，避免阻塞加载与打字 */
const LARGE_DOC_ASYNC_THRESHOLD = 60000;

/** 内容区向下滚动超过该距离（px）时自动隐藏摘要区，回到顶部自动恢复 */
const ABSTRACT_AUTO_HIDE_THRESHOLD = 32;

/** 可切换状态的命令（工具栏按钮渲染为 aria-pressed 开关） */
const TOGGLE_COMMANDS = new Set<string>([
  'fmt.bold',
  'fmt.italic',
  'fmt.strike',
  'fmt.code',
  'fmt.highlight',
  'fmt.underline',
  'fmt.superscript',
  'fmt.subscript',
  'fmt.inlineMath',
  'fmt.link',
  'para.h1',
  'para.h2',
  'para.h3',
  'para.h4',
  'para.h5',
  'para.h6',
  'para.paragraph',
  'para.bulletList',
  'para.orderedList',
  'para.taskList',
  'para.quote',
  'mode.live',
  'mode.source',
  'mode.reading',
  'view.focus',
  'view.typewriter',
  'view.activeLine',
  'view.outline',
  'view.ai',
  'view.fullscreen',
]);

/** 格式下拉子菜单中可勾选的行内格式命令（顺序即激活时的优先展示顺序） */
const FORMAT_SUBMENU_COMMANDS = [
  'fmt.strike',
  'fmt.code',
  'fmt.superscript',
  'fmt.subscript',
  'fmt.inlineMath',
  'fmt.underline',
  'fmt.link',
] as const;

export class InkMarkEditor implements InkMarkEditorApi {
  readonly host: HTMLElement;
  readonly shadowRoot: ShadowRoot;
  private _options: InkMarkOptions;

  /** 当前生效配置的只读视图（变更请使用 configure() 或专用 setter） */
  get options(): Readonly<InkMarkOptions> {
    return this._options;
  }

  private rootEl!: HTMLElement;
  private toolbarEl!: InkToolbarElement;
  private outlinePane!: HTMLElement;
  private outlineBackdropEl!: HTMLElement;
  private outlineEl!: InkOutlineElement;
  private outlineRevealEl!: HTMLButtonElement;
  private railEl!: InkOutlineRailElement;
  private mainEl!: HTMLElement;
  private titleBlockEl!: HTMLElement;
  private titleInputEl!: HTMLElement;
  private abstractBlockEl!: HTMLElement;
  private abstractInputEl!: HTMLTextAreaElement;
  /** 摘要区因内容区滚动而自动隐藏（独立于 abstractBlock / abstractCollapsed 配置） */
  private abstractAutoHidden = false;
  private abstractToggleRowEl!: HTMLElement;
  private abstractToggleEl!: HTMLButtonElement;
  private editorHost!: HTMLElement;
  private readingHost!: HTMLElement;
  private aiEl!: InkAiPanelElement;
  private searchEl!: InkSearchPanelElement;
  private paletteEl!: InkCommandPaletteElement;
  private slashEl!: InkSlashMenuElement;
  private statusEl!: InkStatusBarElement;
  private emojiPickerEl!: InkEmojiPickerElement;
  private tablePickerEl!: InkTablePickerElement;
  private promptEl!: InkPromptDialogElement;
  private contextMenuEl!: InkContextMenuElement;
  private fileInputEl!: HTMLInputElement;
  private filePickerInputEl!: HTMLInputElement;
  private videoInputEl!: HTMLInputElement;
  private aiSelectionToolbarEl!: HTMLElement;
  private aiSelectionToolbarFrame = 0;

  private view: EditorView | null = null;
  private blockOps: BlockOperationsController | null = null;
  private slash: SlashController | null = null;

  private commands = new CommandRegistry();
  private slashCommands = new Map<string, InkMarkSlashCommand>();
  private listeners: ListenerMap = {};
  private pluginHost: PluginHost | null = null;
  private markdownPlugins: Array<(md: MarkdownIt) => void> = [];
  private customBlocks = new Map<string, InkMarkCustomBlockDefinition>();
  private markdownRenderer: MarkdownRenderer = createMarkdownRenderer();
  private customStyleEl!: HTMLStyleElement;
  private baseStyleSheet: CSSStyleSheet | null = null;
  private customStyleSheet: CSSStyleSheet | null = null;
  /** 运行时追加的样式条目（addStyle / 插件 addStyle），按插入顺序叠加在 customCss 之后 */
  private extraStyles: Array<{ css: string; sheet: CSSStyleSheet | null; targets: InkMarkStyleTarget[] }> = [];
  /** 曾经注入过的全部附加样式表（用于卸载后从各 ShadowRoot 的 adoptedStyleSheets 中精确移除） */
  private ownedOverlaySheets = new Set<CSSStyleSheet>();
  private toolbarExtra: ToolbarRenderItem[] = [];
  private customFooterItems = new Map<string, InkMarkFooterItem>();

  private compartments = {
    livePreview: new Compartment(),
    typography: new Compartment(),
    editable: new Compartment(),
    lineNumbers: new Compartment(),
    lineWrapping: new Compartment(),
    activeLine: new Compartment(),
    focusMode: new Compartment(),
    typewriter: new Compartment(),
    placeholder: new Compartment(),
  };

  private outlineTimer: ReturnType<typeof setTimeout> | null = null;
  private statsTimer: ReturnType<typeof setTimeout> | null = null;
  private selectionTimer: ReturnType<typeof setTimeout> | null = null;
  private toolbarContextFrame = 0;
  private railScrollFrame = 0;
  private railScrollHandler = () => {
    if (this.railScrollFrame) return;
    this.railScrollFrame = requestAnimationFrame(() => {
      this.railScrollFrame = 0;
      // 滚动时同步大纲当前章节（光标在可视区时以光标为准，否则跟随视口顶部章节）
      this.outlineController.updateActive();
    });
  };
  private silent = false;
  private destroyed = false;
  /** 统一管理核心 DOM 事件监听的生命周期，destroy 时一次 abort 全部解绑 */
  private lifecycleAbort = new AbortController();
  private mainScrollbars: MainScrollbars | null = null;

  /* 子系统控制器 */
  private searchController!: SearchController;
  private aiController!: AiController;
  private readingController!: ReadingViewController;
  private outlineController!: OutlineController;

  /** 全局键盘/指针事件绑定 */
  private globalKeyHandler = (event: KeyboardEvent) => this.onGlobalKeyDown(event);
  private readingClickHandler = (event: MouseEvent) => this.readingController.handleClick(event);
  private fullscreenChangeHandler = () => this.renderToolbar();
  /** 编辑器区域右键：打开默认的上下文菜单（表格单元格等自带菜单的控件会先阻止冒泡） */
  private onEditorContextMenu = (event: MouseEvent) => {
    if (!this._options.contextMenu || this._options.mode === 'reading') return;
    if (event.defaultPrevented) return;
    const view = this.view;
    if (!view) return;
    event.preventDefault();
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos != null) {
      const sel = view.state.selection.main;
      if (pos < sel.from || pos > sel.to) {
        view.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' });
      }
    }
    this.contextMenuEl.open(this.buildContextMenuItems(), event.clientX, event.clientY);
  };
  private onReadingContextMenu = (event: MouseEvent) => {
    if (!this._options.contextMenu) return;
    const card = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.ink-diagram');
    if (!card) return;
    event.preventDefault();
    this.openDiagramContextMenu({ root: card, from: -1, to: -1, x: event.clientX, y: event.clientY });
  };
  private readingScrollFrame = 0;
  private readingScrollHandler = () => {
    if (this._options.mode !== 'reading' || this.readingScrollFrame) return;
    this.readingScrollFrame = requestAnimationFrame(() => {
      this.readingScrollFrame = 0;
      this.outlineController.updateActive();
    });
  };

  constructor(host: HTMLElement, shadowRoot: ShadowRoot, initial?: InkMarkPartialOptions) {
    this.host = host;
    this.shadowRoot = shadowRoot;
    this._options = normalizeOptions(initial);
    this.pluginHost = new PluginHost({
      editor: this,
      host: this.host,
      registerCommand: (command) => this.registerCommand(command),
      registerSlashCommand: (command) => this.registerSlashCommand(command),
      registerMarkdownPlugin: (plugin) => this.registerMarkdownPlugin(plugin),
      registerCustomBlock: (block) => this.registerCustomBlock(block),
      registerFooterItem: (item) => this.registerFooterItem(item),
      addToolbarItem: (item, after) => this.addToolbarItem(item, after),
      addStyle: (css, target) => this.addStyle(css, target),
      on: (type, handler) => this.on(type, handler),
    });
    this.buildDom();
    this.applyTheme(this._options.theme, true);
    this.buildEditor();
    this.mainScrollbars = attachMainScrollbars(this.mainEl, this.view?.scrollDOM ?? null);
    this.registerDefaultCommands();
    this.registerDefaultSlashCommands();
    this.bindComponents();
    this.searchController = new SearchController(this.searchEl, {
      getView: () => this.getView(),
      getMode: () => this.getMode(),
      setMode: (mode) => this.setMode(mode),
      getSelection: () => this.getSelection(),
      isReadonly: () => this._options.readonly,
      focusEditor: () => this.focusEditor(),
    });
    this.aiController = new AiController(this.aiEl, {
      getAiConfig: () => this.getAiConfig(),
      getLocale: () => this._options.locale,
      getMode: () => this._options.mode,
      setMode: (mode) => this.setMode(mode),
      isReadonly: () => this._options.readonly,
      getValue: () => this.getValue(),
      getSelection: () => this.getSelection(),
      replaceSelection: (text) => this.replaceSelection(text),
      insertText: (text) => this.insertText(text),
      appendText: (text) => this.appendText(text),
      replaceDocument: (content) => this.aiReplaceDocument(content),
      replaceRange: (from, to, content) => this.replaceDocumentRange(from, to, content),
      getTitle: () => this.getTitle(),
      setTitle: (title) => this.setTitle(title),
      getAbstract: () => this.getAbstract(),
      setAbstract: (abstract) => this.setAbstract(abstract),
      getEmojiGroups: () => this._options.emojiGroups,
      areAiToolsEnabled: () => Boolean(this._options.aiTools),
      queryMentions: (query) => {
        const selection = this.getSelection();
        return buildAiMentionCandidates(this.getValue(), {
          selection: selection.text,
          title: this.getTitle(),
          abstract: this.getAbstract(),
          query,
          limit: 12,
        });
      },
      setAiModel: (model) => this.setAiModel(model),
      toggleAi: (force) => this.toggleAi(force),
      emit: (type, detail) => this.emit(type, detail),
    });
    this.readingController = new ReadingViewController({
      isReading: () => this._options.mode === 'reading',
      isDestroyed: () => this.destroyed,
      getValue: () => this.getValue(),
      getMarkdownRenderer: () => this.markdownRenderer,
      getRenderOptions: () => ({
        highlightCode: this._options.highlightCode,
        resolveEmbed: (target) => this._options.resolveEmbed?.(target, this),
        resolveLink: (target) => this._options.resolveLink?.(target, this),
        resolveFile: (target) => this._options.resolveFile?.(target, this),
        locale: this._options.locale,
        frontmatter: true,
        __editor: this,
        __readOnly: this._options.readonly,
        __updateSource: (from, to, text) => this.replaceDocumentRange(from, to, text),
        __refreshCustomBlocks: () => this.refreshCustomBlockViews(),
        __customBlocks: this.getCustomBlockDefinitions(),
      }),
      getReadingHost: () => this.readingHost,
      getMermaidTheme: () => this._options.mermaidTheme,
      getLocale: () => this._options.locale,
      getJustify: () => this._options.justify,
      getOptions: () => this._options,
      handleFileDownload: (file, event) => this.handleFileDownload(file, event),
      handleFileClick: (file, event) => this.handleFileClick(file, event),
      handleLinkClick: (target, event) => this.handleLinkClick(target, event),
    });
    this.outlineController = new OutlineController(
      {
        getValue: () => this.getValue(),
        getMode: () => this._options.mode,
        getView: () => this.view,
        getReadingHost: () => this.readingHost,
        getOptions: () => this._options,
        isDestroyed: () => this.destroyed,
      },
      { outline: this.outlineEl, rail: this.railEl, status: this.statusEl },
    );
    this.applyOptionsToDom();
    if (this.isLargeDoc()) {
      this.scheduleOutlineRefresh(40);
      this.scheduleStatsUpdate(90);
    } else {
      this.outlineController.refresh();
      this.outlineController.updateStats();
    }
    this.renderToolbar();
    this.bindEvents();
    this.updateAiContextState();
    // 统一初始化视图模式（处理初始为 reading 的情况）
    this.applyMode(this._options.mode, false);
  }

  /* ================================================================ */
  /* 初始化与 DOM 构建                                                  */
  /* ================================================================ */

  private buildDom(): void {
    const baseCss = `${themesCss}\n${scrollbarCss}\n${nativeControlsCss}\n${editorCss}\n${readingCss}`;
    this.customStyleEl = document.createElement('style');
    this.customStyleEl.dataset.ink = 'custom-css';
    this.customStyleEl.textContent = this._options.customCss || '';
    this.baseStyleSheet = getSharedStyleSheet(baseCss);
    this.customStyleSheet = this.baseStyleSheet ? createStyleSheet(this._options.customCss || '') : null;
    if (this.baseStyleSheet && this.customStyleSheet) {
      this.refreshAdoptedSheets();
    } else {
      this.baseStyleSheet = null;
      applyShadowStyles(this.shadowRoot, baseCss);
      this.shadowRoot.appendChild(this.customStyleEl);
    }

    const root = document.createElement('div');
    root.className = 'ink-root';
    root.setAttribute('part', 'root');
    root.innerHTML = `
      <div class="ink-body" part="body">
        <div class="ink-outline-backdrop" part="outline-backdrop" aria-hidden="true"></div>
        <aside class="ink-outline-pane" part="outline-pane">
          <ink-outline part="outline" exportparts="outline-root: outline-root, outline-head, outline-count, outline-list, outline-item, outline-empty"></ink-outline>
        </aside>
        <div class="ink-main" part="main">
          <ink-toolbar part="toolbar" exportparts="toolbar-root: toolbar-root, toolbar-accessory-left, toolbar-accessory-right, toolbar-scroll, toolbar-inner, toolbar-group, toolbar-btn, toolbar-sep, toolbar-menu, toolbar-menu-item"></ink-toolbar>
          <button class="ink-outline-reveal" part="outline-reveal" type="button" hidden></button>
          <ink-outline-rail part="outline-rail" exportparts="rail-root, rail-toolbar, rail-panel, rail-item, rail-tick, rail-tip, rail-launcher, rail-menu, rail-menu-item"></ink-outline-rail>
          <div class="ink-title-block" part="title-block" hidden>
            <div class="ink-title-block-inner">
              <div class="ink-title-input" part="title-input" contenteditable="true" role="textbox" aria-multiline="false" spellcheck="false" data-placeholder="" data-empty></div>
            </div>
          </div>
          <div class="ink-abstract-block" part="abstract-block" hidden>
            <div class="ink-abstract-block-inner">
              <textarea class="ink-abstract-input" part="abstract-input" rows="1" autocomplete="off" spellcheck="false"></textarea>
              <div class="ink-abstract-toggle-row" part="abstract-toggle-row" hidden>
                <button class="ink-abstract-toggle" part="abstract-toggle" type="button" aria-expanded="false"></button>
              </div>
            </div>
          </div>
          <div class="ink-editor-host" part="editor"></div>
          <div class="ink-reading-host" part="reading" hidden></div>
          <ink-search-panel part="search" exportparts="search-panel, search-row, search-input, replace-row, replace-input, search-btn, search-count"></ink-search-panel>
        </div>
      </div>
      <ink-ai-panel part="ai" exportparts="ai-panel, ai-dialog, ai-head, ai-messages, ai-prompts, ai-composer, ai-input, ai-send, ai-gen-title, ai-gen-abstract, ai-msg, ai-msg-content, ai-msg-footer, ai-msg-time, ai-msg-action, ai-tool-steps, ai-tool-step, ai-prompt-chip, ai-progress, ai-quick-row, ai-quick-actions, ai-quick-arrow, ai-context-chips, ai-mention-menu, ai-mention-btn, ai-attach-btn, ai-token-hint, ai-model-btn, ai-model-menu, ai-dock, ai-dock-left, ai-full-translate, ai-full-summarize, ai-confirm, ai-toast, ai-resize-handle, ai-new, ai-close"></ink-ai-panel>
      <ink-status-bar part="statusbar" exportparts="statusbar-root, statusbar-left, statusbar-right, statusbar-dot, statusbar-text, statusbar-badge, statusbar-item, statusbar-custom"></ink-status-bar>
      <ink-command-palette part="command-palette" exportparts="command-palette-backdrop: command-palette-backdrop, palette, palette-search, palette-input, palette-list, palette-item, palette-empty, palette-foot"></ink-command-palette>
      <ink-slash-menu part="slash" exportparts="slash-menu, slash-item"></ink-slash-menu>
      <ink-emoji-picker part="emoji-picker" exportparts="picker-backdrop, picker-panel, picker-title, picker-close, picker-input, picker-btn, emoji-grid, emoji-item, emoji-tabs-wrap, emoji-tabs, emoji-tab, emoji-tabs-arrow, emoji-footer"></ink-emoji-picker>
      <ink-table-picker part="table-picker" exportparts="picker-backdrop, picker-panel, picker-title, picker-input, picker-btn, table-grid, table-cell"></ink-table-picker>
      <ink-prompt-dialog part="prompt-dialog" exportparts="picker-backdrop, picker-panel, picker-title, picker-input, picker-btn, prompt-actions"></ink-prompt-dialog>
      <ink-context-menu part="context-menu" exportparts="context-menu-root, context-item, context-quick-item, context-sep"></ink-context-menu>
      <div class="ink-ai-selection-toolbar" part="ai-selection-toolbar" role="toolbar" aria-label="AI 选区快捷操作" hidden>
        <button type="button" class="ink-ai-sel-btn" part="ai-selection-action" data-ai-selection-action="polish">${iconSvg('aiPolish', 13)}<span>润色</span></button>
        <button type="button" class="ink-ai-sel-btn" part="ai-selection-action" data-ai-selection-action="translate">${iconSvg('aiTranslate', 13)}<span>翻译</span></button>
        <button type="button" class="ink-ai-sel-btn" part="ai-selection-action" data-ai-selection-action="explain">${iconSvg('chat', 13)}<span>解释</span></button>
        <button type="button" class="ink-ai-sel-btn" part="ai-selection-action" data-ai-selection-action="continue">${iconSvg('aiContinue', 13)}<span>续写</span></button>
        <button type="button" class="ink-ai-sel-btn" part="ai-selection-action" data-ai-selection-action="summarize">${iconSvg('aiSummary', 13)}<span>总结</span></button>
      </div>
      <input class="ink-file-input" type="file" accept="image/*" multiple hidden />
      <input class="ink-file-picker-input" type="file" multiple hidden />
      <input class="ink-video-input" type="file" accept="video/*" multiple hidden />
    `;
    this.shadowRoot.appendChild(root);
    // 确保 Shadow DOM 内部的子组件已完成自定义元素升级
    try {
      customElements.upgrade(root);
    } catch (error) {
      reportError('customElements.upgrade', error);
    }
    this.rootEl = root;
    this.toolbarEl = root.querySelector('ink-toolbar')!;
    this.outlinePane = root.querySelector('.ink-outline-pane')!;
    this.outlineBackdropEl = root.querySelector('.ink-outline-backdrop')!;
    this.outlineEl = root.querySelector('ink-outline')!;
    this.outlineRevealEl = root.querySelector('.ink-outline-reveal')!;
    this.railEl = root.querySelector('ink-outline-rail')!;
    this.mainEl = root.querySelector('.ink-main')!;
    this.titleBlockEl = root.querySelector('.ink-title-block')!;
    this.titleInputEl = root.querySelector('.ink-title-input')!;
    this.abstractBlockEl = root.querySelector('.ink-abstract-block')!;
    this.abstractInputEl = root.querySelector('.ink-abstract-input')!;
    this.abstractToggleRowEl = root.querySelector('.ink-abstract-toggle-row')!;
    this.abstractToggleEl = root.querySelector('.ink-abstract-toggle')!;
    this.editorHost = root.querySelector('.ink-editor-host')!;
    this.readingHost = root.querySelector('.ink-reading-host')!;
    this.aiEl = root.querySelector('ink-ai-panel')!;
    this.searchEl = root.querySelector('ink-search-panel')!;
    this.paletteEl = root.querySelector('ink-command-palette')!;
    this.slashEl = root.querySelector('ink-slash-menu')!;
    this.statusEl = root.querySelector('ink-status-bar')!;
    this.emojiPickerEl = root.querySelector('ink-emoji-picker')!;
    this.tablePickerEl = root.querySelector('ink-table-picker')!;
    this.promptEl = root.querySelector('ink-prompt-dialog')!;
    this.contextMenuEl = root.querySelector('ink-context-menu')!;
    this.fileInputEl = root.querySelector('input.ink-file-input')!;
    this.filePickerInputEl = root.querySelector('input.ink-file-picker-input')!;
    this.videoInputEl = root.querySelector('input.ink-video-input')!;
    this.aiSelectionToolbarEl = root.querySelector('.ink-ai-selection-toolbar')!;
  }

  private buildEditor(): void {
    const state = EditorState.create({
      doc: this._options.value,
      extensions: [
        this.compartments.livePreview.of(this.livePreviewExtensions()),
        history(),
        drawSelection(),
        dropCursor(),
        highlightSpecialChars(),
        markdown({
          base: markdownLanguage,
          codeLanguages: languages,
          extensions: [WikiLinkSyntax],
          addKeymap: false,
        }),
        syntaxHighlighting(inkHighlightStyle),
        inkEditorTheme,
        EditorState.allowMultipleSelections.of(true),
        EditorState.tabSize.of(this._options.tabSize),
        EditorView.clickAddsSelectionRange.of((event) => event.altKey),
        keymap.of([
          ...this.buildKeymapBindings(),
          ...markdownKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        search({ top: true }),
        searchHighlightExtension,
        this.compartments.editable.of(this.editableExtensions()),
        this.compartments.lineNumbers.of(this._options.lineNumbers ? lineNumbers() : []),
        this.compartments.lineWrapping.of(this._options.lineWrapping ? EditorView.lineWrapping : []),
        this.compartments.activeLine.of(this._options.highlightActiveLine ? highlightActiveLine() : []),
        this.compartments.focusMode.of(this._options.focusMode ? focusModeExtension() : []),
        this.compartments.typewriter.of(this._options.typewriter ? typewriterExtension(this._options.typewriterRatio) : []),
        this.compartments.placeholder.of(placeholder(this._options.placeholder)),
        this.compartments.typography.of(this.typographyExtensions()),
        EditorView.updateListener.of((update) => this.handleUpdate(update)),
        EditorView.domEventHandlers({
          keydown: (event) => {
            if (event.isComposing) return false;
            return this.slash?.handleKey(event) ?? false;
          },
        }),
        EditorView.contentAttributes.of({
          spellcheck: String(Boolean(this._options.spellcheck)),
          autocapitalize: 'off',
          'aria-label': this._options.ariaLabel,
          'data-gramm': 'false',
        }),
      ],
    });
    this.view = new EditorView({
      state,
      parent: this.editorHost,
    });
    this.view.scrollDOM.addEventListener('scroll', this.railScrollHandler, {
      passive: true,
      signal: this.lifecycleAbort.signal,
    });
    this.blockOps = new BlockOperationsController(this.view, this.rootEl);
    this.slash = new SlashController(
      this.view,
      this.slashEl,
      () => Array.from(this.slashCommands.values()),
      () => this._options.mode === 'live' && this._options.livePreview && !this._options.readonly,
      () => this._options.locale,
    );
    this.slash.onSelect = (command, from, to) => this.applySlashCommand(command, from, to);
  }

  /** 文件块（> [!FILE] ...）行尾按 Enter：插入空行并把光标放到空行后的普通段落行 */
  private handleFileBlockEnter(view: EditorView): boolean {
    const state = view.state;
    if (state.readOnly) return false;
    const sel = state.selection.main;
    if (!sel.empty) return false;
    const line = state.doc.lineAt(sel.head);
    if (sel.head !== line.to) return false;
    if (!/^\s{0,3}>\s*\[!FILE\](?:\s|$)/i.test(line.text)) return false;
    // 两个换行：一个空行结束引用块，一个作为新段落行（光标落在其后）
    const insert = '\n\n';
    view.dispatch({
      changes: { from: sel.head, insert },
      selection: { anchor: sel.head + insert.length },
      scrollIntoView: true,
      userEvent: 'input',
    });
    return true;
  }

  private buildKeymapBindings() {
    const run = (id: string) => () => {
      void this.executeCommand(id);
      return true;
    };
    return [
      // 斜杠命令菜单：放在最前，菜单未打开时返回 false 交给后续按键处理
      {
        key: 'ArrowDown',
        run: () => this.slash?.moveActive(1) ?? false,
      },
      {
        key: 'ArrowUp',
        run: () => this.slash?.moveActive(-1) ?? false,
      },
      {
        key: 'Enter',
        run: () => this.slash?.acceptActive() ?? false,
      },
      // 文件块行尾回车：结束引用块并在空行后新建普通段落（避免 markdown 自动续写 `> ` 变成引用块）
      {
        key: 'Enter',
        run: (target: EditorView) => this.handleFileBlockEnter(target),
      },
      {
        key: 'Tab',
        run: () => this.slash?.acceptActive() ?? false,
      },
      {
        key: 'Escape',
        run: () => this.slash?.closeIfOpen() ?? false,
      },
      {
        key: 'F3',
        run: () => {
          if (!this.searchEl.isOpen()) return false;
          this.searchController.step(1);
          return true;
        },
      },
      {
        key: 'Shift-F3',
        run: () => {
          if (!this.searchEl.isOpen()) return false;
          this.searchController.step(-1);
          return true;
        },
      },
      { key: 'F8', run: run('view.focus') },
      { key: 'F9', run: run('view.typewriter') },
      { key: 'F10', run: run('view.activeLine') },
      { key: 'F11', run: run('view.fullscreen') },
      { key: 'Mod-Shift-o', run: run('view.outline') },
      { key: 'Mod-Shift-a', run: run('view.ai') },
      { key: 'Mod-0', run: run('para.paragraph') },
      { key: 'Mod-1', run: run('para.h1') },
      { key: 'Mod-2', run: run('para.h2') },
      { key: 'Mod-3', run: run('para.h3') },
      { key: 'Mod-4', run: run('para.h4') },
      { key: 'Mod-5', run: run('para.h5') },
      { key: 'Mod-6', run: run('para.h6') },
      { key: 'Mod-b', run: run('fmt.bold') },
      { key: 'Mod-i', run: run('fmt.italic') },
      { key: 'Mod-u', run: run('fmt.underline') },
      { key: 'Mod-k', run: run('fmt.link') },
      { key: 'Mod-t', run: run('para.table') },
      { key: 'Mod-Shift-k', run: run('para.code') },
      { key: 'Mod-Shift-c', run: run('edit.copyMarkdown') },
      { key: 'Mod-=', run: run('para.headingUp') },
      { key: 'Mod--', run: run('para.headingDown') },
      { key: 'Mod-Shift-`', run: run('fmt.code') },
      { key: 'Ctrl-Shift-`', run: run('fmt.strike') },
      { key: 'Mod-Shift-x', run: run('fmt.strike') },
      { key: 'Mod-Shift-h', run: run('fmt.highlight') },
      { key: 'Mod-Shift-l', run: run('fmt.wikilink') },
      { key: 'Mod-Shift-]', run: run('para.bulletList') },
      { key: 'Mod-Shift-[', run: run('para.orderedList') },
      { key: 'Mod-Alt-x', run: run('para.taskList') },
      { key: 'Mod-Shift-q', run: run('para.quote') },
      { key: 'Mod-Shift-8', run: run('para.bulletList') },
      { key: 'Mod-Shift-7', run: run('para.orderedList') },
      { key: 'Mod-Shift-9', run: run('para.taskList') },
      { key: 'Mod-Shift-m', run: run('para.math') },
      { key: 'Mod-Alt-m', run: run('para.math') },
      { key: 'Mod-Alt-r', run: run('para.footnote') },
      { key: 'Mod-\\', run: run('fmt.clear') },
      { key: 'Mod-Alt-ArrowUp', run: run('edit.addCursorAbove') },
      { key: 'Mod-Alt-ArrowDown', run: run('edit.addCursorBelow') },
      { key: 'Mod-d', run: run('edit.selectNextOccurrence') },
      { key: 'Alt-Shift-ArrowUp', run: run('block.moveUp') },
      { key: 'Alt-Shift-ArrowDown', run: run('block.moveDown') },
      {
        key: 'Mod-/',
        run: () => {
          this.setMode(this._options.mode === 'source' ? 'live' : 'source');
          return true;
        },
      },
      {
        key: 'Mod-e',
        run: () => {
          this.setMode(this._options.mode === 'reading' ? 'live' : 'reading');
          return true;
        },
      },
    ];
  }

  private livePreviewExtensions(): Extension {
    if (this._options.mode === 'reading') return [];
    const paragraphLines = paragraphLinesExtension();
    if (!(this._options.mode === 'live' && this._options.livePreview)) return [paragraphLines];
    return [
      paragraphLines,
      livePreviewExtension({
        enabled: () => this._options.mode === 'live' && this._options.livePreview,
        isSlashMenuOpen: () => this.slash?.isOpen() ?? false,
        resolveEmbed: (target) => this._options.resolveEmbed?.(target, this),
        resolveLink: (target) => this._options.resolveLink?.(target, this),
        resolveFile: (target) => this._options.resolveFile?.(target, this),
        onLinkClick: (target, event) => this.handleLinkClick(target, event),
        onFileDownload: (file, event) => this.handleFileDownload(file, event),
        onFileClick: (file, event) => this.handleFileClick(file, event),
        mermaidTheme: () => this._options.mermaidTheme,
        locale: () => this._options.locale,
        customBlocks: () => this.getCustomBlockDefinitions(),
        editor: this,
        uploadImage: (file, onProgress) => this.uploadImage(file, onProgress),
        canUploadImage: () => typeof this._options.uploadImage === 'function',
        uploadFile: (file, onProgress) => this.uploadFile(file, onProgress),
        canUploadFile: () => typeof this._options.uploadFile === 'function',
        uploadVideo: (file, onProgress) => this.uploadVideo(file, onProgress),
        canUploadVideo: () => typeof this._options.uploadVideo === 'function',
        onCustomBlockRefresh: () => this.refreshCustomBlockViews(),
        onDiagramContextMenu: (payload) => {
          if (!this._options.contextMenu || this._options.mode === 'reading') return;
          this.openDiagramContextMenu(payload);
        },
      }),
      ...headingFoldExtension,
    ];
  }

  private editableExtensions(): Extension {
    return [
      EditorState.readOnly.of(Boolean(this._options.readonly)),
      EditorView.editable.of(!this._options.readonly),
      // 兜底拦截所有绕过 CM 原生输入的自定义 view.dispatch 修改（只放行 setValue 程序写入）
      EditorState.changeFilter.of((tr) => !tr.startState.readOnly || !tr.docChanged || tr.annotation(Transaction.userEvent) === 'input.setValue'),
    ];
  }

  private typographyExtensions(): Extension {
    return typographyExtension(() => ({
      enabled: this._options.chineseTypography && !this._options.readonly,
      smartPunctuation: this._options.smartPunctuation,
      autoPair: this._options.autoPair,
      autoPairChinese: this._options.autoPairChinese,
    }));
  }

  private registerDefaultCommands(): void {
    registerDefaultCommands(this, this.commands);
  }

  private registerDefaultSlashCommands(): void {
    registerDefaultSlashCommands(this);
  }

  private bindComponents(): void {
    this.toolbarEl.onCommand = (id, payload) => {
      void this.executeCommand(id, payload);
    };
    this.outlineEl.onSelect = (heading) => this.outlineController.gotoHeading(heading);
    this.outlineBackdropEl.addEventListener('click', (event) => {
      event.preventDefault();
      this.setOutlineCollapsed(true);
    });
    this.outlineRevealEl.addEventListener('mousedown', (event) => event.preventDefault());
    this.outlineRevealEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggleOutlineCollapsed();
    });
    this.railEl.onSelect = (heading) => this.outlineController.gotoHeading(heading);
    this.railEl.onJump = (pos) => this.outlineController.jumpToPosition(pos);
    this.railEl.onCopy = (text) => {
      navigator.clipboard?.writeText(text).catch(() => undefined);
    };
    this.paletteEl.onSelect = (item) => {
      void this.executeCommand(item.id);
    };
    this.paletteEl.onClose = () => this.focusEditor();
    this.aiEl.onClose = () => {
      this.toggleAi(false);
      this.focusEditor();
    };
    this.aiEl.onAfterClose = () => this.focusEditor();
    this.aiEl.onUndo = () => {
      void this.executeCommand('edit.undo');
    };
    this.aiEl.onRequestInput = (title, placeholder) => this.promptText({ title, placeholder });
    this.aiSelectionToolbarEl.addEventListener('mousedown', (event) => event.preventDefault(), {
      signal: this.lifecycleAbort.signal,
    });
    this.aiSelectionToolbarEl.addEventListener(
      'click',
      (event) => {
        const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-ai-selection-action]');
        if (!btn) return;
        event.preventDefault();
        event.stopPropagation();
        this.runAiSelectionAction(btn.dataset.aiSelectionAction || '');
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.contextMenuEl.onSelect = (item) => {
      if (!item.command) return;
      if (item.command.startsWith('diagram.')) {
        void this.runDiagramMenuAction(item.command, item.payload as DiagramContextMenuPayload | undefined);
        return;
      }
      void this.executeCommand(item.command, item.payload);
    };
    this.readingHost.addEventListener('click', this.readingClickHandler, {
      signal: this.lifecycleAbort.signal,
    });
    const scrollAbort = { passive: true, signal: this.lifecycleAbort.signal };
    this.view?.scrollDOM.addEventListener(
      'scroll',
      () => {
        this.updateAbstractScrollVisibility();
        this.scheduleAiSelectionToolbarUpdate();
      },
      scrollAbort,
    );
    this.readingHost.addEventListener('scroll', () => this.updateAbstractScrollVisibility(), scrollAbort);
    window.addEventListener('resize', () => this.scheduleAiSelectionToolbarUpdate(), { passive: true, signal: this.lifecycleAbort.signal });
    let titleComposing = false;
    const commitTitleInput = () => {
      const raw = this.titleInputEl.textContent || '';
      const next = raw.replace(/[\r\n]+/g, ' ');
      if (next !== raw) {
        this.titleInputEl.textContent = next;
        const range = document.createRange();
        range.selectNodeContents(this.titleInputEl);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      this.syncTitleInputEmptyState();
      this.setTitle(next);
    };
    this.titleInputEl.addEventListener(
      'compositionstart',
      () => {
        titleComposing = true;
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.titleInputEl.addEventListener(
      'compositionend',
      () => {
        titleComposing = false;
        commitTitleInput();
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.titleInputEl.addEventListener(
      'input',
      () => {
        // 输入法组合期间不触发中间态标题更新，待 compositionend 后统一提交
        if (titleComposing) return;
        commitTitleInput();
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.titleInputEl.addEventListener(
      'beforeinput',
      (event) => {
        if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') event.preventDefault();
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.titleInputEl.addEventListener(
      'paste',
      (event) => {
        event.preventDefault();
        const text = (event.clipboardData?.getData('text/plain') || '').replace(/[\r\n]+/g, ' ');
        if (!text || this._options.readonly || this._options.mode === 'reading') return;
        if (!document.execCommand('insertText', false, text)) {
          this.titleInputEl.textContent = (this.titleInputEl.textContent || '') + text;
          commitTitleInput();
        }
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.titleInputEl.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        // 标题单行输入：回车移动到下一区域——同时启用摘要区时聚焦摘要区，否则聚焦正文开头
        event.preventDefault();
        event.stopPropagation();
        if (this._options.readonly || this._options.mode === 'reading') return;
        if (this._options.abstractBlock && this.abstractBlockEl && !this.abstractBlockEl.hidden) {
          const len = this.abstractInputEl.value.length;
          this.abstractInputEl.focus();
          this.abstractInputEl.setSelectionRange(len, len);
          return;
        }
        const view = this.view;
        if (!view) return;
        view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
        view.focus();
      },
      { signal: this.lifecycleAbort.signal },
    );
    let abstractComposing = false;
    this.abstractInputEl.addEventListener(
      'compositionstart',
      () => {
        abstractComposing = true;
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.abstractInputEl.addEventListener(
      'compositionend',
      () => {
        abstractComposing = false;
        this.setAbstract(this.abstractInputEl.value);
        this.layoutAbstractInput();
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.abstractInputEl.addEventListener(
      'input',
      () => {
        if (abstractComposing) return;
        this.setAbstract(this.abstractInputEl.value);
        this.layoutAbstractInput();
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.abstractInputEl.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
        // 摘要区：Enter 把焦点送到正文开头，Shift+Enter 保留换行（与常见在线文档一致）
        event.preventDefault();
        event.stopPropagation();
        if (this._options.readonly || this._options.mode === 'reading') return;
        const view = this.view;
        if (!view) return;
        view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
        view.focus();
      },
      { signal: this.lifecycleAbort.signal },
    );
    window.addEventListener(
      'resize',
      () => {
        this.layoutAbstractInput();
      },
      { signal: this.lifecycleAbort.signal },
    );
    this.abstractToggleEl.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        this.toggleAbstractCollapsed();
      },
      { signal: this.lifecycleAbort.signal },
    );
  }

  private bindEvents(): void {
    const signal = this.lifecycleAbort.signal;
    this.host.addEventListener('keydown', this.globalKeyHandler, { signal });
    document.addEventListener('fullscreenchange', this.fullscreenChangeHandler, { signal });
    this.editorHost.addEventListener('contextmenu', this.onEditorContextMenu, { signal });
    this.readingHost.addEventListener('contextmenu', this.onReadingContextMenu, { signal });
    this.readingHost.addEventListener('scroll', this.readingScrollHandler, { passive: true, signal });
    this.outlineEl.setLocale(this._options.locale);
    this.railEl.setLocale(this._options.locale);
    this.searchEl.setLocale(this._options.locale);
    this.paletteEl.setLocale(this._options.locale);
    this.aiEl.setLocale(this._options.locale);
    this.statusEl.setLocale(this._options.locale);
    this.emojiPickerEl.setLocale(this._options.locale);
    this.emojiPickerEl.setGroups(this._options.emojiGroups);
    this.tablePickerEl.setLocale(this._options.locale);
    this.promptEl.setLocale(this._options.locale);
    this.aiEl.setPrompts(this._options.aiPrompts);
    this.aiEl.setConfigSummary(this._options.aiConfig);
    this.aiEl.setDocumentMetaAvailability({
      titleBlock: this._options.titleBlock,
      abstractBlock: this._options.abstractBlock,
    });
    this.statusEl.setLocale(this._options.locale);
    this.statusEl.onToggleMode = () => {
      this.toggleFocusMode();
    };
  }

  /* ================================================================ */
  /* 事件系统                                                          */
  /* ================================================================ */

  on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void {
    let set = this.listeners[type] as Set<(detail: InkMarkEventMap[K]) => void> | undefined;
    if (!set) {
      set = new Set();
      (this.listeners as Record<typeof type, typeof set>)[type] = set;
    }
    set.add(handler);
    return () => set!.delete(handler);
  }

  emit<K extends keyof InkMarkEventMap>(type: K, detail: InkMarkEventMap[K]): void {
    const set = this.listeners[type] as Set<(detail: InkMarkEventMap[K]) => void> | undefined;
    set?.forEach((handler) => {
      try {
        handler(detail);
      } catch (error) {
        console.error('[ink-mark] listener error', error);
      }
    });
    try {
      this.host.dispatchEvent(
        new CustomEvent(`ink:${type}`, {
          detail,
          bubbles: true,
          composed: true,
        }),
      );
    } catch (error) {
      reportError(`emit:${type}`, error);
    }
  }

  /* ================================================================ */
  /* 配置与主题                                                        */
  /* ================================================================ */

  configure(partial: InkMarkPartialOptions): void {
    if (this.destroyed) return;
    const prev = { ...this._options, aiConfig: { ...this._options.aiConfig } };
    const next = normalizeOptions(partial, this._options);
    const aiConfigChanged = !sameAiConfig(prev.aiConfig, next.aiConfig);
    this._options = next;

    // 内容
    if (partial.value !== undefined) {
      if (!this.view) {
        this._options.value = partial.value;
      } else if (this.docDiffersFrom(partial.value)) {
        this.replaceDoc(partial.value, true);
      }
    }
    // 只读 / 可编辑
    if (prev.readonly !== next.readonly) {
      this.view?.dispatch({
        effects: this.compartments.editable.reconfigure(this.editableExtensions()),
      });
    }
    // 行号
    if (prev.lineNumbers !== next.lineNumbers) {
      this.view?.dispatch({
        effects: this.compartments.lineNumbers.reconfigure(next.lineNumbers ? lineNumbers() : []),
      });
    }
    // 自动换行
    if (prev.lineWrapping !== next.lineWrapping) {
      this.view?.dispatch({
        effects: this.compartments.lineWrapping.reconfigure(next.lineWrapping ? EditorView.lineWrapping : []),
      });
    }
    // 当前行高亮
    if (prev.highlightActiveLine !== next.highlightActiveLine) {
      this.view?.dispatch({
        effects: this.compartments.activeLine.reconfigure(next.highlightActiveLine ? highlightActiveLine() : []),
      });
    }
    // 专注模式 / 打字机模式
    if (prev.focusMode !== next.focusMode) {
      this.view?.dispatch({
        effects: this.compartments.focusMode.reconfigure(next.focusMode ? focusModeExtension() : []),
      });
    }
    if (prev.typewriter !== next.typewriter || prev.typewriterRatio !== next.typewriterRatio) {
      this.view?.dispatch({
        effects: this.compartments.typewriter.reconfigure(
          next.typewriter ? typewriterExtension(next.typewriterRatio) : [],
        ),
      });
    }
    // 占位文本
    if (prev.placeholder !== next.placeholder) {
      this.view?.dispatch({
        effects: this.compartments.placeholder.reconfigure(placeholder(next.placeholder)),
      });
    }
    // 中文排版/输入法
    if (
      prev.chineseTypography !== next.chineseTypography ||
      prev.smartPunctuation !== next.smartPunctuation ||
      prev.autoPair !== next.autoPair ||
      prev.autoPairChinese !== next.autoPairChinese ||
      prev.readonly !== next.readonly
    ) {
      this.view?.dispatch({
        effects: this.compartments.typography.reconfigure(this.typographyExtensions()),
      });
    }
    // 实时预览
    if (
      prev.livePreview !== next.livePreview ||
      prev.mode !== next.mode ||
      prev.resolveEmbed !== next.resolveEmbed ||
      prev.resolveLink !== next.resolveLink ||
      prev.mermaidTheme !== next.mermaidTheme ||
      prev.readonly !== next.readonly
    ) {
      this.view?.dispatch({
        effects: this.compartments.livePreview.reconfigure(this.livePreviewExtensions()),
      });
    }
    // 主题（传入旧主题，确保旧 class 被正确移除并触发 theme-change）
    if (prev.theme !== next.theme) {
      this.applyTheme(next.theme, false, prev.theme);
    }
    // 视图模式
    if (prev.mode !== next.mode) {
      this.applyMode(next.mode, false);
      this.emit('mode-change', { mode: next.mode });
      this._options.onModeChange?.(next.mode, this);
    }
    // 可由 configure()/专用 toggle 共同触发的状态事件
    if (prev.focusMode !== next.focusMode) this.emit('focus-change', { focusMode: next.focusMode });
    if (prev.typewriter !== next.typewriter) this.emit('typewriter-change', { typewriter: next.typewriter });
    if (prev.highlightActiveLine !== next.highlightActiveLine) {
      this.emit('active-line-change', { highlightActiveLine: next.highlightActiveLine });
    }
    if (prev.outline !== next.outline) this.emit('outline-change', { outline: next.outline });
    if (prev.outlineMode !== next.outlineMode) this.emit('outline-mode-change', { mode: next.outlineMode });
    if (prev.outlineCollapsed !== next.outlineCollapsed) {
      this.emit('outline-collapse-change', { collapsed: next.outlineCollapsed });
    }
    if (prev.outlineRailSide !== next.outlineRailSide) {
      this.emit('outline-rail-side-change', { side: next.outlineRailSide, visible: next.outlineRail });
    }
    if (prev.outlineRail !== next.outlineRail) {
      this.emit('outline-rail-side-change', { side: next.outlineRailSide, visible: next.outlineRail });
    }
    if (
      prev.footer !== next.footer ||
      prev.footerItems.join('|') !== next.footerItems.join('|')
    ) {
      this.emit('footer-change', { footer: next.footer, items: [...next.footerItems] });
    }
    if (prev.aiOpen !== next.aiOpen) this.emit('ai-toggle', { open: next.aiOpen });
    if (partial.title !== undefined && prev.title !== next.title) {
      // 先同步输入框，保证回调读取 DOM 时已是新标题
      this.syncTitleBlockDom();
      this.emit('title-change', { title: next.title });
      this._options.onTitleChange?.(next.title, this);
    }
    if (partial.abstract !== undefined && prev.abstract !== next.abstract) {
      this.syncAbstractBlockDom();
      this.emit('abstract-change', { abstract: next.abstract });
      this._options.onAbstractChange?.(next.abstract, this);
    }
    if (prev.abstractCollapsed !== next.abstractCollapsed) {
      this.emit('abstract-collapse-change', { collapsed: next.abstractCollapsed });
    }
    // 自定义 CSS
    if (prev.customCss !== next.customCss) {
      this.applyCustomCss(next.customCss || '');
    }
    // 标签/语言
    if (prev.locale !== next.locale) {
      this.outlineEl.setLocale(next.locale);
      this.railEl.setLocale(next.locale);
      this.searchEl.setLocale(next.locale);
      this.paletteEl.setLocale(next.locale);
      this.aiEl.setLocale(next.locale);
      this.emojiPickerEl.setLocale(next.locale);
      this.tablePickerEl.setLocale(next.locale);
      this.promptEl.setLocale(next.locale);
      this.statusEl.setLocale(next.locale);
    }
    if (partial.emojiGroups !== undefined) {
      this.emojiPickerEl.setGroups(next.emojiGroups);
    }
    if (aiConfigChanged) {
      this.aiEl.setConfigSummary(next.aiConfig);
    }
    if (partial.aiPrompts) {
      this.aiEl.setPrompts(next.aiPrompts);
    }
    if (prev.titleBlock !== next.titleBlock || prev.abstractBlock !== next.abstractBlock) {
      this.aiEl.setDocumentMetaAvailability({
        titleBlock: next.titleBlock,
        abstractBlock: next.abstractBlock,
      });
    }
    if (prev.contextMenu && !next.contextMenu) {
      this.contextMenuEl?.close();
    }
    const changed = new Set<string>(Object.keys(partial));
    this.applyOptionsToDom();
    this.updateAbstractScrollVisibility();
    if (
      [
        'outline',
        'outlineMode',
        'outlineCollapsed',
        'outlineWidth',
        'footer',
        'outlineRail',
        'outlineRailSide',
        'titleBlock',
        'abstractBlock',
        'abstractCollapsed',
      ].some((key) => changed.has(key))
    ) {
      requestAnimationFrame(() => {
        this.layoutAbstractInput();
        this.view?.requestMeasure();
      });
    }
    // 仅按变更字段刷新，避免改主题/字号等触发全文扫描（大纲/字数统计）
    if (
      [
        'toolbar',
        'locale',
        'readonly',
        'mode',
        'focusMode',
        'typewriter',
        'highlightActiveLine',
        'lineWidth',
        'outline',
        'outlineMode',
        'outlineCollapsed',
        'outlineRail',
        'aiOpen',
        'contextMenu',
        'livePreview',
      ].some((key) => changed.has(key))
    ) {
      this.renderToolbar();
    }
    // value 变更已由 replaceDoc 刷新大纲/统计，这里避免重复全文扫描
    if (['mode', 'locale', 'outline', 'outlineRail', 'outlineWidth', 'outlineRailLength'].some((key) => changed.has(key))) {
      if (this.isLargeDoc()) this.scheduleOutlineRefresh(40);
      else this.outlineController.refresh();
    }
    if (['mode', 'theme', 'locale', 'focusMode', 'typewriter'].some((key) => changed.has(key))) {
      if (this.isLargeDoc()) this.scheduleStatsUpdate(90);
      else this.outlineController.updateStats();
    }
    // 阅读模式在主题/CSS 变化后重新渲染
    if (
      next.mode === 'reading' &&
      (prev.customCss !== next.customCss ||
        prev.resolveEmbed !== next.resolveEmbed ||
        prev.resolveLink !== next.resolveLink ||
        prev.mermaidTheme !== next.mermaidTheme ||
        prev.highlightCode !== next.highlightCode ||
        prev.justify !== next.justify ||
        prev.locale !== next.locale)
    ) {
      void this.readingController.render();
    }
  }

  private applyOptionsToDom(): void {
    const o = this._options;
    this.rootEl.classList.toggle('ink-ai-open', Boolean(o.aiOpen));
    this.rootEl.classList.toggle('ink-outline-hidden', !o.outline);
    this.rootEl.classList.toggle('outline-left', o.outlineMode === 'left');
    this.rootEl.classList.toggle('outline-right', o.outlineMode === 'right');
    this.rootEl.classList.toggle('outline-floating', o.outlineMode === 'floating');
    this.rootEl.classList.toggle('ink-outline-collapsed', Boolean(o.outline) && Boolean(o.outlineCollapsed));
    this.rootEl.classList.toggle('ink-footer-hidden', !o.footer);
    this.rootEl.classList.toggle('ink-rail-right', o.outlineRailSide === 'right');
    this.rootEl.classList.toggle('ink-focused', Boolean(o.focusMode));
    this.rootEl.classList.toggle('ink-justify', Boolean(o.justify));
    this.rootEl.classList.toggle('ink-typewriter', Boolean(o.typewriter));
    this.rootEl.classList.toggle('ink-readonly', Boolean(o.readonly));
    this.rootEl.classList.toggle('ink-has-title-block', Boolean(o.titleBlock));
    this.rootEl.classList.toggle('ink-has-abstract-block', Boolean(o.abstractBlock));
    this.rootEl.classList.toggle(`mode-${o.mode}`, true);
    this.applyLineWidth();
    this.syncTitleBlockDom();
    this.syncAbstractBlockDom();
    this.rootEl.style.setProperty('--ink-outline-width', `${o.outlineWidth}px`);
    if (typeof o.fontSize === 'number' && o.fontSize > 0) {
      this.rootEl.style.setProperty('--ink-font-size', `${o.fontSize}px`);
    } else {
      this.rootEl.style.removeProperty('--ink-font-size');
    }
    this.toolbarEl.hidden = o.toolbar === false || (Array.isArray(o.toolbar) && o.toolbar.length === 0);
    this.outlinePane.hidden = !o.outline || Boolean(o.outlineCollapsed);
    this.outlineEl.setCollapsed(Boolean(o.outlineCollapsed));
    this.outlineEl.setSide(o.outlineMode);
    this.railEl.hidden = !o.outlineRail;
    this.railEl.setSide(o.outlineRailSide);
    this.railEl.setTickLength(o.outlineRailLength || 'uniform');
    this.syncOutlineRevealButton();
    this.statusEl.hidden = !o.footer;
    this.statusEl.setItems(o.footerItems);
    this.syncFooterItems();
    this.applyCustomCss(o.customCss || '');
    this.aiEl.setOpen(Boolean(o.aiOpen));
    if (typeof o.placeholder === 'string') {
      this.editorHost.dataset.placeholder = o.placeholder;
    }
  }

  /* ================================================================ */
  /* 主题系统                                                          */
  /* ================================================================ */

  /** 全部子组件宿主（用于同步 data-ink-theme 主题作用域属性） */
  private subcomponentHosts(): HTMLElement[] {
    const targets: HTMLElement[] = [];
    const components: Array<HTMLElement | undefined> = [
      this.toolbarEl,
      this.outlineEl,
      this.railEl,
      this.statusEl,
      this.searchEl,
      this.paletteEl,
      this.aiEl,
      this.slashEl,
      this.emojiPickerEl,
      this.tablePickerEl,
      this.promptEl,
      this.contextMenuEl,
    ];
    for (const el of components) if (el) targets.push(el);
    return targets;
  }

  private applyTheme(theme: string, initial: boolean, previousOverride?: string): void {
    const previous = previousOverride ?? this._options.theme;
    const next = (theme || '').trim();
    // 主题 class 只加在主宿主与 .ink-root：子组件宿主不加主题 class，避免主 Shadow DOM 中的主题变量
    // 规则（如 .ink-theme-default { --ink-... }）命中子组件宿主而重置局部变量覆盖
    const classTargets = [this.host, this.rootEl];
    for (const el of classTargets) {
      if (previous) el.classList.remove(previous);
      if (next) el.classList.add(next);
    }
    this.host.dataset.inkTheme = next;
    this.rootEl.dataset.theme = next;
    // data-ink-theme 同步到主宿主、.ink-root 与全部子组件宿主：便于在 `customCss` / `addStyle` 中用统一选择器
    // `:host([data-ink-theme="主题名"]) ...` 编写主题专属样式与布局（覆盖主组件与全部子组件 Shadow DOM）
    for (const el of [this.rootEl, ...this.subcomponentHosts()]) {
      if (next) el.dataset.inkTheme = next;
      else if (el !== this.host) delete el.dataset.inkTheme;
    }
    if (!next) delete this.host.dataset.inkTheme;
    this._options.theme = next;
    if (!initial) {
      if (previous !== next) {
        this.emit('theme-change', { theme: next, previous });
        this._options.onThemeChange?.(next, this);
        this.outlineController.updateStats();
        if (this._options.mode === 'reading') void this.readingController.render();
      }
    }
  }

  getTheme(): string {
    return this._options.theme;
  }

  setTheme(theme: string): void {
    this.applyTheme(theme, false);
  }

  /* ================================================================ */
  /* 视图模式                                                          */
  /* ================================================================ */

  applyMode(mode: InkMarkMode, emitEvent: boolean): void {
    const previous = this._options.mode;
    this.contextMenuEl?.close();
    this._options.mode = mode;
    this.rootEl.classList.remove('mode-live', 'mode-source', 'mode-reading');
    this.rootEl.classList.add(`mode-${mode}`);
    this.syncTitleBlockDom();
    this.syncAbstractBlockDom();
    this.updateAbstractScrollVisibility();
    requestAnimationFrame(() => this.updateAbstractScrollVisibility());
    this.mainScrollbars?.setActive(mode === 'reading' ? this.readingHost : (this.view?.scrollDOM ?? null));
    if (mode === 'reading') {
      this.editorHost.hidden = true;
      this.readingHost.hidden = false;
      this.closeSearch(false);
      this.slash?.hide();
      void this.readingController.render();
    } else {
      this.readingHost.hidden = true;
      this.editorHost.hidden = false;
      // 从阅读模式返回时强制刷新装饰层
      this.view?.dispatch({
        effects: this.compartments.livePreview.reconfigure(this.livePreviewExtensions()),
      });
      requestAnimationFrame(() => {
        this.view?.requestMeasure();
        if (this._options.mode === 'live' || this._options.mode === 'source') this.view?.focus();
      });
    }
    this.renderToolbar();
    this.scheduleAiSelectionToolbarUpdate();
    if (this.isLargeDoc()) {
      this.scheduleOutlineRefresh(40);
      this.scheduleStatsUpdate(90);
    } else {
      this.outlineController.updateStats();
      this.outlineController.refresh();
    }
    if (emitEvent && previous !== mode) {
      this.emit('mode-change', { mode });
      this._options.onModeChange?.(mode, this);
    }
  }

  getMode(): InkMarkMode {
    return this._options.mode;
  }

  setMode(mode: InkMarkMode): void {
    if (mode !== 'live' && mode !== 'source' && mode !== 'reading') return;
    if (this._options.mode === mode) return;
    this.applyMode(mode, true);
  }

  /* ================================================================ */
  /* 行宽                                 */
  /* ================================================================ */

  private applyLineWidth(): void {
    const widths: InkMarkLineWidth[] = ['narrow', 'standard', 'wide', 'full'];
    for (const w of widths) this.rootEl.classList.toggle(`ink-width-${w}`, this._options.lineWidth === w);
  }

  getLineWidth(): InkMarkLineWidth {
    return this._options.lineWidth;
  }

  setLineWidth(width: InkMarkLineWidth): void {
    if (width !== 'narrow' && width !== 'standard' && width !== 'wide' && width !== 'full') return;
    if (this._options.lineWidth === width) return;
    this._options.lineWidth = width;
    this.applyLineWidth();
    this.emit('line-width-change', { width });
    this.renderToolbar();
    requestAnimationFrame(() => this.view?.requestMeasure());
  }

  /* ================================================================ */
  /* CodeMirror 更新回调                                               */
  /* ================================================================ */

  private handleUpdate(update: ViewUpdate): void {
    if (this.destroyed) return;
    if (update.docChanged) {
      if (!this.silent) {
        // 注意：这里直接读取 update.state，避免 getValue 内的表格提交在 update 过程中再次 dispatch
        const value = update.state.doc.toString();
        this.emit('change', { value });
        this._options.onChange?.(value, this);
      }
      if (!this.silent) {
        this.scheduleOutlineRefresh();
        this.scheduleStatsUpdate();
      }
      if (this.searchController?.isOpen()) this.searchController.scheduleRefresh();
    }
    if (update.selectionSet) {
      this.emitSelection();
      this.outlineController.updateActive();
      this.updateAiContextState();
      this.scheduleStatsUpdate();
    } else if (update.docChanged) {
      this.updateAiContextState();
    }
    if (update.selectionSet || update.docChanged) {
      this.scheduleToolbarSync();
      this.scheduleAiSelectionToolbarUpdate();
    }
    this.blockOps?.onViewUpdate();
    this.slash?.update(update);
  }

  private emitSelection(): void {
    if (!this.view) return;
    const range = this.view.state.selection.main;
    const detail = {
      from: range.from,
      to: range.to,
      text: this.view.state.doc.sliceString(range.from, range.to),
    };
    this.emit('selection-change', detail);
    this._options.onSelectionChange?.(detail, this);
  }

  private isLargeDoc(length?: number): boolean {
    const len = length ?? this.view?.state.doc.length ?? this._options.value.length;
    return len > LARGE_DOC_ASYNC_THRESHOLD;
  }

  private clearOutlineStatsTimers(): void {
    if (this.outlineTimer) {
      clearTimeout(this.outlineTimer);
      this.outlineTimer = null;
    }
    if (this.statsTimer) {
      clearTimeout(this.statsTimer);
      this.statsTimer = null;
    }
  }

  private scheduleOutlineRefresh(delayOverride?: number): void {
    if (this.outlineTimer) clearTimeout(this.outlineTimer);
    const base = Math.max(40, this._options.debounce);
    const delay = delayOverride ?? (this.isLargeDoc() ? Math.max(base, 260) : base);
    this.outlineTimer = setTimeout(() => {
      this.outlineTimer = null;
      if (!this.destroyed) this.outlineController.refresh();
    }, delay);
  }

  private scheduleStatsUpdate(delayOverride?: number): void {
    if (this.statsTimer) clearTimeout(this.statsTimer);
    const base = Math.max(60, this._options.debounce);
    const delay = delayOverride ?? (this.isLargeDoc() ? Math.max(base, 420) : base);
    this.statsTimer = setTimeout(() => {
      this.statsTimer = null;
      if (!this.destroyed) this.outlineController.updateStats();
    }, delay);
  }

  /* ================================================================ */
  /* 公共值 / 选区 API                                                 */
  /* ================================================================ */

  /** 提交可能尚未写入的表格编辑（失焦提交） */
  private commitPendingTable(): void {
    const active = this.shadowRoot.activeElement as HTMLElement | null;
    if (!active) return;
    const wrapper = active.closest?.('.ink-table-widget') as (HTMLElement & { __inkCommitTable?: () => void }) | null;
    if (wrapper?.__inkCommitTable) {
      wrapper.__inkCommitTable();
    }
  }

  /** 同步标题 contenteditable 的空态（供 CSS 显示占位文案） */
  private syncTitleInputEmptyState(): void {
    this.titleInputEl.toggleAttribute('data-empty', !(this.titleInputEl.textContent || ''));
  }

  /** 同步文章标题块 DOM 状态（显隐 / 只读 / 占位与无障碍文案 / 输入值） */
  private syncTitleBlockDom(): void {
    if (!this.titleBlockEl || !this.titleInputEl) return;
    const o = this._options;
    const readOnly = Boolean(o.readonly) || o.mode === 'reading';
    this.titleBlockEl.hidden = !o.titleBlock;
    this.titleInputEl.setAttribute('contenteditable', readOnly ? 'false' : 'true');
    this.titleInputEl.setAttribute('aria-readonly', String(readOnly));
    this.titleInputEl.dataset.placeholder = t('请输入标题', 'Untitled', o.locale);
    this.titleInputEl.setAttribute('aria-label', t('文章标题', 'Document title', o.locale));
    if ((this.titleInputEl.textContent || '') !== o.title) this.titleInputEl.textContent = o.title;
    this.syncTitleInputEmptyState();
  }

  /** 获取文章标题块内容（与正文 value 分离） */
  getTitle(): string {
    return this._options.title;
  }

  /** 设置文章标题块内容；emit=false 时不触发 title-change / onTitleChange */
  setTitle(title: string, emitChange = true): void {
    const next = (typeof title === 'string' ? title : String(title ?? '')).replace(/[\r\n]+/g, ' ');
    if (this._options.title === next) {
      if (this.titleInputEl && (this.titleInputEl.textContent || '') !== next) {
        this.titleInputEl.textContent = next;
        this.syncTitleInputEmptyState();
      }
      return;
    }
    this._options.title = next;
    if (this.titleInputEl && (this.titleInputEl.textContent || '') !== next) {
      this.titleInputEl.textContent = next;
      this.syncTitleInputEmptyState();
    }
    if (emitChange) {
      this.emit('title-change', { title: next });
      this._options.onTitleChange?.(next, this);
    }
  }

  /**
   * 根据内容自动调整摘要 textarea 高度：
   * - 展开态：受 --ink-abstract-max-height 限制，超出内部滚动；
   * - 收起态：限制为 --ink-abstract-collapsed-height（默认约 2 行），隐藏溢出；
   * - 仅当内容高度超过收起高度时显示「展开 / 收起」按钮。
   */
  private layoutAbstractInput(): void {
    const ta = this.abstractInputEl;
    if (!ta || !this.abstractBlockEl || this.abstractBlockEl.hidden || !ta.isConnected) return;
    const collapsed = Boolean(this._options.abstractCollapsed);
    // 临时切换到收起态读取收起高度，再恢复目标状态并读取展开态上限
    ta.classList.add('is-collapsed');
    const collapsedMax = parseFloat(getComputedStyle(ta).maxHeight);
    ta.classList.toggle('is-collapsed', collapsed);
    const activeMax = parseFloat(getComputedStyle(ta).maxHeight);
    const prevTop = ta.scrollTop;
    ta.style.height = 'auto';
    const contentHeight = ta.scrollHeight;
    const hasActiveMax = Number.isFinite(activeMax) && activeMax > 0;
    const limit = hasActiveMax ? activeMax : contentHeight;
    const height = Math.min(contentHeight, limit);
    ta.style.height = `${Math.max(height, 1)}px`;
    ta.style.overflowY = !collapsed && hasActiveMax && contentHeight > limit ? 'auto' : 'hidden';
    ta.scrollTop = collapsed ? 0 : Math.min(prevTop, Math.max(0, contentHeight - height));
    const collapsedLimit = Number.isFinite(collapsedMax) && collapsedMax > 0 ? collapsedMax : height;
    const needsToggle = contentHeight > collapsedLimit + 1;
    if (this.abstractToggleRowEl && this.abstractToggleEl) {
      this.abstractToggleRowEl.hidden = !needsToggle;
      const expanded = !collapsed;
      this.abstractToggleEl.textContent = expanded
        ? t('收起', 'Collapse', this._options.locale)
        : t('展开', 'Expand', this._options.locale);
      this.abstractToggleEl.setAttribute('aria-expanded', String(expanded));
    }
  }

  /** 内容区滚动联动：向下滚动超过阈值隐藏摘要区，回到顶部自动恢复 */
  private updateAbstractScrollVisibility(): void {
    if (!this.abstractBlockEl) return;
    const scroller =
      this._options.mode === 'reading' ? this.readingHost : (this.view?.scrollDOM ?? null);
    const hidden = Boolean(this._options.abstractBlock) && (scroller?.scrollTop ?? 0) > ABSTRACT_AUTO_HIDE_THRESHOLD;
    if (hidden === this.abstractAutoHidden) return;
    this.abstractAutoHidden = hidden;
    this.rootEl.classList.toggle('ink-abstract-auto-hidden', hidden);
    this.syncAbstractBlockDom();
    requestAnimationFrame(() => {
      this.view?.requestMeasure();
      if (!this.abstractAutoHidden) this.layoutAbstractInput();
    });
  }

  /** 同步文章摘要区 DOM 状态（显隐 / 只读 / 占位与无障碍文案 / 输入值 / 自适应高度） */
  private syncAbstractBlockDom(): void {
    if (!this.abstractBlockEl || !this.abstractInputEl) return;
    const o = this._options;
    if (!o.abstractBlock) {
      this.abstractAutoHidden = false;
      this.rootEl.classList.remove('ink-abstract-auto-hidden');
    }
    this.abstractBlockEl.hidden = !o.abstractBlock || this.abstractAutoHidden;
    this.abstractInputEl.readOnly = Boolean(o.readonly) || o.mode === 'reading';
    this.abstractInputEl.placeholder = t('请输入摘要', 'Add a summary', o.locale);
    this.abstractInputEl.setAttribute('aria-label', t('文章摘要', 'Document summary', o.locale));
    if (this.abstractInputEl.value !== o.abstract) this.abstractInputEl.value = o.abstract;
    this.layoutAbstractInput();
  }

  /** 获取文章摘要区内容（与正文 value 分离） */
  getAbstract(): string {
    return this._options.abstract;
  }

  /** 设置文章摘要区收起/展开状态 */
  setAbstractCollapsed(collapsed: boolean): void {
    const next = Boolean(collapsed);
    if (this._options.abstractCollapsed === next) return;
    this._options.abstractCollapsed = next;
    this.layoutAbstractInput();
    this.emit('abstract-collapse-change', { collapsed: next });
  }

  /** 切换文章摘要区收起/展开状态；不传 force 时取反 */
  toggleAbstractCollapsed(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this._options.abstractCollapsed;
    this.setAbstractCollapsed(next);
  }

  /** 设置文章摘要区内容；emit=false 时不触发 abstract-change / onAbstractChange */
  setAbstract(abstract: string, emitChange = true): void {
    const next = (typeof abstract === 'string' ? abstract : String(abstract ?? '')).replace(/\r\n?/g, '\n');
    if (this._options.abstract === next) {
      if (this.abstractInputEl && this.abstractInputEl.value !== next) this.abstractInputEl.value = next;
      return;
    }
    this._options.abstract = next;
    if (this.abstractInputEl && this.abstractInputEl.value !== next) this.abstractInputEl.value = next;
    this.layoutAbstractInput();
    if (emitChange) {
      this.emit('abstract-change', { abstract: next });
      this._options.onAbstractChange?.(next, this);
    }
  }

  getValue(): string {
    this.commitPendingTable();
    if (this.view) return this.view.state.doc.toString();
    return this._options.value;
  }

  private docDiffersFrom(value: string): boolean {
    const view = this.view;
    if (!view) return this._options.value !== value;
    if (view.state.doc.length !== value.length) return true;
    return view.state.doc.toString() !== value;
  }

  private replaceDoc(value: string, emitChange: boolean): void {
    const view = this.view;
    if (!view) {
      this._options.value = value;
      return;
    }
    this.silent = !emitChange;
    const prevMode = this._options.mode;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      selection: { anchor: Math.min(view.state.selection.main.anchor, value.length) },
      userEvent: 'input.setValue',
    });
    this.silent = false;
    // 取消 dispatch 期间 handleUpdate 排队的防抖刷新，避免 setValue 后立刻重复整篇扫描
    this.clearOutlineStatsTimers();
    if (this.isLargeDoc(view.state.doc.length)) {
      // 大文档：先完成视图替换与首帧渲染，再刷新大纲/字数，避免百万字加载同步阻塞
      this.scheduleOutlineRefresh(40);
      this.scheduleStatsUpdate(90);
    } else {
      this.outlineController.refresh();
      this.outlineController.updateStats();
    }
    if (prevMode === 'reading') void this.readingController.render();
  }

  setValue(value: string, emitChange = true): void {
    if (!this.docDiffersFrom(value)) return;
    this.replaceDoc(value, emitChange);
  }

  getSelection(): { from: number; to: number; text: string } {
    if (!this.view) return { from: 0, to: 0, text: '' };
    const range = this.view.state.selection.main;
    return { from: range.from, to: range.to, text: this.view.state.doc.sliceString(range.from, range.to) };
  }

  private ensureEditingView(): EditorView | null {
    if (!this.view || this._options.readonly) return null;
    if (this._options.mode === 'reading') this.setMode('live');
    return this.view;
  }

  replaceSelection(text: string): void {
    const view = this.ensureEditingView();
    if (!view) return;
    const range = view.state.selection.main;
    const hadSelection = range.to > range.from;
    view.dispatch({
      changes: { from: range.from, to: range.to, insert: text },
      // 替换已有选区后重新选中整个替换结果；空光标插入仍把光标放到插入文本末尾
      selection: hadSelection
        ? { anchor: range.from, head: range.from + text.length }
        : { anchor: range.from + text.length },
      scrollIntoView: true,
      userEvent: 'input.ai',
    });
    view.focus();
  }

  insertText(text: string): void {
    this.replaceSelection(text);
  }

  appendText(text: string): void {
    const view = this.ensureEditingView();
    if (!view) return;
    const end = view.state.doc.length;
    const prefix = view.state.doc.length && !view.state.doc.sliceString(end - 1, end).endsWith('\n') ? '\n\n' : '';
    const insert = prefix + text;
    view.dispatch({
      changes: { from: end, insert },
      selection: { anchor: end + insert.length },
      scrollIntoView: true,
      userEvent: 'input.ai',
    });
    view.focus();
  }

  focus(): void {
    if (this._options.mode === 'reading') {
      this.readingHost.focus?.();
    } else {
      this.view?.focus();
    }
  }

  getView(): EditorView | null {
    return this.view;
  }

  /** 重新扫描并刷新大纲与章节刻度 */
  refreshOutline(): void {
    this.outlineController?.refresh();
  }

  /* ================================================================ */
  /* 大纲 / 状态栏                                                     */
  /* ================================================================ */

  private currentContext() {
    if (this._options.mode === 'reading' || !this.view) return null;
    // 实时预览模式下直接复用块级描述符缓存（O(log n)），避免每次光标移动/输入都扫描整篇文档
    const hints = getCachedBlockDescriptors(this.view.state);
    return computeEditorContext(this.view.state, hints);
  }

  private scheduleToolbarSync(): void {
    if (this.toolbarContextFrame) return;
    this.toolbarContextFrame = requestAnimationFrame(() => {
      this.toolbarContextFrame = 0;
      if (!this.destroyed) this.syncToolbarContext();
    });
  }

  /** 光标移动/文档变化后仅同步工具栏激活态，不重建 DOM、不关闭已展开的菜单 */
  private syncToolbarContext(): void {
    if (this._options.toolbar === false || this.toolbarEl.hidden) return;
    const items = this.buildToolbarItems();
    if (!items) return;
    this.toolbarEl.updateItems(items);
  }

  private renderToolbar(): void {
    const items = this.buildToolbarItems();
    if (!items || items.length === 0) {
      this.toolbarEl.hidden = true;
      this.syncOutlineRevealButton();
      return;
    }
    this.toolbarEl.hidden = false;
    this.toolbarEl.setItems(items);
    this.syncOutlineRevealButton();
  }

  /** 大纲收起且工具栏不可用时的独立展开按钮（工具栏可见时图标内嵌在工具栏左右侧） */
  private syncOutlineRevealButton(): void {
    if (!this.outlineRevealEl) return;
    const o = this._options;
    const collapsed = Boolean(o.outlineCollapsed);
    const isEn = o.locale === 'en-US';
    const label = collapsed
      ? isEn
        ? 'Expand outline'
        : '展开大纲'
      : isEn
        ? 'Collapse outline'
        : '收起大纲';
    const icon = o.outlineMode === 'right' ? 'outlineRight' : o.outlineMode === 'floating' ? 'outlineFloating' : 'outlineLeft';
    const side = o.outlineMode === 'right' ? 'right' : 'left';
    // 大纲展开/收起按钮固定占位在工具栏容器最左/最右侧的独立槽位，与功能按钮区隔开
    this.toolbarEl.setAccessory(
      side,
      o.outline
        ? {
            command: 'view.outlineToggle',
            icon,
            label,
            title: label,
            ariaLabel: label,
            active: !collapsed,
            toggle: true,
          }
        : null,
    );
    const standalone = Boolean(o.outline) && this.toolbarEl.hidden;
    this.outlineRevealEl.hidden = !standalone;
    if (!standalone) return;
    this.outlineRevealEl.innerHTML = iconSvg(icon, 18);
    this.outlineRevealEl.title = label;
    this.outlineRevealEl.setAttribute('aria-label', label);
    this.outlineRevealEl.setAttribute('aria-pressed', String(!collapsed));
    this.outlineRevealEl.classList.toggle('active', !collapsed);
  }

  private buildToolbarItems(): ToolbarRenderItem[] | null {
    const toolbarOpt = this._options.toolbar;
    if (toolbarOpt === false) return null;
    const tokens: string[] = Array.isArray(toolbarOpt) ? toolbarOpt : [...DEFAULT_TOOLBAR];
    const items: ToolbarRenderItem[] = [];
    const ctx = this.currentContext();
    const headingLevel = ctx?.headingLevel ?? 0;
    const formats: Set<InlineFormatKind> = ctx?.formats ?? new Set<InlineFormatKind>();
    const activeMap: Record<string, boolean> = {
      'mode.live': this._options.mode === 'live',
      'mode.source': this._options.mode === 'source',
      'mode.reading': this._options.mode === 'reading',
      'view.focus': this._options.focusMode,
      'view.typewriter': this._options.typewriter,
      'view.activeLine': this._options.highlightActiveLine,
      'view.outline': this._options.outline,
      'view.ai': this._options.aiOpen,
      'view.fullscreen': typeof document !== 'undefined' && document.fullscreenElement === this.host,
    };
    // 光标所在内容块 → 对应工具栏按钮激活
    if (ctx) {
      switch (ctx.block) {
        case 'h2':
          activeMap['para.h2'] = true;
          break;
        case 'h3':
          activeMap['para.h3'] = true;
          break;
        case 'bulletList':
          activeMap['para.bulletList'] = true;
          break;
        case 'orderedList':
          activeMap['para.orderedList'] = true;
          break;
        case 'taskList':
          activeMap['para.taskList'] = true;
          break;
        case 'quote':
        case 'callout':
          activeMap['para.quote'] = true;
          break;
        case 'codeBlock':
          activeMap['para.code'] = true;
          break;
        case 'mermaid':
          activeMap['para.mermaid'] = true;
          break;
        case 'mathBlock':
          activeMap['para.math'] = true;
          break;
        case 'table':
          activeMap['para.table'] = true;
          break;
        case 'frontmatter':
          activeMap['para.yaml'] = true;
          break;
        default:
          break;
      }
      // 行内格式 → 对应按钮 / 下拉子项激活
      if (formats.has('bold')) activeMap['fmt.bold'] = true;
      if (formats.has('italic')) activeMap['fmt.italic'] = true;
      if (formats.has('highlight')) activeMap['fmt.highlight'] = true;
      if (formats.has('strike')) activeMap['fmt.strike'] = true;
      if (formats.has('code')) activeMap['fmt.code'] = true;
      if (formats.has('superscript')) activeMap['fmt.superscript'] = true;
      if (formats.has('subscript')) activeMap['fmt.subscript'] = true;
      if (formats.has('inlineMath')) activeMap['fmt.inlineMath'] = true;
      if (formats.has('underline')) activeMap['fmt.underline'] = true;
      if (formats.has('link') || formats.has('wikilink')) activeMap['fmt.link'] = true;
    }
    const activeFormatId = FORMAT_SUBMENU_COMMANDS.find((id) => activeMap[id]);
    const headingSubmenuActive = headingLevel === 1 || headingLevel >= 4;
    const locale = this._options.locale;
    const isEn = locale === 'en-US';
    const labelOf = (cmd: InkMarkCommand) => (isEn ? cmd.labelEn || cmd.label : cmd.label);
    const buttonItem = (commandId: string, payload?: unknown): ToolbarRenderItem | null => {
      const cmd = this.commands.get(commandId);
      if (!cmd) return null;
      const label = labelOf(cmd);
      const title = cmd.hotkey ? `${label} (${formatHotkey(cmd.hotkey)})` : label;
      return {
        type: 'button',
        command: cmd.id,
        payload,
        label,
        title,
        icon: cmd.icon,
        active: Boolean(activeMap[cmd.id]),
        toggle: TOGGLE_COMMANDS.has(cmd.id),
      };
    };
    const subItem = (commandId: string, payload?: unknown, checked?: boolean): ToolbarSubmenuItem => {
      const cmd = this.commands.get(commandId);
      if (!cmd) return { type: 'button', command: commandId, label: commandId };
      const label = labelOf(cmd);
      const item: ToolbarSubmenuItem = {
        type: 'button',
        command: cmd.id,
        payload,
        label,
        title: label,
        hotkey: cmd.hotkey,
        active: Boolean(activeMap[cmd.id]),
      };
      if (checked !== undefined) item.checked = checked;
      return item;
    };
    const sepItem = (): ToolbarSubmenuItem => ({ type: 'separator' });
    const headingSubmenu = (): ToolbarRenderItem => ({
      type: 'submenu',
      command: 'group.heading',
      label: t('标题', 'Headings', locale),
      title: t('标题', 'Headings', locale),
      ariaLabel: t('标题', 'Headings', locale),
      icon: 'heading',
      active: headingSubmenuActive,
      formatState: '',
      items: [
        subItem('para.h1', undefined, headingLevel === 1),
        subItem('para.h2', undefined, headingLevel === 2),
        subItem('para.h3', undefined, headingLevel === 3),
        sepItem(),
        subItem('para.h4', undefined, headingLevel === 4),
        subItem('para.h5', undefined, headingLevel === 5),
        subItem('para.h6', undefined, headingLevel === 6),
        sepItem(),
        subItem('para.paragraph'),
      ],
    });
    const formatSubmenu = (): ToolbarRenderItem => {
      const base = t('格式', 'Format', locale);
      const activeCmd = activeFormatId ? this.commands.get(activeFormatId) : undefined;
      const title = activeCmd ? `${base} · ${labelOf(activeCmd)}` : base;
      return {
        type: 'submenu',
        command: 'group.format',
        label: base,
        title,
        ariaLabel: title,
        icon: 'format',
        active: Boolean(activeFormatId),
        formatState: activeFormatId || '',
        items: [
          subItem('fmt.strike', undefined, Boolean(activeMap['fmt.strike'])),
          subItem('fmt.code', undefined, Boolean(activeMap['fmt.code'])),
          subItem('fmt.superscript', undefined, Boolean(activeMap['fmt.superscript'])),
          subItem('fmt.subscript', undefined, Boolean(activeMap['fmt.subscript'])),
          subItem('fmt.inlineMath', undefined, Boolean(activeMap['fmt.inlineMath'])),
          subItem('para.footnote'),
          subItem('para.hr'),
          subItem('para.math', undefined, ctx?.block === 'mathBlock'),
          subItem('fmt.underline', undefined, Boolean(activeMap['fmt.underline'])),
          subItem('fmt.link', undefined, Boolean(activeMap['fmt.link'])),
        ],
      };
    };
    const highlightSwatches: Record<string, string> = {
      red: 'rgba(239, 68, 68, 0.3)',
      orange: 'rgba(249, 115, 22, 0.3)',
      yellow: 'rgba(234, 179, 8, 0.34)',
      green: 'rgba(34, 197, 94, 0.3)',
      blue: 'rgba(59, 130, 246, 0.3)',
      purple: 'rgba(168, 85, 247, 0.3)',
      brown: 'rgba(146, 64, 14, 0.28)',
      black: 'rgba(0, 0, 0, 0.28)',
      white: 'rgba(255, 255, 255, 0.9)',
    };
    const highlightLabel = t('高亮', 'Highlight', locale);
    const colorEn: Record<string, string> = {
      red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', blue: 'Blue',
      purple: 'Purple', brown: 'Brown', black: 'Black', white: 'White',
    };
    const highlightSubmenu = (): ToolbarRenderItem => {
      const cmd = this.commands.get('fmt.highlight');
      const title = cmd?.hotkey ? `${highlightLabel} (${formatHotkey(cmd.hotkey)})` : highlightLabel;
      const highlightActive = Boolean(activeMap['fmt.highlight']);
      return {
        type: 'submenu',
        command: 'fmt.highlight',
        label: highlightLabel,
        title,
        ariaLabel: highlightLabel,
        icon: 'highlight',
        active: highlightActive,
        items: [
          ...HIGHLIGHT_COLORS.map<ToolbarSubmenuItem>((color) => {
            const text = isEn ? colorEn[color.key] || color.label : color.label;
            return {
              type: 'button',
              command: 'fmt.highlight',
              payload: color.key,
              label: text,
              title: text,
              swatch: highlightSwatches[color.key],
              checked: highlightActive && ctx?.highlightColor === color.key,
            };
          }),
          sepItem(),
          {
            type: 'button',
            command: 'fmt.highlight',
            payload: 'default',
            label: t('默认高亮', 'Default highlight', locale),
            title: t('默认高亮', 'Default highlight', locale),
            checked: highlightActive && ctx?.highlightColor === 'default',
          },
          {
            type: 'button',
            command: 'fmt.highlight',
            payload: 'remove',
            label: t('移除高亮', 'Remove highlight', locale),
            title: t('移除高亮', 'Remove highlight', locale),
          },
        ],
      };
    };
    for (const token of tokens) {
      if (token === '-') {
        items.push({ type: 'separator' });
        continue;
      }
      if (token === 'group.heading') {
        items.push(headingSubmenu());
        continue;
      }
      if (token === 'group.format') {
        items.push(formatSubmenu());
        continue;
      }
      if (token === 'fmt.highlight') {
        items.push(highlightSubmenu());
        continue;
      }
      const item = buttonItem(token);
      if (item) items.push(item);
    }
    if (this.toolbarExtra.length) {
      items.push({ type: 'separator' });
      items.push(...this.toolbarExtra);
    }
    return items;
  }

  /* ================================================================ */
  /* 右键菜单                                                          */
  /* ================================================================ */

  /** 图表块专用右键菜单（按默认行为） */
  private openDiagramContextMenu(ctx: DiagramContextMenuPayload): void {
    const isEn = this._options.locale === 'en-US';
    const hasSourceRange = ctx.from >= 0 && ctx.to > ctx.from;
    const items: ContextMenuItem[] = [];
    if (hasSourceRange) {
      items.push(
        {
          type: 'item',
          id: 'diagram.copyBlock',
          label: isEn ? 'Copy block' : '复制块',
          command: 'diagram.copyBlock',
          icon: 'copy',
          payload: ctx,
        },
        {
          type: 'item',
          id: 'diagram.cutBlock',
          label: isEn ? 'Cut block' : '剪切块',
          command: 'diagram.cutBlock',
          icon: 'cut',
          disabled: Boolean(this._options.readonly),
          payload: ctx,
        },
        { type: 'separator' },
      );
    }
    items.push(
      {
        type: 'item',
        id: 'diagram.copyImage',
        label: isEn ? 'Copy image' : '复制图片',
        command: 'diagram.copyImage',
        icon: 'image',
        payload: ctx,
      },
      {
        type: 'item',
        id: 'diagram.downloadSvg',
        label: isEn ? 'Download SVG' : '下载 SVG',
        command: 'diagram.downloadSvg',
        icon: 'download',
        payload: ctx,
      },
      {
        type: 'item',
        id: 'diagram.downloadPng',
        label: isEn ? 'Download PNG' : '下载 PNG',
        command: 'diagram.downloadPng',
        icon: 'download',
        payload: ctx,
      },
    );
    this.contextMenuEl.open(items, ctx.x, ctx.y);
  }

  private async runDiagramMenuAction(command: string, ctx?: DiagramContextMenuPayload): Promise<void> {
    const root = ctx?.root;
    if (!root) return;
    const body = root.querySelector<HTMLElement>('.ink-diagram-body') || root;
    const labels = diagramLabels(this._options.locale);
    if (command === 'diagram.copyBlock' && ctx && this.view) {
      await writeClipboard(this.view.state.sliceDoc(ctx.from, ctx.to));
      return;
    }
    if (command === 'diagram.cutBlock' && ctx && this.view && !this._options.readonly) {
      await writeClipboard(this.view.state.sliceDoc(ctx.from, ctx.to));
      deleteSourceBlock(this.view, ctx.from, ctx.to);
      return;
    }
    if (command === 'diagram.copyImage') {
      const ok = await copyDiagramImage(body);
      showDiagramToast(root, ok ? labels.copied : labels.copyFailed, ok ? 'success' : 'error');
      return;
    }
    if (command === 'diagram.downloadSvg') {
      downloadDiagramSvg(body);
      return;
    }
    if (command === 'diagram.downloadPng') {
      await downloadDiagramPng(body);
    }
  }

  private buildContextMenuItems(): ContextMenuItem[] {
    const isEn = this._options.locale === 'en-US';
    return buildContextMenuItems({
      locale: this._options.locale,
      readonly: Boolean(this._options.readonly),
      mode: this._options.mode,
      lineWidth: this._options.lineWidth,
      hasSelection: Boolean(this.getSelection().text),
      context: this.currentContext(),
      aiConfigured: isAiConfigured(this._options.aiConfig),
      titleBlock: this._options.titleBlock,
      abstractBlock: this._options.abstractBlock,
      command: (id) => {
        const cmd = this.commands.get(id);
        if (!cmd) return undefined;
        return { label: isEn ? cmd.labelEn || cmd.label : cmd.label, hotkey: cmd.hotkey, mutating: cmd.mutating };
      },
    });
  }

  /* ================================================================ */
  /* 命令与斜杠命令                                                    */
  /* ================================================================ */

  registerCommand(command: InkMarkCommand): () => void {
    const cleanup = this.commands.register(command);
    this.renderToolbar();
    return () => {
      cleanup();
      this.renderToolbar();
    };
  }

  unregisterCommand(id: string): void {
    this.commands.unregister(id);
    this.renderToolbar();
  }

  getCommands(): InkMarkCommand[] {
    return this.commands.list();
  }

  async executeCommand(id: string, payload?: unknown): Promise<void> {
    const command = this.commands.get(id);
    // 只读模式下只允许显式声明 mutating: false 的命令（内置命令已标注，插件命令默认保守拦截）
    if (this._options.readonly && command && command.mutating !== false) return;
    await this.commands.execute(id, this, payload);
    this.emit('command', { id, payload });
    this._options.onCommand?.(id, this);
    this.renderToolbar();
  }

  registerSlashCommand(command: InkMarkSlashCommand): () => void {
    this.slashCommands.set(command.id, command);
    return () => this.slashCommands.delete(command.id);
  }

  private applySlashCommand(command: InkMarkSlashCommand, from: number, to: number): void {
    const view = this.view;
    if (!view || this._options.readonly) return;
    if (command.template != null) {
      SlashController.applyTemplate(view, command.template, from, to);
    } else if (command.run) {
      view.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } });
      command.run(this);
    }
  }

  /* ================================================================ */
  /* 搜索与替换                                                        */
  /* ================================================================ */

  openSearch(withReplace = false): void {
    this.searchController.open(withReplace);
  }

  closeSearch(restoreFocus = true): void {
    this.searchController.close(restoreFocus);
  }

  /* ================================================================ */
  /* 命令面板                                                          */
  /* ================================================================ */

  openCommandPalette(): void {
    const isEn = this._options.locale === 'en-US';
    const items: PaletteItem[] = this.commands
      .list()
      .filter((cmd) => cmd.palette !== false)
      .filter((cmd) => (cmd.id === 'ai.title' ? this._options.titleBlock : cmd.id === 'ai.abstract' ? this._options.abstractBlock : true))
      .map((cmd) => ({
        id: cmd.id,
        label: isEn ? cmd.labelEn || cmd.label : cmd.label,
        keywords: `${cmd.keywords || ''} ${cmd.labelEn || ''}`,
        icon: cmd.icon,
        hotkey: cmd.hotkey,
      }));
    this.paletteEl.open(items);
    this.slash?.hide();
  }

  closeCommandPalette(): void {
    this.paletteEl.close();
    this.focusEditor();
  }

  /* ================================================================ */
  /* 扩展交互：输入框 / 表情 / 表格尺寸 / 本地图片 / 全屏                */
  /* ================================================================ */

  promptText(options: PromptOptions = {}): Promise<string | null> {
    return this.promptEl.open(options).then((value) => {
      if (value == null) this.focusEditor();
      return value;
    });
  }

  openTablePicker(): Promise<{ rows: number; cols: number } | null> {
    return this.tablePickerEl.open().then((value) => {
      if (!value) this.focusEditor();
      return value;
    });
  }

  openEmojiPicker(): Promise<string | null> {
    return this.emojiPickerEl.open().then((value) => {
      if (!value) this.focusEditor();
      return value;
    });
  }

  pickLocalImages(): Promise<File[]> {
    return new Promise((resolve) => {
      const input = this.fileInputEl;
      let settled = false;
      const done = (files: File[]) => {
        if (settled) return;
        settled = true;
        input.removeEventListener('change', onChange);
        window.removeEventListener('focus', onFocus);
        input.value = '';
        if (!files.length) this.focusEditor();
        resolve(files);
      };
      const onChange = () => done(Array.from(input.files || []));
      const onFocus = () => {
        setTimeout(() => {
          if (!settled) done([]);
        }, 300);
      };
      input.addEventListener('change', onChange);
      window.addEventListener('focus', onFocus);
      input.click();
    });
  }

  /** 统一处理媒体上传回调（图片 / 文件 / 视频）：校验返回链接并生成本地化错误 */
  private async invokeUpload(
    kind: 'image' | 'file' | 'video',
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<string> {
    const en = this._options.locale === 'en-US';
    const handler =
      kind === 'image'
        ? this._options.uploadImage
        : kind === 'file'
          ? this._options.uploadFile
          : this._options.uploadVideo;
    const key = kind === 'image' ? 'uploadImage' : kind === 'file' ? 'uploadFile' : 'uploadVideo';
    if (typeof handler !== 'function') {
      throw new Error(
        en
          ? `${kind} upload is not configured: define ${key} via configure({ ${key}: async (file) => url })`
          : `未配置${kind === 'image' ? '图片' : kind === 'file' ? '文件' : '视频'}上传方法：请通过 configure({ ${key}: async (file) => url }) 定义`,
      );
    }
    const raw = await handler(file, this, { onProgress });
    const value = typeof raw === 'string' ? raw : '';
    const url = kind === 'image' ? normalizeImageUrl(value) : kind === 'file' ? safeFileUrl(value) : safeVideoUrl(value);
    if (!url) {
      const valid =
        kind === 'image'
          ? 'http(s) / data:image / blob / relative'
          : kind === 'file'
            ? 'http(s) / data / blob / relative'
            : 'http(s) / data:video / blob / relative';
      throw new Error(
        en ? `${key} must return a valid URL (${valid})` : `${key} 必须返回有效的链接（${valid}）`,
      );
    }
    return url;
  }

  /** 上传本地图片：调用 configure({ uploadImage }) 定义的方法，校验并返回最终图片链接 */
  uploadImage(file: File, onProgress?: (percent: number) => void): Promise<string> {
    return this.invokeUpload('image', file, onProgress);
  }

  /** 上传本地文件：调用 configure({ uploadFile }) 定义的方法，校验并返回最终下载链接 */
  uploadFile(file: File, onProgress?: (percent: number) => void): Promise<string> {
    return this.invokeUpload('file', file, onProgress);
  }

  /** 上传本地视频：调用 configure({ uploadVideo }) 定义的方法，校验并返回最终视频链接 */
  uploadVideo(file: File, onProgress?: (percent: number) => void): Promise<string> {
    return this.invokeUpload('video', file, onProgress);
  }

  pickLocalFiles(): Promise<File[]> {
    return new Promise((resolve) => {
      const input = this.filePickerInputEl;
      let settled = false;
      const done = (files: File[]) => {
        if (settled) return;
        settled = true;
        input.removeEventListener('change', onChange);
        window.removeEventListener('focus', onFocus);
        input.value = '';
        if (!files.length) this.focusEditor();
        resolve(files);
      };
      const onChange = () => done(Array.from(input.files || []));
      const onFocus = () => {
        setTimeout(() => {
          if (!settled) done([]);
        }, 300);
      };
      input.addEventListener('change', onChange);
      window.addEventListener('focus', onFocus);
      input.click();
    });
  }

  pickLocalVideos(): Promise<File[]> {
    return new Promise((resolve) => {
      const input = this.videoInputEl;
      let settled = false;
      const done = (files: File[]) => {
        if (settled) return;
        settled = true;
        input.removeEventListener('change', onChange);
        window.removeEventListener('focus', onFocus);
        input.value = '';
        if (!files.length) this.focusEditor();
        resolve(files);
      };
      const onChange = () => done(Array.from(input.files || []));
      const onFocus = () => {
        setTimeout(() => {
          if (!settled) done([]);
        }, 300);
      };
      input.addEventListener('change', onChange);
      window.addEventListener('focus', onFocus);
      input.click();
    });
  }

  /** 编辑器未处于阅读模式时把焦点还给正文 */
  private focusEditor(): void {
    if (this._options.mode !== 'reading') this.view?.focus();
  }

  async toggleFullscreen(force?: boolean): Promise<void> {
    const host = this.host;
    const current = typeof document !== 'undefined' && document.fullscreenElement === host;
    const next = force ?? !current;
    if (next === current) return;
    try {
      if (next) await host.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch (error) {
      console.warn('[ink-mark] fullscreen failed', error);
    }
    this.renderToolbar();
  }

  /* ================================================================ */
  /* 焦点 / 打字机 / 大纲 / AI 面板开关                                 */
  /* ================================================================ */

  toggleFocusMode(force?: boolean): void {
    const next = force ?? !this._options.focusMode;
    if (next === this._options.focusMode) return;
    this.configure({ focusMode: next });
    this.focusEditor();
  }

  toggleTypewriter(force?: boolean): void {
    const next = force ?? !this._options.typewriter;
    if (next === this._options.typewriter) return;
    this.configure({ typewriter: next });
    this.focusEditor();
  }

  toggleActiveLineHighlight(force?: boolean): void {
    const next = force ?? !this._options.highlightActiveLine;
    if (next === this._options.highlightActiveLine) return;
    this.configure({ highlightActiveLine: next });
    this.focusEditor();
  }

  toggleOutline(force?: boolean): void {
    const next = force ?? !this._options.outline;
    if (next === this._options.outline) return;
    this.configure({ outline: next });
    requestAnimationFrame(() => this.view?.requestMeasure());
  }

  /** 设置大纲布局：靠左 / 靠右 / 悬浮 */
  setOutlineMode(mode: InkMarkOutlineMode): void {
    this.configure({ outlineMode: mode });
  }

  /** 设置大纲收起 / 展开状态（三种布局模式通用） */
  setOutlineCollapsed(collapsed: boolean): void {
    this.configure({ outlineCollapsed: Boolean(collapsed) });
  }

  toggleOutlineCollapsed(force?: boolean): void {
    const next = force ?? !this._options.outlineCollapsed;
    if (next === this._options.outlineCollapsed) return;
    this.configure({ outlineCollapsed: next });
  }

  /** 设置章节刻度所在侧：靠左 / 靠右 */
  setOutlineRailSide(side: InkMarkRailSide): void {
    this.configure({ outlineRailSide: side === 'right' ? 'right' : 'left' });
  }

  toggleAi(force?: boolean): void {
    const next = force ?? !this._options.aiOpen;
    if (next === this._options.aiOpen) return;
    this.configure({ aiOpen: next });
    this.scheduleAiSelectionToolbarUpdate();
  }

  /** 打开 AI 助手并聚焦输入框（已打开时仅聚焦输入框） */
  focusAiInput(): void {
    const alreadyOpen = this._options.aiOpen;
    if (!alreadyOpen) this.toggleAi(true);
    if (alreadyOpen) this.aiEl.focusInput();
  }

  /* -------------------- AI 快捷指令配置 API -------------------- */

  /** 读取当前 AI 快捷指令配置副本 */
  getAiPrompts(): import('../types').InkMarkAiPrompt[] {
    return this._options.aiPrompts.map((prompt) => ({ ...prompt }));
  }

  /** 覆盖设置 AI 快捷指令（自动过滤非法项并同步 AI 面板与 options） */
  setAiPrompts(prompts: import('../types').InkMarkAiPrompt[]): void {
    this._options.aiPrompts = sanitizeAiPrompts(prompts, []);
    this.aiEl.setPrompts(this._options.aiPrompts);
  }

  /** 新增一条快捷指令（可指定插入下标） */
  addAiPrompt(prompt: import('../types').InkMarkAiPrompt, index?: number): void {
    const clean = sanitizeAiPrompts([prompt], []);
    if (!clean.length) return;
    const list = this.getAiPrompts();
    const at = typeof index === 'number' && Number.isFinite(index)
      ? Math.max(0, Math.min(list.length, Math.trunc(index)))
      : list.length;
    list.splice(at, 0, clean[0]);
    this.setAiPrompts(list);
  }

  /** 更新指定下标快捷指令（部分字段） */
  updateAiPrompt(index: number, patch: Partial<import('../types').InkMarkAiPrompt>): void {
    if (!Number.isInteger(index)) return;
    const list = this.getAiPrompts();
    if (index < 0 || index >= list.length) return;
    list[index] = { ...list[index], ...patch };
    this.setAiPrompts(list);
  }

  /** 删除指定下标快捷指令 */
  removeAiPrompt(index: number): void {
    if (!Number.isInteger(index)) return;
    const list = this.getAiPrompts();
    if (index < 0 || index >= list.length) return;
    list.splice(index, 1);
    this.setAiPrompts(list);
  }

  /** 上移 / 下移指定下标快捷指令（delta 为 -1 / 1） */
  moveAiPrompt(index: number, delta: number): void {
    if (!Number.isInteger(index) || !Number.isInteger(delta)) return;
    const list = this.getAiPrompts();
    const target = index + delta;
    if (index < 0 || index >= list.length || target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.setAiPrompts(list);
  }

  /** 恢复默认快捷指令 */
  resetAiPrompts(): void {
    this.setAiPrompts(DEFAULT_AI_PROMPTS.map((prompt) => ({ ...prompt })));
  }

  private updateAiContextState(): void {
    const selection = this.getSelection().text;
    const documentLength = this.view?.state.doc.length ?? this._options.value.length;
    this.aiEl.setContextState({
      hasSelection: selection.length > 0,
      documentLength,
      selectionLength: selection.length,
    });
  }

  private scheduleAiSelectionToolbarUpdate(): void {
    if (this.aiSelectionToolbarFrame) return;
    this.aiSelectionToolbarFrame = requestAnimationFrame(() => {
      this.aiSelectionToolbarFrame = 0;
      this.updateAiSelectionToolbar();
    });
  }

  /** 根据当前选区定位/显隐 AI 选区快捷工具条 */
  private updateAiSelectionToolbar(): void {
    const toolbar = this.aiSelectionToolbarEl;
    if (!toolbar) return;
    const view = this.view;
    const hide = () => {
      toolbar.hidden = true;
    };
    if (this.destroyed || !view || this._options.mode === 'reading' || this._options.aiOpen) {
      hide();
      return;
    }
    const sel = view.state.selection.main;
    if (sel.empty) {
      hide();
      return;
    }
    const fromCoords = view.coordsAtPos(sel.from);
    const toCoords = view.coordsAtPos(sel.to);
    if (!fromCoords || !toCoords) {
      hide();
      return;
    }
    toolbar.hidden = false;
    const hostRect = this.host.getBoundingClientRect();
    const tw = toolbar.offsetWidth || 300;
    const th = toolbar.offsetHeight || 30;
    const selectionTop = Math.min(fromCoords.top, toCoords.top);
    const selectionBottom = Math.max(fromCoords.bottom, toCoords.bottom);
    const selectionLeft = Math.min(fromCoords.left, toCoords.left);
    const selectionRight = Math.max(fromCoords.right, toCoords.right);
    if (selectionBottom < hostRect.top || selectionTop > hostRect.bottom) {
      hide();
      return;
    }
    let left = (selectionLeft + selectionRight) / 2 - tw / 2;
    let top = selectionTop - th - 8;
    if (top < hostRect.top + 4) top = selectionBottom + 8;
    const minLeft = hostRect.left + 8;
    const maxLeft = Math.max(minLeft, hostRect.right - tw - 8);
    const minTop = hostRect.top + 4;
    const maxTop = Math.max(minTop, hostRect.bottom - th - 4);
    left = Math.max(minLeft, Math.min(maxLeft, left));
    top = Math.max(minTop, Math.min(maxTop, top));
    toolbar.style.left = `${Math.round(left)}px`;
    toolbar.style.top = `${Math.round(top)}px`;
  }

  private runAiSelectionAction(action: string): void {
    const locale = this._options.locale;
    const prompts: Record<string, { zh: string; en: string }> = {
      polish: {
        zh: '请润色选中的内容，使表达更清晰自然并保持原意，直接输出润色后的文本。',
        en: 'Polish the selected text: make it clearer and more natural while keeping the original meaning. Output only the revised text.',
      },
      translate: {
        zh: '请翻译选中的内容：中文译为英文，英文或其它语言译为中文，直接输出译文。',
        en: 'Translate the selected text: translate Chinese to English, or other languages to Chinese. Output only the translation.',
      },
      explain: {
        zh: '请解释选中的内容，简洁明了地说明其含义、背景或要点。',
        en: 'Explain the selected content concisely, covering its meaning, context or key points.',
      },
      continue: {
        zh: '请根据选中内容的风格与语境自然地续写下去，直接输出续写内容。',
        en: 'Continue writing naturally from the selected content, matching its style and context. Output only the continuation.',
      },
      summarize: {
        zh: '请用要点总结选中的内容，直接输出总结结果。',
        en: 'Summarize the selected text in bullet points. Output only the summary.',
      },
    };
    const entry = prompts[action];
    if (!entry) return;
    this.toggleAi(true);
    this.aiEl.runPrompt(locale === 'en-US' ? entry.en : entry.zh, { includeSelection: true });
  }

  /* ================================================================ */
  /* AI 助手                                                           */
  /* ================================================================ */

  setAiConfig(config: Partial<InkMarkAiConfig>): void {
    this._options.aiConfig = { ...this._options.aiConfig, ...config };
    this.aiEl.setConfigSummary(this._options.aiConfig);
  }

  /** 切换当前 AI 模型（同一 Provider 下快速切换并刷新面板） */
  setAiModel(model: string): void {
    const clean = typeof model === 'string' ? model.trim() : '';
    if (!clean) return;
    this._options.aiConfig = { ...this._options.aiConfig, model: clean };
    this.aiEl.setConfigSummary(this._options.aiConfig);
  }

  getAiConfig(): InkMarkAiConfig {
    const cfg = this._options.aiConfig;
    return {
      ...cfg,
      ...(cfg.mcpServers
        ? { mcpServers: cfg.mcpServers.map((s) => ({ ...s, ...(s.headers ? { headers: { ...s.headers } } : {}) })) }
        : {}),
    };
  }

  /** 编程式调用 AI（不经过面板） */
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
    return this.aiController.chat(prompt, options);
  }

  /** `/ai <指令>` 斜杠命令：匹配快捷指令标签或内置 AI 动作并直接向面板发送 */
  runSlashAi(input: string): void {
    const text = (input || '').trim();
    if (!text) return;
    const lower = text.toLowerCase();
    const visible = this._options.aiPrompts.filter((item) => !item.hidden);
    const matched =
      visible.find((item) => item.label.trim().toLowerCase() === lower) ||
      visible.find((item) => item.label.toLowerCase().includes(lower));
    let prompt = matched?.prompt || '';
    if (!prompt) {
      const locale = this._options.locale;
      const presets: Record<string, { zh: string; en: string }> = {
        润色: { zh: '请润色选中的内容，使表达更清晰自然并保持原意，直接输出润色后的文本。', en: 'Polish the selected text and output only the revised text.' },
        polish: { zh: '请润色选中的内容，使表达更清晰自然并保持原意，直接输出润色后的文本。', en: 'Polish the selected text and output only the revised text.' },
        翻译: { zh: '请翻译选中的内容，直接输出译文。', en: 'Translate the selected text and output only the translation.' },
        translate: { zh: '请翻译选中的内容，直接输出译文。', en: 'Translate the selected text and output only the translation.' },
        续写: { zh: '请根据当前文档内容与风格自然续写，直接输出续写内容。', en: 'Continue writing based on the document and output only the continuation.' },
        continue: { zh: '请根据当前文档内容与风格自然续写，直接输出续写内容。', en: 'Continue writing based on the document and output only the continuation.' },
        总结: { zh: '请用要点总结选中的内容，直接输出总结结果。', en: 'Summarize the selected text in bullet points. Output only the summary.' },
        summarize: { zh: '请用要点总结选中的内容，直接输出总结结果。', en: 'Summarize the selected text in bullet points. Output only the summary.' },
        解释: { zh: '请解释选中的内容，简洁明了地说明含义与要点。', en: 'Explain the selected content concisely.' },
        explain: { zh: '请解释选中的内容，简洁明了地说明含义与要点。', en: 'Explain the selected content concisely.' },
        标题: { zh: '请根据选中内容生成简洁准确的标题，只输出标题本身。', en: 'Generate a concise title for the selected content; output only the title.' },
        title: { zh: '请根据选中内容生成简洁准确的标题，只输出标题本身。', en: 'Generate a concise title for the selected content; output only the title.' },
      };
      const preset = presets[text] || presets[lower];
      prompt = preset ? (locale === 'en-US' ? preset.en : preset.zh) : text;
    }
    this.toggleAi(true);
    const expanded = expandAiPromptTemplate(prompt, {
      selection: this.getSelection().text,
      document: this.getValue(),
      title: this.getTitle(),
      abstract: this.getAbstract(),
    });
    this.aiEl.runPrompt(expanded, { includeSelection: true });
  }

  /** 右键菜单「AI 助手」子菜单的快捷动作 */
  runAiPreset(kind: AiPresetKind): Promise<void> {
    if (kind === 'title' && !this._options.titleBlock) return Promise.resolve();
    if (kind === 'abstract' && !this._options.abstractBlock) return Promise.resolve();
    return this.aiController.runPreset(kind);
  }

  /* ================================================================ */
  /* 保存 / 链接 / 事件                                                */
  /* ================================================================ */

  triggerSave(): void {
    const value = this.getValue();
    this.emit('save', { value });
    this._options.onSave?.(value, this);
  }

  private handleLinkClick(target: string, event: MouseEvent): void {
    if (this._options.onLinkClick) {
      this._options.onLinkClick(target, this, event);
    }
    this.emit('link-click', { target });
  }

  /** 文件卡片下载：触发事件与回调；未阻止时执行默认下载 */
  private handleFileDownload(file: InkMarkFileInfo, event: Event): boolean | void {
    this.emit('file-download', file);
    const prevented = this._options.onFileDownload?.(file, this, event);
    if (prevented === false) return false;
    if (file.url) triggerFileDownload(file.url, file.name);
  }

  /** 文件卡片点击（卡片主体）：触发事件与回调；未阻止时默认打开外链或下载 */
  private handleFileClick(file: InkMarkFileInfo, event: Event): boolean | void {
    this.emit('file-click', file);
    const prevented = this._options.onFileClick?.(file, this, event);
    if (prevented === false) return false;
    if (!file.url) return;
    if (/^https?:\/\//i.test(file.url)) {
      if (typeof window !== 'undefined') window.open(file.url, '_blank', 'noopener,noreferrer');
    } else {
      triggerFileDownload(file.url, file.name);
    }
  }

  private onGlobalKeyDown(event: KeyboardEvent): void {
    const mod = event.metaKey || event.ctrlKey;
    if (event.key === 'Escape') {
      if (this.paletteEl.isOpen()) {
        event.preventDefault();
        this.closeCommandPalette();
        return;
      }
      if (this.searchEl.isOpen()) {
        event.preventDefault();
        this.closeSearch();
        return;
      }
      if (this.slash?.isOpen()) {
        event.preventDefault();
        this.slash.hide();
        return;
      }
      if (this._options.aiOpen) {
        event.preventDefault();
        this.toggleAi(false);
        this.focusEditor();
        return;
      }
      if (
        this._options.outline &&
        !this._options.outlineCollapsed &&
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(max-width: 860px)').matches
      ) {
        event.preventDefault();
        this.setOutlineCollapsed(true);
        return;
      }
      // 默认行为：Esc 只关闭弹层（命令面板/搜索/斜杠/小屏抽屉），不退出专注模式
      return;
    }
    if (!mod) return;
    const target = event.target as HTMLElement | null;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const typingInPanel =
      Boolean(target?.closest?.('ink-ai-panel, ink-search-panel, ink-command-palette')) ||
      path.some((node) => {
        const el = node as HTMLElement | null;
        return Boolean(el?.matches?.('ink-ai-panel, ink-search-panel, ink-command-palette, ink-prompt-dialog, ink-emoji-picker, ink-table-picker'));
      });
    if (event.key.toLowerCase() === 's') {
      if (!this._options.saveShortcut) return;
      event.preventDefault();
      this.triggerSave();
      return;
    }
    if (event.key.toLowerCase() === 'p' && !event.shiftKey && !event.altKey) {
      if (typingInPanel) return;
      event.preventDefault();
      this.openCommandPalette();
      return;
    }
    if (event.key.toLowerCase() === 'f' && !event.shiftKey && !event.altKey) {
      if (typingInPanel) return;
      event.preventDefault();
      this.openSearch(false);
      return;
    }
    if (event.key.toLowerCase() === 'f' && event.altKey) {
      event.preventDefault();
      this.openSearch(true);
      return;
    }
  }

  /* ================================================================ */
  /* 插件系统                                                          */
  /* ================================================================ */

  registerPlugin(plugin: InkMarkPlugin): () => void {
    if (!this.pluginHost) return () => undefined;
    return this.pluginHost.register(plugin);
  }

  private addToolbarItem(item: InkMarkToolbarItem, after?: string): () => void {
    const renderItem: ToolbarRenderItem =
      item.type === 'separator'
        ? { type: 'separator' }
        : item.type === 'spacer'
          ? { type: 'spacer' }
          : {
              type: 'button',
              command: item.command,
              label: item.label,
              icon: item.icon,
              title: item.label,
            };
    const index = after ? this.toolbarExtra.findIndex((i) => i.command === after) : -1;
    if (index >= 0) this.toolbarExtra.splice(index + 1, 0, renderItem);
    else this.toolbarExtra.push(renderItem);
    this.renderToolbar();
    return () => {
      const idx = this.toolbarExtra.indexOf(renderItem);
      if (idx >= 0) this.toolbarExtra.splice(idx, 1);
      this.renderToolbar();
    };
  }

  private applyCustomCss(css: string): void {
    if (this.customStyleSheet) {
      this.customStyleSheet.replaceSync(css);
    } else if (this.customStyleEl) {
      this.customStyleEl.textContent = css;
    }
    this.applyStylesToRoots();
  }

  private static readonly STYLE_TARGETS: InkMarkStyleTarget[] = [
    'root',
    'toolbar',
    'outline',
    'outline-rail',
    'statusbar',
    'search',
    'command-palette',
    'ai',
    'slash',
    'pickers',
    'context-menu',
  ];

  /** 收集当前编辑器实例的全部样式根（主 Shadow DOM + 各子组件 Shadow DOM） */
  private styleRoots(): Array<{ target: InkMarkStyleTarget; root: ShadowRoot }> {
    const roots: Array<{ target: InkMarkStyleTarget; root: ShadowRoot }> = [{ target: 'root', root: this.shadowRoot }];
    const add = (target: InkMarkStyleTarget, el?: Element | null) => {
      const root = (el as HTMLElement | null | undefined)?.shadowRoot;
      if (root) roots.push({ target, root });
    };
    add('toolbar', this.toolbarEl);
    add('outline', this.outlineEl);
    add('outline-rail', this.railEl);
    add('statusbar', this.statusEl);
    add('search', this.searchEl);
    add('command-palette', this.paletteEl);
    add('ai', this.aiEl);
    add('slash', this.slashEl);
    add('pickers', this.emojiPickerEl);
    add('pickers', this.tablePickerEl);
    add('pickers', this.promptEl);
    add('context-menu', this.contextMenuEl);
    return roots;
  }

  private normalizeStyleTargets(target?: InkMarkStyleTarget | InkMarkStyleTarget[]): InkMarkStyleTarget[] {
    const list: InkMarkStyleTarget[] = target == null ? ['all'] : Array.isArray(target) ? target : [target];
    if (!list.length || list.includes('all')) return [...InkMarkEditor.STYLE_TARGETS];
    const known = new Set(InkMarkEditor.STYLE_TARGETS);
    const selected = list.filter((t) => known.has(t));
    return selected.length ? selected : [...InkMarkEditor.STYLE_TARGETS];
  }

  /**
   * 重建主 Shadow DOM 与全部子组件 Shadow DOM 的样式表顺序：
   * [组件基础样式 / 外来样式]（主根为基础样式在前、CodeMirror 外来样式在后）+ customCss + addStyle/插件样式。
   * 保留 CodeMirror 等模块注入的外来 adoptedStyleSheets，避免丢失其基础布局样式。
   */
  private refreshAdoptedSheets(): void {
    this.applyStylesToRoots();
  }

  private applyStylesToRoots(): void {
    const roots = this.styleRoots();
    const customCss = this._options.customCss || '';
    if (this.baseStyleSheet && this.customStyleSheet) {
      this.customStyleSheet.replaceSync(customCss);
      for (const { target, root } of roots) {
        const isMain = root === this.shadowRoot;
        const owned = new Set<CSSStyleSheet>(this.ownedOverlaySheets);
        owned.add(this.customStyleSheet);
        if (isMain) owned.add(this.baseStyleSheet);
        const kept = root.adoptedStyleSheets.filter((sheet) => !owned.has(sheet));
        const overlay: CSSStyleSheet[] = [];
        if (customCss) overlay.push(this.customStyleSheet);
        for (const entry of this.extraStyles) {
          if (entry.sheet && entry.targets.includes(target)) overlay.push(entry.sheet);
        }
        if (isMain) {
          const sheets: CSSStyleSheet[] = [];
          sheets.push(this.baseStyleSheet);
          sheets.push(...overlay, ...kept);
          root.adoptedStyleSheets = sheets;
        } else {
          // 子组件：保留其自身基础样式在前，自定义样式追加在后以覆盖默认样式
          root.adoptedStyleSheets = [...kept, ...overlay];
        }
      }
      return;
    }
    // 回退路径（不支持构造样式表）：用 <style> 元素按相同顺序注入
    for (const { target, root } of roots) {
      root.querySelectorAll(':scope > style[data-ink="custom-css"], :scope > style[data-ink="plugin-style"]').forEach((node) => node.remove());
      if (customCss) {
        const style = document.createElement('style');
        style.dataset.ink = 'custom-css';
        style.textContent = customCss;
        root.appendChild(style);
      }
      for (const entry of this.extraStyles) {
        if (!entry.targets.includes(target)) continue;
        const style = document.createElement('style');
        style.dataset.ink = 'plugin-style';
        style.textContent = entry.css;
        root.appendChild(style);
      }
    }
  }

  /**
   * 运行时追加自定义样式（返回取消函数）。
   * 默认作用范围为全部界面块（主 Shadow DOM + 各子组件 Shadow DOM），也可用 target 限定到具体块。
   */
  addStyle(css: string, target?: InkMarkStyleTarget | InkMarkStyleTarget[]): () => void {
    if (this.destroyed || typeof css !== 'string' || !css.trim()) return () => undefined;
    const sheet = this.baseStyleSheet && this.customStyleSheet ? createStyleSheet(css) : null;
    if (sheet) this.ownedOverlaySheets.add(sheet);
    const entry = {
      css,
      sheet,
      targets: this.normalizeStyleTargets(target),
    };
    this.extraStyles.push(entry);
    this.applyStylesToRoots();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const index = this.extraStyles.indexOf(entry);
      if (index >= 0) this.extraStyles.splice(index, 1);
      if (!this.destroyed) this.applyStylesToRoots();
    };
  }

  /** 注册页脚自定义项（插件形式），返回取消函数 */
  registerFooterItem(item: InkMarkFooterItem): () => void {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || typeof item.render !== 'function') {
      return () => undefined;
    }
    const previous = this.customFooterItems.get(item.id);
    this.customFooterItems.set(item.id, item);
    this.syncFooterItems();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      if (previous) this.customFooterItems.set(item.id, previous);
      else this.customFooterItems.delete(item.id);
      this.syncFooterItems();
    };
  }

  private syncFooterItems(): void {
    if (!this.statusEl) return;
    this.statusEl.setCustomItems([...this.customFooterItems.values()], {
      editor: this,
      locale: this._options.locale,
    });
  }

  /** 为当前编辑器实例注册 markdown-it 插件（按实例隔离，可真正卸载） */
  registerMarkdownPlugin(plugin: (md: MarkdownIt) => void): () => void {
    this.markdownPlugins.push(plugin);
    this.rebuildMarkdownRenderer();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const index = this.markdownPlugins.indexOf(plugin);
      if (index >= 0) this.markdownPlugins.splice(index, 1);
      this.rebuildMarkdownRenderer();
    };
  }

  private rebuildMarkdownRenderer(): void {
    this.markdownRenderer = createMarkdownRenderer([...this.markdownPlugins], this.getCustomBlockDefinitions());
    if (this._options.mode === 'reading') void this.readingController.render();
  }

  /* ================================================================ */
  /* 自定义内容块（插件扩展）                                           */
  /* ================================================================ */

  private getCustomBlockDefinitions(): InkMarkCustomBlockDefinition[] {
    return [...this.customBlocks.values()];
  }

  /**
   * 注册自定义内容块：同时接入实时预览（块级 Widget）、阅读模式（markdown-it block rule）
   * 与 DOMPurify 清洗放行；返回取消函数。名称重复 / 定义非法时告警并返回空清理函数。
   */
  registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void {
    if (
      this.destroyed ||
      !block ||
      typeof block !== 'object' ||
      typeof block.name !== 'string' ||
      !CUSTOM_BLOCK_NAME_RE.test(block.name)
    ) {
      console.warn('[ink-mark] 自定义块注册失败：name 必须以小写字母开头，仅包含小写字母、数字、- 或 _');
      return () => undefined;
    }
    if (typeof block.match !== 'function') {
      console.warn(`[ink-mark] 自定义块 "${block.name}" 注册失败：必须提供 match 函数`);
      return () => undefined;
    }
    if (typeof block.render !== 'function' && typeof block.renderReading !== 'function') {
      console.warn(`[ink-mark] 自定义块 "${block.name}" 注册失败：必须提供 render 或 renderReading`);
      return () => undefined;
    }
    if (block.endLine != null && typeof block.endLine !== 'function') {
      console.warn(`[ink-mark] 自定义块 "${block.name}" 注册失败：endLine 必须是函数`);
      return () => undefined;
    }
    if (this.customBlocks.has(block.name)) {
      console.warn(`[ink-mark] 自定义块 "${block.name}" 已注册，忽略重复注册`);
      return () => undefined;
    }
    this.customBlocks.set(block.name, block);
    this.rebuildMarkdownRenderer();
    this.refreshCustomBlockLive();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      if (this.customBlocks.get(block.name) === block) this.customBlocks.delete(block.name);
      if (this.destroyed) return;
      this.rebuildMarkdownRenderer();
      this.refreshCustomBlockLive();
    };
  }

  /** 仅刷新实时预览中的自定义块 Widget（注册/卸载/取消注册时） */
  private refreshCustomBlockLive(): void {
    if (this.destroyed || !this.view) return;
    if (this._options.mode !== 'live' || !this._options.livePreview) return;
    this.view.dispatch({ effects: refreshBlockWidgets.of(null) });
  }

  /** 请求重新渲染自定义块（实时预览 + 阅读模式） */
  private refreshCustomBlockViews(): void {
    if (this.destroyed) return;
    this.refreshCustomBlockLive();
    if (this._options.mode === 'reading') void this.readingController.render();
  }

  /** 按文档偏移替换一段源码（自定义块 context.update 使用；只读模式忽略） */
  private replaceDocumentRange(from: number, to: number, text: string): void {
    if (this.destroyed || this._options.readonly || !this.view) return;
    const doc = this.view.state.doc;
    const start = Math.max(0, Math.min(from, doc.length));
    const end = Math.max(start, Math.min(to, doc.length));
    this.view.dispatch({
      changes: { from: start, to: end, insert: text },
      userEvent: 'input.ai',
    });
    if (this._options.mode === 'reading') this.refreshCustomBlockViews();
  }

  /** AI 工具：整篇替换正文（空内容清空全文），光标移到文末并聚焦 */
  private aiReplaceDocument(content: string): void {
    if (this.destroyed || this._options.readonly || !this.view) return;
    const view = this.view;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: content },
      selection: { anchor: content.length },
      scrollIntoView: true,
      userEvent: 'input.ai',
    });
    view.focus();
    if (this._options.mode === 'reading') this.refreshCustomBlockViews();
  }

  /* ================================================================ */
  /* 销毁                                                              */
  /* ================================================================ */

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.aiController?.destroy();
    if (this.outlineTimer) clearTimeout(this.outlineTimer);
    if (this.statsTimer) clearTimeout(this.statsTimer);
    if (this.selectionTimer) clearTimeout(this.selectionTimer);
    this.searchController?.destroy();
    if (this.aiSelectionToolbarFrame) cancelAnimationFrame(this.aiSelectionToolbarFrame);
    if (this.toolbarContextFrame) cancelAnimationFrame(this.toolbarContextFrame);
    if (this.railScrollFrame) cancelAnimationFrame(this.railScrollFrame);
    // 一次性解绑所有通过 lifecycleAbort.signal 注册的核心 DOM 监听
    this.lifecycleAbort.abort();
    if (this.readingScrollFrame) cancelAnimationFrame(this.readingScrollFrame);
    closeDiagramViewer();
    closeMathPopover();
    closeVideoPopover();
    closeImagePopover();
    closeFilePopover();
    closeMediaInsertDialog();
    closeImageLightbox();
    this.contextMenuEl?.close();
    this.pluginHost?.destroy();
    this.pluginHost = null;
    this.mainScrollbars?.destroy();
    this.mainScrollbars = null;
    this.blockOps?.destroy();
    this.view?.destroy();
    this.view = null;
    this.rootEl?.remove();
  }
}

/* ------------------------------------------------------------------ */
/* 辅助函数                                                             */
/* ------------------------------------------------------------------ */

/** 浅比较 AI 配置，避免 locale 等无关配置变更时重复刷新面板摘要 */
function sameAiConfig(a: InkMarkAiConfig, b: InkMarkAiConfig): boolean {
  if (
    a.baseURL !== b.baseURL ||
    a.apiKey !== b.apiKey ||
    a.model !== b.model ||
    a.temperature !== b.temperature ||
    a.systemPrompt !== b.systemPrompt ||
    (a.provider || 'openai') !== (b.provider || 'openai') ||
    (a.timeoutMs ?? 60_000) !== (b.timeoutMs ?? 60_000) ||
    (a.maxRetries ?? 1) !== (b.maxRetries ?? 1) ||
    JSON.stringify(a.models || []) !== JSON.stringify(b.models || [])
  ) {
    return false;
  }
  const am = JSON.stringify(a.mcpServers || []);
  const bm = JSON.stringify(b.mcpServers || []);
  if (am !== bm) return false;
  const ah = a.headers || {};
  const bh = b.headers || {};
  const aKeys = Object.keys(ah);
  const bKeys = Object.keys(bh);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => ah[key] === bh[key]);
}



