/**
 * 实时预览代码块 / frontmatter Widget。
 */
import { WidgetType, type EditorView } from '@codemirror/view';
import { redo, undo } from '@codemirror/commands';
import { copyText, escapeHtml, isImeComposing } from '../utils/dom';
import {
  CODE_LANG_OPTIONS,
  codeCopyButtonHtml,
  codeLangLabel,
  findCodeLangOption,
  flashCopied,
  highlightCodeHtml,
} from '../utils/code';
import { extractFrontmatter } from '../utils/markdown-text';

/* ------------------------------------------------------------------ */
/* 代码块：头部语言条（行内）与整块卡片 Widget                           */
/* ------------------------------------------------------------------ */

/** 绑定复制按钮：复制代码并展示成功反馈 */
function bindCodeCopy(btn: HTMLElement, getCode: () => string, locale: string): void {
  btn.addEventListener('mousedown', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  btn.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const code = getCode();
    if (!code) return;
    void copyText(code)
      .then((ok) => {
        if (ok) flashCopied(btn, locale);
      })
      .catch(() => undefined);
  });
}

const CODE_LANG_CHECK_SVG =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.2 3.1 3.1L13 4.6"/></svg>';

let codeLangMenuSeq = 0;
let activeCodeLangMenuClose: (() => void) | null = null;
const codeLangMenuCleanup = new WeakMap<HTMLElement, () => void>();

/** 关闭指定代码块内已打开的语言菜单（Widget 销毁时清理遗留浮层） */
function closeCodeLangMenuIn(root: HTMLElement): void {
  const widget = root.classList.contains('ink-code-lang-widget')
    ? root
    : root.querySelector<HTMLElement>('.ink-code-lang-widget');
  const close = widget ? codeLangMenuCleanup.get(widget) : undefined;
  close?.();
}

interface CodeLangMenuOptions {
  view: EditorView;
  trigger: HTMLButtonElement;
  labelEl: HTMLElement;
  lang: string;
  selectedValue: string;
  options: Array<{ value: string; label: string }>;
  infoFrom: number;
  infoTo: number;
  locale: string;
  onClose: () => void;
}

/**
 * 打开自定义语言下拉面板（非原生 select，样式与工具栏/右键菜单一致）：
 * 定位在触发按钮下方（空间不足时翻到上方），支持鼠标点击、方向键/Home/End/Enter/Esc 导航与点击外部关闭。
 */
function openCodeLangMenu(opts: CodeLangMenuOptions): () => void {
  activeCodeLangMenuClose?.();
  const { view, trigger, labelEl, options, selectedValue, infoFrom, infoTo, locale, onClose } = opts;
  const isEn = locale.toLowerCase().startsWith('en');
  const menu = document.createElement('div');
  const menuId = `ink-code-lang-menu-${++codeLangMenuSeq}`;
  menu.id = menuId;
  menu.className = 'ink-code-lang-menu';
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', isEn ? 'Code language' : '代码语言');
  menu.setAttribute('part', 'code-lang-menu');

  const optionEls: HTMLButtonElement[] = [];
  let activeIndex = Math.max(
    0,
    options.findIndex((item) => item.value === selectedValue),
  );
  let closed = false;
  let closeFn: () => void = () => undefined;

  const setActive = (index: number, scroll = true) => {
    const len = optionEls.length;
    if (!len) return;
    activeIndex = ((index % len) + len) % len;
    optionEls.forEach((el, i) => el.classList.toggle('is-active', i === activeIndex));
    const activeEl = optionEls[activeIndex];
    trigger.setAttribute('aria-activedescendant', activeEl.id);
    if (scroll) activeEl.scrollIntoView({ block: 'nearest' });
  };

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    labelEl.textContent = option.label;
    trigger.setAttribute('aria-label', isEn ? `Code language: ${option.label}` : `代码语言：${option.label}`);
    closeFn();
    if (option.value === selectedValue) return;
    view.dispatch({
      changes: { from: infoFrom, to: infoTo, insert: option.value },
      userEvent: 'input.codeLang',
    });
  };

  options.forEach((item, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-code-lang-option';
    btn.id = `${menuId}-opt-${index}`;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', item.value === selectedValue ? 'true' : 'false');
    btn.dataset.lang = item.value;
    btn.tabIndex = -1;
    const check = document.createElement('span');
    check.className = 'ink-code-lang-option-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = CODE_LANG_CHECK_SVG;
    const label = document.createElement('span');
    label.className = 'ink-code-lang-option-label';
    label.textContent = item.label;
    btn.append(check, label);
    // 用 pointermove 而非 pointerenter：菜单在静止鼠标下方打开时不应抢占键盘高亮项
    btn.addEventListener('pointermove', () => {
      if (activeIndex !== index) setActive(index, false);
    });
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      choose(index);
    });
    optionEls.push(btn);
    menu.appendChild(btn);
  });

  const onPointerDown = (event: PointerEvent) => {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.includes(menu) || path.includes(trigger)) return;
    closeFn();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeFn();
        trigger.focus({ preventScroll: true });
        break;
      case 'Tab':
        closeFn();
        break;
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        setActive(activeIndex + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        setActive(activeIndex - 1);
        break;
      case 'Home':
        event.preventDefault();
        event.stopPropagation();
        setActive(0);
        break;
      case 'End':
        event.preventDefault();
        event.stopPropagation();
        setActive(optionEls.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        event.stopPropagation();
        choose(activeIndex);
        break;
      default:
        break;
    }
  };
  const onViewportChange = () => closeFn();
  const onScroll = (event: Event) => {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.includes(menu)) return;
    closeFn();
  };

  const rootNode = view.dom.getRootNode();
  const portal: HTMLElement | ShadowRoot = rootNode instanceof ShadowRoot ? rootNode : document.body;
  portal.appendChild(menu);

  const rect = trigger.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const pad = 8;
  const gap = 6;
  let left = rect.left;
  if (left + menuRect.width > window.innerWidth - pad) {
    left = Math.max(pad, window.innerWidth - menuRect.width - pad);
  }
  let top = rect.bottom + gap;
  if (top + menuRect.height > window.innerHeight - pad) {
    const above = rect.top - menuRect.height - gap;
    top = above >= pad ? above : Math.max(pad, window.innerHeight - menuRect.height - pad);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  trigger.setAttribute('aria-expanded', 'true');
  trigger.parentElement?.classList.add('is-open');
  setActive(activeIndex, false);
  optionEls[activeIndex]?.scrollIntoView({ block: 'nearest' });

  closeFn = () => {
    if (closed) return;
    closed = true;
    menu.remove();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    trigger.parentElement?.classList.remove('is-open');
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('blur', onViewportChange);
    if (activeCodeLangMenuClose === closeFn) activeCodeLangMenuClose = null;
    onClose();
  };
  activeCodeLangMenuClose = closeFn;
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('blur', onViewportChange);
  return closeFn;
}

