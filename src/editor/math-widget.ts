/**
 * 公式实时预览组件与源码钉住/选中状态
 *
 * - 卡片不随普通点击展开：点击非按钮区域选中源码区间 `[from, to]` 并加 `is-source-selected` 外框；
 * - 光标严格进入区间内部（或选中态点击「在文中编辑」定位进正文）时展开源码并附实时预览；
 * - 块级「源码」按钮：钉住源码展开（选区移出自动收起），下方显示虚线预览卡，并保持滚动位置稳定；
 * - 铅笔「编辑公式」按钮（块级 `$$` 卡与行内卡）：打开富公式编辑弹窗。
 */
import { EditorView, ViewPlugin, WidgetType, type ViewUpdate } from '@codemirror/view';
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { renderKatex } from '../renderer/markdown';
import { mathLabels, openMathPopover } from './math-popover';

export interface MathWidgetOptions {
  /** 整块源码结束偏移（用于源码钉住区间） */
  to?: number;
  /** `data-math-pos` 与钉住起始位置（块级为块首 `from`；`>=0` 才显示「源码」按钮） */
  pos?: number;
  /** 可编辑区间信息：存在且非预览态时显示铅笔「编辑公式」按钮与 `data-math-from/to` */
  range?: { from: number; to: number; delim: number };
  preview?: boolean;
  locale?: string;
  readOnly?: boolean;
}

const PENCIL_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
const SOURCE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';

/* ------------------------------------------------------------------ */
/* 源码钉住状态                                                         */
/* ------------------------------------------------------------------ */

export const pinMathSourceEffect = StateEffect.define<{ from: number; to: number }>();

export const mathSourcePinField = StateField.define<Array<{ from: number; to: number }>>({
  create: () => [],
  update(value, tr) {
    let next = value
      .map((r) => ({ from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }))
      .filter((r) => r.to > r.from);
    for (const e of tr.effects) {
      if (e.is(pinMathSourceEffect)) {
        const { from, to } = e.value;
        if (to > from && !next.some((r) => r.from === from && r.to === to)) next.push({ from, to });
      }
    }
    if ((tr.selection || tr.docChanged || tr.effects.some((e) => e.is(pinMathSourceEffect))) && next.length) {
      next = next.filter((r) =>
        tr.state.selection.ranges.some((s) => s.from <= r.to && s.to >= r.from),
      );
    }
    return next;
  },
});

export function isMathSourcePinned(state: EditorState, from: number): boolean {
  const ranges = state.field(mathSourcePinField, false);
  return !!ranges && ranges.some((r) => from >= r.from && from <= r.to);
}

function keepScrollStable(view: EditorView, pos: number, topOffset: number): void {
  const scroller = view.scrollDOM;
  const started = performance.now();
  let stable = 0;
  const step = () => {
    if (performance.now() - started > 700 || stable >= 3) return;
    view.requestMeasure({
      read: () => {
        const c = view.coordsAtPos(pos);
        return c ? c.top - scroller.getBoundingClientRect().top : null;
      },
      write: (delta) => {
        if (delta == null) {
          stable = 0;
          requestAnimationFrame(step);
          return;
        }
        const diff = delta - topOffset;
        if (Math.abs(diff) > 1) {
          scroller.scrollTop += diff;
          stable = 0;
        } else {
          stable++;
        }
        requestAnimationFrame(step);
      },
    });
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}

export function pinMathSourceBlock(view: EditorView, from: number, to: number, dom?: HTMLElement | null): void {
  const scroller = view.scrollDOM;
  const topOffset = dom
    ? dom.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    : undefined;
  view.dispatch({
    selection: { anchor: Math.max(0, Math.min(from, view.state.doc.length)) },
    effects: pinMathSourceEffect.of({ from, to }),
    userEvent: 'select',
  });
  view.focus();
  if (topOffset !== undefined) keepScrollStable(view, from, topOffset);
}

/* ------------------------------------------------------------------ */
/* 选中态同步与键盘/剪贴板处理                                           */
/* ------------------------------------------------------------------ */

export function selectMathSourceBlock(view: EditorView, from: number, to: number): void {
  if (from < 0 || to <= from) return;
  view.dispatch({ selection: { anchor: from, head: to }, userEvent: 'select' });
  view.focus();
  syncMathSelectionHighlight(view);
}

function findSelectedMathWidget(view: EditorView, from: number, to: number): HTMLElement | null {
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>('.ink-math-widget[data-math-from]')) {
    if (Number(el.dataset.mathFrom) === from && Number(el.dataset.mathTo) === to) return el;
  }
  return null;
}

