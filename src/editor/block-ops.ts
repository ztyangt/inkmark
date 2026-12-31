/**
 * 块操作扩展：
 * - 左侧块手柄（悬浮图层）：按块首行/块级组件的真实 DOM 位置对齐，悬停显示、点击打开块菜单、拖拽移动整块
 * - 块拖拽：拖动时显示落点指示线，松手后一次事务移动（可撤销）
 * - 框选：Alt/Option + 拖动 画选框，选中与选框相交的整行
 * - 多光标由 CodeMirror 原生 allowMultipleSelections + 快捷键提供
 */
import { EditorSelection, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { findBlockRange } from '../utils/markdown-text';
import { getCachedBlockDescriptors } from './live-preview-blocks';
import type { BlockDescriptor } from './live-preview-blocks';

/* ------------------------------------------------------------------ */
/* 块手柄常量                                                           */
/* ------------------------------------------------------------------ */

const HANDLE_HEIGHT = 20;
const HANDLE_SVG = `<svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="2.5" cy="3" r="1.2"/><circle cx="7.5" cy="3" r="1.2"/><circle cx="2.5" cy="8" r="1.2"/><circle cx="7.5" cy="8" r="1.2"/><circle cx="2.5" cy="13" r="1.2"/><circle cx="7.5" cy="13" r="1.2"/></svg>`;
/** 块手柄槽位内距左缘的固定内缩（所有块手柄左对齐到同一列） */
const HANDLE_GUTTER_INSET = 4;
const HANDLE_GUTTER_FALLBACK = 44;

/* ------------------------------------------------------------------ */
/* 块范围与移动算法                                                      */
/* ------------------------------------------------------------------ */

interface BlockRange {
  fromLine: number;
  toLine: number;
  from: number;
  to: number;
}

/** 取包含 pos 的自定义块描述符（实时预览块描述符缓存；无则返回 null） */
function customBlockAt(view: EditorView, pos: number): BlockDescriptor | null {
  const blocks = getCachedBlockDescriptors(view.state);
  if (!blocks || !blocks.length) return null;
  for (const block of blocks) {
    if (block.kind === 'custom' && pos >= block.from && pos <= block.to) return block;
  }
  return null;
}

/** 取自定义块的行范围（0 开始，闭区间） */
function customBlockLines(doc: EditorView['state']['doc'], block: BlockDescriptor): { fromLine: number; toLine: number } {
  const fromLine = doc.lineAt(block.from).number - 1;
  const endPos = block.to > block.from ? block.to - 1 : block.from;
  const toLine = doc.lineAt(Math.min(Math.max(block.from, endPos), doc.length)).number - 1;
  return { fromLine, toLine };
}

function blockRangeAt(view: EditorView, pos: number): BlockRange {
  const text = view.state.doc.toString();
  const clamped = Math.max(0, Math.min(pos, text.length));
  // 自定义块可能包含空行，默认 findBlockRange 会按空行拆块；优先命中块描述符的完整范围
  const custom = customBlockAt(view, clamped);
  if (custom) {
    const { fromLine, toLine } = customBlockLines(view.state.doc, custom);
    return { fromLine, toLine, from: custom.from, to: custom.to };
  }
  return findBlockRange(text, clamped);
}

/** 将选区范围映射为新选区（支持多光标；保持 main 选区索引） */
function buildMappedSelection(state: EditorState, mapPos: (pos: number) => number): EditorSelection {
  const items = state.selection.ranges.map((range, index) => ({
    range: EditorSelection.range(mapPos(range.anchor), mapPos(range.head)),
    main: index === state.selection.mainIndex,
  }));
  items.sort((a, b) => a.range.from - b.range.from || a.range.to - b.range.to);
  const mainIndex = items.findIndex((item) => item.main);
  return EditorSelection.create(
    items.map((item) => item.range),
    mainIndex >= 0 ? mainIndex : 0,
  );
}

/** 向上/向下移动到相邻块（可显式指定源块位置，菜单操作不需要先挪动选区；始终保留源块内光标相对位置） */
export function moveBlockByDirection(view: EditorView, direction: 'up' | 'down', sourcePos?: number): void {
  if (view.state.readOnly) return;
  const state = view.state;
  const range = state.selection.main;
  const doc = state.doc;
  const text = doc.toString();
  const current = blockRangeAt(view, sourcePos != null ? sourcePos : range.head);
  const lines = text.split('\n');

  let neighborLine = -1;
  if (direction === 'up') {
    for (let i = current.fromLine - 1; i >= 0; i--) {
      if (lines[i]?.trim()) {
        neighborLine = i;
        break;
      }
    }
  } else {
    for (let i = current.toLine + 1; i < lines.length; i++) {
      if (lines[i]?.trim()) {
        neighborLine = i;
        break;
      }
    }
  }
  if (neighborLine < 0) return;

  // 计算邻块范围所在偏移
  let neighborOffset = 0;
  for (let i = 0; i < neighborLine; i++) neighborOffset += lines[i].length + 1;
  const target = blockRangeAt(view, neighborOffset);
  if (target.from === current.from && target.to === current.to) return;

  let newText: string;
  let movedStart: number;
  let targetStart: number;
  let middleStart: number;
  if (target.from < current.from) {
    // 目标在上：P T M S Q -> P S M T Q（交换两个块，保留中间分隔）
    const P = text.slice(0, target.from);
    const T = text.slice(target.from, target.to);
    const M = text.slice(target.to, current.from);
    const S = text.slice(current.from, current.to);
    const Q = text.slice(current.to);
    newText = P + S + M + T + Q;
    movedStart = target.from; // S 的新起点
    targetStart = target.from + S.length + M.length; // T 的新起点
    middleStart = target.from + S.length; // M 的新起点
  } else {
    // 目标在下：P S M T Q -> P T M S Q
    const P = text.slice(0, current.from);
    const S = text.slice(current.from, current.to);
    const M = text.slice(current.to, target.from);
    const T = text.slice(target.from, target.to);
    const Q = text.slice(target.to);
    newText = P + T + M + S + Q;
    movedStart = P.length + T.length + M.length; // S 的新起点
    targetStart = current.from; // T 的新起点
    middleStart = P.length + T.length; // M 的新起点
  }
  const mapPos = (pos: number): number => {
    const clamped = Math.max(0, Math.min(pos, text.length));
    // 光标（或选区端点）位于被移动的块内：保持块内相对偏移不变
    if (clamped >= current.from && clamped <= current.to) {
      return Math.min(movedStart + (clamped - current.from), newText.length);
    }
    // 光标位于相邻目标块内：随目标块移动并保持块内相对偏移
    if (clamped >= target.from && clamped <= target.to) {
      return Math.min(targetStart + (clamped - target.from), newText.length);
    }
    if (target.from < current.from) {
      // 位于中间分隔 M：整体后移 S.length - T.length
      if (clamped > target.to && clamped < current.from) {
        return Math.min(middleStart + (clamped - target.to), newText.length);
      }
      return Math.min(clamped, newText.length);
    }
    // 位于中间分隔 M：整体前移 T.length - S.length
    if (clamped > current.to && clamped < target.from) {
      return Math.min(middleStart + (clamped - current.to), newText.length);
    }
    return Math.min(clamped, newText.length);
  };

  const from = Math.min(target.from, current.from);
  const to = Math.max(target.to, current.to);
  const insert = newText.slice(from, from + (newText.length - (text.length - (to - from))));
  view.dispatch({
    changes: { from, to, insert },
    selection: buildMappedSelection(state, mapPos),
    scrollIntoView: true,
    userEvent: 'move.block',
  });
  view.focus();
}

/** 拖拽：把 sourcePos 所在块移动到 targetPos 所在块之前/之后（按行重建，自动规范空行） */
export function moveBlockTo(view: EditorView, sourcePos: number, targetPos: number, after: boolean): void {
  if (view.state.readOnly) return;
  const state = view.state;
  const text = state.doc.toString();
  const src = blockRangeAt(view, Math.max(0, Math.min(sourcePos, text.length)));
  const dst = blockRangeAt(view, Math.max(0, Math.min(targetPos, text.length)));
  if (src.fromLine === dst.fromLine) return;
  if (targetPos >= src.from && targetPos <= src.to) return;

  interface MoveLine {
    text: string;
    /** 原文档行号（0-based）；新插入的分隔空行为 -1 */
    orig: number;
  }
  const allLines = text.split('\n');
  const lines: MoveLine[] = allLines.map((lineText, orig) => ({ text: lineText, orig }));
  const srcCount = src.toLine - src.fromLine + 1;
  const srcItems = lines.slice(src.fromLine, src.toLine + 1);
  const dstCount = dst.toLine - dst.fromLine + 1;
  const targetFirstLine = allLines[dst.fromLine];

  // 1. 先移除源块（连同其所在行）
  lines.splice(src.fromLine, srcCount);
  // 如果移除后留下连续空行，删除一个多余的空行
  if (lines[src.fromLine]?.text === '' && (src.fromLine === 0 || lines[src.fromLine - 1]?.text === '')) {
    lines.splice(src.fromLine, 1);
  } else if (
    src.fromLine > 0 &&
    lines[src.fromLine - 1]?.text === '' &&
    (src.fromLine >= lines.length || lines[src.fromLine]?.text === '')
  ) {
    lines.splice(src.fromLine - 1, 1);
  }

  // 2. 目标块在移除后的行号：从估算位置附近按首行文本匹配
  const expected = Math.max(0, dst.fromLine - (src.fromLine < dst.fromLine ? srcCount : 0));
  let newDstStart = -1;
  let bestDistance = Infinity;
  for (let i = Math.max(0, expected - 2); i <= Math.min(lines.length - 1, expected + 2); i++) {
    if (lines[i].text === targetFirstLine && Math.abs(i - expected) < bestDistance) {
      bestDistance = Math.abs(i - expected);
      newDstStart = i;
    }
  }
  if (newDstStart < 0) newDstStart = Math.min(expected, lines.length);

  // 3. 插入到目标块之前/之后，并保留一个空行分隔
  const blank = (): MoveLine => ({ text: '', orig: -1 });
  if (after) {
    const insertAt = Math.min(lines.length, newDstStart + dstCount);
    lines.splice(insertAt, 0, blank(), ...srcItems);
  } else {
    lines.splice(newDstStart, 0, ...srcItems, blank());
  }

  // 4. 折叠连续空行（最多保留 1 个空行），并去除首尾多余空行
  const cleaned: MoveLine[] = [];
  for (const item of lines) {
    if (item.text === '' && cleaned.length && cleaned[cleaned.length - 1].text === '') continue;
    cleaned.push(item);
  }
  while (cleaned.length && cleaned[0].text === '') cleaned.shift();
  while (cleaned.length && cleaned[cleaned.length - 1].text === '') cleaned.pop();
  const newText = cleaned.map((item) => item.text).join('\n');

  // 新文本各行起始偏移
  const lineStarts: number[] = [];
  let offset = 0;
  for (const item of cleaned) {
    lineStarts.push(offset);
    offset += item.text.length + 1;
  }
  const movedIndex = cleaned.indexOf(srcItems[0]);
  const movedStart = movedIndex >= 0 ? lineStarts[movedIndex] : 0;

  /** 旧位置 → 新位置：源块内保持相对偏移；其他位置跟随其所在原行（空行被合并时落到相邻行边界） */
  const mapPos = (pos: number): number => {
    const clamped = Math.max(0, Math.min(pos, text.length));
    if (clamped >= src.from && clamped <= src.to) {
      return Math.min(movedStart + (clamped - src.from), newText.length);
    }
    const oldLine = state.doc.lineAt(clamped);
    const oldLineIndex = oldLine.number - 1;
    let found = -1;
    for (let i = 0; i < cleaned.length; i++) {
      if (cleaned[i].orig === oldLineIndex) {
        found = i;
        break;
      }
    }
    if (found >= 0) {
      const col = clamped - oldLine.from;
      return Math.min(lineStarts[found] + Math.min(col, cleaned[found].text.length), newText.length);
    }
    let prev = -1;
    let next = -1;
    for (let i = 0; i < cleaned.length; i++) {
      const orig = cleaned[i].orig;
      if (orig < 0) continue;
      if (orig < oldLineIndex) prev = i;
      else if (orig > oldLineIndex) {
        next = i;
        break;
      }
    }
    if (next >= 0) return lineStarts[next];
    if (prev >= 0) return Math.min(lineStarts[prev] + cleaned[prev].text.length, newText.length);
    return newText.length;
  };

  view.dispatch({
    changes: { from: 0, to: text.length, insert: newText },
    selection: buildMappedSelection(state, mapPos),
    scrollIntoView: true,
    userEvent: 'move.block',
  });
  view.focus();
}

/** 复制当前块到下一段 */
export function duplicateBlock(view: EditorView): void {
  if (view.state.readOnly) return;
  const state = view.state;
  const text = state.doc.toString();
  const range = blockRangeAt(view, state.selection.main.head);
  const blockText = text.slice(range.from, range.to);
  if (!blockText.trim()) return;
  const insertAt = range.to;
  view.dispatch({
    changes: { from: insertAt, to: insertAt, insert: `\n\n${blockText}` },
    selection: { anchor: insertAt + 2 + blockText.length },
    scrollIntoView: true,
    userEvent: 'input.duplicate',
  });
  view.focus();
}

/** 删除当前块 */
export function deleteCurrentBlock(view: EditorView): void {
  if (view.state.readOnly) return;
  const state = view.state;
  const text = state.doc.toString();
  const range = blockRangeAt(view, state.selection.main.head);
  if (!text.slice(range.from, range.to).trim()) return;
  let from = range.from;
  let to = range.to;
  // 连带删除后方一个换行，避免留下过多空行
  if (to < text.length && text[to] === '\n') to++;
  view.dispatch({
    changes: { from, to, insert: '' },
    selection: { anchor: Math.min(from, view.state.doc.length) },
    scrollIntoView: true,
    userEvent: 'delete.block',
  });
  view.focus();
}

/** 选中当前块 */
export function selectCurrentBlock(view: EditorView): void {
  const state = view.state;
  const range = blockRangeAt(view, state.selection.main.head);
  view.dispatch({
    selection: { anchor: range.from, head: range.to },
    scrollIntoView: true,
  });
  view.focus();
}

/* ------------------------------------------------------------------ */
/* 交互控制器：手柄拖拽 / 块菜单 / 框选                                   */
/* ------------------------------------------------------------------ */

export class BlockOperationsController {
  private indicator: HTMLElement | null = null;
  private menu: HTMLElement | null = null;
  private marquee: HTMLElement | null = null;
  private dragState: {
    pointerId: number;
    startX: number;
    startY: number;
    sourcePos: number;
    dragging: boolean;
    targetPos: number;
    after: boolean;
    handleEl: HTMLElement;
  } | null = null;
  private cleanupDrag: (() => void) | null = null;
  private cleanupOutside: (() => void) | null = null;
  private activeHandle: HTMLElement | null = null;
  private hoverFrame = 0;
  private hoverPoint: { x: number; y: number } | null = null;
  private handleLayer: HTMLElement | null = null;
  private handles = new Map<number, HTMLElement>();
  /** 块级组件 DOM → 块首行号（用于悬停命中表格/公式块/Mermaid 等组件） */
  private widgetLines = new Map<HTMLElement, number>();
  private syncFrame = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    private view: EditorView,
    private container: HTMLElement,
  ) {
    this.handleLayer = document.createElement('div');
    this.handleLayer.className = 'ink-block-handles-layer';
    this.container.appendChild(this.handleLayer);
    this.container.addEventListener('pointerdown', this.onPointerDown, true);
    this.view.contentDOM.addEventListener('pointerdown', this.onContentPointerDown, true);
    this.view.dom.addEventListener('pointermove', this.onHoverMove, { passive: true });
    this.view.dom.addEventListener('pointerleave', this.onHoverLeave);
    this.handleLayer.addEventListener('pointerleave', this.onLayerLeave);
    this.view.scrollDOM.addEventListener('scroll', this.onHoverLeave, { passive: true });
    this.view.scrollDOM.addEventListener('scroll', this.onScrollSync, { passive: true });
    window.addEventListener('resize', this.onScrollSync);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.scheduleSync());
      this.resizeObserver.observe(this.view.contentDOM);
    }
    this.scheduleSync();
  }

  /* -------------------- 手柄图层同步（按真实 DOM 对齐） -------------------- */

  private onScrollSync = () => this.scheduleSync();

  /** 编辑器视图更新后调用（由控制器在 updateListener 中触发） */
  onViewUpdate(): void {
    this.scheduleSync();
  }

  private scheduleSync() {
    if (this.syncFrame) return;
    this.syncFrame = requestAnimationFrame(() => {
      this.syncFrame = 0;
      this.syncHandles();
    });
  }

  private syncHandles() {
    const layer = this.handleLayer;
    if (!layer) return;
    const view = this.view;
    const doc = view.state.doc;
    const viewport = view.viewport;
    const fromLine = Math.max(1, doc.lineAt(viewport.from).number - 1);
    const toLine = Math.min(doc.lines, doc.lineAt(viewport.to).number + 1);
    const containerRect = this.container.getBoundingClientRect();
    const contentRect = view.contentDOM.getBoundingClientRect();
    const seen = new Set<number>();
    const seenWidgets = new Set<HTMLElement>();

    if (contentRect.width <= 0 || contentRect.height <= 0) {
      for (const el of this.handles.values()) el.remove();
      this.handles.clear();
      this.widgetLines.clear();
      if (this.activeHandle) this.activeHandle = null;
      return;
    }

    const customBlocks = (getCachedBlockDescriptors(view.state) || []).filter((b) => b.kind === 'custom');
    const customStarts = new Set<number>();
    const customInside = new Set<number>();
    for (const block of customBlocks) {
      const { fromLine: first, toLine: last } = customBlockLines(doc, block);
      customStarts.add(first + 1);
      for (let n = first + 2; n <= last + 1; n++) customInside.add(n);
    }
    for (let n = fromLine; n <= toLine; n++) {
      const line = doc.line(n);
      if (!line.text.trim()) continue;
      // 自定义块内部（含空行后的内容行）只在其首行显示一个手柄
      if (customInside.has(n)) continue;
      // 每个块只在首行显示手柄（与既有块划分规则一致）；自定义块首行始终独立显示
      if (!customStarts.has(n) && n > 1 && doc.line(n - 1).text.trim()) continue;
      const pos = this.measureBlockHandle(line, contentRect);
      if (!pos) continue;
      seen.add(n);
      if (pos.widget) {
        seenWidgets.add(pos.widget);
        this.widgetLines.set(pos.widget, n);
      }
      let el = this.handles.get(n);
      if (!el) {
        el = document.createElement('span');
        el.className = 'ink-block-handle';
        el.dataset.line = String(n);
        el.title = '拖动移动块 · 点击打开块菜单';
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = HANDLE_SVG;
        layer.appendChild(el);
        this.handles.set(n, el);
      }
      el.style.left = `${Math.round(pos.left - containerRect.left)}px`;
      el.style.top = `${Math.round(pos.top - containerRect.top)}px`;
    }

    for (const [n, el] of this.handles) {
      if (seen.has(n)) continue;
      if (this.activeHandle === el) this.activeHandle = null;
      el.remove();
      this.handles.delete(n);
    }
    for (const widget of Array.from(this.widgetLines.keys())) {
      if (!seenWidgets.has(widget) || !widget.isConnected) this.widgetLines.delete(widget);
    }
    if (this.activeHandle && !this.activeHandle.isConnected) this.activeHandle = null;
  }

  /** 按视口坐标命中块级组件，返回其块首行号 */
  private widgetLineAtPoint(x: number, y: number): number | null {
    for (const [el, lineNo] of this.widgetLines) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 2 && y <= r.bottom + 2) return lineNo;
    }
    return null;
  }

  /**
   * 计算块手柄在视口中的位置：
   * - 水平：所有块统一左对齐到左侧手柄槽位中的同一列（距手柄槽位左缘固定内缩），
   *   不随标题折叠按钮、列表缩进、通栏卡片等块类型左右漂移；
   * - 垂直：与块首行文本垂直居中对齐（表格为表头行、代码块为语言条等）。
   */
  private measureBlockHandle(
    line: { from: number },
    contentRect: DOMRect,
  ): { left: number; top: number; widget?: HTMLElement } | null {
    const view = this.view;
    const coords = view.coordsAtPos(line.from);
    if (!coords) return null;
    const lineEl = this.lineElementAt(line.from);
    let centerY = (coords.top + coords.bottom) / 2;
    let widget: HTMLElement | null = null;

    const rawGutter = parseFloat(getComputedStyle(this.container).getPropertyValue('--ink-handle-gutter'));
    const gutter = Number.isFinite(rawGutter) && rawGutter > 0 ? rawGutter : HANDLE_GUTTER_FALLBACK;
    // 固定列：内容左缘 - 手柄槽位宽度 + 4px（44px 槽位时为内容左缘 - 40px，
    // 手柄右缘在内容左缘 - 22px，恰好位于标题折叠按钮左侧 6px 处且不重叠）
    const left = contentRect.left - gutter + HANDLE_GUTTER_INSET;

    if (!lineEl) {
      // 块级组件（表格 / 公式块 / Mermaid / Frontmatter / 代码块）：贴齐组件左边缘，垂直对齐首行区域
      widget = this.findWidgetElement(coords, contentRect);
      if (widget) {
        const headRow = widget.querySelector<HTMLElement>('thead tr, tr:first-child, .ink-code-head');
        if (headRow) {
          const rr = headRow.getBoundingClientRect();
          centerY = (rr.top + rr.bottom) / 2;
        } else {
          const wr = widget.getBoundingClientRect();
          // 较高的组件（如 Mermaid 图）对齐首行区域而非整块中心
          centerY = Math.min((wr.top + wr.bottom) / 2, wr.top + 24);
        }
      }
    }

    return {
      left,
      top: centerY - HANDLE_HEIGHT / 2,
      widget: widget ?? undefined,
    };
  }

  /** 取得文档位置所在的渲染行元素；块级组件（替换整行）返回 null */
  private lineElementAt(pos: number): HTMLElement | null {
    try {
      const dom = this.view.domAtPos(pos, 1);
      const node = dom.node;
      const el = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
      const lineEl = el?.closest<HTMLElement>('.cm-line') ?? null;
      return lineEl && this.view.contentDOM.contains(lineEl) ? lineEl : null;
    } catch {
      return null;
    }
  }

  /** 找到坐标对应的块级组件 DOM（表格 / 公式块 / Mermaid 等） */
  private findWidgetElement(coords: { top: number; left: number }, contentRect: DOMRect): HTMLElement | null {
    for (const child of Array.from(this.view.contentDOM.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.classList.contains('cm-line')) continue;
      const r = child.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (Math.abs(r.top - coords.top) <= 2 && Math.abs(r.left - coords.left) <= 2) return child;
      if (Math.abs(r.left - contentRect.left) <= 2 && Math.abs(r.top - coords.top) <= 2) return child;
    }
    return null;
  }

  /* -------------------- 悬浮块时显示手柄 -------------------- */

  private onHoverMove = (event: PointerEvent) => {
    if (this.dragState) return;
    this.hoverPoint = { x: event.clientX, y: event.clientY };
    const direct = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.ink-block-handle');
    if (direct) {
      this.setActiveHandle(direct);
      return;
    }
    if (this.hoverFrame) return;
    this.hoverFrame = requestAnimationFrame(() => {
      this.hoverFrame = 0;
      this.updateHoveredHandle();
    });
  };

  private onHoverLeave = (event?: Event) => {
    // 指针移入手柄图层（覆盖在编辑区上方）时不视为离开编辑区
    const related = (event as PointerEvent | undefined)?.relatedTarget as Node | null;
    if (related && this.handleLayer && this.handleLayer.contains(related)) return;
    this.hoverPoint = null;
    if (this.hoverFrame) {
      cancelAnimationFrame(this.hoverFrame);
      this.hoverFrame = 0;
    }
    if (!this.dragState) this.setActiveHandle(null);
  };

  /** 指针离开手柄图层：回到编辑区由编辑区接管，离开编辑器则隐藏手柄 */
  private onLayerLeave = (event: PointerEvent) => {
    const related = event.relatedTarget as Node | null;
    if (related && this.view.dom.contains(related)) return;
    if (!this.dragState) this.setActiveHandle(null);
  };

  private updateHoveredHandle() {
    if (!this.hoverPoint || this.dragState) return;
    const contentRect = this.view.contentDOM.getBoundingClientRect();
    // 指针位于左侧留白/内边距时，用正文区内的 x 取位置，保证能命中当前行所在块
    const probeX = Math.max(this.hoverPoint.x, contentRect.left + 48);
    // 块级组件（表格/公式块/Mermaid）内 posAtCoords 可能落在块边界外的空行，优先按组件矩形命中
    let widgetLine = this.widgetLineAtPoint(probeX, this.hoverPoint.y);
    if (widgetLine == null && this.widgetLines.size === 0) {
      this.syncHandles();
      widgetLine = this.widgetLineAtPoint(probeX, this.hoverPoint.y);
    }
    if (widgetLine != null) {
      let widgetHandle = this.handles.get(widgetLine) ?? null;
      if (!widgetHandle) {
        this.syncHandles();
        widgetHandle = this.handles.get(widgetLine) ?? null;
      }
      this.setActiveHandle(widgetHandle);
      return;
    }
    const pos = this.view.posAtCoords({ x: probeX, y: this.hoverPoint.y });
    if (pos == null) {
      this.setActiveHandle(null);
      return;
    }
    const range = blockRangeAt(this.view, Math.max(0, Math.min(pos, this.view.state.doc.length)));
    const lineNo = range.fromLine + 1;
    let handle = this.handles.get(lineNo) ?? null;
    if (!handle) {
      this.syncHandles();
      handle = this.handles.get(lineNo) ?? null;
    }
    this.setActiveHandle(handle);
  }

  private setActiveHandle(handle: HTMLElement | null) {
    if (this.activeHandle === handle) return;
    this.activeHandle?.classList.remove('ink-handle-visible');
    this.activeHandle = handle;
    this.activeHandle?.classList.add('ink-handle-visible');
  }

  private onPointerDown = (event: PointerEvent) => {
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>('.ink-block-handle');
    if (!handle) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeMenu();
    this.setActiveHandle(handle);
    const lineNo = Number(handle.dataset.line);
    const doc = this.view.state.doc;
    if (!Number.isFinite(lineNo) || lineNo < 1 || lineNo > doc.lines) return;
    const pos = doc.line(lineNo).from;
    this.dragState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      sourcePos: pos,
      dragging: false,
      targetPos: pos,
      after: false,
      handleEl: handle,
    };
    const onMove = (e: PointerEvent) => this.onDragMove(e);
    const onUp = (e: PointerEvent) => this.onDragUp(e);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    this.cleanupDrag = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  };

  private onDragMove(event: PointerEvent) {
    const drag = this.dragState;
    if (!drag) return;
    if (!drag.dragging) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
      drag.dragging = true;
      this.container.classList.add('ink-dragging-block');
      this.indicator = document.createElement('div');
      this.indicator.className = 'ink-drop-indicator';
      this.container.appendChild(this.indicator);
    }
    const contentRect = this.view.contentDOM.getBoundingClientRect();
    const pos = this.view.posAtCoords({ x: contentRect.left + 30, y: event.clientY });
    if (pos == null) return;
    const range = blockRangeAt(this.view, pos);
    const line = this.view.state.doc.line(range.fromLine + 1);
    const coords = this.view.coordsAtPos(line.from);
    if (!coords) return;
    const mid = (coords.top + coords.bottom) / 2;
    drag.after = event.clientY > mid;
    drag.targetPos = line.from;
    if (this.indicator) {
      const rect = this.container.getBoundingClientRect();
      this.indicator.style.left = `${Math.max(0, coords.left - rect.left)}px`;
      this.indicator.style.top = `${(drag.after ? coords.bottom : coords.top) - rect.top - 1}px`;
      this.indicator.style.width = `${Math.min(contentRect.right, rect.right) - coords.left - 28}px`;
    }
  }

  private onDragUp(_event: PointerEvent) {
    const drag = this.dragState;
    this.dragState = null;
    this.cleanupDrag?.();
    this.cleanupDrag = null;
    this.container.classList.remove('ink-dragging-block');
    this.indicator?.remove();
    this.indicator = null;
    if (!drag) return;
    if (drag.dragging) {
      moveBlockTo(this.view, drag.sourcePos, drag.targetPos, drag.after);
    } else {
      this.openBlockMenu(drag.sourcePos, drag.handleEl);
    }
  }

  /* -------------------- 块菜单 -------------------- */

  private openBlockMenu(pos: number, anchor: HTMLElement) {
    this.closeMenu();
    const rect = anchor.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'ink-block-menu';
    const actions: Array<[string, string]> = [
      ['moveUp', '上移块'],
      ['moveDown', '下移块'],
      ['duplicate', '复制块'],
      ['select', '选中块'],
      ['delete', '删除块'],
    ];
    for (const [action, label] of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.action = action;
      btn.textContent = label;
      menu.appendChild(btn);
    }
    menu.addEventListener('mousedown', (event) => event.stopPropagation());
    menu.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      this.closeMenu();
      if (action === 'moveUp' || action === 'moveDown') {
        // 菜单移动块：显式指定源块，不先改写选区（光标在块内时保持块内相对位置）
        moveBlockByDirection(this.view, action === 'moveUp' ? 'up' : 'down', pos);
        return;
      }
      this.view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
      if (action === 'duplicate') duplicateBlock(this.view);
      else if (action === 'select') selectCurrentBlock(this.view);
      else if (action === 'delete') deleteCurrentBlock(this.view);
    });
    this.container.appendChild(menu);
    const menuRect = menu.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.right + 6), Math.max(8, window.innerWidth - menuRect.width - 8));
    let top = Math.max(8, rect.top - 4);
    if (top + menuRect.height > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - menuRect.height - 8);
    }
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    this.menu = menu;
    const onOutside = (event: Event) => {
      // Shadow DOM 重定向后 event.target 可能是宿主元素，需检查 composedPath
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (menu.contains(event.target as Node) || path.includes(menu)) return;
      this.closeMenu();
    };
    setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.closeMenu();
    };
    const onScroll = () => this.closeMenu();
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    this.cleanupOutside = () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }

  private closeMenu() {
    this.cleanupOutside?.();
    this.cleanupOutside = null;
    this.menu?.remove();
    this.menu = null;
  }

  /* -------------------- 框选（Alt/Option + 拖拽） -------------------- */

  private onContentPointerDown = (event: PointerEvent) => {
    // Alt/Option + Shift + 拖拽触发框选；Alt + 单击 保留给 CodeMirror 多光标
    if (!event.altKey || !event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    this.marquee?.remove();
    const box = document.createElement('div');
    box.className = 'ink-marquee-box';
    this.container.appendChild(box);
    this.marquee = box;
    const update = (e: PointerEvent) => {
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
    };
    update(event);
    this.view.contentDOM.style.userSelect = 'none';
    const onMove = (e: PointerEvent) => update(e);
    const onUp = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      this.view.contentDOM.style.userSelect = '';
      box.remove();
      this.marquee = null;
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const right = Math.max(startX, e.clientX);
      const bottom = Math.max(startY, e.clientY);
      if (right - left < 4 && bottom - top < 4) return;
      const start = this.view.posAtCoords({ x: left, y: top });
      const end = this.view.posAtCoords({ x: right, y: bottom });
      if (start == null || end == null) return;
      const doc = this.view.state.doc;
      const from = doc.lineAt(Math.min(start, end)).from;
      const to = doc.lineAt(Math.max(start, end)).to;
      this.view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
      this.view.focus();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  destroy() {
    this.cleanupDrag?.();
    this.closeMenu();
    this.marquee?.remove();
    this.indicator?.remove();
    if (this.hoverFrame) cancelAnimationFrame(this.hoverFrame);
    if (this.syncFrame) cancelAnimationFrame(this.syncFrame);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.onScrollSync);
    this.view.scrollDOM.removeEventListener('scroll', this.onScrollSync);
    this.setActiveHandle(null);
    this.handles.clear();
    this.widgetLines.clear();
    this.handleLayer?.removeEventListener('pointerleave', this.onLayerLeave);
    this.handleLayer?.remove();
    this.handleLayer = null;
    this.container.removeEventListener('pointerdown', this.onPointerDown, true);
    this.view.contentDOM.removeEventListener('pointerdown', this.onContentPointerDown, true);
    this.view.dom.removeEventListener('pointermove', this.onHoverMove);
    this.view.dom.removeEventListener('pointerleave', this.onHoverLeave);
    this.view.scrollDOM.removeEventListener('scroll', this.onHoverLeave);
  }
}