/** 自定义语言选择下拉：从常用编程语言列表中选择，更新 ```lang 中的语言名（保留未知自定义语言） */
function createCodeLangLabel(
  lang: string,
  infoFrom: number,
  infoTo: number,
  view: EditorView,
  locale: string,
): HTMLElement {
  const isEn = locale.toLowerCase().startsWith('en');
  const normalized = (lang || '').trim().toLowerCase();
  const matched = findCodeLangOption(normalized);
  const displayLabel = matched?.label ?? (normalized || 'text');
  const options = matched
    ? CODE_LANG_OPTIONS
    : [{ value: normalized || 'text', label: normalized || 'text' }, ...CODE_LANG_OPTIONS];
  const selectedValue = matched ? matched.value : normalized || 'text';

  const el = document.createElement('span');
  el.className = 'ink-code-lang-widget';
  el.title = isEn ? 'Select language' : '选择语言';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'ink-code-lang-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', isEn ? `Code language: ${displayLabel}` : `代码语言：${displayLabel}`);
  const label = document.createElement('span');
  label.className = 'ink-code-lang-label';
  label.textContent = displayLabel;
  trigger.appendChild(label);
  el.appendChild(trigger);

  let closeMenu: (() => void) | null = null;
  const openMenu = () => {
    if (closeMenu) return;
    closeMenu = openCodeLangMenu({
      view,
      trigger,
      labelEl: label,
      lang: normalized,
      selectedValue,
      options,
      infoFrom,
      infoTo,
      locale,
      onClose: () => {
        closeMenu = null;
      },
    });
    codeLangMenuCleanup.set(el, () => closeMenu?.());
  };
  trigger.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (closeMenu) closeMenu();
    else openMenu();
  });
  trigger.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (!closeMenu && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      openMenu();
    }
  });
  el.addEventListener('mousedown', (event) => event.stopPropagation());
  el.addEventListener('pointerdown', (event) => event.stopPropagation());
  el.addEventListener('click', (event) => event.stopPropagation());
  return el;
}

/** 行内代码块头部条（活动编辑态：首行围栏替换为语言标签 + 复制按钮） */
export class CodeLangWidget extends WidgetType {
  constructor(
    readonly lang: string,
    readonly code: string,
    readonly codeFrom: number,
    readonly infoFrom: number,
    readonly infoTo: number,
    readonly locale: string = 'zh-CN',
  ) {
    super();
  }
  eq(other: CodeLangWidget) {
    return (
      other.lang === this.lang &&
      other.code === this.code &&
      other.codeFrom === this.codeFrom &&
      other.infoFrom === this.infoFrom &&
      other.infoTo === this.infoTo &&
      other.locale === this.locale
    );
  }
  toDOM(view: EditorView) {
    const el = document.createElement('span');
    el.className = 'ink-code-head-widget';
    const label = createCodeLangLabel(this.lang, this.infoFrom, this.infoTo, view, this.locale);
    el.appendChild(label);
    const wrap = document.createElement('span');
    wrap.innerHTML = codeCopyButtonHtml(this.locale);
    const copyBtn = wrap.firstElementChild as HTMLElement;
    bindCodeCopy(copyBtn, () => this.code, this.locale);
    el.appendChild(copyBtn);
    el.addEventListener('mousedown', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('.ink-code-copy') || target.closest('.ink-code-lang-widget')) {
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ selection: { anchor: this.codeFrom }, scrollIntoView: true });
      view.focus();
    });
    el.addEventListener('click', (event) => {
      event.stopPropagation();
    });
    return el;
  }
  destroy(dom: HTMLElement): void {
    closeCodeLangMenuIn(dom);
  }
  ignoreEvent() {
    return true;
  }
}