export function syncMathSelectionHighlight(view: EditorView): void {
  const sel = view.state.selection.main;
  let any = false;
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>('.ink-math-widget[data-math-from]')) {
    const f = Number(el.dataset.mathFrom);
    const t = Number(el.dataset.mathTo);
    const match = !sel.empty && sel.from === f && sel.to === t && f >= 0 && t > f;
    el.classList.toggle('is-source-selected', match);
    if (match) any = true;
  }
  view.dom.classList.toggle('ink-math-block-selected', any);
}

function deleteMathRange(view: EditorView, from: number, to: number): void {
  if (view.state.readOnly) return;
  const f = Math.max(0, Math.min(from, view.state.doc.length));
  const t = Math.max(f, Math.min(to, view.state.doc.length));
  view.dispatch({
    changes: { from: f, to: t },
    selection: { anchor: f },
    userEvent: 'delete',
  });
  view.focus();
}

export function mathSourceStateExtension(): Extension {
  return [
    mathSourcePinField,
    ViewPlugin.fromClass(
      class {
        constructor(view: EditorView) {
          syncMathSelectionHighlight(view);
        }
        update(u: ViewUpdate) {
          if (u.selectionSet || u.docChanged || u.viewportChanged) syncMathSelectionHighlight(u.view);
        }
        destroy() {}
      },
    ),
    EditorView.domEventHandlers({
      keydown(event, view) {
        const sel = view.state.selection.main;
        if (sel.empty || event.altKey || event.ctrlKey || event.metaKey) return false;
        if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
        if (!findSelectedMathWidget(view, sel.from, sel.to)) return false;
        event.preventDefault();
        deleteMathRange(view, sel.from, sel.to);
        return true;
      },
      copy(event, view) {
        const sel = view.state.selection.main;
        if (sel.empty || !findSelectedMathWidget(view, sel.from, sel.to)) return false;
        event.clipboardData?.setData('text/plain', view.state.sliceDoc(sel.from, sel.to));
        event.preventDefault();
        return true;
      },
      cut(event, view) {
        const sel = view.state.selection.main;
        if (sel.empty || !findSelectedMathWidget(view, sel.from, sel.to)) return false;
        event.clipboardData?.setData('text/plain', view.state.sliceDoc(sel.from, sel.to));
        event.preventDefault();
        if (!view.state.readOnly) deleteMathRange(view, sel.from, sel.to);
        return true;
      },
    }),
  ];
}

/* ------------------------------------------------------------------ */
/* 展开源码定界符占位（文本固定 `$$`）                         */
/* ------------------------------------------------------------------ */

export class MathDelimWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'ink-math-delim';
    span.textContent = '$$';
    span.setAttribute('aria-hidden', 'true');
    span.contentEditable = 'false';
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 公式 Widget                                             */
/* ------------------------------------------------------------------ */

export class MathWidget extends WidgetType {
  readonly to: number;
  readonly pos: number;
  readonly preview: boolean;
  readonly range?: { from: number; to: number; delim: number };

  constructor(
    readonly tex: string,
    readonly display: boolean,
    readonly from = -1,
    readonly options: MathWidgetOptions = {},
  ) {
    super();
    this.preview = !!options.preview;
    this.range = this.preview ? undefined : options.range;
    this.to = options.to ?? this.range?.to ?? -1;
    this.pos = options.pos ?? (display ? from : -1);
  }

