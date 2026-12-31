/**
 * Mermaid / flow / sequence 图表块实时预览组件（按默认行为）
 *
 * 行为对齐要点：
 * - 默认整块渲染为无边框图表卡片（`ink-mermaid-widget ink-diagram`），光标进入不闪源码；
 * - 卡片右上角悬浮工具栏：源码、缩小、放大、重置缩放、下载 SVG、全屏；
 * - 点击卡片主体选中整块源码区间（`is-source-selected` 外框高亮），此时 Delete/Backspace 删除整块、Ctrl/⌘+C/X 复制/剪切；
 * - 点击「源码」按钮：钉住源码展开（选区在块内期间保持展开，移出自动收起），并在下方显示虚线框实时预览卡；
 * - 右键卡片打开图表专用菜单：复制块 / 剪切块 / 复制图片 / 下载 SVG / 下载 PNG；
 * - 渲染失败显示 `图表错误：<首行>`（`ink-diagram-error`），空源码显示 `空图表`（`ink-diagram-empty`）。
 */
import { EditorView, ViewPlugin, WidgetType, type ViewUpdate } from '@codemirror/view';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { renderDiagram, type DiagramLang } from '../renderer/mermaid';
import {
  attachDiagramToolbar,
  detachDiagramZoomer,
  diagramLabels,
  getCardZoomer,
} from './diagram-controls';

export interface DiagramContextMenuPayload {
  root: HTMLElement;
  from: number;
  to: number;
  x: number;
  y: number;
}

export interface MermaidWidgetOptions {
  to?: number;
  lang?: DiagramLang;
  preview?: boolean;
  locale?: string;
  onContextMenu?: (payload: DiagramContextMenuPayload) => void;
}

/* ------------------------------------------------------------------ */
/* 源码钉住状态                         */
/* ------------------------------------------------------------------ */

export const pinDiagramSourceEffect = StateEffect.define<{ from: number; to: number }>();

export const diagramSourcePinField = StateField.define<Array<{ from: number; to: number }>>({
  create: () => [],
  update(value, tr) {
    let next = value
      .map((r) => ({ from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }))
      .filter((r) => r.to > r.from);
    for (const e of tr.effects) {
      if (e.is(pinDiagramSourceEffect)) {
        const { from, to } = e.value;
        if (to > from && !next.some((r) => r.from === from && r.to === to)) next.push({ from, to });
      }
    }
    if ((tr.selection || tr.docChanged || tr.effects.some((e) => e.is(pinDiagramSourceEffect))) && next.length) {
      next = next.filter((r) =>
        tr.state.selection.ranges.some((s) => s.from <= r.to && s.to >= r.from),
      );
    }
    return next;
  },
});

export function isDiagramSourcePinned(state: EditorState, from: number): boolean {
  const ranges = state.field(diagramSourcePinField, false);
  return !!ranges && ranges.some((r) => from >= r.from && from <= r.to);
}

export function pinnedDiagramRanges(state: EditorState): Array<{ from: number; to: number }> {
  return state.field(diagramSourcePinField, false) ?? [];
}

/* ------------------------------------------------------------------ */
/* 块选中与删除（/ `selectSourceBlock` 一致）                 */
/* ------------------------------------------------------------------ */

/** 删除指定行区间源码块并收拢多余空行 */
export function deleteSourceBlock(view: EditorView, from: number, to: number): void {
  if (view.state.readOnly) return;
  const doc = view.state.doc;
  const f = Math.max(0, Math.min(from, doc.length));
  const t = Math.max(0, Math.min(to, doc.length));
  const fl = doc.lineAt(f);
  const tl = doc.lineAt(t);
  let start = fl.from;
  let end = tl.to;
  const prevLine = fl.number > 1 ? doc.line(fl.number - 1) : null;
  if (prevLine && !prevLine.text.trim()) start = prevLine.from;
  if (end < doc.length) end += 1;
  const cursor = Math.max(0, Math.min(start, doc.length - Math.max(0, end - start)));
  view.dispatch({
    changes: { from: start, to: Math.max(start, end) },
    selection: { anchor: cursor },
    userEvent: 'delete',
  });
  view.focus();
}

/** 选中图表块对应的源码区间 */
export function selectDiagramSourceBlock(view: EditorView, from: number, to: number): void {
  if (from < 0 || to <= from) return;
  view.dispatch({ selection: { anchor: from, head: to }, userEvent: 'select' });
  view.focus();
  syncDiagramSelectionHighlight(view);
}

function findSelectedDiagramWidget(view: EditorView, from: number, to: number): HTMLElement | null {
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>('.ink-diagram[data-diagram-from]')) {
    if (Number(el.dataset.diagramFrom) === from && Number(el.dataset.diagramTo) === to) return el;
  }
  return null;
}

