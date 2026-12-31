/**
 * <ink-ai-panel> AI 助手悬浮球与对话弹窗
 * 不再占用编辑器侧栏：可拖拽悬浮球常驻编辑器右下角（位置本地持久化），点击唤醒/收起对话弹窗；
 * 弹窗相对悬浮球定位并自动限制在编辑器可视区域内，支持拖拽与键盘方向键微调。
 * 支持流式 Markdown 渲染、快捷指令、自动附带选区上下文，以及结果替换/插入/追加。
 * 与模型通信的请求由控制器（core/ai-controller）发起，面板只负责 UI、状态与几何定位。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import type {
  InkMarkAiAttachment,
  InkMarkAiConfig,
  InkMarkAiMention,
  InkMarkAiPrompt,
  InkMarkLocale,
} from '../types';
import { normalizeMessageTimestamp, type AiConversationMessage, type AiToolTrace } from '../ai/conversation-store';
import {
  AI_PANEL_DOCK_MAX_WIDTH,
  AI_PANEL_DOCK_MIN_WIDTH,
  AI_PANEL_MIN_HEIGHT,
  AI_PANEL_MIN_WIDTH,
  loadAiPanelLayout,
  saveAiPanelLayout,
  type AiPanelDockSide,
} from '../ai/panel-layout-store';
import { estimateTextTokens } from '../ai/token-estimate';
import { hasPromptInputVariable } from '../ai/prompt-template';
import { isAiConfigured } from '../ai/config';
import { clampDialogPosition, type PanelPoint } from '../ai/panel-position';
import { t } from '../config/defaults';
import { iconSvg } from '../ui/icons';
import { flashCopied } from '../utils/code';
import { writeClipboard } from '../utils/clipboard';
import { createMarkdownRenderer, hasMermaid, postProcessReading, type MarkdownRenderer } from '../renderer/markdown';
import { renderMarkdownInto, StreamingMarkdownRenderer } from '../ai/stream-markdown';
import aiCss from '../styles/components/ai.css?inline';
import readingCss from '../styles/reading.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

interface PointerDragContext {
  event: PointerEvent;
  dx: number;
  dy: number;
  moved: boolean;
}

interface PointerDragOptions {
  /** 超过该距离才视为拖拽，未设置则按下即开始拖拽 */
  threshold?: number;
  canStart?: (event: PointerEvent) => boolean;
  onStart?: (event: PointerEvent) => void;
  onMove?: (context: PointerDragContext) => void;
  onEnd?: (moved: boolean, event: PointerEvent) => void;
}

/** 统一处理指针拖拽：按钮过滤、指针捕获、阈值判定与结束清理 */
function bindPointerDrag(target: HTMLElement, options: PointerDragOptions): void {
  let active: { pointerId: number; startX: number; startY: number; moved: boolean } | null = null;
  const threshold = options.threshold ?? 0;

  target.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (options.canStart && !options.canStart(event)) return;
    active = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: threshold <= 0,
    };
    options.onStart?.(event);
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  });

  target.addEventListener('pointermove', (event) => {
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (!active.moved) {
      if (Math.hypot(dx, dy) < threshold) return;
      active.moved = true;
    }
    event.preventDefault();
    options.onMove?.({ event, dx, dy, moved: active.moved });
  });

  const finish = (event: PointerEvent) => {
    if (!active || active.pointerId !== event.pointerId) return;
    const moved = active.moved;
    active = null;
    try {
      target.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    options.onEnd?.(moved, event);
  };
  target.addEventListener('pointerup', finish);
  target.addEventListener('pointercancel', finish);
}

const DIALOG_MARGIN = 12;

/** 根据快捷指令语义选择左侧图标 */
function promptIconName(prompt: InkMarkAiPrompt): string {
  const text = `${prompt.label} ${prompt.prompt}`;
  if (/续写|continue/i.test(text)) return 'aiContinue';
  if (/润色|polish/i.test(text)) return 'aiPolish';
  if (/翻译|translate/i.test(text)) return 'aiTranslate';
  if (/总结摘要|摘要|abstract/i.test(text)) return 'aiAbstract';
  if (/总结|summarize|summary/i.test(text)) return 'aiSummary';
  if (/标题|title/i.test(text)) return 'h1';
  return 'ai';
}

export class InkAiPanelElement extends HTMLElementBase {
  private root: ShadowRoot;
  private locale: InkMarkLocale = 'zh-CN';
  private messages: AiConversationMessage[] = [];
  private busy = false;
  private openState = false;
  private prompts: InkMarkAiPrompt[] = [];
  private hasSelection = false;
  /** 对话弹窗被拖拽后的位置（相对宿主容器），未拖拽时为 null 时默认右下角定位 */
  private dialogPosition: PanelPoint | null = null;
  /** 最近一次配置摘要，用于语言切换时重新渲染提示文案 */
  private configSummary: Partial<InkMarkAiConfig> | null = null;
  /** 当前编辑器是否加载了独立标题块 / 摘要区（未加载时不展示对应 AI 快捷按钮） */
  private documentMetaAvailability = { titleBlock: false, abstractBlock: false };
  private resizeObserver: ResizeObserver | null = null;
  private quickActionsResizeObserver: ResizeObserver | null = null;
  private openAnimTimer: ReturnType<typeof setTimeout> | null = null;
  private markdownRenderer: MarkdownRenderer = createMarkdownRenderer();
  private messageRaw = new WeakMap<HTMLElement, string>();
  private streamingMarkdown: StreamingMarkdownRenderer | null = null;
  private autoScrollPaused = false;
  /** 思考过程内容框的粘性触底状态（true/未设置 = 跟随底部；false = 用户已向上滚动暂停自动滚动） */
  private thinkingSticky = new WeakMap<HTMLElement, boolean>();
  /** @ 引用与附件 */
  private mentions: InkMarkAiMention[] = [];
  private attachments: InkMarkAiAttachment[] = [];
  private mentionResults: InkMarkAiMention[] = [];
  private mentionStart = -1;
  private mentionActive = 0;
  private mentionSeq = 0;
  /** 上下文长度估算 */
  private contextDocLength = 0;
  private contextSelectionLength = 0;
  /** 高风险工具确认 */
  private pendingConfirm: ((value: boolean) => void) | null = null;
  /** 模型切换菜单 */
  private modelMenuOpen = false;
  /** 弹窗布局（尺寸 / 停靠） */
  private dockSide: AiPanelDockSide | null = null;
  private panelLayout: { width?: number; height?: number } = {};
  private layoutRestored = false;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private toastAction: (() => void) | null = null;