  eq(other: MathWidget): boolean {
    return (
      other.tex === this.tex &&
      other.display === this.display &&
      other.preview === this.preview &&
      other.from === this.from &&
      other.to === this.to &&
      other.pos === this.pos &&
      (other.range?.from ?? -1) === (this.range?.from ?? -1) &&
      (other.range?.to ?? -1) === (this.range?.to ?? -1) &&
      (other.range?.delim ?? -1) === (this.range?.delim ?? -1) &&
      !!other.options.readOnly === !!this.options.readOnly &&
      (other.options.locale || '') === (this.options.locale || '')
    );
  }

  get estimatedHeight(): number {
    if (!this.display) return -1;
    const lines = Math.max(1, this.tex.split('\n').length);
    return 48 + lines * 24;
  }

  toDOM(view: EditorView): HTMLElement {
    const labels = mathLabels(this.options.locale || 'zh-CN');
    const root = document.createElement(this.display ? 'div' : 'span');
    root.className = `ink-math-widget ${this.display ? 'ink-math-block' : 'ink-math-inline'}`;
    if (this.preview) root.classList.add('ink-math-preview');
    root.setAttribute('contenteditable', 'false');

    const content = document.createElement(this.display ? 'div' : 'span');
    content.className = 'ink-math-content';

    if (this.display) {
      const wrap = document.createElement('div');
      wrap.className = 'ink-math-wrap';
      wrap.appendChild(content);
      root.appendChild(wrap);
    } else {
      root.appendChild(content);
    }

    if (this.tex.trim()) {
      content.innerHTML = renderKatex(this.tex, this.display);
    } else {
      content.textContent = this.display ? 'Enter a TeX formula' : '';
      root.classList.add('ink-math-empty');
    }

    if (this.range && !this.preview) {
      root.dataset.mathFrom = String(this.range.from);
      root.dataset.mathTo = String(this.range.to);
      root.classList.add('ink-math-has-edit');

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'ink-math-edit-toggle';
      editBtn.title = labels.edit;
      editBtn.setAttribute('aria-label', labels.edit);
      editBtn.innerHTML = PENCIL_SVG;
      editBtn.addEventListener('mousedown', (e) => e.preventDefault());
      editBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (view.state.readOnly) return;
        openMathPopover(view, {
          tex: this.tex,
          inline: !this.display,
          range: this.range!,
          locale: this.options.locale || 'zh-CN',
          anchor: root,
        });
      });
      root.appendChild(editBtn);
    }

    if (this.display && !this.preview && this.pos >= 0) {
      root.dataset.mathPos = String(this.pos);
      root.classList.add('ink-math-has-source');
      const pinFrom = this.range?.from ?? this.from;
      const pinTo = this.to > pinFrom ? this.to : pinFrom;
      const srcBtn = document.createElement('button');
      srcBtn.type = 'button';
      srcBtn.className = 'ink-math-source-toggle';
      srcBtn.title = labels.source;
      srcBtn.setAttribute('aria-label', labels.source);
      srcBtn.innerHTML = SOURCE_SVG;
      srcBtn.addEventListener('mousedown', (e) => e.preventDefault());
      srcBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        pinMathSourceBlock(view, pinFrom, pinTo, root);
      });
      root.appendChild(srcBtn);
    }

    root.addEventListener('mousedown', (event) => {
      if ((event.target as HTMLElement).closest('.ink-math-edit-toggle, .ink-math-source-toggle')) return;
      event.preventDefault();
      event.stopPropagation();
    });

    root.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('.ink-math-edit-toggle, .ink-math-source-toggle')) return;
      event.preventDefault();
      event.stopPropagation();
      if (this.preview || !this.range) return;
      if (view.state.readOnly || this.options.readOnly) return;
      selectMathSourceBlock(view, this.range.from, this.range.to);
    });

    return root;
  }

  ignoreEvent() {
    return true;
  }
}
