/**
 * 实时预览块级扫描与块 Widget StateField。
 */
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { EditorState, StateEffect, StateField, type Range } from '@codemirror/state';
import { CodeBlockWidget, FrontmatterWidget, MathWidget, MermaidWidget, TableWidget } from './widgets';
import { detectDiagramLang, type DiagramLang } from '../renderer/mermaid';
import { TOC_LINE_RE, TocWidget, tocHeadingText, type TocHeading } from './live-preview-toc';
import { isDiagramSourcePinned, pinDiagramSourceEffect } from './diagram-widget';
import { isMathSourcePinned, pinMathSourceEffect } from './math-widget';
import { matchBlockMathAt, selectionStrictlyInsideCursor } from './math-syntax';
import type { LivePreviewConfig } from './live-preview-types';
import { CustomBlockWidget } from './custom-block-widget';
import { matchCustomBlockAt } from '../utils/custom-block';

export type BlockKind = 'frontmatter' | 'table' | 'mermaid' | 'math' | 'math-fence' | 'code' | 'toc' | 'custom';

export interface BlockDescriptor {
  kind: BlockKind;
  from: number;
  to: number;
  source: string;
  /** 光标进入该块时是否显示 Markdown 源码（false 表示始终显示 Widget） */
  cursorSensitive: boolean;
  /** 代码块语言（仅 code / math-fence） */
  lang?: string;
  /** 代码正文起始位置（仅 code） */
  codeFrom?: number;
  /** 围栏语言信息在文档中的范围（仅 code） */
  infoFrom?: number;
  infoTo?: number;
  /** 图表语言（仅 mermaid：mermaid / flow / sequence） */
  diagramLang?: DiagramLang;
  /** 块级公式开闭定界符区间与长度（仅 math） */
  openMarkFrom?: number;
  openMarkTo?: number;
  closeMarkFrom?: number;
  closeMarkTo?: number;
  delim?: number;
  /** 目录条目（仅 toc） */
  headings?: TocHeading[];
  /** 自定义块名称（仅 custom） */
  customName?: string;
  /** 自定义块起始/结束行索引（仅 custom，0 开始，闭区间） */
  customLine?: number;
  customEndLine?: number;
}

export interface BlockWidgetValue {
  deco: DecorationSet;
  /** 文档中的全部块级描述符（用于代码块方向键导航等跨视口逻辑） */
  blocks: BlockDescriptor[];
  /** 当前实际构建了装饰的块（大文档仅视口窗口内的少量块） */
  visibleBlocks: BlockDescriptor[];
  activeRanges: Array<{ from: number; to: number }>;
  key: string;
  /** 大文档延迟扫描标记：为 true 时由插件在空闲时派发 refresh 重新扫描 */
  dirty: boolean;
  /** 当前装饰窗口范围（小文档为整篇 0..doc.length；大文档仅为视口附近） */
  renderFrom: number;
  renderTo: number;
}

export interface BlockRefreshRange {
  from: number;
  to: number;
  /** 是否需要重新扫描全文块描述符（false 仅滚动视口复用已有描述符） */
  rescan?: boolean;
}

/** 超过该字符数的文档启用「窗口化块装饰 + 延迟重扫」：输入时先映射旧装饰，停止输入后按视口重扫，保证百万字打字流畅 */
export const BLOCK_WINDOW_THRESHOLD = 60000;
/** 大文档块装饰窗口在视口前后额外保留的字符缓冲 */
const BLOCK_WINDOW_BUFFER = 1200;
export const refreshBlockWidgets = StateEffect.define<BlockRefreshRange | null>();

/** 计算大文档视口对应的块装饰窗口（前后各扩展一段缓冲，避免小幅滚动频繁重建） */
export function blockRenderWindow(from: number, to: number, docLength: number): { from: number; to: number } {
  return {
    from: Math.max(0, Math.min(from, docLength) - BLOCK_WINDOW_BUFFER),
    to: Math.max(0, Math.min(to, docLength) + BLOCK_WINDOW_BUFFER),
  };
}