/** 代码块卡片 DOM 运行时状态：保存最新 Widget 数据与可复用的编辑控件 */
interface CodeBlockDomState {
  widget: CodeBlockWidget;
  editing: boolean;
  el: HTMLElement;
  pre: HTMLPreElement;
  codeEl: HTMLElement;
  editor?: HTMLElement;
  textarea?: HTMLTextAreaElement;
  composing: boolean;
  layoutFrame: number;
}

const codeBlockStates = new WeakMap<HTMLElement, CodeBlockDomState>();

/** 编辑态下同步高亮背景、输入区高度与滚动偏移 */
function layoutCodeEditor(state: CodeBlockDomState): void {
  const ta = state.textarea;
  if (!ta || !state.editing) return;
  if (!ta.isConnected) return;
  const cs = getComputedStyle(ta);
  const maxHeight = parseFloat(cs.maxHeight);
  const prevTop = ta.scrollTop;
  const prevLeft = ta.scrollLeft;
  ta.style.height = 'auto';
  const contentHeight = ta.scrollHeight;
  const height = Number.isFinite(maxHeight) && maxHeight > 0 ? Math.min(contentHeight, maxHeight) : contentHeight;
  ta.style.height = `${Math.max(height, 1)}px`;
  // 滚动区域高度变化后恢复滚动位置（内容变短时由浏览器自动收敛到有效范围）
  ta.scrollTop = prevTop;
  ta.scrollLeft = prevLeft;
  // 背景高亮层与输入区同宽（扣除纵向滚动条），保证换行位置一致
  state.pre.style.width = `${ta.clientWidth}px`;
  syncCodeBackdropScroll(state);
}

/** 将输入区滚动偏移映射到背景高亮层 */
function syncCodeBackdropScroll(state: CodeBlockDomState): void {
  const ta = state.textarea;
  if (!ta) return;
  state.codeEl.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
}

/** 重新渲染背景高亮（组合输入期间中断由 compositionend 恢复） */
function renderCodeBackdrop(state: CodeBlockDomState): void {
  if (!state.editing) return;
  state.codeEl.innerHTML = highlightCodeHtml(state.textarea?.value ?? state.widget.code, state.widget.lang);
}

/** 在下一帧让对应代码块的输入区获得焦点并把光标放到指定字符偏移 */
export function focusCodeBlockInput(
  view: EditorView,
  from: number,
  offset: number,
  initialScroll?: { top: number; left: number },
): void {
  focusCodeInput(view, from, offset, initialScroll);
}

function focusCodeInput(
  view: EditorView,
  from: number,
  offset: number,
  initialScroll?: { top: number; left: number },
): void {
  requestAnimationFrame(() => {
    const root = view.contentDOM;
    const found = Array.from(root.querySelectorAll<HTMLElement>('.ink-code-widget')).find(
      (el) => el.dataset.codeFrom === String(from),
    );
    const ta = found?.querySelector<HTMLTextAreaElement>('.ink-code-input');
    if (!ta) return;
    ta.focus({ preventScroll: true });
    const pos = Math.max(0, Math.min(offset, ta.value.length));
    ta.setSelectionRange(pos, pos);
    if (initialScroll) {
      // 从卡片点击进入编辑：沿用卡片代码区的滚动位置（同一内容与限高，避免视觉跳位）
      ta.scrollTop = initialScroll.top;
      ta.scrollLeft = initialScroll.left;
    } else {
      // 将光标滚动到输入区可见范围（仅内部滚动，不影响宿主页面）
      const style = getComputedStyle(ta);
      const lineHeight = parseFloat(style.lineHeight) || 22;
      const padTop = parseFloat(style.paddingTop) || 0;
      const lines = ta.value.slice(0, pos).split('\n').length - 1;
      const caretTop = padTop + lines * lineHeight;
      const caretBottom = caretTop + lineHeight;
      if (caretTop < ta.scrollTop) ta.scrollTop = Math.max(0, caretTop - padTop);
      else if (caretBottom > ta.scrollTop + ta.clientHeight) {
        ta.scrollTop = caretBottom - ta.clientHeight + padTop;
      }
    }
    const outer = found?.closest<HTMLElement>('.ink-code-block-widget');
    const state = outer ? codeBlockStates.get(outer) : undefined;
    if (state) syncCodeBackdropScroll(state);
  });
}