export function syncDiagramSelectionHighlight(view: EditorView): void {
  const sel = view.state.selection.main;
  let any = false;
  for (const el of view.contentDOM.querySelectorAll<HTMLElement>('.ink-diagram[data-diagram-from]')) {
    const f = Number(el.dataset.diagramFrom);
    const t = Number(el.dataset.diagramTo);
    const match = !sel.empty && sel.from === f && sel.to === t && f >= 0 && t > f;
    el.classList.toggle('is-source-selected', match);
    if (match) any = true;
  }
  view.dom.classList.toggle('ink-diagram-block-selected', any);
}

/** 源码钉住扩展 + 选中块视觉同步与键盘/剪贴板处理 */
export function diagramSourceStateExtension(): Extension {
  return [
    diagramSourcePinField,
    ViewPlugin.fromClass(
      class {
        constructor(view: EditorView) {
          syncDiagramSelectionHighlight(view);
        }
        update(u: ViewUpdate) {
          if (u.selectionSet || u.docChanged || u.viewportChanged) syncDiagramSelectionHighlight(u.view);
        }
        destroy() {}
      },
    ),
    EditorView.domEventHandlers({
      keydown(event, view) {
        const sel = view.state.selection.main;
        if (sel.empty || event.altKey || event.ctrlKey || event.metaKey) return false;
        if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
        if (!findSelectedDiagramWidget(view, sel.from, sel.to)) return false;
        event.preventDefault();
        deleteSourceBlock(view, sel.from, sel.to);
        return true;
      },
      copy(event, view) {
        const sel = view.state.selection.main;
        if (sel.empty || !findSelectedDiagramWidget(view, sel.from, sel.to)) return false;
        event.clipboardData?.setData('text/plain', view.state.sliceDoc(sel.from, sel.to));
        event.preventDefault();
        return true;
      },
      cut(event, view) {
        const sel = view.state.selection.main;
        if (sel.empty || !findSelectedDiagramWidget(view, sel.from, sel.to)) return false;
        event.clipboardData?.setData('text/plain', view.state.sliceDoc(sel.from, sel.to));
        event.preventDefault();
        if (!view.state.readOnly) deleteSourceBlock(view, sel.from, sel.to);
        return true;
      },
    }),
  ];
}

/* ------------------------------------------------------------------ */
/* 图表块 Widget                                                        */
/* ------------------------------------------------------------------ */

export class MermaidWidget extends WidgetType {
  readonly to: number;
  readonly lang: DiagramLang;
  readonly preview: boolean;

  constructor(
    readonly code: string,
    readonly from: number,
    readonly theme: string,
    readonly options: MermaidWidgetOptions = {},
  ) {
    super();
    this.to = options.to ?? -1;
    this.lang = options.lang ?? 'mermaid';
    this.preview = !!options.preview;
  }

  eq(other: MermaidWidget): boolean {
    return (
      other.code === this.code &&
      other.theme === this.theme &&
      other.from === this.from &&
      other.to === this.to &&
      other.lang === this.lang &&
      other.preview === this.preview &&
      (other.options.locale || '') === (this.options.locale || '')
    );
  }

  get estimatedHeight(): number {
    const lines = Math.max(1, this.code.split('\n').length);
    return Math.max(80, 44 + lines * 16);
  }