/** 按当前渲染窗口过滤出需要构建 Widget 装饰的块描述符（描述符按 from 升序） */
function blocksInWindow(blocks: BlockDescriptor[], from: number, to: number): BlockDescriptor[] {
  if (!blocks.length) return [];
  const out: BlockDescriptor[] = [];
  for (const block of blocks) {
    if (block.to >= from && block.from <= to) out.push(block);
  }
  return out;
}

/** 供工具栏上下文识别使用的最近一次块描述符缓存（按 EditorState 索引，doc 变更后自然失效） */
const blockDescriptorCache = new WeakMap<EditorState, readonly BlockDescriptor[]>();
export function getCachedBlockDescriptors(state: EditorState): readonly BlockDescriptor[] | undefined {
  return blockDescriptorCache.get(state);
}
function rememberBlockDescriptors(state: EditorState, blocks: readonly BlockDescriptor[]): void {
  blockDescriptorCache.set(state, blocks);
}

function emptyBlockValue(): BlockWidgetValue {
  return {
    deco: Decoration.none,
    blocks: [],
    visibleBlocks: [],
    activeRanges: [],
    key: '',
    dirty: false,
    renderFrom: 0,
    renderTo: 0,
  };
}

function selectionTouchesRange(
  ranges: readonly { from: number; to: number; empty?: boolean }[],
  from: number,
  to: number,
): boolean {
  for (const r of ranges) {
    if (r.empty) {
      if (r.from >= from && r.from <= to) return true;
    } else if (r.from <= to && r.to >= from) {
      return true;
    }
  }
  return false;
}