/** 将输入区文本差异写回父 CodeMirror 文档，并同步选区 */
function syncTextareaToView(view: EditorView, state: CodeBlockDomState): void {
  const ta = state.textarea;
  if (!ta) return;
  const widget = state.widget;
  const text = ta.value;
  const old = widget.code;
  if (text === old) {
    layoutCodeEditor(state);
    syncCodeBackdropScroll(state);
    return;
  }
  // 紧凑空代码块（```lang\n```）没有正文行：首次输入需补一个换行使闭围栏独占一行
  const line = view.state.doc.lineAt(Math.min(widget.codeFrom, view.state.doc.length));
  const tightEmpty = old === '' && /^\s{0,3}(?:`{3,}|~{3,})\s*$/.test(line.text) && text.length > 0;
  let changes: { from: number; to: number; insert: string };
  if (tightEmpty) {
    changes = { from: widget.codeFrom, to: widget.codeFrom, insert: `${text}\n` };
  } else {
    let start = 0;
    const limit = Math.min(old.length, text.length);
    while (start < limit && old.charCodeAt(start) === text.charCodeAt(start)) start++;
    let oldEnd = old.length;
    let newEnd = text.length;
    while (oldEnd > start && newEnd > start && old.charCodeAt(oldEnd - 1) === text.charCodeAt(newEnd - 1)) {
      oldEnd--;
      newEnd--;
    }
    changes = { from: widget.codeFrom + start, to: widget.codeFrom + oldEnd, insert: text.slice(start, newEnd) };
  }
  const anchor = widget.codeFrom + Math.min(ta.selectionStart, text.length);
  const head = widget.codeFrom + Math.min(ta.selectionEnd, text.length);
  view.dispatch({
    changes,
    selection: { anchor, head },
    userEvent: 'input.type',
  });
  layoutCodeEditor(state);
  if (!state.composing) renderCodeBackdrop(state);
  view.requestMeasure();
}

/** 同步 textarea 光标/选区到父文档选区（不修改文档） */
function syncTextareaSelection(view: EditorView, state: CodeBlockDomState): void {
  const ta = state.textarea;
  if (!ta) return;
  const widget = state.widget;
  const anchor = widget.codeFrom + Math.min(ta.selectionStart, widget.code.length);
  const head = widget.codeFrom + Math.min(ta.selectionEnd, widget.code.length);
  const sel = view.state.selection.main;
  if (sel.from === anchor && sel.to === head) return;
  // 不要使用 select.pointer：CodeMirror 对 pointer 选区会强制同步 DOM 选区并抢走输入框焦点
  view.dispatch({ selection: { anchor, head }, userEvent: 'select' });
}

/** 用等样式镜像测量 textarea 光标所在视觉行与总行数（用于判断首/末行以便用方向键移出代码块） */
function textareaCaretRows(ta: HTMLTextAreaElement, caret: number): { row: number; rows: number } | null {
  if (typeof document === 'undefined' || !ta.isConnected) return null;
  const cs = getComputedStyle(ta);
  const lineHeight = parseFloat(cs.lineHeight);
  const width = ta.clientWidth;
  if (!Number.isFinite(lineHeight) || lineHeight <= 0 || width <= 0) return null;
  const mirror = document.createElement('div');
  mirror.setAttribute('aria-hidden', 'true');
  const ms = mirror.style;
  ms.position = 'fixed';
  ms.left = '-99999px';
  ms.top = '0';
  ms.visibility = 'hidden';
  ms.pointerEvents = 'none';
  ms.boxSizing = 'border-box';
  ms.width = `${width}px`;
  ms.height = 'auto';
  ms.overflow = 'hidden';
  const props = [
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'letter-spacing',
    'line-height',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'tab-size',
    'white-space',
    'word-break',
    'overflow-wrap',
  ];
  for (const prop of props) ms.setProperty(prop, cs.getPropertyValue(prop));
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  // 必须把光标后的文本也放进镜像，才能按完整内容计算出总视觉行数
  mirror.append(document.createTextNode(ta.value.slice(0, caret)), marker, document.createTextNode(ta.value.slice(caret)));
  document.body.appendChild(mirror);
  try {
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBottom = parseFloat(cs.paddingBottom) || 0;
    const top = mirror.getBoundingClientRect().top + padTop;
    const row = Math.max(0, Math.round((marker.getBoundingClientRect().top - top) / lineHeight));
    const rows = Math.max(1, Math.round((mirror.scrollHeight - padTop - padBottom) / lineHeight));
    return { row, rows: Math.max(rows, row + 1) };
  } finally {
    mirror.remove();
  }
}

/** 编辑态：绑定输入、选区同步、滚动同步、Tab 缩进与撤销/重做 */
function bindCodeEditor(view: EditorView, state: CodeBlockDomState): void {
  const ta = state.textarea;
  if (!ta) return;
  const setValueAndSync = (value: string, selStart: number, selEnd = selStart) => {
    ta.value = value;
    ta.setSelectionRange(selStart, selEnd);
    syncTextareaToView(view, state);
  };
  ta.addEventListener('mousedown', (event) => event.stopPropagation());
  ta.addEventListener('pointerdown', (event) => event.stopPropagation());
  ta.addEventListener('input', (event) => {
    event.stopPropagation();
    syncTextareaToView(view, state);
    if (!state.composing) renderCodeBackdrop(state);
  });
  ta.addEventListener('scroll', () => syncCodeBackdropScroll(state));
  ta.addEventListener('select', () => syncTextareaSelection(view, state));
  ta.addEventListener('keyup', () => syncTextareaSelection(view, state));
  ta.addEventListener('mouseup', () => syncTextareaSelection(view, state));
  ta.addEventListener('compositionstart', (event) => {
    event.stopPropagation();
    state.composing = true;
    state.el.classList.add('is-composing');
  });
  ta.addEventListener('compositionend', (event) => {
    event.stopPropagation();
    state.composing = false;
    state.el.classList.remove('is-composing');
    layoutCodeEditor(state);
    renderCodeBackdrop(state);
    syncTextareaSelection(view, state);
  });
  ta.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (isImeComposing(event)) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      if (!event.shiftKey) {
        const value = `${ta.value.slice(0, start)}  ${ta.value.slice(end)}`;
        setValueAndSync(value, start + 2);
      } else {
        const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
        const prefix = ta.value.slice(lineStart, start);
        const remove = Math.min(2, prefix.length - prefix.replace(/^ +/, '').length || (prefix.startsWith(' ') ? 1 : 0));
        if (remove > 0) {
          const value = `${ta.value.slice(0, lineStart)}${ta.value.slice(lineStart + remove)}`;
          setValueAndSync(value, Math.max(lineStart, start - remove), Math.max(lineStart, end - remove));
        }
      }
      return;
    }
    if (mod && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(view);
      else undo(view);
      return;
    }
    if (mod && key === 'y') {
      event.preventDefault();
      redo(view);
      return;
    }
    const plainArrow = !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey;
    if (
      plainArrow &&
      (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      const doc = view.state.doc;
      const value = ta.value;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const leaveTo = (target: number) => {
        const safe = Math.max(0, Math.min(target, doc.length));
        ta.blur();
        view.dispatch({ selection: { anchor: safe }, scrollIntoView: true, userEvent: 'select' });
        view.focus();
      };
      // 首/末视觉行按上下方向键：移出代码块到围栏外的前/后一行
      if (event.key === 'ArrowUp' && start === end && !value.slice(0, start).includes('\n')) {
        const info = textareaCaretRows(ta, start);
        if (!info || info.row === 0) {
          const fenceLine = doc.lineAt(Math.min(state.widget.from, doc.length));
          if (fenceLine.number > 1) {
            const prev = doc.line(fenceLine.number - 1);
            event.preventDefault();
            leaveTo(prev.from + Math.min(start, prev.length));
            return;
          }
        }
      }
      if (event.key === 'ArrowDown' && start === end && !value.slice(end).includes('\n')) {
        const info = textareaCaretRows(ta, end);
        if (!info || info.row === info.rows - 1) {
          const fenceLine = doc.lineAt(Math.min(state.widget.to, doc.length));
          if (fenceLine.number < doc.lines) {
            const next = doc.line(fenceLine.number + 1);
            const nl = end > 0 ? value.lastIndexOf('\n', end - 1) : -1;
            const col = end - (nl + 1);
            event.preventDefault();
            leaveTo(next.from + Math.min(col, next.length));
            return;
          }
        }
      }
      if (event.key === 'ArrowLeft' && start === 0 && end === 0 && state.widget.from > 0) {
        event.preventDefault();
        leaveTo(state.widget.from - 1);
        return;
      }
      if (event.key === 'ArrowRight' && start === value.length && end === value.length && state.widget.to < doc.length) {
        event.preventDefault();
        leaveTo(state.widget.to + 1);
        return;
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      const doc = view.state.doc;
      const before = state.widget.from > 0 ? state.widget.from - 1 : -1;
      const after = state.widget.to < doc.length ? state.widget.to + 1 : -1;
      const target = before >= 0 ? before : after;
      ta.blur();
      if (target >= 0) view.dispatch({ selection: { anchor: target }, userEvent: 'select' });
      view.focus();
    }
  });
}

/** 代码块卡片（非活动态只读卡片 / 活动态内嵌限高编辑区，均支持限高滚动与滚动链） */
export class CodeBlockWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly lang: string,
    readonly from: number,
    readonly to: number,
    readonly codeFrom: number,
    readonly infoFrom: number,
    readonly infoTo: number,
    readonly locale: string = 'zh-CN',
    readonly readOnly: boolean = false,
    readonly editing: boolean = false,
  ) {
    super();
  }
  eq(other: CodeBlockWidget) {
    return (
      other.code === this.code &&
      other.lang === this.lang &&
      other.from === this.from &&
      other.to === this.to &&
      other.codeFrom === this.codeFrom &&
      other.infoFrom === this.infoFrom &&
      other.infoTo === this.infoTo &&
      other.locale === this.locale &&
      other.readOnly === this.readOnly &&
      other.editing === this.editing
    );
  }
  get estimatedHeight() {
    const lines = this.code ? this.code.split('\n').length : 1;
    // 外层 padding 24 + 头部 36 + 代码区内边距 30 + 行高约 24px（上限：24 + 36 + 420）
    return Math.min(480, 90 + lines * 24);
  }
  updateDOM(dom: HTMLElement, view: EditorView, prev: CodeBlockWidget): boolean {
    const state = codeBlockStates.get(dom);
    if (!state || state.editing !== this.editing) return false;
    if (!this.editing) return false;
    // 语言或外围范围变化时直接重建，保持语言标签/复制按钮事件绑定为最新位置
    if (
      prev.lang !== this.lang ||
      prev.from !== this.from ||
      prev.infoFrom !== this.infoFrom ||
      prev.infoTo !== this.infoTo
    ) {
      return false;
    }
    state.widget = this;
    const ta = state.textarea;
    if (!ta) return false;
    if (ta.value !== this.code) {
      const active = (ta.getRootNode() as Document | ShadowRoot).activeElement === ta;
      const start = Math.min(ta.selectionStart, this.code.length);
      const end = Math.min(ta.selectionEnd, this.code.length);
      ta.value = this.code;
      if (active) ta.setSelectionRange(start, end);
      renderCodeBackdrop(state);
      layoutCodeEditor(state);
      view.requestMeasure();
    }
    return true;
  }
  destroy(dom: HTMLElement): void {
    closeCodeLangMenuIn(dom);
    const state = codeBlockStates.get(dom);
    if (state?.layoutFrame) cancelAnimationFrame(state.layoutFrame);
    codeBlockStates.delete(dom);
  }
  toDOM(view: EditorView): HTMLElement {
    // 外层负责上下间距（padding，不能用 margin：块级 Widget 的纵向 margin 不计入 CM 高度图）
    const outer = document.createElement('div');
    outer.className = 'ink-code-block-widget';
    const el = document.createElement('div');
    el.className = `ink-code-widget${this.editing ? ' ink-code-editing' : ''}`;
    el.dataset.lang = codeLangLabel(this.lang);
    el.dataset.codeFrom = String(this.from);

    const head = document.createElement('div');
    head.className = 'ink-code-head';
    head.appendChild(createCodeLangLabel(this.lang, this.infoFrom, this.infoTo, view, this.locale));
    const wrap = document.createElement('span');
    wrap.innerHTML = codeCopyButtonHtml(this.locale);
    const copyBtn = wrap.firstElementChild as HTMLElement;
    bindCodeCopy(copyBtn, () => codeBlockStates.get(outer)?.widget.code ?? this.code, this.locale);
    head.appendChild(copyBtn);

    const pre = document.createElement('pre');
    pre.className = 'ink-code-pre';
    const codeEl = document.createElement('code');
    codeEl.className = `hljs${this.lang ? ` language-${this.lang}` : ''}`;
    codeEl.innerHTML = highlightCodeHtml(this.code, this.lang);
    pre.appendChild(codeEl);

    let textarea: HTMLTextAreaElement | undefined;
    let editor: HTMLElement | undefined;
    if (this.editing) {
      el.classList.add('ink-code-editing');
      pre.classList.add('ink-code-highlight');
      pre.setAttribute('aria-hidden', 'true');
      editor = document.createElement('div');
      editor.className = 'ink-code-editor';
      textarea = document.createElement('textarea');
      textarea.className = 'ink-code-input';
      textarea.value = this.code;
      textarea.spellcheck = false;
      textarea.autocapitalize = 'off';
      textarea.autocomplete = 'off';
      textarea.setAttribute('autocorrect', 'off');
      textarea.setAttribute('aria-label', this.locale.toLowerCase().startsWith('en') ? 'Code editor' : '代码编辑器');
      textarea.rows = 1;
      textarea.wrap = view.lineWrapping ? 'soft' : 'off';
      editor.append(pre, textarea);
      el.append(head, editor);
    } else {
      el.append(head, pre);
    }

    const state: CodeBlockDomState = {
      widget: this,
      editing: this.editing,
      el,
      pre,
      codeEl,
      editor,
      textarea,
      composing: false,
      layoutFrame: 0,
    };
    codeBlockStates.set(outer, state);

    const getDomSelection = (): Selection | null => {
      const rootNode = el.getRootNode() as Document | ShadowRoot;
      return (rootNode as unknown as { getSelection?: () => Selection | null }).getSelection?.() ?? window.getSelection();
    };
    const domSelectionText = (): string => {
      const sel = getDomSelection();
      return sel && !sel.isCollapsed && sel.rangeCount > 0 ? sel.toString() : '';
    };
    const clearDomSelection = () => {
      getDomSelection()?.removeAllRanges();
    };
    const enterEditingAt = (pos: number, keepScroll = false) => {
      if (view.state.readOnly) return;
      clearDomSelection();
      // 先让 CodeMirror 失焦：否则 dispatch 触发视图重建时 CM 会因为 hadFocus 重新 focus(contentDOM)，
      // 把刚聚焦的代码输入框抢走（点击事件默认行为也可能先把焦点落到 contentDOM）
      if (view.hasFocus) view.contentDOM.blur();
      const scroll = keepScroll ? { top: pre.scrollTop, left: pre.scrollLeft } : undefined;
      view.dispatch({ selection: { anchor: pos }, userEvent: 'select' });
      focusCodeInput(view, state.widget.from, pos - state.widget.codeFrom, scroll);
    };

    if (textarea) bindCodeEditor(view, state);

    let prePointerDown: { x: number; y: number } | null = null;
    el.addEventListener('mousedown', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('.ink-code-copy') || target.closest('.ink-code-lang-widget')) {
        event.stopPropagation();
        return;
      }
      if (!state.editing && target.closest('.ink-code-pre')) {
        // 卡片态代码区允许原生拖拽选择文本（不 preventDefault）；记录起点用于区分单击/拖拽
        prePointerDown = { x: event.clientX, y: event.clientY };
        event.stopPropagation();
        return;
      }
      if (state.editing && target.closest('.ink-code-input')) {
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (view.state.readOnly) return;
      if (state.editing) {
        state.textarea?.focus({ preventScroll: true });
        return;
      }
      enterEditingAt(state.widget.codeFrom);
    });
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      const target = event.target as HTMLElement;
      if (target.closest('.ink-code-copy') || target.closest('.ink-code-lang-widget')) return;
      if (state.editing) {
        if (!target.closest('.ink-code-input')) state.textarea?.focus({ preventScroll: true });
        return;
      }
      if (view.state.readOnly) return;
      if (target.closest('.ink-code-pre')) {
        const down = prePointerDown;
        prePointerDown = null;
        const moved = down ? Math.hypot(event.clientX - down.x, event.clientY - down.y) : 0;
        // 拖拽产生的选区（位移 > 3px 且选区非空）：保留文本选择，不切换到编辑态
        if (moved > 3 && domSelectionText().trim()) return;
        clearDomSelection();
        const pos = this.mapClickToPos(pre, codeEl, event.clientX, event.clientY);
        enterEditingAt(pos, true);
        return;
      }
      enterEditingAt(state.widget.codeFrom);
    });

    outer.appendChild(el);
    if (state.editing) {
      // DOM 挂载后才能读取 CSS 变量（max-height）与布局尺寸
      state.layoutFrame = requestAnimationFrame(() => {
        state.layoutFrame = 0;
        if (!outer.isConnected) return;
        layoutCodeEditor(state);
        view.requestMeasure();
      });
    }
    return outer;
  }
  /** 将卡片代码区的点击坐标精确映射为文档位置（行 + 列），支持长行自动换行 */
  private mapClickToPos(pre: HTMLElement, codeEl: HTMLElement, clientX: number, clientY: number): number {
    const lines = this.code.split('\n');
    const cs = getComputedStyle(pre);
    const padTop = parseFloat(cs.paddingTop) || 0;
    const fontSize = parseFloat(cs.fontSize) || 14;
    let lineHeight = parseFloat(cs.lineHeight);
    if (!Number.isFinite(lineHeight) || lineHeight <= 0) lineHeight = fontSize * 1.7;

    // 收集文本节点，建立 全局字符偏移 -> (节点, 节点内偏移) 映射
    const nodes: Array<{ node: Text; start: number; len: number }> = [];
    const walker = document.createTreeWalker(codeEl, NodeFilter.SHOW_TEXT);
    let acc = 0;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const textNode = node as Text;
      nodes.push({ node: textNode, start: acc, len: textNode.data.length });
      acc += textNode.data.length;
    }
    const locate = (offset: number): { node: Text; off: number } | null => {
      for (const item of nodes) {
        // 优先定位到实际字符（off < len），避免落在上一文本节点末尾的换行符上
        if (offset >= item.start && offset < item.start + item.len) {
          return { node: item.node, off: offset - item.start };
        }
      }
      const last = nodes[nodes.length - 1];
      return last ? { node: last.node, off: last.node.data.length } : null;
    };
    const range = document.createRange();
    /** 字符矩形（视口坐标；换行符等不可见字符返回 null） */
    const charBox = (offset: number): { left: number; right: number; top: number; bottom: number } | null => {
      const loc = locate(offset);
      if (!loc) return null;
      const ch = loc.node.data[loc.off];
      if (ch === undefined || ch === '\n' || ch === '\r') return null;
      range.setStart(loc.node, loc.off);
      range.setEnd(loc.node, loc.off + 1);
      const r = range.getBoundingClientRect();
      if (!r.width && !r.height) return null;
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };

    // 逐行计算实际可见区域（长行换行后一行可能占多行高度）
    const preRect = pre.getBoundingClientRect();
    const contentTop = preRect.top + padTop - pre.scrollTop;
    interface Band {
      start: number;
      end: number;
      top: number;
      bottom: number;
      rowTops: number[];
    }
    const bands: Band[] = [];
    let lineStart = 0;
    let cursorTop = contentTop;
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i] || '';
      const start = lineStart;
      const end = start + text.length;
      if (!text) {
        bands.push({ start, end, top: cursorTop, bottom: cursorTop + lineHeight, rowTops: [] });
        cursorTop += lineHeight;
      } else {
        const first = charBox(start);
        const last = charBox(end - 1);
        const top = first ? first.top : cursorTop;
        const bottom = last ? last.bottom : top + lineHeight;
        const rowTops: number[] = [];
        let prevTop = -Infinity;
        for (let k = 0; k < text.length; k++) {
          const b = charBox(start + k);
          if (!b) continue;
          if (Math.abs(b.top - prevTop) > 1) {
            rowTops.push(b.top);
            prevTop = b.top;
          }
        }
        bands.push({ start, end, top, bottom, rowTops });
        cursorTop = bottom;
      }
      lineStart = end + 1;
    }
    if (!bands.length) return this.codeFrom;

    // 找到点击 y 所在的代码行（带容差，落到最近行）
    let lineIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      if (clientY >= b.top - 0.5 && clientY <= b.bottom + 0.5) {
        lineIdx = i;
        bestDist = 0;
        break;
      }
      const d = clientY < b.top ? b.top - clientY : clientY - b.bottom;
      if (d < bestDist) {
        bestDist = d;
        lineIdx = i;
      }
    }
    const band = bands[lineIdx];
    const line = lines[lineIdx] || '';
    if (!line) return this.codeFrom + band.start;

    // 长行换行：确定点击所在的视觉行，限制列搜索范围在该视觉行内
    let rowMin = 0;
    let rowMax = line.length - 1;
    if (band.rowTops.length > 1) {
      let rowTop = band.rowTops[0];
      let bestRowDist = Infinity;
      for (const rt of band.rowTops) {
        const d = clientY < rt ? rt - clientY : clientY > rt + lineHeight ? clientY - (rt + lineHeight) : 0;
        if (d < bestRowDist) {
          bestRowDist = d;
          rowTop = rt;
        }
      }
      let minK = line.length;
      let maxK = -1;
      for (let k = 0; k < line.length; k++) {
        const b = charBox(band.start + k);
        if (!b) continue;
        if (Math.abs(b.top - rowTop) <= 2) {
          if (k < minK) minK = k;
          if (k > maxK) maxK = k;
        }
      }
      if (maxK >= minK) {
        rowMin = minK;
        rowMax = maxK;
      }
    }
    /** 视觉行内第 col 个插入位置的 x 坐标（col ∈ [rowMin, rowMax + 1]） */
    const caretX = (col: number): number => {
      if (col <= rowMin) {
        const b = charBox(band.start + rowMin);
        return b ? b.left : preRect.left;
      }
      if (col > rowMax) {
        const b = charBox(band.start + rowMax);
        return b ? b.right : preRect.right;
      }
      const b = charBox(band.start + col);
      return b ? b.left : preRect.left;
    };
    const x = clientX;
    let lo = rowMin;
    let hi = rowMax + 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (caretX(mid) <= x) lo = mid;
      else hi = mid - 1;
    }
    let best = lo;
    if (lo < rowMax + 1) {
      const a = Math.abs(x - caretX(lo));
      const b = Math.abs(x - caretX(lo + 1));
      if (b < a) best = lo + 1;
    }
    return this.codeFrom + band.start + best;
  }
  ignoreEvent() {
    return true;
  }
}

export class FrontmatterWidget extends WidgetType {
  constructor(readonly source: string) {
    super();
  }
  eq(other: FrontmatterWidget) {
    return other.source === this.source;
  }

  get estimatedHeight(): number {
    const body = this.source.replace(/^---\s*\n?/, '').replace(/\n?(?:---|\.\.\.)\s*$/, '');
    const rows = Math.max(1, body.split('\n').filter((line) => line.trim()).length);
    return 76.7 + rows * 32;
  }
  toDOM(view: EditorView) {
    const el = document.createElement('div');
    el.className = 'ink-frontmatter-widget';
    const parsed = extractFrontmatter(this.source);
    const entries: Array<{ key: string; value: string; items?: string[] }> = parsed?.entries?.length
      ? parsed.entries
      : this.source
          .replace(/^---\s*\n?/, '')
          .replace(/\n?(?:---|\.\.\.)\s*$/, '')
          .split('\n')
          .map((line) => {
            const idx = line.indexOf(':');
            return {
              key: (idx >= 0 ? line.slice(0, idx) : line).trim(),
              value: (idx >= 0 ? line.slice(idx + 1) : '').trim(),
            };
          })
          .filter((e) => e.key);
    const rows = entries
      .map((entry) => {
        const valueHtml = entry.items?.length
          ? entry.items.map((item) => `<span class="ink-fm-chip">${escapeHtml(item)}</span>`).join('')
          : entry.value
            ? escapeHtml(entry.value)
            : '<span class="ink-fm-empty">—</span>';
        return `<div class="ink-fm-row"><span class="ink-fm-key">${escapeHtml(entry.key)}</span><span class="ink-fm-value">${valueHtml}</span></div>`;
      })
      .join('');
    el.innerHTML = `<div class="ink-fm-card"><div class="ink-fm-head"><span class="ink-fm-title">属性</span><span class="ink-fm-hint">点击编辑</span></div><div class="ink-fm-body">${rows}</div></div>`;
    el.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ selection: { anchor: 3 }, scrollIntoView: true });
      view.focus();
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