  onSend?: (
    prompt: string,
    options: {
      includeDocument: boolean;
      includeSelection: boolean;
      mentions?: InkMarkAiMention[];
      attachments?: InkMarkAiAttachment[];
    },
  ) => void;
  onStop?: () => void;
  onApply?: (mode: 'replace' | 'insert' | 'append', text: string) => void;
  onClose?: () => void;
  onNewSession?: () => void;
  onGenerate?: (kind: 'title' | 'abstract') => void;
  onFullTask?: (kind: 'translate' | 'summarize') => void;
  onMessagesChange?: () => void;
  onQueryMentions?: (query: string) => InkMarkAiMention[];
  onResolvePrompt?: (template: string) => string;
  onRequestInput?: (title: string, placeholder: string) => Promise<string | null>;
  onModelSelect?: (model: string) => void;
  onUndo?: () => void;
  /** 关闭弹窗且焦点在弹窗内时回调（用于归还编辑器焦点） */
  onAfterClose?: () => void;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(`${readingCss}\n${aiCss}`));
    this.root.innerHTML = `
      <section
        class="ai-dialog ai-panel"
        id="ink-ai-dialog"
        part="ai-panel ai-dialog"
        role="dialog"
        aria-modal="false"
        aria-labelledby="ink-ai-dialog-title"
        hidden
      >
        <div class="ai-head" part="ai-head">
          <span class="ai-title" id="ink-ai-dialog-title"></span>
          <div class="ai-head-tools">
            <span class="ai-token-hint" part="ai-token-hint" hidden></span>
            <div class="ai-model-wrap" part="ai-model-wrap" hidden>
              <button type="button" class="ai-model-btn" part="ai-model-btn" aria-haspopup="menu" aria-expanded="false" data-no-drag>
                <span class="ai-model-label"></span>
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"></path></svg>
              </button>
              <div class="ai-model-menu" part="ai-model-menu" role="menu" hidden></div>
            </div>
            <div class="ai-head-actions">
              <button type="button" class="ai-icon-btn ai-new" part="ai-new" title="">${iconSvg('plus', 15)}</button>
              <button type="button" class="ai-icon-btn ai-dock-left" part="ai-dock-left" title="" aria-pressed="false">${iconSvg('outlineLeft', 15)}</button>
              <button type="button" class="ai-icon-btn ai-dock" part="ai-dock" title="" aria-pressed="false">${iconSvg('outlineRight', 15)}</button>
              <button type="button" class="ai-icon-btn ai-close" part="ai-close" title="">${iconSvg('close', 14)}</button>
            </div>
          </div>
        </div>
        <div class="ai-body">
          <div class="ai-empty">
            <div class="ai-empty-icon" aria-hidden="true">${iconSvg('chat', 20)}</div>
            <div class="ai-empty-title"></div>
            <div class="ai-empty-sub"></div>
          </div>
          <div class="ai-messages" part="ai-messages" role="log" aria-live="polite" aria-relevant="additions text" hidden></div>
        </div>
        <div class="ai-composer" part="ai-composer">
          <div class="ai-progress" part="ai-progress" hidden>
            <span class="ai-progress-label"></span>
            <span class="ai-progress-bar"><i></i></span>
          </div>
          <div class="ai-quick-row" part="ai-quick-row">
            <button type="button" class="ai-quick-arrow ai-quick-prev" part="ai-quick-arrow" title="" aria-label="">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"></path></svg>
            </button>
            <div class="ai-quick-actions" part="ai-quick-actions">
              <div class="ai-prompts" part="ai-prompts"></div>
              <button type="button" class="ai-quick-btn ai-gen-title" part="ai-gen-title" title="">${iconSvg('h1', 12)}<span class="ai-quick-label">生成标题</span></button>
              <button type="button" class="ai-quick-btn ai-gen-abstract" part="ai-gen-abstract" title="">${iconSvg('aiAbstract', 12)}<span class="ai-quick-label">总结摘要</span></button>
              <button type="button" class="ai-quick-btn ai-full-translate" part="ai-full-translate" title="">${iconSvg('aiTranslate', 12)}<span class="ai-quick-label">翻译全文</span></button>
              <button type="button" class="ai-quick-btn ai-full-summarize" part="ai-full-summarize" title="">${iconSvg('aiSummary', 12)}<span class="ai-quick-label">总结全文</span></button>
            </div>
            <button type="button" class="ai-quick-arrow ai-quick-next" part="ai-quick-arrow" title="" aria-label="">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg>
            </button>
          </div>
          <div class="ai-context-chips" part="ai-context-chips" hidden></div>
          <div class="ai-input-wrap">
            <div class="ai-mention-menu" part="ai-mention-menu" role="listbox" hidden></div>
            <textarea class="ai-input" part="ai-input" rows="1" aria-label="" spellcheck="false"></textarea>
            <div class="ai-input-toolbar">
              <div class="ai-input-tools">
                <button type="button" class="ai-tool-btn ai-mention-btn" part="ai-mention-btn" title="" aria-label="">${iconSvg('mention', 14)}</button>
                <button type="button" class="ai-tool-btn ai-attach-btn" part="ai-attach-btn" title="" aria-label="">${iconSvg('attach', 14)}</button>
              </div>
              <button type="button" class="ai-send" part="ai-send" title="" aria-label="">
                <svg class="ai-send-icon ai-send-icon-send" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 19V5" /><path d="m5.5 11.5 6.5-6.5 6.5 6.5" />
                </svg>
                <svg class="ai-send-icon ai-send-icon-stop" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              </button>
            </div>
            <input class="ai-attach-input" type="file" multiple hidden accept="text/*,.md,.markdown,.txt,.json,.csv,.yml,.yaml,.js,.mjs,.ts,.tsx,.jsx,.vue,.html,.css,.py,.java,.go,.rs,.sh,image/*" />
          </div>
          <div class="ai-hint"></div>
        </div>
        <div class="ai-confirm" part="ai-confirm" role="alertdialog" aria-modal="true" hidden>
          <div class="ai-confirm-box">
            <div class="ai-confirm-title"></div>
            <div class="ai-confirm-detail"></div>
            <div class="ai-confirm-actions">
              <button type="button" class="ai-panel-btn ai-confirm-cancel"></button>
              <button type="button" class="ai-panel-btn is-primary ai-confirm-ok"></button>
            </div>
          </div>
        </div>
        <div class="ai-toast" part="ai-toast" hidden>
          <span class="ai-toast-text"></span>
          <button type="button" class="ai-toast-action" hidden></button>
        </div>
        <div class="ai-resize-handle" part="ai-resize-handle" role="separator" aria-orientation="vertical" title=""></div>
      </section>`;

    const input = this.q<HTMLTextAreaElement>('.ai-input');
    const send = this.q<HTMLButtonElement>('.ai-send');
    const messages = this.q<HTMLElement>('.ai-messages');

    send.addEventListener('click', () => {
      if (this.busy) {
        this.onStop?.();
        return;
      }
      this.submit();
    });
    input.addEventListener('keydown', (event) => {
      if (this.handleMentionKeydown(event)) return;
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      // Enter 发送，Shift + Enter 换行（保留 Ctrl/⌘ + Enter 兼容）
      event.preventDefault();
      if (!this.busy) this.submit();
    });
    input.addEventListener('input', () => {
      this.autoResize(input);
      this.updateMentionMenu();
      this.updateTokenEstimate();
    });
    input.addEventListener('blur', () => {
      // 延迟关闭，允许点击菜单项
      window.setTimeout(() => {
        if (this.root.activeElement === input) return;
        this.hideMentionMenu();
      }, 120);
    });
    this.q('.ai-close').addEventListener('click', () => this.onClose?.());
    this.q('.ai-new').addEventListener('click', () => this.onNewSession?.());
    this.q('.ai-gen-title').addEventListener('click', () => {
      if (!this.busy) this.onGenerate?.('title');
    });
    this.q('.ai-gen-abstract').addEventListener('click', () => {
      if (!this.busy) this.onGenerate?.('abstract');
    });
    this.q('.ai-full-translate').addEventListener('click', () => {
      if (!this.busy) this.onFullTask?.('translate');
    });
    this.q('.ai-full-summarize').addEventListener('click', () => {
      if (!this.busy) this.onFullTask?.('summarize');
    });
    this.q('.ai-quick-prev').addEventListener('click', () => this.scrollQuickActionsBy(-1));
    this.q('.ai-quick-next').addEventListener('click', () => this.scrollQuickActionsBy(1));
    this.q('.ai-quick-actions').addEventListener('scroll', () => this.updateQuickScrollState(), { passive: true });
    this.q('.ai-quick-actions').addEventListener(
      'wheel',
      (event) => {
        const we = event as WheelEvent;
        const actions = this.q<HTMLElement>('.ai-quick-actions');
        if (actions.scrollWidth <= actions.clientWidth + 1) return;
        if (Math.abs(we.deltaY) <= Math.abs(we.deltaX)) return;
        we.preventDefault();
        actions.scrollLeft += we.deltaY;
      },
      { passive: false },
    );
    if (typeof ResizeObserver !== 'undefined') {
      this.quickActionsResizeObserver = new ResizeObserver(() => this.updateQuickScrollState());
      this.quickActionsResizeObserver.observe(this.q('.ai-quick-row'));
    }
    this.q('.ai-mention-btn').addEventListener('click', () => this.insertMentionTrigger());
    this.q('.ai-attach-btn').addEventListener('click', () => {
      if (!this.busy) this.q<HTMLInputElement>('.ai-attach-input').click();
    });
    this.q<HTMLInputElement>('.ai-attach-input').addEventListener('change', (event) => {
      void this.handleAttachmentFiles((event.target as HTMLInputElement).files);
    });
    this.q('.ai-context-chips').addEventListener('click', (event) => {
      const remove = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-remove]');
      if (!remove) return;
      const kind = remove.dataset.remove;
      const index = Number(remove.dataset.index);
      if (!Number.isFinite(index)) return;
      if (kind === 'mention') this.mentions.splice(index, 1);
      else if (kind === 'attachment') this.attachments.splice(index, 1);
      this.renderContextChips();
      this.updateTokenEstimate();
    });
    this.q('.ai-mention-menu').addEventListener('mousedown', (event) => event.preventDefault());
    this.q('.ai-mention-menu').addEventListener('click', (event) => {
      const item = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-mention-index]');
      if (!item) return;
      const index = Number(item.dataset.mentionIndex);
      const mention = this.mentionResults[index];
      if (mention) this.selectMention(mention);
    });
    this.q('.ai-model-btn').addEventListener('click', (event) => {
      event.stopPropagation();
      this.toggleModelMenu();
    });
    this.q('.ai-model-menu').addEventListener('click', (event) => {
      const option = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-model]');
      if (!option) return;
      const model = option.dataset.model || '';
      this.closeModelMenu();
      if (model) {
        this.onModelSelect?.(model);
        this.configSummary = { ...(this.configSummary || {}), model };
        this.updateModelSwitcher();
        this.showToast(`${t('已切换模型：', 'Model switched: ', this.locale)}${model}`);
      }
    });
    this.root.addEventListener('click', (event) => {
      const target = event.target as Node | null;
      if (this.modelMenuOpen && target && !this.q('.ai-model-wrap').contains(target)) this.closeModelMenu();
    });
    this.q('.ai-dock').addEventListener('click', () => this.toggleDialogDock('right'));
    this.q('.ai-dock-left').addEventListener('click', () => this.toggleDialogDock('left'));
    this.q('.ai-confirm-cancel').addEventListener('click', () => this.settleConfirm(false));
    this.q('.ai-confirm-ok').addEventListener('click', () => this.settleConfirm(true));
    this.q('.ai-confirm').addEventListener('mousedown', (event) => {
      if (event.target === this.q('.ai-confirm')) this.settleConfirm(false);
    });
    this.q('.ai-toast-action').addEventListener('click', () => {
      const action = this.toastAction;
      this.hideToast();
      action?.();
    });
    this.bindDialogResize();
    messages.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const copyCode = target.closest<HTMLButtonElement>('button.ink-code-copy');
      if (copyCode) {
        const pre = copyCode.closest('pre.ink-code-block');
        const code = pre?.querySelector('code')?.textContent || '';
        void writeClipboard(code).then((ok) => {
          if (ok && copyCode.isConnected) flashCopied(copyCode, this.locale);
        });
        return;
      }
      const button = target.closest<HTMLButtonElement>('button[data-action]');
      if (!button) return;
      const entry = button.closest<HTMLElement>('.ai-msg');
      const text = (entry ? this.messageRaw.get(entry) : '') ?? entry?.querySelector('.ai-msg-content')?.textContent ?? '';
      const action = button.dataset.action;
      if (action === 'copy') {
        void writeClipboard(text).then((ok) => {
          if (ok && button.isConnected) flashCopied(button, this.locale);
        });
      } else if (action === 'replace' || action === 'insert' || action === 'append') {
        this.onApply?.(action, text);
        const applied =
          action === 'replace'
            ? t('已替换选区', 'Replaced selection', this.locale)
            : action === 'insert'
              ? t('已插入光标处', 'Inserted at cursor', this.locale)
              : t('已追加到文末', 'Appended to document', this.locale);
        this.showToast(applied, {
          actionLabel: this.onUndo ? t('撤销', 'Undo', this.locale) : undefined,
          onAction: this.onUndo
            ? () => {
                this.onUndo?.();
                this.showToast(t('已撤销', 'Undone', this.locale), { duration: 1200 });
              }
            : undefined,
        });
      }
    });
    messages.addEventListener(
      'scroll',
      () => {
        const nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 32;
        this.autoScrollPaused = !nearBottom;
      },
      { passive: true },
    );
    this.bindDialogDrag();
  }

  connectedCallback(): void {
    this.ensureResizeObserver();
    this.restorePanelLayout();
    this.renderContextChips();
    this.updateModelSwitcher();
    requestAnimationFrame(() => this.updateQuickScrollState());
  }

  disconnectedCallback(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.quickActionsResizeObserver?.disconnect();
    this.quickActionsResizeObserver = null;
    this.streamingMarkdown?.destroy();
    this.streamingMarkdown = null;
  }

  private ensureResizeObserver(): void {
    if (this.resizeObserver || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      // 停靠打开时面板宿主是侧栏列，不能拿它当整编辑器坐标来钳制弹窗
      if (this.dockSide && this.openState) return;
      if (this.openState) this.positionDialog();
    });
    try {
      this.resizeObserver.observe(this);
    } catch {
      /* ignore */
    }
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  /* -------------------- 悬浮球拖拽与定位 -------------------- */

  private bindDialogDrag(): void {
    const head = this.q<HTMLElement>('.ai-head');
    const dialog = this.q<HTMLElement>('.ai-dialog');
    let startLeft = 0;
    let startTop = 0;

    bindPointerDrag(head, {
      canStart: (event) => {
        if (this.dockSide) return false;
        const target = event.target as HTMLElement | null;
        return !target?.closest?.('button, a, input, textarea, select, [data-no-drag]');
      },
      onStart: (event) => {
        const host = this.getBoundingClientRect();
        const dr = dialog.getBoundingClientRect();
        startLeft = dr.left - host.left;
        startTop = dr.top - host.top;
        // 拖拽时取消入场动画，避免拖拽过程中/结束后动画被重新触发造成闪烁
        if (this.openAnimTimer) {
          clearTimeout(this.openAnimTimer);
          this.openAnimTimer = null;
        }
        dialog.classList.remove('is-opening');
        dialog.classList.add('is-dragging');
        event.preventDefault();
      },
      onMove: ({ dx, dy }) => {
        this.setDialogPosition(startLeft + dx, startTop + dy);
      },
      onEnd: () => {
        dialog.classList.remove('is-dragging');
      },
    });
  }

  private applyDialogStyle(left: number, top: number, origin?: { x: number; y: number }): void {
    const dialog = this.q<HTMLElement>('.ai-dialog');
    dialog.style.left = `${left}px`;
    dialog.style.top = `${top}px`;
    dialog.style.right = 'auto';
    dialog.style.bottom = 'auto';
    if (origin) {
      dialog.style.setProperty('--ai-origin-x', `${origin.x}px`);
      dialog.style.setProperty('--ai-origin-y', `${origin.y}px`);
    }
  }

  private setDialogPosition(left: number, top: number): void {
    const dialog = this.q<HTMLElement>('.ai-dialog');
    const host = this.getBoundingClientRect();
    const dW = dialog.offsetWidth;
    const dH = dialog.offsetHeight;
    if (!host.width || !host.height || !dW || !dH) return;
    const point = clampDialogPosition(left, top, host, { width: dW, height: dH }, DIALOG_MARGIN);
    this.dialogPosition = point;
    this.applyDialogStyle(point.left, point.top);
  }

  /** 弹窗默认定位在编辑器右下角（可拖拽/停靠），并钳制在编辑器可视区域内 */
  private positionDialog(): void {
    const dialog = this.q<HTMLElement>('.ai-dialog');
    if (!this.openState || dialog.hidden) return;
    if (this.dockSide) return;
    if (this.dialogPosition) {
      this.setDialogPosition(this.dialogPosition.left, this.dialogPosition.top);
      return;
    }
    const host = this.getBoundingClientRect();
    const dW = dialog.offsetWidth;
    const dH = dialog.offsetHeight;
    if (!host.width || !host.height || !dW || !dH) return;
    const left = Math.max(DIALOG_MARGIN, host.width - dW - DIALOG_MARGIN);
    const top = Math.max(DIALOG_MARGIN, host.height - dH - DIALOG_MARGIN);
    this.applyDialogStyle(left, top, { x: dW, y: dH });
  }

  /* -------------------- 输入与渲染 -------------------- */

  private autoResize(textarea: HTMLTextAreaElement) {
    // 原生 field-sizing: content 生效时由 CSS 自适应，无需 JS 测量；仅在不支持时回退
    if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')) {
      textarea.style.height = '';
      return;
    }
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(120, textarea.scrollHeight)}px`;
  }

  setLocale(locale: InkMarkLocale) {
    this.locale = locale;
    const title = t('AI 助手', 'AI Assistant', locale);
    this.q('.ai-title').textContent = title;
    this.q('.ai-dialog').setAttribute('aria-label', title);
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    input.placeholder = t('输入需求，AI 可续写、润色或直接改文档…', 'Ask AI to write, polish, or edit the document…', locale);
    input.title = t('Enter 发送，Shift + Enter 换行', 'Enter to send, Shift+Enter for a new line', locale);
    input.setAttribute('aria-label', t('向 AI 提问', 'Ask AI', locale));
    this.updateConfigHint();
    this.q('.ai-close').title = t('关闭', 'Close', locale);
    this.q('.ai-close').setAttribute('aria-label', t('关闭 AI 助手', 'Close AI assistant', locale));
    this.q('.ai-new').title = t('新建会话（清空当前会话并开启新会话）', 'New chat (clear current conversation)', locale);
    this.q('.ai-new').setAttribute('aria-label', t('新建会话', 'New chat', locale));
    const genTitle = this.q<HTMLButtonElement>('.ai-gen-title');
    this.q('.ai-gen-title .ai-quick-label').textContent = t('生成标题', 'Generate title', locale);
    genTitle.title = t('根据当前文档生成标题并写入标题块', 'Generate a title from the document and write it to the title block', locale);
    genTitle.setAttribute('aria-label', genTitle.title);
    const genAbstract = this.q<HTMLButtonElement>('.ai-gen-abstract');
    this.q('.ai-gen-abstract .ai-quick-label').textContent = t('总结摘要', 'Summarize', locale);
    genAbstract.title = t(
      '用一段话总结当前文档并写入摘要区',
      'Summarize the document in one paragraph and write it to the abstract block',
      locale,
    );
    genAbstract.setAttribute(
      'aria-label',
      t('总结摘要：用一段话总结当前文档并写入摘要区', 'Summarize: summarize the document and write it to the abstract block', locale),
    );
    const fullTranslateLabel = t('翻译全文', 'Translate doc', locale);
    const fullTranslate = this.q<HTMLButtonElement>('.ai-full-translate');
    if (fullTranslate) {
      fullTranslate.querySelector('.ai-quick-label')!.textContent = fullTranslateLabel;
      fullTranslate.title = t('按分段翻译整篇文档并保留 Markdown 结构（不覆盖原文，便于对比）', 'Translate the whole document in chunks preserving Markdown structure (original stays intact for comparison)', locale);
      fullTranslate.setAttribute('aria-label', `${fullTranslateLabel}：${fullTranslate.title}`);
    }
    const fullSummarizeLabel = t('总结全文', 'Summarize doc', locale);
    const fullSummarize = this.q<HTMLButtonElement>('.ai-full-summarize');
    if (fullSummarize) {
      fullSummarize.querySelector('.ai-quick-label')!.textContent = fullSummarizeLabel;
      fullSummarize.title = t('按分段总结整篇文档并汇总为完整摘要（不覆盖原文）', 'Summarize the whole document in chunks and merge into one summary (original stays intact)', locale);
      fullSummarize.setAttribute('aria-label', `${fullSummarizeLabel}：${fullSummarize.title}`);
    }
    const mentionBtn = this.q<HTMLButtonElement>('.ai-mention-btn');
    mentionBtn.title = t('引用文档内容（@）', 'Reference document content (@)', locale);
    mentionBtn.setAttribute('aria-label', mentionBtn.title);
    const attachBtn = this.q<HTMLButtonElement>('.ai-attach-btn');
    attachBtn.title = t('添加附件（文本 / 图片）', 'Attach files (text / image)', locale);
    attachBtn.setAttribute('aria-label', attachBtn.title);
    const resizeHandle = this.q<HTMLElement>('.ai-resize-handle');
    if (resizeHandle) {
      resizeHandle.title = t('拖拽调整面板宽度', 'Drag to resize panel width', locale);
      resizeHandle.setAttribute('aria-label', resizeHandle.title);
    }
    const quickPrev = this.q<HTMLButtonElement>('.ai-quick-prev');
    const quickNext = this.q<HTMLButtonElement>('.ai-quick-next');
    if (quickPrev) {
      quickPrev.title = t('向左滚动快捷指令', 'Scroll quick actions left', locale);
      quickPrev.setAttribute('aria-label', quickPrev.title);
    }
    if (quickNext) {
      quickNext.title = t('向右滚动快捷指令', 'Scroll quick actions right', locale);
      quickNext.setAttribute('aria-label', quickNext.title);
    }
    this.updateEmptyStateCopy();
    this.updateDockButton();
    this.updateModelSwitcher();
    this.updateConfigHint();
    this.renderContextChips();
    this.updateTokenEstimate();
    this.renderPrompts();
    this.updateSendButton();
    this.renderMessages();
  }

  private setHint(text: string, fullText: string): void {
    const hint = this.q('.ai-hint');
    hint.textContent = text;
    hint.title = fullText;
  }

  setConfigSummary(config: Partial<InkMarkAiConfig>) {
    this.configSummary = { ...config };
    this.updateConfigHint();
    this.updateModelSwitcher();
    this.updateTokenEstimate();
  }

  /** 同步标题块 / 摘要区可用性：未加载时隐藏对应快捷按钮并同步空状态说明 */
  setDocumentMetaAvailability(availability: { titleBlock?: boolean; abstractBlock?: boolean }) {
    const next = {
      titleBlock: Boolean(availability?.titleBlock),
      abstractBlock: Boolean(availability?.abstractBlock),
    };
    const changed =
      next.titleBlock !== this.documentMetaAvailability.titleBlock ||
      next.abstractBlock !== this.documentMetaAvailability.abstractBlock;
    this.documentMetaAvailability = next;
    const genTitle = this.q<HTMLButtonElement>('.ai-gen-title');
    const genAbstract = this.q<HTMLButtonElement>('.ai-gen-abstract');
    if (genTitle) genTitle.hidden = !next.titleBlock;
    if (genAbstract) genAbstract.hidden = !next.abstractBlock;
    this.updateEmptyStateCopy();
    if (changed) requestAnimationFrame(() => this.updateQuickScrollState());
  }

  private updateEmptyStateCopy(): void {
    const title = this.documentMetaAvailability.titleBlock;
    const abstract = this.documentMetaAvailability.abstractBlock;
    const zhTail = title && abstract ? '、生成标题与摘要' : title ? '、生成标题' : abstract ? '、总结摘要' : '';
    const enBase = 'Continue writing, polish, summarize, translate';
    const enTail = title && abstract ? ', generate a title or abstract' : title ? ', generate a title' : abstract ? ', generate an abstract' : '';
    this.q('.ai-empty-sub').textContent = t(
      `可以续写、润色、总结、翻译${zhTail}，或询问当前文档内容。`,
      `${enBase}${enTail}, or ask about your document.`,
      this.locale,
    );
  }

  /** 根据当前配置与语言更新输入卡片下方提示（缺 baseURL / 缺 API Key） */
  private updateConfigHint(): void {
    if (!this.configSummary) return;
    const hint = this.q('.ai-hint');
    const baseURL = (this.configSummary.baseURL || '').trim();
    const missingKey = Boolean(baseURL) && !isAiConfigured(this.configSummary);
    hint.classList.toggle('warn', missingKey || !baseURL);
    if (!baseURL) {
      this.setHint(
        t('未配置 API 地址', 'Missing baseURL', this.locale),
        t('尚未配置 API 地址：请在选项 aiConfig.baseURL 中设置。', 'Missing baseURL: configure options.aiConfig.baseURL.', this.locale),
      );
    } else if (missingKey) {
      this.setHint(
        t('未配置 API Key', 'Missing API key', this.locale),
        t(
          '尚未配置 API Key：请在选项 aiConfig.apiKey 或 HTML 属性 ai-api-key 中设置。',
          'Missing API key: set options.aiConfig.apiKey or ai-api-key attribute.',
          this.locale,
        ),
      );
    } else {
      this.setHint('', '');
    }
  }

  setPrompts(prompts: InkMarkAiPrompt[]) {
    this.prompts = (Array.isArray(prompts) ? prompts : []).map((prompt) => ({ ...prompt }));
    this.renderPrompts();
    requestAnimationFrame(() => this.updateQuickScrollState());
  }

  setContextState(options: { hasSelection: boolean; documentLength?: number; selectionLength?: number }) {
    const nextSelectionLength =
      typeof options.selectionLength === 'number' && Number.isFinite(options.selectionLength)
        ? Math.max(0, options.selectionLength)
        : this.contextSelectionLength;
    const nextDocLength =
      typeof options.documentLength === 'number' && Number.isFinite(options.documentLength)
        ? Math.max(0, options.documentLength)
        : this.contextDocLength;
    const stateChanged = this.hasSelection !== options.hasSelection;
    this.hasSelection = options.hasSelection;
    this.contextSelectionLength = this.hasSelection ? nextSelectionLength : 0;
    this.contextDocLength = nextDocLength;
    if (!stateChanged) {
      this.updateTokenEstimate();
      return;
    }
    // 选区状态变化时同步历史消息「替换选区」按钮与依赖选区的快捷指令禁用态
    const buttons = this.root.querySelectorAll<HTMLButtonElement>(
      '.ai-msg-actions button[data-action="replace"]',
    );
    for (const button of buttons) button.disabled = !this.hasSelection;
    this.updateQuickActionStates();
    this.updateTokenEstimate();
  }

  /** 快捷指令 / 生成标题与摘要按钮的禁用态（忙碌中或需要选区但当前无选区） */
  private updateQuickActionStates(): void {
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('.ai-quick-btn, .ai-prompt-chip')) {
      const needsSelection = button.dataset.needsSelection === 'true';
      button.disabled = this.busy || (needsSelection && !this.hasSelection);
    }
  }

  /** 横向滚动快捷指令行（与表情分组横向滚动一致） */
  private scrollQuickActionsBy(direction: -1 | 1) {
    const actions = this.q<HTMLElement>('.ai-quick-actions');
    if (!actions) return;
    const amount = Math.max(100, Math.floor(actions.clientWidth * 0.6));
    if (typeof actions.scrollBy === 'function') {
      actions.scrollBy({ left: direction * amount, behavior: 'smooth' });
    } else {
      actions.scrollLeft += direction * amount;
    }
  }

  private updateQuickScrollState() {
    const wrap = this.q<HTMLElement>('.ai-quick-row');
    const actions = this.q<HTMLElement>('.ai-quick-actions');
    if (!wrap || !actions) return;
    const overflows = actions.scrollWidth > actions.clientWidth + 1;
    wrap.classList.toggle('has-overflow', overflows);
    const maxScroll = Math.max(0, actions.scrollWidth - actions.clientWidth);
    if (actions.scrollLeft > maxScroll) actions.scrollLeft = maxScroll;
    const prev = this.q<HTMLButtonElement>('.ai-quick-prev');
    const next = this.q<HTMLButtonElement>('.ai-quick-next');
    if (prev) prev.disabled = !overflows || actions.scrollLeft <= 1;
    if (next) next.disabled = !overflows || actions.scrollLeft >= maxScroll - 1;
  }

  /** 聚焦输入框（可由右键菜单「带选区问 AI」预填提示词） */
  focusInput(prefill?: string) {
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    if (prefill !== undefined) {
      input.value = prefill;
      this.autoResize(input);
    }
    input.focus();
    const len = input.value.length;
    try {
      input.setSelectionRange(len, len);
    } catch {
      /* ignore */
    }
  }

  private renderPrompts() {
    const wrap = this.q('.ai-prompts');
    wrap.replaceChildren();
    const visible = this.prompts.filter((prompt) => !prompt.hidden);
    if (!visible.length) {
      this.updateQuickActionStates();
      requestAnimationFrame(() => this.updateQuickScrollState());
      return;
    }
    for (const prompt of visible) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ai-prompt-chip';
      btn.setAttribute('part', 'ai-prompt-chip');
      btn.innerHTML = `${iconSvg(promptIconName(prompt), 12)}<span class="ai-prompt-label"></span>`;
      btn.querySelector('.ai-prompt-label')!.textContent = prompt.label;
      btn.title = prompt.prompt;
      // 提示词依赖选中内容（显式提到「选区」或 apply 为 replace）时，无选区禁用
      const needsSelection = /选区/.test(prompt.prompt) || prompt.apply === 'replace';
      btn.dataset.needsSelection = String(needsSelection);
      btn.addEventListener('click', () => {
        if (this.busy || btn.disabled) return;
        void this.runPromptTemplate(prompt.prompt);
      });
      wrap.appendChild(btn);
    }
    this.updateQuickActionStates();
  }

  /** 以当前 @ 引用/附件上下文直接发送提示词（输入框内容不变） */
  private sendPromptNow(prompt: string): boolean {
    if (this.busy || !this.onSend || !prompt.trim()) return false;
    const options = this.collectSendOptions(false, true);
    this.clearPendingContext();
    this.onSend(prompt, options);
    return true;
  }

  /** 展开快捷指令模板变量（含 {{input}} 参数输入弹窗）后直接发送 */
  private async runPromptTemplate(template: string): Promise<void> {
    if (this.busy) return;
    let text = template;
    if (hasPromptInputVariable(text)) {
      const value = await this.onRequestInput?.(t('请输入内容', 'Enter input', this.locale), t('请输入内容', 'Enter input', this.locale));
      if (value === null || value === undefined) return;
      text = text.replace(/\{\{\s*input\s*\}\}/gi, value);
    }
    text = this.onResolvePrompt ? this.onResolvePrompt(text) : text;
    // 等待参数输入期间可能重新进入忙碌状态
    if (this.busy) return;
    this.sendPromptNow(text);
  }

  /** 供编辑选区工具条 / 命令等外部直接发送提示词 */
  runPrompt(
    prompt: string,
    options?: { includeDocument?: boolean; includeSelection?: boolean; mentions?: InkMarkAiMention[]; attachments?: InkMarkAiAttachment[] },
  ): boolean {
    if (this.busy || !this.onSend || !prompt.trim()) return false;
    const base = this.collectSendOptions(options?.includeDocument === true, options?.includeSelection !== false);
    const merged = {
      ...base,
      ...(options?.mentions?.length ? { mentions: options.mentions } : {}),
      ...(options?.attachments?.length ? { attachments: options.attachments } : {}),
    };
    this.clearPendingContext();
    this.onSend(prompt, merged);
    return true;
  }

  private collectSendOptions(includeDocument: boolean, includeSelection: boolean) {
    const mentions = this.mentions.length ? this.mentions.map((item) => ({ ...item })) : undefined;
    const attachments = this.attachments.length ? this.attachments.map((item) => ({ ...item })) : undefined;
    return {
      includeDocument,
      includeSelection,
      ...(mentions ? { mentions } : {}),
      ...(attachments ? { attachments } : {}),
    };
  }

  private clearPendingContext() {
    if (!this.mentions.length && !this.attachments.length) return;
    this.mentions = [];
    this.attachments = [];
    this.renderContextChips();
    this.updateTokenEstimate();
  }

  private scrollMessagesToBottom(force = false): void {
    if (!force && this.autoScrollPaused) return;
    const list = this.q<HTMLElement>('.ai-messages');
    if (!list || list.hidden) return;
    list.scrollTop = list.scrollHeight;
  }

  private createActionBar(role: 'user' | 'assistant' = 'assistant'): HTMLElement {
    const actions = document.createElement('div');
    actions.className = 'ai-msg-actions';
    const defs: Array<{ action: string; icon: string; label: string; disabled?: boolean }> =
      role === 'user'
        ? [{ action: 'copy', icon: 'copy', label: t('复制', 'Copy', this.locale) }]
        : [
            { action: 'copy', icon: 'copy', label: t('复制', 'Copy', this.locale) },
            {
              action: 'replace',
              icon: 'replace',
              label: t('替换选区', 'Replace selection', this.locale),
              disabled: !this.hasSelection,
            },
            { action: 'insert', icon: 'insert', label: t('插入光标', 'Insert at cursor', this.locale) },
            { action: 'append', icon: 'append', label: t('追加文末', 'Append to end', this.locale) },
          ];
    for (const { action, icon, label, disabled } of defs) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('part', 'ai-msg-action');
      button.dataset.action = action;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.innerHTML =
        action === 'copy'
          ? `<span class="ai-action-icon ai-action-icon-copy">${iconSvg('copy', 14)}</span><span class="ai-action-icon ai-action-icon-check">${iconSvg('check', 14)}</span>`
          : iconSvg(icon, 14);
      if (disabled) button.disabled = true;
      actions.appendChild(button);
    }
    return actions;
  }

  /** 消息气泡下方时间（HH:mm，title 展示完整本地时间） */
  private createMessageTime(msg: AiConversationMessage): HTMLElement {
    const ts = normalizeMessageTimestamp(msg.createdAt) ?? Date.now();
    const date = new Date(ts);
    const time = document.createElement('time');
    time.className = 'ai-msg-time';
    time.setAttribute('part', 'ai-msg-time');
    time.dateTime = date.toISOString();
    time.title = date.toLocaleString(this.locale);
    time.textContent = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    return time;
  }

  private createMessageElement(
    msg: AiConversationMessage,
    afterFinalize: Array<{ el: HTMLElement; raw: string }>,
  ): HTMLElement {
    const streaming = msg.role === 'assistant' && !msg.done;
    const el = document.createElement('div');
    el.className = `ai-msg ai-msg-${msg.role}${streaming ? ' is-streaming' : ''}`;
    el.setAttribute('part', `ai-msg ai-msg-${msg.role}`);
    const body = document.createElement('div');
    body.className = 'ai-msg-body';
    if (msg.role === 'assistant') {
      const avatar = document.createElement('span');
      avatar.className = 'ai-msg-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.innerHTML = iconSvg('chat', 13);
      el.appendChild(avatar);
    }
    const content = document.createElement('div');
    content.className = 'ai-msg-content';
    content.setAttribute('part', 'ai-msg-content');
    if (msg.role === 'assistant') {
      content.classList.add('ai-msg-markdown', 'ink-reading-host');
      if (streaming) {
        const stream = new StreamingMarkdownRenderer({
          container: content,
          renderer: this.markdownRenderer,
          getLocale: () => this.locale,
          onAfterRender: () => this.scrollMessagesToBottom(),
        });
        this.streamingMarkdown = stream;
        if (msg.content) stream.setContent(msg.content);
      } else {
        renderMarkdownInto(content, msg.content, this.markdownRenderer, {
          highlightCode: true,
          locale: this.locale,
        });
        if (hasMermaid(msg.content)) afterFinalize.push({ el: content, raw: msg.content });
      }
    } else {
      content.textContent = msg.content;
    }
    this.messageRaw.set(el, msg.content);
    if (msg.role === 'assistant' && msg.reasoning?.trim()) {
      // 已完成消息的思考过程默认收起；流式期间展开并自动滚动到底部
      body.appendChild(this.createThinkingElement(msg.reasoning, streaming, streaming));
    }
    if (msg.role === 'assistant' && msg.toolSteps?.length) {
      body.appendChild(this.createToolStepsElement(msg.toolSteps));
    }
    body.appendChild(content);
    const footer = document.createElement('div');
    footer.className = 'ai-msg-footer';
    footer.setAttribute('part', 'ai-msg-footer');
    const time = this.createMessageTime(msg);
    const showActions = msg.role === 'user' || (msg.done && msg.content.trim());
    const actions = showActions ? this.createActionBar(msg.role) : null;
    if (msg.role === 'user') {
      // 用户消息：操作按钮在时间左侧（默认隐藏，悬浮显示），时间始终贴右对齐气泡边缘
      if (actions) footer.appendChild(actions);
      footer.appendChild(time);
    } else {
      footer.appendChild(time);
      if (actions) footer.appendChild(actions);
    }
    body.appendChild(footer);
    el.appendChild(body);
    return el;
  }

  /** 思考过程内容框：粘性触底自动滚动（用户向上滚动后暂停，滚回底部自动恢复） */
  private scrollThinkingToBottom(content: HTMLElement, force = false): void {
    if (!force && this.thinkingSticky.get(content) === false) return;
    content.scrollTop = content.scrollHeight;
  }

  /** 助手消息的思考过程折叠块（默认展开，可点击折叠） */
  private createThinkingElement(reasoning: string, stickToBottom = false, open = true): HTMLElement {
    const details = document.createElement('details');
    details.className = 'ai-msg-thinking';
    details.setAttribute('part', 'ai-msg-thinking');
    details.open = open;
    const summary = document.createElement('summary');
    summary.className = 'ai-thinking-summary';
    const thinkingIcon = document.createElement('span');
    thinkingIcon.className = 'ai-thinking-icon';
    thinkingIcon.setAttribute('aria-hidden', 'true');
    thinkingIcon.innerHTML = iconSvg('thinking', 12);
    const thinkingLabel = document.createElement('span');
    thinkingLabel.className = 'ai-thinking-label';
    thinkingLabel.textContent = t('思考过程', 'Thinking process', this.locale);
    summary.append(thinkingIcon, thinkingLabel);
    const content = document.createElement('div');
    content.className = 'ai-thinking-content';
    content.setAttribute('part', 'ai-msg-thinking-content');
    content.textContent = reasoning;
    this.thinkingSticky.set(content, stickToBottom);
    content.addEventListener(
      'scroll',
      () => {
        const nearBottom = content.scrollHeight - content.scrollTop - content.clientHeight < 16;
        this.thinkingSticky.set(content, nearBottom);
      },
      { passive: true },
    );
    details.append(summary, content);
    if (stickToBottom) {
      this.scrollThinkingToBottom(content, true);
      requestAnimationFrame(() => this.scrollThinkingToBottom(content, true));
    }
    return details;
  }

  private renderMessages() {
    const list = this.q<HTMLElement>('.ai-messages');
    const empty = this.q<HTMLElement>('.ai-empty');
    this.streamingMarkdown?.destroy();
    this.streamingMarkdown = null;
    if (!this.messages.length) {
      empty.hidden = false;
      list.hidden = true;
      list.replaceChildren();
      this.q('.ai-empty-title').textContent = t('有什么可以帮你？', 'How can I help you write?', this.locale);
      this.updateEmptyStateCopy();
      return;
    }
    empty.hidden = true;
    list.hidden = false;
    list.replaceChildren();
    const afterFinalize: Array<{ el: HTMLElement; raw: string }> = [];
    for (const msg of this.messages) {
      list.appendChild(this.createMessageElement(msg, afterFinalize));
    }
    for (const item of afterFinalize) {
      try {
        void postProcessReading(item.el, 'default', this.locale).catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
    if (!this.autoScrollPaused) {
      requestAnimationFrame(() => this.scrollMessagesToBottom());
    }
  }

  private submit() {
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    const text = input.value.trim();
    if (!text || this.busy) return;
    const options = this.collectSendOptions(false, true);
    input.value = '';
    input.style.height = 'auto';
    this.clearPendingContext();
    this.hideMentionMenu();
    this.updateTokenEstimate();
    // 自动附带选区上下文：有选区时追加 <selection>，无选区时控制器忽略
    this.onSend?.(text, options);
  }

  private updateSendButton() {
    const send = this.q<HTMLButtonElement>('.ai-send');
    send.classList.toggle('busy', this.busy);
    const label = this.busy ? t('停止生成', 'Stop', this.locale) : t('发送', 'Send', this.locale);
    send.title = label;
    send.setAttribute('aria-label', label);
    this.updateQuickActionStates();
  }

  /* -------------------- 供控制器调用的流式 API -------------------- */

  /** 恢复本地保存的会话消息（全部视为已完成） */
  restoreConversation(messages: AiConversationMessage[]) {
    const fallbackTime = Date.now();
    this.messages = (Array.isArray(messages) ? messages : [])
      .filter(
        (msg) =>
          msg &&
          (msg.role === 'user' || msg.role === 'assistant') &&
          typeof msg.content === 'string' &&
          msg.content.trim(),
      )
      .map((msg) => ({
        role: msg.role,
        content: msg.content,
        createdAt: normalizeMessageTimestamp(msg.createdAt) ?? fallbackTime,
        ...(typeof msg.reasoning === 'string' && msg.reasoning.trim() ? { reasoning: msg.reasoning } : {}),
        ...(Array.isArray(msg.toolSteps) && msg.toolSteps.length ? { toolSteps: msg.toolSteps.map((step) => ({ ...step })) } : {}),
        done: true,
      }));
    this.autoScrollPaused = false;
    this.renderMessages();
  }

  /** 获取待持久化的会话消息（保留原始 Markdown 文本与思考过程） */
  getConversationMessages(): AiConversationMessage[] {
    return this.messages
      .filter((msg) => typeof msg.content === 'string' && msg.content.trim())
      .map((msg) => ({
        role: msg.role,
        content: msg.content,
        ...(normalizeMessageTimestamp(msg.createdAt) ? { createdAt: normalizeMessageTimestamp(msg.createdAt) } : {}),
        ...(msg.role === 'assistant' && typeof msg.reasoning === 'string' && msg.reasoning.trim()
          ? { reasoning: msg.reasoning }
          : {}),
        ...(msg.role === 'assistant' && Array.isArray(msg.toolSteps) && msg.toolSteps.length
          ? { toolSteps: msg.toolSteps.map((step) => ({ ...step })) }
          : {}),
        done: true,
      }));
  }

  /** 清空当前会话消息（开启新会话） */
  clearConversation() {
    this.settleConfirm(false);
    this.setProgress(null);
    this.hideMentionMenu();
    this.mentions = [];
    this.attachments = [];
    this.renderContextChips();
    this.messages = [];
    this.autoScrollPaused = false;
    this.renderMessages();
  }

  addUserMessage(content: string) {
    this.autoScrollPaused = false;
    // 新消息开始时收尾上一条未完成的流式回复，避免历史消息一直停留在 streaming 态
    for (const msg of this.messages) {
      if (msg.role === 'assistant' && !msg.done) msg.done = true;
    }
    this.messages.push({ role: 'user', content, createdAt: Date.now() });
    this.renderMessages();
    this.onMessagesChange?.();
  }

  beginAssistantMessage() {
    this.busy = true;
    this.messages.push({ role: 'assistant', content: '', done: false, createdAt: Date.now() });
    this.updateSendButton();
    this.renderMessages();
    return this.messages.length - 1;
  }

  /** 流式追加助手思考过程（reasoning_content / reasoning）；首次收到时创建折叠块 */
  appendAssistantReasoning(delta: string) {
    if (!delta) return;
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    last.reasoning = (last.reasoning || '') + delta;
    const list = this.q<HTMLElement>('.ai-messages');
    const entry = list.querySelector<HTMLElement>('.ai-msg-assistant.is-streaming');
    if (!entry) return;
    const body = entry.querySelector<HTMLElement>('.ai-msg-body');
    if (!body) return;
    let thinking = entry.querySelector<HTMLElement>('.ai-msg-thinking');
    let contentEl: HTMLElement | null = null;
    if (!thinking) {
      thinking = this.createThinkingElement(last.reasoning, true);
      const content = body.querySelector('.ai-msg-content');
      body.insertBefore(thinking, content || body.firstChild);
      contentEl = thinking.querySelector<HTMLElement>('.ai-thinking-content');
    } else {
      contentEl = thinking.querySelector<HTMLElement>('.ai-thinking-content');
      if (contentEl) contentEl.textContent = last.reasoning;
    }
    if (contentEl) this.scrollThinkingToBottom(contentEl);
    this.scrollMessagesToBottom();
  }

  /** 思考结束（开始输出正文）时收起当前流式消息的思考过程块 */
  private collapseStreamingThinking(): void {
    const list = this.q<HTMLElement>('.ai-messages');
    const thinking = list.querySelector<HTMLDetailsElement>('.ai-msg-assistant.is-streaming .ai-msg-thinking');
    if (thinking?.open) thinking.open = false;
  }

  appendAssistantChunk(delta: string) {
    if (!delta) return;
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    const firstContent = !last.content;
    last.content += delta;
    if (firstContent) this.collapseStreamingThinking();
    if (this.streamingMarkdown) {
      this.streamingMarkdown.setContent(last.content);
      const list = this.q<HTMLElement>('.ai-messages');
      const node = list.querySelector('.ai-msg-assistant.is-streaming .ai-msg-content') as HTMLElement | null;
      const entry = node?.closest<HTMLElement>('.ai-msg');
      if (entry) this.messageRaw.set(entry, last.content);
      return;
    }
    const list = this.q('.ai-messages');
    const nodes = list.querySelectorAll('.ai-msg-assistant .ai-msg-content');
    const node = nodes[nodes.length - 1] as HTMLElement | undefined;
    if (node) node.textContent = last.content;
    this.scrollMessagesToBottom();
  }

  /**
   * 结束当前流式回复：默认收尾最后一条助手消息；
   * 传入 error 时在空回复上原地写入错误，否则追加单独的助手错误消息。
   */
  private settleAssistant(error?: string) {
    const last = this.messages[this.messages.length - 1];
    if (error) {
      if (last && last.role === 'assistant') {
        // 先收尾可能仍在流式输出的部分回复，避免残留 streaming 态
        last.done = true;
        if (!last.content) last.content = `⚠ ${error}`;
        else this.messages.push({ role: 'assistant', content: `⚠ ${error}`, done: true, createdAt: Date.now() });
      } else {
        this.messages.push({ role: 'assistant', content: `⚠ ${error}`, done: true, createdAt: Date.now() });
      }
    } else if (last && last.role === 'assistant' && !last.done) {
      last.done = true;
    }
    this.busy = false;
    this.updateSendButton();
    this.renderMessages();
    this.onMessagesChange?.();
  }

  endAssistantMessage() {
    this.settleAssistant();
  }

  showError(message: string) {
    this.settleAssistant(message);
  }

  abort() {
    this.settleConfirm(false);
    this.setProgress(null);
    this.settleAssistant();
  }

  /* -------------------- @ 引用 / 附件 / 上下文 -------------------- */

  private renderContextChips() {
    const wrap = this.q<HTMLElement>('.ai-context-chips');
    if (!wrap) return;
    wrap.replaceChildren();
    const total = this.mentions.length + this.attachments.length;
    wrap.hidden = total === 0;
    this.mentions.forEach((mention, index) => {
      const chip = document.createElement('span');
      chip.className = 'ai-context-chip';
      chip.dataset.kind = 'mention';
      const label = document.createElement('span');
      label.className = 'ai-context-chip-label';
      label.textContent = `@${mention.label}`;
      label.title = mention.detail || mention.label;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ai-context-chip-remove';
      remove.dataset.remove = 'mention';
      remove.dataset.index = String(index);
      remove.setAttribute('aria-label', t('移除引用', 'Remove reference', this.locale));
      remove.textContent = '×';
      chip.append(label, remove);
      wrap.appendChild(chip);
    });
    this.attachments.forEach((attachment, index) => {
      const chip = document.createElement('span');
      chip.className = 'ai-context-chip ai-attachment-chip';
      chip.dataset.kind = attachment.kind;
      if (attachment.kind === 'image') {
        const img = document.createElement('img');
        img.className = 'ai-attachment-thumb';
        img.src = attachment.content;
        img.alt = '';
        chip.appendChild(img);
      } else {
        const icon = document.createElement('span');
        icon.className = 'ai-attachment-icon';
        icon.innerHTML = iconSvg('attach', 12);
        chip.appendChild(icon);
      }
      const label = document.createElement('span');
      label.className = 'ai-context-chip-label';
      label.textContent = attachment.name;
      label.title = attachment.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ai-context-chip-remove';
      remove.dataset.remove = 'attachment';
      remove.dataset.index = String(index);
      remove.setAttribute('aria-label', t('移除附件', 'Remove attachment', this.locale));
      remove.textContent = '×';
      chip.append(label, remove);
      wrap.appendChild(chip);
    });
  }

  private updateTokenEstimate() {
    const hint = this.q<HTMLElement>('.ai-token-hint');
    if (!hint) return;
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    let text = input?.value || '';
    if (this.hasSelection && this.contextSelectionLength > 0) text += ' '.repeat(this.contextSelectionLength);
    for (const mention of this.mentions) text += mention.content || '';
    for (const attachment of this.attachments) if (attachment.kind === 'text') text += attachment.content || '';
    const chars = text.length;
    const tokens = estimateTextTokens(text);
    const docTokens = this.contextDocLength > 0 ? Math.ceil(this.contextDocLength / 3) : 0;
    if (!chars && !docTokens) {
      hint.hidden = true;
      hint.textContent = '';
      hint.title = '';
      hint.classList.remove('warn');
      return;
    }
    const compact = (value: number) => (value >= 10_000 ? `${Math.round(value / 1000)}k` : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value));
    const msgPart = chars ? t(`~${compact(tokens)} tokens`, `~${compact(tokens)} tokens`, this.locale) : '';
    const docPart = docTokens ? t(`~${compact(docTokens)} tokens`, `~${compact(docTokens)} tokens`, this.locale) : '';
    hint.hidden = false;
    hint.classList.toggle('warn', docTokens > 20_000);
    hint.textContent = [msgPart, docPart].filter(Boolean).join(' · ');
    const detailParts: string[] = [];
    if (chars) detailParts.push(t(`当前输入/选区/引用/文本附件：约 ${chars} 字 · ~${tokens} tokens`, `Input/selection/references/attachments: ${chars} chars · ~${tokens} tokens`, this.locale));
    if (docTokens) detailParts.push(t(`当前文档约 ${this.contextDocLength} 字符 · ~${docTokens} tokens`, `Document: ${this.contextDocLength} chars · ~${docTokens} tokens`, this.locale));
    if (docTokens > 20_000) detailParts.push(t('文档较长，建议使用分段工具或引用片段，避免一次塞入过多上下文；估算为粗略值', 'Long document: prefer chunked tools or references to avoid oversized context; rough estimate only', this.locale));
    hint.title = detailParts.join('\n');
  }

  private hideMentionMenu() {
    const menu = this.q<HTMLElement>('.ai-mention-menu');
    if (!menu) return;
    menu.hidden = true;
    menu.replaceChildren();
    this.mentionResults = [];
    this.mentionStart = -1;
    this.mentionActive = 0;
  }

  private updateMentionMenu() {
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    const menu = this.q<HTMLElement>('.ai-mention-menu');
    if (!input || !menu) return;
    if (typeof this.onQueryMentions !== 'function') {
      this.hideMentionMenu();
      return;
    }
    const caret = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, caret);
    const match = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) {
      this.hideMentionMenu();
      return;
    }
    const query = match[1] || '';
    const results = this.onQueryMentions(query).slice(0, 8);
    if (!results.length) {
      this.hideMentionMenu();
      return;
    }
    this.mentionResults = results;
    this.mentionStart = caret - query.length - 1;
    if (this.mentionActive >= results.length) this.mentionActive = 0;
    this.renderMentionMenu(query);
  }

  private renderMentionMenu(query: string) {
    const menu = this.q<HTMLElement>('.ai-mention-menu');
    if (!menu) return;
    menu.replaceChildren();
    if (this.mentionActive >= this.mentionResults.length) this.mentionActive = 0;
    this.mentionResults.forEach((item, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ai-mention-item${index === this.mentionActive ? ' is-active' : ''}`;
      btn.dataset.mentionIndex = String(index);
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(index === this.mentionActive));
      const kind = document.createElement('span');
      kind.className = 'ai-mention-kind';
      kind.textContent = item.kind === 'heading' ? 'H' : item.kind === 'block' ? '¶' : item.kind === 'selection' ? '选' : item.kind === 'document' ? '文' : item.kind === 'title' ? '题' : '摘';
      const body = document.createElement('span');
      body.className = 'ai-mention-body';
      const label = document.createElement('span');
      label.className = 'ai-mention-label';
      label.textContent = item.label;
      const detail = document.createElement('span');
      detail.className = 'ai-mention-detail';
      detail.textContent = item.detail || '';
      body.append(label, detail);
      btn.append(kind, body);
      menu.appendChild(btn);
    });
    const empty = document.createElement('div');
    empty.className = 'ai-mention-empty';
    empty.textContent = query ? t(`无匹配引用「${query}」`, `No matches for "${query}"`, this.locale) : t('选择要引用的内容', 'Choose content to reference', this.locale);
    if (empty.textContent && !this.mentionResults.length) menu.appendChild(empty);
    menu.hidden = false;
  }

  private handleMentionKeydown(event: KeyboardEvent): boolean {
    const menu = this.q<HTMLElement>('.ai-mention-menu');
    if (!menu || menu.hidden) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const len = this.mentionResults.length;
      if (!len) return true;
      this.mentionActive = (this.mentionActive + (event.key === 'ArrowDown' ? 1 : -1) + len) % len;
      this.renderMentionMenu('');
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      if (!this.mentionResults.length) return false;
      event.preventDefault();
      const mention = this.mentionResults[this.mentionActive];
      if (mention) this.selectMention(mention);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.hideMentionMenu();
      return true;
    }
    return false;
  }

  private insertMentionTrigger() {
    if (this.busy) return;
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const before = input.value.slice(0, start);
    const prefix = before && !/\s$/.test(before) ? ' ' : '';
    const insert = `${prefix}@`;
    input.value = before + insert + input.value.slice(end);
    const caret = start + insert.length;
    input.focus();
    try {
      input.setSelectionRange(caret, caret);
    } catch {
      /* ignore */
    }
    this.autoResize(input);
    this.updateMentionMenu();
    this.updateTokenEstimate();
  }

  private selectMention(mention: InkMarkAiMention) {
    const input = this.q<HTMLTextAreaElement>('.ai-input');
    if (input && this.mentionStart >= 0) {
      const caret = input.selectionStart ?? input.value.length;
      const start = Math.max(0, Math.min(this.mentionStart, input.value.length));
      const end = Math.max(start, Math.min(caret, input.value.length));
      const before = input.value.slice(0, start).replace(/\s+$/, (m) => (m.length > 1 ? ' ' : m));
      const after = input.value.slice(end).replace(/^\s+/, '');
      const sep = before && after ? ' ' : '';
      input.value = `${before}${sep}${after}`;
      const nextCaret = before.length + (sep ? 1 : 0);
      input.focus();
      try {
        input.setSelectionRange(nextCaret, nextCaret);
      } catch {
        /* ignore */
      }
      this.autoResize(input);
    }
    if (!this.mentions.some((item) => item.id === mention.id)) {
      this.mentions.push({ ...mention });
    }
    this.renderContextChips();
    this.updateTokenEstimate();
    this.hideMentionMenu();
  }

  private async handleAttachmentFiles(files: FileList | null) {
    const input = this.q<HTMLInputElement>('.ai-attach-input');
    const list = files ? Array.from(files) : [];
    if (input) input.value = '';
    if (!list.length) return;
    let added = 0;
    for (const file of list) {
      if (this.attachments.length >= 5) {
        this.showToast(t('最多添加 5 个附件', 'At most 5 attachments', this.locale));
        break;
      }
      const isImage = file.type.startsWith('image/');
      try {
        if (isImage) {
          if (file.size > 2 * 1024 * 1024) {
            this.showToast(t(`图片过大：${file.name}（最大 2MB）`, `Image too large: ${file.name} (max 2MB)`, this.locale));
            continue;
          }
          const dataUrl = await this.readFileAsDataUrl(file);
          if (!dataUrl) continue;
          this.attachments.push({
            id: `attach-${++this.mentionSeq}`,
            name: file.name || t('图片', 'Image', this.locale),
            kind: 'image',
            content: dataUrl,
            mime: file.type,
            size: file.size,
          });
          added++;
        } else {
          if (file.size > 300 * 1024) {
            this.showToast(t(`文件过大：${file.name}（文本最大 300KB）`, `File too large: ${file.name} (text max 300KB)`, this.locale));
            continue;
          }
          const text = await this.readFileText(file);
          if (!text.trim()) continue;
          this.attachments.push({
            id: `attach-${++this.mentionSeq}`,
            name: file.name || t('附件', 'Attachment', this.locale),
            kind: 'text',
            content: text.slice(0, 60_000),
            mime: file.type || 'text/plain',
            size: file.size,
          });
          added++;
        }
      } catch {
        this.showToast(t(`读取失败：${file.name}`, `Failed to read: ${file.name}`, this.locale));
      }
    }
    if (added) {
      this.renderContextChips();
      this.updateTokenEstimate();
      this.showToast(t(`已添加 ${added} 个附件`, `${added} attachment${added === 1 ? '' : 's'} added`, this.locale));
    }
  }

  private readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(file);
    });
  }

  private readFileText(file: File): Promise<string> {
    if (typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsText(file);
    });
  }

  /* -------------------- 模型切换 / 快捷指令管理 -------------------- */

  private modelOptions(): string[] {
    const raw = this.configSummary?.models;
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const name = item.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push(name);
    }
    return out;
  }

  private updateModelSwitcher() {
    const wrap = this.q<HTMLElement>('.ai-model-wrap');
    const label = this.q<HTMLElement>('.ai-model-label');
    const menu = this.q<HTMLElement>('.ai-model-menu');
    if (!wrap || !label || !menu) return;
    const models = this.modelOptions();
    const current = (this.configSummary?.model || '').trim();
    if (models.length < 2 && !(models.length === 1 && current && models[0] !== current)) {
      wrap.hidden = true;
      this.closeModelMenu();
      return;
    }
    wrap.hidden = false;
    const active = current || models[0] || '';
    label.textContent = active || t('选择模型', 'Choose model', this.locale);
    const all = active && !models.includes(active) ? [active, ...models] : models;
    menu.replaceChildren();
    for (const model of all) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ai-model-option${model === active ? ' is-active' : ''}`;
      btn.dataset.model = model;
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', String(model === active));
      btn.textContent = model;
      menu.appendChild(btn);
    }
    if (!this.modelMenuOpen) menu.hidden = true;
  }

  private toggleModelMenu() {
    if (this.modelMenuOpen) {
      this.closeModelMenu();
      return;
    }
    const wrap = this.q<HTMLElement>('.ai-model-wrap');
    const menu = this.q<HTMLElement>('.ai-model-menu');
    if (!wrap || wrap.hidden || !menu) return;
    this.updateModelSwitcher();
    this.modelMenuOpen = true;
    menu.hidden = false;
    this.q('.ai-model-btn').setAttribute('aria-expanded', 'true');
    this.q('.ai-model-wrap').classList.add('is-open');
  }

  private closeModelMenu() {
    const menu = this.q<HTMLElement>('.ai-model-menu');
    if (menu) menu.hidden = true;
    this.q('.ai-model-btn')?.setAttribute('aria-expanded', 'false');
    this.q('.ai-model-wrap')?.classList.remove('is-open');
    this.modelMenuOpen = false;
  }

  /* -------------------- 进度 / 确认 / 工具轨迹 -------------------- */

  setProgress(text: string | null, current?: number, total?: number) {
    const bar = this.q<HTMLElement>('.ai-progress');
    if (!bar) return;
    if (!text) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const label = bar.querySelector<HTMLElement>('.ai-progress-label');
    if (label) label.textContent = text;
    const fill = bar.querySelector<HTMLElement>('.ai-progress-bar i');
    if (fill) {
      const pct =
        typeof total === 'number' && total > 0 && typeof current === 'number'
          ? Math.max(4, Math.min(100, Math.round(((current + 1) / total) * 100)))
          : 8;
      fill.style.width = `${pct}%`;
    }
  }

  confirmToolAction(name: string, summary: string): Promise<boolean> {
    this.settleConfirm(false);
    const overlay = this.q<HTMLElement>('.ai-confirm');
    if (!overlay) return Promise.resolve(true);
    this.q('.ai-confirm-title').textContent = t('确认执行 AI 操作？', 'Confirm AI action?', this.locale);
    this.q('.ai-confirm-detail').textContent = `${name}：${summary}`;
    this.q('.ai-confirm-cancel').textContent = t('取消', 'Cancel', this.locale);
    this.q('.ai-confirm-ok').textContent = t('确认执行', 'Confirm', this.locale);
    overlay.hidden = false;
    requestAnimationFrame(() => this.q<HTMLButtonElement>('.ai-confirm-ok')?.focus());
    return new Promise((resolve) => {
      this.pendingConfirm = resolve;
    });
  }

  private settleConfirm(value: boolean) {
    const overlay = this.q<HTMLElement>('.ai-confirm');
    if (overlay && !overlay.hidden) overlay.hidden = true;
    const resolve = this.pendingConfirm;
    this.pendingConfirm = null;
    if (resolve) resolve(value);
  }

  appendToolTrace(call: { id: string; name: string; arguments: string }) {
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    const step: AiToolTrace = { id: call.id, name: call.name, arguments: call.arguments };
    last.toolSteps = [...(last.toolSteps || []), step].slice(-50);
    this.syncToolTraceDom();
  }

  finishToolTrace(id: string, result: string, error: boolean) {
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    const step = [...(last.toolSteps || [])].reverse().find((item) => item.id === id);
    if (!step) return;
    step.result = result;
    step.error = error;
    this.syncToolTraceDom();
  }

  private syncToolTraceDom() {
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    const list = this.q<HTMLElement>('.ai-messages');
    const entry = list.querySelector<HTMLElement>('.ai-msg-assistant.is-streaming');
    if (!entry) return;
    const body = entry.querySelector<HTMLElement>('.ai-msg-body');
    if (!body) return;
    let container = body.querySelector<HTMLElement>('.ai-tool-steps');
    if (!container) {
      container = document.createElement('div');
      container.className = 'ai-tool-steps';
      container.setAttribute('part', 'ai-tool-steps');
      const content = body.querySelector('.ai-msg-content');
      body.insertBefore(container, content || null);
    }
    container.replaceChildren(...(last.toolSteps || []).map((step) => this.createToolStepElement(step)));
    this.scrollMessagesToBottom();
  }

  private createToolStepsElement(steps: AiToolTrace[]): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'ai-tool-steps';
    wrap.setAttribute('part', 'ai-tool-steps');
    for (const step of steps) wrap.appendChild(this.createToolStepElement(step));
    return wrap;
  }

  private createToolStepElement(step: AiToolTrace): HTMLElement {
    const details = document.createElement('details');
    details.className = `ai-tool-step${step.error ? ' is-error' : ''}${step.result === undefined ? ' is-pending' : ''}`;
    details.setAttribute('part', 'ai-tool-step');
    const summary = document.createElement('summary');
    summary.className = 'ai-tool-step-summary';
    const status =
      step.result === undefined
        ? t('执行中…', 'Running…', this.locale)
        : step.error
          ? t('失败', 'Failed', this.locale)
          : t('完成', 'Done', this.locale);
    const toolIcon = document.createElement('span');
    toolIcon.className = 'ai-tool-step-icon';
    toolIcon.setAttribute('aria-hidden', 'true');
    toolIcon.innerHTML = iconSvg('tool', 12);
    const toolLabel = document.createElement('span');
    toolLabel.className = 'ai-tool-step-label';
    toolLabel.textContent = `${step.name} · ${status}`;
    summary.append(toolIcon, toolLabel);
    const body = document.createElement('div');
    body.className = 'ai-tool-step-body';
    const argsTitle = document.createElement('div');
    argsTitle.className = 'ai-tool-step-title';
    argsTitle.textContent = t('参数', 'Arguments', this.locale);
    const argsPre = document.createElement('pre');
    argsPre.className = 'ai-tool-step-args';
    argsPre.textContent = step.arguments || '{}';
    body.append(argsTitle, argsPre);
    if (step.result !== undefined) {
      const resultTitle = document.createElement('div');
      resultTitle.className = 'ai-tool-step-title';
      resultTitle.textContent = t('结果', 'Result', this.locale);
      const resultPre = document.createElement('pre');
      resultPre.className = 'ai-tool-step-result';
      let pretty = step.result;
      try {
        pretty = JSON.stringify(JSON.parse(step.result), null, 2);
      } catch {
        /* keep raw */
      }
      resultPre.textContent = pretty;
      body.append(resultTitle, resultPre);
    }
    details.append(summary, body);
    return details;
  }

  /* -------------------- Toast / 布局 / 停靠 / 尺寸 -------------------- */

  showToast(
    message: string,
    options?: { actionLabel?: string; onAction?: () => void; duration?: number },
  ) {
    const toast = this.q<HTMLElement>('.ai-toast');
    if (!toast) return;
    const text = toast.querySelector<HTMLElement>('.ai-toast-text');
    const action = toast.querySelector<HTMLButtonElement>('.ai-toast-action');
    if (text) text.textContent = message;
    this.toastAction = options?.onAction || null;
    if (action) {
      if (options?.actionLabel && options?.onAction) {
        action.hidden = false;
        action.textContent = options.actionLabel;
      } else {
        action.hidden = true;
        action.textContent = '';
      }
    }
    toast.hidden = false;
    toast.classList.add('is-visible');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.hideToast(), options?.duration ?? 2000);
  }

  private hideToast() {
    const toast = this.q<HTMLElement>('.ai-toast');
    if (!toast) return;
    toast.classList.remove('is-visible');
    toast.hidden = true;
    this.toastAction = null;
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  private restorePanelLayout() {
    if (this.layoutRestored) return;
    this.layoutRestored = true;
    const stored = loadAiPanelLayout();
    if (!stored) return;
    if (stored.dockSide) this.dockSide = stored.dockSide;
    else if (stored.docked) this.dockSide = 'right';
    if (stored.width || stored.height) {
      this.panelLayout = {
        ...(stored.width ? { width: stored.width } : {}),
        ...(stored.height ? { height: stored.height } : {}),
      };
    }
    if (this.dockSide) this.clampDockedPanelWidth();
    this.applyDialogLayout();
  }

  /** 读取停靠侧栏宽度的最小/最大限制（支持通过 CSS 变量覆盖，并保证编辑区至少保留 240px） */
  private dockWidthBounds(hostWidth: number): { min: number; max: number } {
    let min = AI_PANEL_DOCK_MIN_WIDTH;
    let max = AI_PANEL_DOCK_MAX_WIDTH;
    const root = this.parentElement;
    if (root && typeof getComputedStyle === 'function') {
      const styles = getComputedStyle(root);
      const parse = (name: string, fallback: number) => {
        const value = parseFloat(styles.getPropertyValue(name));
        return Number.isFinite(value) && value > 0 ? value : fallback;
      };
      min = parse('--ink-ai-dock-min-width', min);
      max = parse('--ink-ai-dock-max-width', max);
    }
    if (max < min) max = min;
    const editorMin = 240;
    const availableMax = Math.max(min, hostWidth - editorMin);
    const clampedMax = Math.min(max, availableMax);
    return { min: Math.min(min, clampedMax), max: clampedMax };
  }

  private clampDockedPanelWidth(): void {
    if (!this.dockSide) return;
    const root = this.parentElement;
    const hostWidth = root?.getBoundingClientRect().width || this.getBoundingClientRect().width;
    if (!hostWidth) return;
    const bounds = this.dockWidthBounds(hostWidth);
    const dialog = this.q<HTMLElement>('.ai-dialog');
    const current =
      this.panelLayout.width ||
      (dialog ? parseFloat(getComputedStyle(dialog).getPropertyValue('--ink-ai-dialog-width')) : NaN) ||
      404;
    const width = Math.round(Math.min(bounds.max, Math.max(bounds.min, current)));
    if (width !== this.panelLayout.width) {
      this.panelLayout = { ...this.panelLayout, width };
    }
  }

  /** 同步右侧停靠状态到宿主根布局（真实占用编辑区右侧空间，而不是覆盖） */
  private syncDockedLayout() {
    const root = this.parentElement;
    if (!root || !root.classList.contains('ink-root')) return;
    const dockedOpen = this.dockSide !== null && this.openState;
    root.classList.toggle('ink-ai-docked', dockedOpen);
    root.classList.toggle('ink-ai-docked-left', dockedOpen && this.dockSide === 'left');
    root.classList.toggle('ink-ai-docked-right', dockedOpen && this.dockSide === 'right');
    if (dockedOpen) {
      if (this.panelLayout.width) root.style.setProperty('--ink-ai-dock-width', `${Math.round(this.panelLayout.width)}px`);
      else root.style.removeProperty('--ink-ai-dock-width');
    } else {
      root.style.removeProperty('--ink-ai-dock-width');
    }
  }

  private applyDialogLayout() {
    const dialog = this.q<HTMLElement>('.ai-dialog');
    if (!dialog) return;
    const docked = this.dockSide !== null;
    dialog.classList.toggle('is-docked', docked);
    dialog.classList.toggle('is-docked-left', this.dockSide === 'left');
    dialog.classList.toggle('is-docked-right', this.dockSide === 'right');
    if (this.panelLayout.width) dialog.style.setProperty('--ink-ai-dialog-width', `${this.panelLayout.width}px`);
    else dialog.style.removeProperty('--ink-ai-dialog-width');
    if (this.panelLayout.height) dialog.style.setProperty('--ink-ai-dialog-height', `${this.panelLayout.height}px`);
    else dialog.style.removeProperty('--ink-ai-dialog-height');
    this.updateDockButton();
    this.syncDockedLayout();
    if (docked) {
      dialog.style.right = '';
      dialog.style.top = '';
      dialog.style.bottom = '';
      dialog.style.left = '';
      this.dialogPosition = null;
    } else {
      dialog.style.right = '';
      dialog.style.bottom = '';
    }
  }

  private persistPanelLayout() {
    saveAiPanelLayout({
      ...this.panelLayout,
      dockSide: this.dockSide || undefined,
    });
  }

  private updateDockButton() {
    const rightBtn = this.q<HTMLButtonElement>('.ai-dock');
    const leftBtn = this.q<HTMLButtonElement>('.ai-dock-left');
    if (rightBtn) {
      const active = this.dockSide === 'right';
      rightBtn.setAttribute('aria-pressed', String(active));
      rightBtn.classList.toggle('is-active', active);
      rightBtn.title = active
        ? t('取消右侧停靠', 'Undock panel', this.locale)
        : t('停靠到右侧栏', 'Dock to right side', this.locale);
      rightBtn.setAttribute('aria-label', rightBtn.title);
    }
    if (leftBtn) {
      const active = this.dockSide === 'left';
      leftBtn.setAttribute('aria-pressed', String(active));
      leftBtn.classList.toggle('is-active', active);
      leftBtn.title = active
        ? t('取消左侧停靠', 'Undock panel', this.locale)
        : t('停靠到左侧栏', 'Dock to left side', this.locale);
      leftBtn.setAttribute('aria-label', leftBtn.title);
    }
  }

  private toggleDialogDock(side: AiPanelDockSide) {
    this.dockSide = this.dockSide === side ? null : side;
    if (this.dockSide) this.clampDockedPanelWidth();
    this.applyDialogLayout();
    if (!this.dockSide) {
      this.dialogPosition = null;
      this.positionDialog();
    }
    this.persistPanelLayout();
    this.showToast(
      this.dockSide === 'left'
        ? t('已停靠到左侧', 'Docked to left', this.locale)
        : this.dockSide === 'right'
          ? t('已停靠到右侧', 'Docked to right', this.locale)
          : t('已取消停靠', 'Undocked', this.locale),
      { duration: 1400 },
    );
  }

  private bindDialogResize() {
    const handle = this.q<HTMLElement>('.ai-resize-handle');
    const dialog = this.q<HTMLElement>('.ai-dialog');
    if (!handle || !dialog) return;
    let startW = 0;
    let startH = 0;
    bindPointerDrag(handle, {
      canStart: () => this.openState,
      onStart: (event) => {
        startW = dialog.offsetWidth;
        startH = dialog.offsetHeight;
        event.preventDefault();
        event.stopPropagation();
      },
      onMove: ({ dx, dy }) => {
        // 停靠时面板宿主只是侧栏列，宽度限制与拖拽边界需按整个编辑器根容器计算
        const root = this.parentElement;
        const host = this.dockSide && root ? root.getBoundingClientRect() : this.getBoundingClientRect();
        if (!host.width || !host.height) return;
        if (this.dockSide) {
          // 右侧停靠拖左边界（向左变宽）；左侧停靠拖右边界（向右变宽）
          const bounds = this.dockWidthBounds(host.width);
          const desired = this.dockSide === 'left' ? startW + dx : startW - dx;
          const width = Math.round(Math.min(bounds.max, Math.max(bounds.min, desired)));
          this.panelLayout = { ...this.panelLayout, width };
          dialog.style.setProperty('--ink-ai-dialog-width', `${width}px`);
          this.syncDockedLayout();
          return;
        }
        const maxW = Math.max(AI_PANEL_MIN_WIDTH, host.width - 24);
        const maxH = Math.max(AI_PANEL_MIN_HEIGHT, host.height - 24);
        const width = Math.round(Math.min(maxW, Math.max(AI_PANEL_MIN_WIDTH, startW + dx)));
        const height = Math.round(Math.min(maxH, Math.max(AI_PANEL_MIN_HEIGHT, startH + dy)));
        this.panelLayout = { ...this.panelLayout, width, ...(height ? { height } : {}) };
        dialog.style.setProperty('--ink-ai-dialog-width', `${width}px`);
        if (height) dialog.style.setProperty('--ink-ai-dialog-height', `${height}px`);
        this.positionDialog();
      },
      onEnd: () => {
        this.persistPanelLayout();
      },
    });
  }

  setOpen(open: boolean) {
    const changed = open !== this.openState;
    this.openState = open;
    const dialog = this.q<HTMLElement>('.ai-dialog');
    const active = this.root.activeElement;
    const hadDialogFocus = Boolean(active && dialog.contains(active));
    if (!open) {
      this.dialogPosition = null;
      this.settleConfirm(false);
      this.hideMentionMenu();
      this.closeModelMenu();
      this.hideToast();
    }
    dialog.hidden = !open;
    if (open) {
      this.restorePanelLayout();
      this.applyDialogLayout();
      this.autoScrollPaused = false;
      requestAnimationFrame(() => this.scrollMessagesToBottom(true));
      requestAnimationFrame(() => this.updateQuickScrollState());
      // 入场动画只在打开时通过一次性 class 触发，拖拽/重排不会重启动画导致闪烁
      if (this.openAnimTimer) {
        clearTimeout(this.openAnimTimer);
        this.openAnimTimer = null;
      }
      dialog.classList.remove('is-opening');
      void dialog.offsetWidth;
      dialog.classList.add('is-opening');
      this.openAnimTimer = setTimeout(() => {
        this.openAnimTimer = null;
        dialog.classList.remove('is-opening');
      }, 240);
      // 同步完成定位后再绘制，避免弹窗先在左上角闪现
      this.positionDialog();
      requestAnimationFrame(() => this.positionDialog());
    } else if (this.openAnimTimer) {
      clearTimeout(this.openAnimTimer);
      this.openAnimTimer = null;
      dialog.classList.remove('is-opening');
    }
    this.syncDockedLayout();
    // 仅在从关闭切换到打开时聚焦输入框，避免 configure() 等无关调用抢走编辑器焦点
    if (open && changed) requestAnimationFrame(() => this.q<HTMLTextAreaElement>('.ai-input').focus());
    if (!open && changed && hadDialogFocus) {
      // 关闭后若焦点仍在弹窗内，归还焦点到宿主/编辑器
      this.onAfterClose?.();
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-ai-panel')) {
  customElements.define('ink-ai-panel', InkAiPanelElement);
}