/** 快速行级扫描，找出文档中的块级结构（对长文档也只做一次线性扫描） */
function scanBlockDescriptors(state: EditorState, callbacks?: LivePreviewConfig): BlockDescriptor[] {
  const customBlocks = callbacks?.customBlocks?.() ?? [];
  const text = state.doc.toString();
  if (!text) return [];
  const lines = text.split('\n');
  const offsets = new Array<number>(lines.length);
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    offsets[i] = offset;
    offset += lines[i].length + 1;
  }
  const descs: BlockDescriptor[] = [];
  let i = 0;

  // 预收集文档标题（跳过 frontmatter 与围栏代码块），供 [TOC] 目录卡片使用
  const headings: TocHeading[] = [];
  let fmEndLine = -1;
  if (lines[0]?.trim() === '---') {
    for (let k = 1; k < Math.min(lines.length, 200); k++) {
      if (/^(---|\.\.\.)\s*$/.test(lines[k])) {
        fmEndLine = k;
        break;
      }
    }
  }
  let inFence: { ch: string; len: number } | null = null;
  for (let k = fmEndLine + 1; k < lines.length; k++) {
    const l = lines[k];
    const fenceMatch = l.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFence) {
        inFence = { ch, len };
        continue;
      }
      if (inFence.ch === ch && len >= inFence.len && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(l)) {
        inFence = null;
      }
      continue;
    }
    if (inFence) continue;
    if (customBlocks.length) {
      const customMatch = matchCustomBlockAt(customBlocks, lines, k);
      if (customMatch) {
        k = customMatch.endLine;
        continue;
      }
    }
    const h = l.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (h) {
      const content = tocHeadingText(h[2]);
      if (content) headings.push({ level: h[1].length, text: content, line: k + 1 });
    }
  }

  // frontmatter（位于文档最顶部）
  if (lines[0]?.trim() === '---') {
    let j = 1;
    const limit = Math.min(lines.length, 200);
    while (j < limit && !/^(---|\.\.\.)\s*$/.test(lines[j])) j++;
    if (j < limit) {
      const from = 0;
      const to = offsets[j] + lines[j].length;
      descs.push({ kind: 'frontmatter', from, to, source: text.slice(from, to), cursorSensitive: true });
      i = j + 1;
    }
  }

  for (; i < lines.length; i++) {
    const line = lines[i];
    // [TOC] / [[toc]] 目录占位行
    if (TOC_LINE_RE.test(line)) {
      const from = offsets[i];
      descs.push({ kind: 'toc', from, to: from + line.length, source: line, cursorSensitive: true, headings });
      continue;
    }
    // 围栏代码块
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const ch = fence[1][0];
      const len = fence[1].length;
      const lang = (fence[2].trim().split(/\s+/)[0] || '').toLowerCase();
      let j = i + 1;
      for (; j < lines.length; j++) {
        const close = lines[j].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === ch && close[1].length >= len) break;
      }
      const bodySource = lines.slice(i + 1, j).join('\n');
      const diagramLang = detectDiagramLang(lang, bodySource);
      // ` ```math ` 围栏公式：闭合且正文非空时渲染为公式块（仅「源码」按钮）
      if (lang === 'math' && j < lines.length && bodySource.trim()) {
        const from = offsets[i];
        const to = offsets[j] + lines[j].length;
        descs.push({
          kind: 'math-fence',
          from,
          to,
          source: bodySource,
          cursorSensitive: false,
          lang,
        });
      } else if (diagramLang && j < lines.length && bodySource.trim()) {
        const from = offsets[i];
        const to = offsets[j] + lines[j].length;
        descs.push({
          kind: 'mermaid',
          from,
          to,
          source: bodySource,
          cursorSensitive: false,
          diagramLang,
        });
      } else if (j < lines.length) {
        const from = offsets[i];
        const to = offsets[j] + lines[j].length;
        const infoPrefix = line.match(/^\s{0,3}(?:`{3,}|~{3,})\s*/)?.[0].length ?? 0;
        const infoFrom = from + infoPrefix;
        descs.push({
          kind: 'code',
          from,
          to,
          source: lines.slice(i + 1, j).join('\n'),
          cursorSensitive: true,
          lang,
          codeFrom: from + line.length + 1,
          infoFrom,
          infoTo: infoFrom + lang.length,
        });
      }
      i = j; // 跳过整个代码块，避免把其中的 | 误判为表格
      continue;
    }

    // GFM 表格：表头行 + 对齐分隔行 + 若干数据行
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      let j = i + 1;
      while (j + 1 < lines.length && lines[j + 1].trim() && lines[j + 1].includes('|')) j++;
      const from = offsets[i];
      const to = offsets[j] + lines[j].length;
      descs.push({ kind: 'table', from, to, source: text.slice(from, to), cursorSensitive: false });
      i = j;
      continue;
    }

    // 跨行块级公式 `$$ ... $$` 或 `\[ ... \]`
    const blockMath = matchBlockMathAt(lines, offsets, i);
    if (blockMath) {
      descs.push({
        kind: 'math',
        from: blockMath.from,
        to: blockMath.to,
        source: blockMath.tex,
        cursorSensitive: false,
        openMarkFrom: blockMath.openMarkFrom,
        openMarkTo: blockMath.openMarkTo,
        closeMarkFrom: blockMath.closeMarkFrom,
        closeMarkTo: blockMath.closeMarkTo,
        delim: 2,
      });
      i = blockMath.endLine;
      continue;
    }

    // 自定义内容块（插件注册；按与阅读模式 markdown-it 相同的优先级：在 frontmatter / 围栏代码块 / 表格 / 块级公式之后匹配）
    if (customBlocks.length) {
      const customMatch = matchCustomBlockAt(customBlocks, lines, i);
      if (customMatch) {
        const { def, endLine } = customMatch;
        const from = offsets[i];
        const to = offsets[endLine] + lines[endLine].length;
        descs.push({
          kind: 'custom',
          from,
          to,
          source: text.slice(from, to),
          cursorSensitive: def.cursorSensitive !== false,
          customName: def.name,
          customLine: i,
          customEndLine: endLine,
        });
        i = endLine;
        continue;
      }
    }

  }
  return descs;
}

function activeRangesFor(
  blocks: BlockDescriptor[],
  ranges: readonly { from: number; to: number; empty?: boolean }[],
  state: EditorState,
): Array<{ from: number; to: number }> {
  const result: Array<{ from: number; to: number }> = [];
  for (const block of blocks) {
    // 图表卡不随光标进入展开源码：仅在点击「源码」钉住时展开
    if (block.kind === 'mermaid') {
      if (isDiagramSourcePinned(state, block.from)) continue;
      result.push({ from: block.from, to: block.to });
      continue;
    }
    // 公式块/公式围栏：默认渲染为卡片；点击「源码」钉住或折叠光标严格进入内部时展开源码 + 预览卡
    if (block.kind === 'math' || block.kind === 'math-fence') {
      if (isMathSourcePinned(state, block.from)) continue;
      if (selectionStrictlyInsideCursor(ranges, block.from, block.to)) continue;
      result.push({ from: block.from, to: block.to });
      continue;
    }
    // 代码块：无论是否编辑都由块级 Widget 渲染（编辑态在卡片内嵌限高输入区），始终保留在 activeRanges
    if (block.kind === 'code') {
      result.push({ from: block.from, to: block.to });
      continue;
    }
    if (block.cursorSensitive && selectionTouchesRange(ranges, block.from, block.to)) continue;
    result.push({ from: block.from, to: block.to });
  }
  return result;
}

function buildBlockWidgetValue(
  blocks: BlockDescriptor[],
  activeRanges: Array<{ from: number; to: number }>,
  callbacks: LivePreviewConfig,
  state: EditorState,
  dirty = false,
  readOnly = false,
  allBlocks: BlockDescriptor[] = blocks,
  renderFrom = 0,
  renderTo = state.doc.length,
): BlockWidgetValue {
  const ranges: Range<Decoration>[] = [];
  for (const block of blocks) {
    const isActive = activeRanges.some((r) => r.from === block.from && r.to === block.to);
    if (block.kind === 'mermaid') {
      const theme = callbacks.mermaidTheme?.() || 'default';
      const lang = block.diagramLang || 'mermaid';
      const locale = callbacks.locale?.() || 'zh-CN';
      const onContextMenu = callbacks.onDiagramContextMenu;
      if (isActive) {
        const widget = new MermaidWidget(block.source, block.from, theme, {
          to: block.to,
          lang,
          locale,
          onContextMenu,
        });
        ranges.push(Decoration.replace({ widget, block: true }).range(block.from, block.to));
      } else if (isDiagramSourcePinned(state, block.from)) {
        // 钉住态：上方保留原始源码行，闭围栏下方插入虚线框实时预览卡（无「源码」按钮）
        const widget = new MermaidWidget(block.source, block.from, theme, {
          preview: true,
          lang,
          locale,
          onContextMenu,
        });
        ranges.push(Decoration.widget({ widget, block: true, side: 1 }).range(block.to));
      }
      continue;
    }
    if (block.kind === 'math' || block.kind === 'math-fence') {
      const locale = callbacks.locale?.() || 'zh-CN';
      if (isActive) {
        // 普通块公式带铅笔「编辑公式」按钮；`math` 围栏公式符合默认行为仅带「源码」按钮
        const widget = new MathWidget(block.source, true, block.from, {
          to: block.to,
          pos: block.from,
          range: block.kind === 'math' ? { from: block.from, to: block.to, delim: block.delim ?? 2 } : undefined,
          locale,
          readOnly,
        });
        ranges.push(Decoration.replace({ widget, block: true }).range(block.from, block.to));
      } else {
        // 展开态（光标进入或钉住）：下方插入虚线实时预览块（无按钮、无 data-math-from）
        const previewWidget = new MathWidget(block.source, true, -1, { preview: true, locale });
        const pos = Math.min(block.to, state.doc.length);
        ranges.push(Decoration.widget({ widget: previewWidget, block: true, side: 1 }).range(pos));
      }
      continue;
    }
    if (block.kind === 'custom') {
      if (!isActive) continue;
      const def = callbacks.customBlocks?.().find((item) => item.name === block.customName);
      if (!def) continue;
      const startLine = block.customLine ?? state.doc.lineAt(block.from).number - 1;
      const endLine = block.customEndLine ?? state.doc.lineAt(Math.max(block.from, block.to)).number - 1;
      const widget = new CustomBlockWidget(
        def,
        { from: block.from, to: block.to, source: block.source, line: startLine, endLine },
        {
          editor: callbacks.editor,
          locale: callbacks.locale?.() || 'zh-CN',
          readOnly,
          onRefresh: callbacks.onCustomBlockRefresh,
        },
      );
      ranges.push(Decoration.replace({ widget, block: true }).range(block.from, block.to));
      continue;
    }
    if (!isActive) continue;
    let widget: WidgetType;
    switch (block.kind) {
      case 'frontmatter':
        widget = new FrontmatterWidget(block.source);
        break;
      case 'table':
        widget = new TableWidget(block.source, block.from, readOnly);
        break;
      case 'code': {
        const editing = !readOnly && selectionTouchesRange(state.selection.ranges, block.from, block.to);
        widget = new CodeBlockWidget(
          block.source,
          block.lang || '',
          block.from,
          block.to,
          block.codeFrom ?? block.from,
          block.infoFrom ?? block.from,
          block.infoTo ?? block.from,
          callbacks.locale?.() || 'zh-CN',
          readOnly,
          editing,
        );
        break;
      }
      case 'toc':
        widget = new TocWidget(
          block.headings || [],
          (callbacks.locale?.() || 'zh-CN') === 'en-US' ? 'Contents' : '目录',
        );
        break;
    }
    if (widget!) ranges.push(Decoration.replace({ widget: widget!, block: true }).range(block.from, block.to));
  }
  rememberBlockDescriptors(state, allBlocks);
  return {
    deco: Decoration.set(ranges, true),
    blocks: allBlocks,
    visibleBlocks: blocks,
    activeRanges,
    key: blockWidgetKey(blocks, activeRanges, state),
    dirty,
    renderFrom,
    renderTo,
  };
}

function blockWidgetKey(
  blocks: BlockDescriptor[],
  activeRanges: Array<{ from: number; to: number }>,
  state: EditorState,
): string {
  return (
    activeRanges.map((r) => `${r.from}:${r.to}`).join(',') +
    '|p:' +
    blocks
      .filter((b) => b.kind === 'mermaid' && isDiagramSourcePinned(state, b.from))
      .map((b) => `${b.from}:${b.to}`)
      .join(',') +
    '|m:' +
    blocks
      .filter((b) => (b.kind === 'math' || b.kind === 'math-fence') && isMathSourcePinned(state, b.from))
      .map((b) => `${b.from}:${b.to}`)
      .join(',') +
    '|c:' +
    blocks
      .filter((b) => b.kind === 'code' && selectionTouchesRange(state.selection.ranges, b.from, b.to))
      .map((b) => `${b.from}:${b.to}`)
      .join(',')
  );
}

/** 判断文档编辑前后某个块级描述是否完全一致（用于复用已有 Widget 装饰，避免重建导致高度图/滚动跳动） */
function sameBlockDescriptor(a: BlockDescriptor, b: BlockDescriptor): boolean {
  if (a === b) return true;
  return (
    a.kind === b.kind &&
    a.from === b.from &&
    a.to === b.to &&
    a.source === b.source &&
    a.cursorSensitive === b.cursorSensitive &&
    a.lang === b.lang &&
    a.codeFrom === b.codeFrom &&
    a.infoFrom === b.infoFrom &&
    a.infoTo === b.infoTo &&
    a.diagramLang === b.diagramLang &&
    a.delim === b.delim &&
    a.openMarkFrom === b.openMarkFrom &&
    a.openMarkTo === b.openMarkTo &&
    a.closeMarkFrom === b.closeMarkFrom &&
    a.closeMarkTo === b.closeMarkTo &&
    a.customName === b.customName &&
    a.customLine === b.customLine &&
    a.customEndLine === b.customEndLine &&
    JSON.stringify(a.headings ?? null) === JSON.stringify(b.headings ?? null)
  );
}

function updateBlockValue(value: BlockWidgetValue, tr: import('@codemirror/state').Transaction, callbacks: LivePreviewConfig): BlockWidgetValue {
  if (!callbacks.enabled()) {
    if (value.deco === Decoration.none && value.blocks.length === 0 && !value.dirty) return value;
    return emptyBlockValue();
  }

  // 视口窗口刷新 / 延迟全文重扫（由插件派发）
  let refreshEffect: BlockRefreshRange | null | undefined;
  let hasRefresh = false;
  for (const effect of tr.effects) {
    if (effect.is(refreshBlockWidgets)) {
      hasRefresh = true;
      refreshEffect = effect.value;
      break;
    }
  }
  if (hasRefresh) {
    const payload = refreshEffect ?? null;
    const rescan = !payload || payload.rescan !== false;
    const allBlocks = rescan ? scanBlockDescriptors(tr.state, callbacks) : value.blocks;
    const docLen = tr.state.doc.length;
    const windowRange = payload
      ? {
          from: Math.max(0, Math.min(payload.from, docLen)),
          to: Math.max(0, Math.min(payload.to, docLen)),
        }
      : null;
    const visible = windowRange ? blocksInWindow(allBlocks, windowRange.from, windowRange.to) : allBlocks;
    const activeRanges = activeRangesFor(visible, tr.state.selection.ranges, tr.state);
    return buildBlockWidgetValue(
      visible,
      activeRanges,
      callbacks,
      tr.state,
      false,
      tr.state.readOnly,
      allBlocks,
      windowRange ? windowRange.from : 0,
      windowRange ? windowRange.to : docLen,
    );
  }

  if (tr.docChanged) {
    if (tr.newDoc.length > BLOCK_WINDOW_THRESHOLD) {
      // 大文档：仅映射已有装饰与块描述符，不在输入时重建整篇 Widget；停止输入后按视口窗口重扫
      if (value.blocks.length === 0) {
        return {
          deco: value.deco.map(tr.changes),
          blocks: [],
          visibleBlocks: [],
          activeRanges: [],
          key: '',
          dirty: true,
          renderFrom: value.renderFrom,
          renderTo: value.renderTo,
        };
      }
      const mappedBlocks: BlockDescriptor[] = [];
      for (const block of value.blocks) {
        const from = tr.changes.mapPos(block.from, 1);
        const to = tr.changes.mapPos(block.to, -1);
        if (to > from) mappedBlocks.push({ ...block, from, to });
      }
      const docLen = tr.newDoc.length;
      const renderFrom = Math.max(0, Math.min(tr.changes.mapPos(value.renderFrom, -1), docLen));
      const renderTo = Math.max(0, Math.min(tr.changes.mapPos(value.renderTo, 1), docLen));
      const visible = value.renderTo > value.renderFrom ? blocksInWindow(mappedBlocks, renderFrom, renderTo) : [];
      const activeRanges = activeRangesFor(visible, tr.state.selection.ranges, tr.state);
      return {
        deco: value.deco.map(tr.changes),
        blocks: mappedBlocks,
        visibleBlocks: visible,
        activeRanges,
        key: blockWidgetKey(visible, activeRanges, tr.state),
        dirty: true,
        renderFrom,
        renderTo,
      };
    }

    const blocks = scanBlockDescriptors(tr.state, callbacks);
    const activeRanges = activeRangesFor(blocks, tr.state.selection.ranges, tr.state);
    // 若本次编辑没有改变任何块级 Widget 的内容/范围/激活态（例如在列表、标注、引用、段落中回车换行），
    // 直接映射复用旧 DecorationSet：保留已有 Widget 实例与 CodeMirror 高度图，
    // 避免屏幕外块级 Widget（TOC/表格/代码块等）被重建后高度回退到估计值，导致滚动位置突跳/内容块滚到顶部。
    const mappedBlocks = value.blocks
      .map((block) => ({
        ...block,
        from: tr.changes.mapPos(block.from, 1),
        to: tr.changes.mapPos(block.to, -1),
      }))
      .filter((block) => block.to > block.from);
    const mappedActive = value.activeRanges
      .map((range) => ({
        from: tr.changes.mapPos(range.from, 1),
        to: tr.changes.mapPos(range.to, -1),
      }))
      .filter((range) => range.to >= range.from);
    const blocksUnchanged =
      mappedBlocks.length === blocks.length &&
      mappedBlocks.every((block, index) => sameBlockDescriptor(block, blocks[index]));
    const activeUnchanged =
      mappedActive.length === activeRanges.length &&
      mappedActive.every((range, index) => range.from === activeRanges[index].from && range.to === activeRanges[index].to);
    if (blocksUnchanged && activeUnchanged) {
      rememberBlockDescriptors(tr.state, blocks);
      return {
        deco: value.deco.map(tr.changes),
        blocks,
        visibleBlocks: blocks,
        activeRanges,
        key: blockWidgetKey(blocks, activeRanges, tr.state),
        dirty: value.dirty,
        renderFrom: 0,
        renderTo: tr.state.doc.length,
      };
    }
    return buildBlockWidgetValue(blocks, activeRanges, callbacks, tr.state, value.dirty, tr.state.readOnly, blocks, 0, tr.state.doc.length);
  }

  if (tr.selection || tr.effects.some((e) => e.is(pinDiagramSourceEffect) || e.is(pinMathSourceEffect))) {
    const windowed = tr.state.doc.length > BLOCK_WINDOW_THRESHOLD && value.renderTo > value.renderFrom;
    const visible = windowed ? blocksInWindow(value.blocks, value.renderFrom, value.renderTo) : value.blocks;
    const activeRanges = activeRangesFor(visible, tr.state.selection.ranges, tr.state);
    const key = blockWidgetKey(visible, activeRanges, tr.state);
    if (key === value.key) {
      rememberBlockDescriptors(tr.state, value.blocks);
      return value;
    }
    return buildBlockWidgetValue(
      visible,
      activeRanges,
      callbacks,
      tr.state,
      value.dirty,
      tr.state.readOnly,
      value.blocks,
      value.renderFrom,
      value.renderTo,
    );
  }
  return value;
}

export function createBlockWidgetField(callbacks: LivePreviewConfig): StateField<BlockWidgetValue> {
  return StateField.define<BlockWidgetValue>({
    create(state) {
      if (!callbacks.enabled()) {
        rememberBlockDescriptors(state, []);
        return emptyBlockValue();
      }
      if (state.doc.length > BLOCK_WINDOW_THRESHOLD) {
        // 大文档：不在此刻扫描/构建整篇块装饰，由插件在首帧后按视口窗口异步扫描（见 live-preview.ts）
        rememberBlockDescriptors(state, []);
        return {
          deco: Decoration.none,
          blocks: [],
          visibleBlocks: [],
          activeRanges: [],
          key: '',
          dirty: true,
          renderFrom: 0,
          renderTo: 0,
        };
      }
      const blocks = scanBlockDescriptors(state, callbacks);
      const activeRanges = activeRangesFor(blocks, state.selection.ranges, state);
      return buildBlockWidgetValue(blocks, activeRanges, callbacks, state, false, state.readOnly, blocks, 0, state.doc.length);
    },
    update(value, tr) {
      const next = updateBlockValue(value, tr, callbacks);
      rememberBlockDescriptors(tr.state, next.blocks);
      return next;
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.deco),
  });
}