  toDOM(view: EditorView): HTMLElement {
    const labels = diagramLabels(this.options.locale || 'zh-CN');
    const el = document.createElement('div');
    el.className = this.preview
      ? 'ink-diagram ink-diagram-preview is-loading'
      : 'ink-mermaid-widget ink-diagram is-loading';
    el.setAttribute('contenteditable', 'false');

    const body = document.createElement('div');
    body.className = 'ink-diagram-body';
    el.appendChild(body);

    if (!this.preview && this.to > this.from) {
      el.dataset.diagramFrom = String(this.from);
      el.dataset.diagramTo = String(this.to);
    }

    const onSource = (_e: MouseEvent) => {
      if (this.preview || this.to <= this.from) return;
      const scroller = view.scrollDOM;
      const topOffset = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      view.dispatch({
        selection: { anchor: this.from },
        effects: pinDiagramSourceEffect.of({ from: this.from, to: this.to }),
        userEvent: 'select',
      });
      view.focus();
      // 默认行为：展开源码后保持视图位置稳定（不把卡片推离当前视线）
      keepOffsetStable(view, this.from, topOffset);
    };

    attachDiagramToolbar(el, body, {
      preview: this.preview,
      locale: this.options.locale || 'zh-CN',
      onSource: this.preview ? undefined : onSource,
    });

    // 非工具栏区域按下不触发 CM 默认鼠标选区（默认行为）
    el.addEventListener('mousedown', (event) => {
      if ((event.target as HTMLElement).closest('.ink-diagram-toolbar')) return;
      event.preventDefault();
      event.stopPropagation();
    });

    el.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('.ink-diagram-toolbar')) return;
      event.preventDefault();
      event.stopPropagation();
      if (this.preview) return;
      selectDiagramSourceBlock(view, this.from, this.to);
    });

    el.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.options.onContextMenu?.({
        root: el,
        from: this.preview ? -1 : this.from,
        to: this.preview ? -1 : this.to,
        x: event.clientX,
        y: event.clientY,
      });
    });

    if (!this.code.trim()) {
      el.classList.remove('is-loading');
      body.classList.add('ink-diagram-empty');
      body.textContent = labels.empty;
      return el;
    }

    el.classList.add('ink-diagram-pending');
    renderDiagram(this.code, this.theme, this.lang).then((res) => {
      if ((el as unknown as { __destroyed?: boolean }).__destroyed || !el.isConnected) return;
      el.classList.remove('is-loading', 'ink-diagram-pending');
      if (res.ok) {
        body.classList.remove('ink-diagram-error');
        body.removeAttribute('title');
        body.innerHTML = res.svg;
        body.classList.remove('ink-diagram-empty');
        getCardZoomer(body);
      } else {
        body.classList.remove('ink-diagram-empty');
        body.classList.add('ink-diagram-error');
        const firstLine = (res.error || '').split('\n')[0] || '';
        body.textContent = `${labels.errorPrefix}${firstLine}`.trimEnd();
        body.title = res.error;
      }
      if (!(view as unknown as { destroyed?: boolean }).destroyed) view.requestMeasure();
    });

    return el;
  }

  destroy(dom: HTMLElement): void {
    (dom as unknown as { __destroyed?: boolean }).__destroyed = true;
    const body = dom.querySelector<HTMLElement>('.ink-diagram-body');
    if (body) detachDiagramZoomer(body);
  }

  ignoreEvent(): boolean {
    return true;
  }
}

/** 默认行为：钉住展开后把锚点行保持在原来的视口相对位置 */
function keepOffsetStable(view: EditorView, pos: number, topOffset: number): void {
  let tries = 0;
  const start = performance.now();
  const step = () => {
    if (performance.now() - start > 600 || tries >= 4) return;
    tries += 1;
    view.requestMeasure({
      read: () => view.coordsAtPos(Math.min(pos, view.state.doc.length))?.top ?? null,
      write: (top) => {
        if (top == null) return;
        const currentOffset = top - view.scrollDOM.getBoundingClientRect().top;
        const delta = currentOffset - topOffset;
        if (Math.abs(delta) > 1) view.scrollDOM.scrollTop += delta;
      },
    });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ------------------------------------------------------------------ */
/* 按笔记标题与大纲生成流程图模板           */
/* ------------------------------------------------------------------ */

function cleanLabel(raw: string): string {
  return raw
    .replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/["\r\n]/g, ' ')
    .replace(/[[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildMermaidTemplate(docText: string, locale = 'zh-CN'): string {
  const en = locale === 'en-US';
  const headings: Array<{ level: number; text: string }> = [];
  let inFence = false;
  let fenceCh = '';
  for (const rawLine of docText.split('\n')) {
    const fm = /^\s{0,3}(`{3,}|~{3,})/.exec(rawLine);
    if (fm) {
      if (!inFence) {
        inFence = true;
        fenceCh = fm[1][0];
      } else if (fm[1][0] === fenceCh) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;
    const h = /^(#{1,6})\s+(.+?)(?:\s+#+\s*)?$/.exec(rawLine);
    if (h) headings.push({ level: h[1].length, text: h[2] });
  }
  const firstHeading = headings.find((h) => h.level === 1) || headings[0];
  const title = (firstHeading ? cleanLabel(firstHeading.text) : '') || (en ? 'Current note' : '当前笔记');
  const lines = ['graph TD', `  n0["${title}"]`];
  const stack: Array<{ level: number; id: string }> = [{ level: 0, id: 'n0' }];
  let counter = 1;
  for (const h of headings.slice(0, 24)) {
    const label = cleanLabel(h.text);
    if (!label || label === title) continue;
    const id = `n${counter++}`;
    while (stack.length > 1 && stack[stack.length - 1].level >= h.level) stack.pop();
    lines.push(`  ${stack[stack.length - 1].id} --> ${id}["${label}"]`);
    stack.push({ level: h.level, id });
  }
  if (counter === 1) {
    lines.push(en ? '  n0 --> n1["Branch 1"]' : '  n0 --> n1["分支 1"]');
    lines.push(en ? '  n0 --> n2["Branch 2"]' : '  n0 --> n2["分支 2"]');
  }
  return lines.join('\n');
}
