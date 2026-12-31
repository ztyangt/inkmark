/**
 * 实时预览（所见即所得）装饰层
 *
 * 架构：
 * - 使用 CodeMirror 6 ViewPlugin，仅在视口范围内根据 Lezer Markdown 语法树 + 行级正则构建 DecorationSet。
 * - 语法标记（#、**、`、[]() 等）在光标不处于对应范围内时隐藏，光标进入后还原源码以便编辑。
 * - 块级复杂结构（表格、Mermaid、多行公式、frontmatter）通过 block Widget 替换整块。
 * - 所有装饰在 selection/doc/viewport 变化时按需重建；IME 组合期间跳过重建，避免打断中文输入。
 */
import { Decoration, EditorView, ViewPlugin, keymap, type DecorationSet, type ViewUpdate, WidgetType } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { HeadingFoldButtonWidget, isHeadingFolded } from './heading-fold';
import { EditorSelection, EditorState, RangeSet, RangeSetBuilder, type Extension, type Range } from '@codemirror/state';
import { extractFrontmatter } from '../utils/markdown-text';
import { parseHighlightContent } from '../utils/highlight';
import { parseEmojiDirectiveAt } from '../utils/emoji';
import {
  BulletWidget,
  CalloutHeaderWidget,
  CodeLangWidget,
  EmbedWidget,
  EmojiGlyphWidget,
  EmojiImageWidget,
  FileCardWidget,
  HrWidget,
  ImageWidget,
  LinkOpenWidget,
  MathWidget,
  TaskCheckboxWidget,
  VideoBlockWidget,
  WikiLinkWidget,
} from './widgets';
import { normalizeCalloutType } from '../utils/callout';
import { focusCodeBlockInput } from './code-widgets';
import { detectDiagramLang } from '../renderer/mermaid';
import { diagramSourceStateExtension, isDiagramSourcePinned } from './diagram-widget';
import { parseFileBlockContent, resolveFileBlock } from '../utils/file';
import { parseVideoDirectiveLine, resolveVideoBlock, VIDEO_DIRECTIVE_LINE_RE } from '../utils/video';
import { IMAGE_LINE_RE, parseMarkdownImageLine, resolveImageBlock } from '../utils/image-block';
import { ImageBlockWidget } from './image-block-widget';
import { MathDelimWidget, mathSourceStateExtension } from './math-widget';
import { scanInlineMath, selectionStrictlyInsideCursor } from './math-syntax';
import type { LivePreviewConfig } from './live-preview-types';
import { TOC_LINE_RE } from './live-preview-toc';
import {
  BLOCK_WINDOW_THRESHOLD,
  blockRenderWindow,
  createBlockWidgetField,
  refreshBlockWidgets,
  type BlockDescriptor,
  type BlockRefreshRange,
} from './live-preview-blocks';

export type { LivePreviewConfig } from './live-preview-types';

const HEADING_CLASS: Record<string, string> = {
  ATXHeading1: 'ink-h1',
  ATXHeading2: 'ink-h2',
  ATXHeading3: 'ink-h3',
  ATXHeading4: 'ink-h4',
  ATXHeading5: 'ink-h5',
  ATXHeading6: 'ink-h6',
};

/** 用于内联脚注引用的小组件占位（简单标记即可，不使用 Widget） */

class FootnoteMarkerWidget extends WidgetType {
  constructor(readonly id: string) {
    super();
  }
  eq(other: FootnoteMarkerWidget) {
    return other.id === this.id;
  }
  toDOM() {
    const sup = document.createElement('sup');
    sup.className = 'ink-footnote-ref-widget';
    sup.textContent = `[${this.id}]`;
    return sup;
  }
  ignoreEvent() {
    return true;
  }
}

interface BuildContext {
  view: EditorView;
  state: EditorState;
  doc: EditorState['doc'];
  sel: readonly { from: number; to: number; empty: boolean }[];
  activeLines: Set<number>;
  lineClasses: Map<number, Set<string>>;
  lineClassNames: Map<number, string>;
  decorations: Range<Decoration>[];
  replaced: Array<{ from: number; to: number }>;
  excluded: Array<{ from: number; to: number }>;
  /** 无 Widget 的纯文本隐藏范围（需作为原子范围跳过，避免光标陷入不可见语法） */
  atomicRanges: Array<{ from: number; to: number }>;
  callbacks: LivePreviewConfig;
  /** 光标是否触及某范围（含边界），是则显示 Markdown 源码 */
  touches(from: number, to: number): boolean;
  addLine(pos: number, cls: string): void;
  isReplaced(from: number, to: number): boolean;
  isEnclosed(from: number, to: number): boolean;
  isExcluded(from: number, to: number): boolean;
  addReplace(from: number, to: number, deco: Decoration): boolean;
  addMark(from: number, to: number, cls: string): void;
}

function createContext(
  view: EditorView,
  callbacks: LivePreviewConfig,
  replacedRanges: Array<{ from: number; to: number }> = [],
): BuildContext {
  const state = view.state;
  const doc = state.doc;
  const sel = state.selection.ranges.map((r) => ({ from: r.from, to: r.to, empty: r.empty }));
  const activeLines = new Set<number>();
  for (const range of state.selection.ranges) {
    const startLine = doc.lineAt(range.from).number;
    const endLine = doc.lineAt(range.to).number;
    for (let n = startLine; n <= endLine; n++) activeLines.add(n);
  }
  const ctx: BuildContext = {
    view,
    state,
    doc,
    sel,
    activeLines,
    lineClasses: new Map(),
    lineClassNames: new Map(),
    decorations: [],
    replaced: replacedRanges.map((r) => ({ ...r })),
    excluded: [],
    atomicRanges: [],
    callbacks,
    touches(from, to) {
      for (const r of sel) {
        if (r.empty) {
          if (r.from >= from && r.from <= to) return true;
        } else if (r.from <= to && r.to >= from) {
          return true;
        }
      }
      return false;
    },
    addLine(pos, cls) {
      const line = doc.lineAt(Math.max(0, Math.min(pos, doc.length)));
      // 被块级 Widget 替换的行不再添加行装饰
      if (ctx.isReplaced(line.from, line.to)) return;
      let set = ctx.lineClasses.get(line.from);
      if (!set) {
        set = new Set();
        ctx.lineClasses.set(line.from, set);
      }
      set.add(cls);
    },
    isReplaced(from, to) {
      return ctx.replaced.some((r) => from < r.to && to > r.from);
    },
    isEnclosed(from, to) {
      return ctx.replaced.some((r) => from >= r.from && to <= r.to);
    },
    isExcluded(from, to) {
      return ctx.excluded.some((r) => from < r.to && to > r.from);
    },
    addReplace(from, to, deco) {
      if (from >= to || to > doc.length) return false;
      if (ctx.isReplaced(from, to)) return false;
      ctx.replaced.push({ from, to });
      ctx.decorations.push(deco.range(from, to));
      // 纯文本隐藏（Decoration.replace({}) 且无 widget）标记为原子区间：
      // CM6 的 moveByChar / moveByGroup / moveVertically / deleteBy / 鼠标选区会自动整体跳过，
      // 避免方向键逐字爬过隐藏标记、或点击/删除落入不可见语法内部导致光标乱跳。
      if (!(deco as unknown as { widget?: unknown }).widget) {
        ctx.atomicRanges.push({ from, to });
      }
      return true;
    },
    addMark(from, to, cls) {
      if (from >= to || to > doc.length) return;
      ctx.decorations.push(Decoration.mark({ class: cls }).range(from, to));
    },
  };
  return ctx;
}

/** 获取节点文本 */
function textOf(ctx: BuildContext, from: number, to: number): string {
  return ctx.doc.sliceString(from, to);
}

/** 引用嵌套深度 */
function quoteDepth(text: string): number {
  const m = text.match(/^\s{0,3}(?:>\s?)+/);
  if (!m) return 1;
  return Math.max(1, (m[0].match(/>/g) || []).length);
}

/** 在节点父级中寻找指定名称的子节点 */
function childrenByName(node: SyntaxNode, name: string): SyntaxNode[] {
  const result: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === name) result.push(child);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* 块级 / 行级节点处理                                                   */
/* ------------------------------------------------------------------ */

const INLINE_STYLE_NODES = new Set([
  'StrongEmphasis',
  'Emphasis',
  'Strikethrough',
  'InlineCode',
  'Link',
  'Image',
  'Autolink',
]);

/** 仅作为 atomicRanges 区间占位值（不会加入渲染装饰集） */
const ATOMIC_SENTINEL = Decoration.mark({ class: 'ink-atomic-placeholder' });

interface PreviewDecorations {
  decorations: DecorationSet;
  atomic: RangeSet<Decoration>;
}

function buildAtomicRangeSet(ranges: Array<{ from: number; to: number }>): RangeSet<Decoration> {
  if (!ranges.length) return RangeSet.empty;
  const sorted = [...ranges].sort((a, b) => a.from - b.from || a.to - b.to);
  const builder = new RangeSetBuilder<Decoration>();
  // 合并相邻或重叠的隐藏段（例如链接中的 '['、']'、URL、')'），
  // 否则光标落在相邻段的交界处（既不严格大于 from 也不严格小于 to）会绕开原子跳过逻辑。
  let curFrom = -1;
  let curTo = -1;
  for (const r of sorted) {
    if (r.to <= r.from) continue;
    if (curFrom < 0) {
      curFrom = r.from;
      curTo = r.to;
    } else if (r.from <= curTo) {
      curTo = Math.max(curTo, r.to);
    } else {
      builder.add(curFrom, curTo, ATOMIC_SENTINEL);
      curFrom = r.from;
      curTo = r.to;
    }
  }
  if (curFrom >= 0 && curTo > curFrom) builder.add(curFrom, curTo, ATOMIC_SENTINEL);
  return builder.finish();
}

function buildDecorations(
  view: EditorView,
  callbacks: LivePreviewConfig,
  replacedRanges: Array<{ from: number; to: number }> = [],
  blocks: BlockDescriptor[] = [],
): PreviewDecorations {
  const ctx = createContext(view, callbacks, replacedRanges);
  const { state, doc } = ctx;
  const ranges = view.visibleRanges;
  if (!ranges.length) return { decorations: Decoration.none, atomic: RangeSet.empty };
  const viewportFrom = ranges[0].from;
  const viewportTo = ranges[ranges.length - 1].to;

  /* ---------- 0. frontmatter 优先处理 ---------- */
  let frontmatter: ReturnType<typeof extractFrontmatter> = null;
  // 仅在视口接近文档顶部且首行确为 --- 时解析（只切片文首小段，避免百万字文档每次重建都复制全文）
  if (viewportFrom < 200 && doc.length > 0 && doc.line(1).text.trim() === '---') {
    frontmatter = extractFrontmatter(doc.sliceString(0, Math.min(doc.length, 32768)));
  }
  if (frontmatter) {
    const fmStart = frontmatter.from;
    const fmEnd = Math.min(frontmatter.to, doc.length);
    const active = ctx.touches(fmStart, fmEnd);
    ctx.excluded.push({ from: fmStart, to: fmEnd });
    if (active) {
      const startLine = doc.lineAt(fmStart).number;
      const endLine = doc.lineAt(Math.max(fmStart, fmEnd - 1)).number;
      for (let n = startLine; n <= endLine; n++) ctx.addLine(doc.line(n).from, 'ink-frontmatter-line');
    }
    // 非活动态由 StateField 的块级 FrontmatterWidget 负责替换
  }

  /* ---------- 0.5 [TOC] / 自定义块行排除行内语法装饰，避免与块级 Widget 冲突 ---------- */
  const skippedLineRanges: Array<{ from: number; to: number }> = [];
  // 自定义块：无论处于 Widget 态还是光标进入后的源码态，都跳过行内装饰（链接/公式/高亮等），
  // 避免 Lezer 把自定义语法内部解析为普通 Markdown 与块级 Widget 重叠
  for (const block of blocks) {
    if (block.kind !== 'custom') continue;
    const firstLine = doc.lineAt(block.from).number;
    const endPos = block.to > block.from ? block.to - 1 : block.from;
    const lastLine = doc.lineAt(Math.min(Math.max(block.from, endPos), doc.length)).number;
    for (let n = firstLine; n <= lastLine; n++) {
      const ln = doc.line(n);
      skippedLineRanges.push({ from: ln.from, to: ln.to });
      ctx.excluded.push({ from: ln.from, to: ln.to });
    }
  }
  const firstVisibleLine = Math.max(1, doc.lineAt(viewportFrom).number);
  const lastVisibleLine = Math.min(doc.lines, doc.lineAt(viewportTo).number);
  const directiveLocale = ctx.callbacks.locale?.() || 'zh-CN';
  const tree = syntaxTree(state);
  const isInsideFencedCode = (pos: number): boolean => {
    let node: SyntaxNode | null = tree.resolveInner(pos, 1);
    while (node) {
      if (node.name === 'FencedCode' || node.name === 'CodeBlock') return true;
      node = node.parent;
    }
    return false;
  };
  for (let n = firstVisibleLine; n <= lastVisibleLine; n++) {
    const line = doc.line(n);
    if (TOC_LINE_RE.test(line.text)) {
      skippedLineRanges.push({ from: line.from, to: line.to });
      ctx.excluded.push({ from: line.from, to: line.to });
      continue;
    }
    // 独立成行的标准 Markdown 图片 ![描述](地址)：按单张图片块渲染（悬停编辑/源码按钮 + 编辑弹窗），活动时显示源码
    if (IMAGE_LINE_RE.test(line.text) && !isInsideFencedCode(line.from)) {
      const parsed = parseMarkdownImageLine(line.text);
      if (parsed) {
        const resolved = resolveImageBlock(parsed, undefined, ctx.callbacks.resolveLink);
        const active = ctx.touches(line.from, line.to);
        skippedLineRanges.push({ from: line.from, to: line.to });
        ctx.excluded.push({ from: line.from, to: line.to });
        if (active) {
          ctx.addLine(line.from, 'ink-image-line is-active');
        } else {
          ctx.addLine(line.from, 'ink-image-line');
          const widget = new ImageBlockWidget(
            resolved.name,
            resolved.url,
            resolved.target,
            line.from,
            line.length,
            directiveLocale,
            ctx.callbacks,
          );
          ctx.addReplace(line.from, line.to, Decoration.replace({ widget }));
        }
        continue;
      }
    }
    // 推荐视频块语法 @video[标题](地址)：整行指令作为视频块，活动时显示源码
    if (VIDEO_DIRECTIVE_LINE_RE.test(line.text)) {
      const parsed = parseVideoDirectiveLine(line.text);
      if (parsed) {
        const resolved = resolveVideoBlock(parsed, ctx.callbacks.resolveFile);
        const active = ctx.touches(line.from, line.to);
        skippedLineRanges.push({ from: line.from, to: line.to });
        if (active) {
          ctx.addLine(line.from, 'ink-video-line is-active');
        } else {
          ctx.addLine(line.from, 'ink-video-line');
          const widget = new VideoBlockWidget(
            resolved.name,
            resolved.url,
            resolved.target,
            line.from,
            line.length,
            directiveLocale,
            ctx.callbacks,
          );
          ctx.addReplace(line.from, line.to, Decoration.replace({ widget }));
        }
      }
    }
  }

  /* ---------- 1. 遍历语法树 ---------- */
  const startPos = Math.max(0, doc.lineAt(viewportFrom).from - 1);
  const endPos = Math.min(doc.length, doc.lineAt(viewportTo).to + 1);

  let cursor = tree.cursor();
  // 将 cursor 定位到视口起点（利用迭代器）
  tree.iterate({
    from: startPos,
    to: endPos,
    enter(nodeRef) {
      const name = nodeRef.name;
      const from = nodeRef.from;
      const to = nodeRef.to;
      const node = nodeRef.node;
      if (skippedLineRanges.some((r) => from >= r.from && to <= r.to)) return false;
      const raw = textOf(ctx, from, to);

      // 位于已被块级 Widget 替换范围内的节点直接跳过
      if (ctx.isEnclosed(from, to)) return false;

      // 根/容器节点：继续下钻（Task 需要进入以处理 TaskMarker）
      if (
        name === 'Document' ||
        name === 'Paragraph' ||
        name === 'BulletList' ||
        name === 'OrderedList' ||
        name === 'ListItem' ||
        name === 'Task'
      ) {
        return true;
      }

      /* ---- 标题 ---- */
      if (HEADING_CLASS[name]) {
        const line = doc.lineAt(from);
        // 默认行为：仅当 # 后已有空格/tab 时才应用标题样式与折叠按钮。
        // 刚敲下 #（或 ##）时保持普通行，避免输入过程中字号/行高突然跳变。
        if (!/^ {0,3}#{1,6}[ \t]/.test(line.text)) return true;
        ctx.addLine(line.from, HEADING_CLASS[name]);
        // 标题左侧「折叠章节 / 展开章节」按钮
        ctx.decorations.push(
          Decoration.widget({
            widget: new HeadingFoldButtonWidget(line.number, isHeadingFolded(state, line.number)),
            side: -1,
          }).range(line.from, line.from),
        );
        // 默认行为：非活动行的行首 # 标记隐藏并作为原子区间跳过，
        // 只有光标进入标题行时才显示弱化的小号 # 源码标记，保持标题排版干净。
        const headingMark = line.text.match(/^ {0,3}#{1,6}/);
        if (headingMark) {
          const markFrom = line.from;
          const markTo = line.from + headingMark[0].length;
          if (ctx.activeLines.has(line.number)) {
            ctx.addMark(markFrom, markTo, 'cm-ink-heading-mark');
          } else {
            ctx.addReplace(markFrom, markTo, Decoration.replace({}));
          }
        }
        return true;
      }

      /* ---- 引用块 / Callout / 文件块 ---- */
      if (name === 'Blockquote') {
        const firstLine = doc.lineAt(from).number;
        const lastPos = Math.max(from, to - (doc.sliceString(to - 1, to) === '\n' ? 1 : 0));
        const lastLine = doc.lineAt(lastPos).number;
        const firstLineObj = doc.line(firstLine);
        const firstText = firstLineObj.text;

        // 文件块：> [!FILE] [文件名](下载地址) / 文件名 | 地址 / 文件名
        const fileRe = /^(\s{0,3}>\s*)\[![Ff][Ii][Ll][Ee]\][ \t]*(.*)$/;
        if (fileRe.test(firstText)) {
          for (let n = firstLine; n <= lastLine; n++) {
            const ln = doc.line(n);
            const m = ln.text.match(fileRe);
            if (m) {
              const parsed = parseFileBlockContent(m[2].trim());
              const resolved = resolveFileBlock(parsed, ctx.callbacks.resolveFile);
              const active = ctx.touches(ln.from, ln.to);
              if (!active) {
                ctx.addLine(ln.from, 'ink-file-line');
                const widget = new FileCardWidget(
                  resolved.name,
                  resolved.url,
                  resolved.target,
                  resolved.size,
                  ln.from,
                  ln.length,
                  ctx.callbacks.locale?.() || 'zh-CN',
                  ctx.callbacks,
                );
                ctx.addReplace(ln.from, ln.to, Decoration.replace({ widget }));
              } else {
                ctx.addLine(ln.from, 'ink-file-line is-active');
              }
            } else {
              // 同一引用块内的其它行仍按普通引用渲染
              const d = Math.min(quoteDepth(ln.text), 4);
              ctx.addLine(ln.from, `ink-blockquote-line${d >= 2 ? ` ink-quote-${d}` : ''}`);
              const prefixMatch = ln.text.match(/^\s{0,3}(?:>\s?)+/);
              if (prefixMatch && prefixMatch[0].length > 0) {
                ctx.addReplace(ln.from, ln.from + prefixMatch[0].length, Decoration.replace({}));
              }
            }
          }
          return true;
        }

        // 判断首行是否为 callout
        const calloutMatch = firstText.match(/^(\s{0,3}>\s*)\[!([A-Za-z0-9_-]+)\]([+-]?)[ \t]*(.*)$/);
        // 已移除视频块旧语法 `> [!VIDEO] ...` 兼容：按普通引用块显示，不再渲染为 Callout / 视频块
        if (calloutMatch && calloutMatch[2].toLowerCase() !== 'video') {
          const rawType = calloutMatch[2].toLowerCase();
          const type = normalizeCalloutType(rawType);
          const foldMark = calloutMatch[3] || '';
          const folded = foldMark === '-';
          const title = calloutMatch[4].trim();
          const depth = quoteDepth(firstText);
          for (let n = firstLine; n <= lastLine; n++) {
            const ln = doc.line(n);
            let cls = `ink-callout-line ink-callout-${type}`;
            if (rawType !== type) cls += ` ink-callout-${rawType}`;
            if (depth >= 2) cls += ` ink-quote-${Math.min(depth, 4)}`;
            // 默认行为：`[!TYPE]-` 折叠时隐藏正文行
            if (n > firstLine && folded) cls += ' ink-callout-folded';
            ctx.addLine(ln.from, cls);
          }
          ctx.addLine(firstLineObj.from, 'ink-callout-first');
          if (folded) {
            // 折叠后头部即最后一行，保留底部圆角
            ctx.addLine(firstLineObj.from, 'ink-callout-last ink-callout-is-folded');
          } else {
            ctx.addLine(doc.line(lastLine).from, 'ink-callout-last');
          }
          // 默认行为：仅当光标位于 Callout 头部行（含 [!TYPE]）时显示源码，
          // 光标在正文行时仍保留头部类型菜单与源码按钮。
          const headerLine = firstLineObj;
          const active = ctx.touches(headerLine.from, headerLine.to);
          if (!active) {
            const line = headerLine;
            const contentStart = line.from + calloutMatch[1].length;
            const typeFrom = contentStart;
            const typeTo = typeFrom + calloutMatch[2].length + 3; // [!TYPE]
            const titleFrom = line.from + calloutMatch[0].length - calloutMatch[4].length;
            const titleTo = titleFrom + calloutMatch[4].length;
            const widget = new CalloutHeaderWidget(
              type,
              title,
              line.from,
              typeFrom,
              typeTo,
              titleFrom,
              titleTo,
              ctx.callbacks.locale?.() || 'zh-CN',
              foldMark,
              folded,
              doc.line(lastLine).to,
              lastLine === firstLine,
            );
            // 整行替换为标题头（含引号前缀），隐藏源码
            if (contentStart < line.to) {
              ctx.addReplace(line.from, line.to, Decoration.replace({ widget }));
            }
          } else if (!ctx.activeLines.has(firstLine)) {
            const line = doc.line(firstLine);
            ctx.addReplace(line.from, line.from + calloutMatch[1].length, Decoration.replace({}));
          }
        } else {
          const depth = quoteDepth(firstText);
          for (let n = firstLine; n <= lastLine; n++) {
            const ln = doc.line(n);
            const d = Math.min(quoteDepth(ln.text) || depth, 4);
            ctx.addLine(ln.from, `ink-blockquote-line${d >= 2 ? ` ink-quote-${d}` : ''}`);
          }
          ctx.addLine(firstLineObj.from, 'ink-blockquote-first');
          ctx.addLine(doc.line(lastLine).from, 'ink-blockquote-last');
          // 默认行为：引用行始终以渲染态展示，隐藏行首全部 `>` 标记（含嵌套）
          for (let n = firstLine; n <= lastLine; n++) {
            const ln = doc.line(n);
            const prefixMatch = ln.text.match(/^\s{0,3}(?:>\s?)+/);
            if (prefixMatch && prefixMatch[0].length > 0) {
              ctx.addReplace(ln.from, ln.from + prefixMatch[0].length, Decoration.replace({}));
            }
          }
        }
        return true;
      }
      if (name === 'QuoteMark') {
        // 默认行为：引用行始终以渲染态展示（`>` 标记隐藏），
        // 仅当光标位于 Callout / 文件块头部源码行时保留 `> ` 便于编辑。
        const line = doc.lineAt(from);
        if (ctx.isReplaced(line.from, line.to)) return false;
        const headerSource =
          ctx.activeLines.has(line.number) && /^\s{0,3}>\s*\[![A-Za-z0-9_-]+\]/.test(line.text);
        if (!headerSource) {
          const m = textOf(ctx, from, Math.min(to + 1, line.to)).match(/^>\s?/);
          if (m) ctx.addReplace(from, from + m[0].length, Decoration.replace({}));
        }
        return false;
      }

      /* ---- 围栏代码块 ---- */
      if (name === 'FencedCode') {
        if (ctx.isEnclosed(from, to)) return false;
        const firstLine = doc.lineAt(from);
        const lastPos = Math.max(from, to - (doc.sliceString(to - 1, to) === '\n' ? 1 : 0));
        const lastLine = doc.lineAt(lastPos);
        const lines: string[] = [];
        for (let n = firstLine.number; n <= lastLine.number; n++) lines.push(doc.line(n).text);
        const total = lastLine.number - firstLine.number + 1;
        const infoMatch = (lines[0] || '').match(/^\s{0,3}(?:`{3,}|~{3,})\s*([^\s`]*)/);
        const lang = (infoMatch?.[1] || '').toLowerCase();
        ctx.excluded.push({ from, to: Math.min(to + 1, doc.length) });

        const closed = total >= 2 && /^\s{0,3}(?:`{3,}|~{3,})\s*$/.test(lines[total - 1]);
        // 钉住源码展开的图表块：源码行样式与公式块源码区一致（等宽 + 代码底色，不折叠围栏、不加代码头），预览卡由块 StateField 挂载
        if (closed) {
          const bodyText = lines.slice(1, -1).join('\n');
          if (detectDiagramLang(lang, bodyText) && isDiagramSourcePinned(ctx.state, from)) {
            for (let n = firstLine.number; n <= lastLine.number; n++) {
              ctx.addLine(doc.line(n).from, 'ink-math-source');
            }
            return false;
          }
          // `math` 代码围栏公式：
          // 非激活态由 StateField 整块替换为仅带「源码」按钮的公式卡；展开态保留干净源码行 + 下方实时预览卡
          if (lang === 'math' && bodyText.trim()) {
            if (ctx.isEnclosed(from, to)) return false;
            for (let n = firstLine.number; n <= lastLine.number; n++) {
              ctx.addLine(doc.line(n).from, 'ink-math-source');
            }
            ctx.excluded.push({ from, to: Math.min(doc.length, to + 1) });
            return false;
          }
        }
        // 已闭合代码块：统一由 StateField 的 CodeBlockWidget 渲染（非活动为卡片，活动态为内嵌限高编辑区）
        if (closed) return false;

        // 活动编辑态（或尚未闭合的围栏）：按行渲染，围栏替换为头部条 / 折叠隐藏
        const codeLines = closed ? lines.slice(1, -1) : lines.slice(1);
        const code = codeLines.join('\n');
        const codeFrom = firstLine.to + 1;
        const infoPrefix = (lines[0] || '').match(/^\s{0,3}(?:`{3,}|~{3,})\s*/)?.[0].length ?? 0;
        const infoFrom = firstLine.from + infoPrefix;
        const infoTo = infoFrom + lang.length;

        for (let i = 0; i < total; i++) {
          const n = firstLine.number + i;
          const ln = doc.line(n);
          let cls = 'ink-code-line';
          if (i === 0) cls += ' ink-code-first';
          if (closed && i === total - 1) {
            cls += ' ink-code-last';
            if (ctx.touches(ln.from, ln.to)) cls += ' ink-code-fence-editing';
          } else if (!closed && i === total - 1) {
            cls += ' ink-code-last ink-code-unclosed';
          }
          ctx.addLine(ln.from, cls);
        }
        // 首行围栏：光标位于围栏行时显示源码，否则渲染头部语言条 + 复制按钮
        if (!ctx.touches(firstLine.from, firstLine.to)) {
          ctx.addReplace(
            firstLine.from,
            firstLine.to,
            Decoration.replace({
              widget: new CodeLangWidget(lang, code, codeFrom, infoFrom, infoTo, ctx.callbacks.locale?.() || 'zh-CN'),
            }),
          );
        }
        // 闭合围栏行：光标不在其上时折叠隐藏（保持与卡片一致的底部留白）
        if (closed && !ctx.touches(lastLine.from, lastLine.to)) {
          ctx.addReplace(lastLine.from, lastLine.to, Decoration.replace({}));
        }
        return false;
      }

      /* ---- 表格（由 StateField 的块级 TableWidget 负责，避免插件层跨行替换限制） ---- */
      if (name === 'Table') {
        return false;
      }

      /* ---- 水平分割线 ---- */
      if (name === 'HorizontalRule') {
        const line = doc.lineAt(from);
        // 分割线行无论是否处于源码编辑态都保留上下间距，避免光标进入时行高跳动
        ctx.addLine(line.from, 'ink-hr-line');
        if (!ctx.activeLines.has(line.number)) {
          ctx.addReplace(line.from, line.to, Decoration.replace({ widget: new HrWidget(line.from) }));
        }
        return false;
      }

      /* ---- HTML 块：跳过内部装饰（但高亮由 CM 处理） ---- */
      if (name === 'HTMLBlock' || name === 'CommentBlock') {
        ctx.excluded.push({ from, to });
        return false;
      }

      /* ---- 任务列表标记 ---- */
      if (name === 'TaskMarker') {
        const line = doc.lineAt(from);
        const checked = /\[[xX]\]/.test(raw);
        ctx.addLine(line.from, checked ? 'ink-task-line ink-task-done' : 'ink-task-line');
        const widget = new TaskCheckboxWidget(checked, from, to, state.readOnly);
        ctx.addReplace(from, to, Decoration.replace({ widget }));
        return false;
      }

      /* ---- 列表标记 ---- */
      if (name === 'ListMark') {
        const line = doc.lineAt(from);
        const lineText = line.text;
        const isTask = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(lineText);
        if (isTask) {
          // 任务列表：先加行样式再隐藏 - 标记（addLine 会跳过已被行内替换触及的行）
          const checked = /\[[xX]\]/.test(lineText);
          ctx.addLine(line.from, checked ? 'ink-task-line ink-task-done' : 'ink-task-line');
          if (!ctx.activeLines.has(line.number)) ctx.addReplace(from, to, Decoration.replace({}));
          return false;
        }
        if (/^[-*+]$/.test(raw)) {
          // 无序列表：替换为圆点（点击圆点定位到列表项文字起始处）
          ctx.addLine(line.from, 'ink-list-line');
          const prefix = /^\s*[-*+]\s+/.exec(lineText)?.[0].length ?? to - line.from;
          ctx.addReplace(from, to, Decoration.replace({ widget: new BulletWidget(line.from + prefix) }));
        } else {
          // 有序列表保留数字，加上样式
          ctx.addLine(line.from, 'ink-list-line');
          ctx.addMark(from, to, 'cm-ink-list-number');
        }
        return false;
      }

      /* ---- 图片 ---- */
      if (name === 'Image') {
        if (raw.startsWith('![[')) return false; // wiki 嵌入由正则处理
        if (ctx.isReplaced(from, to) || ctx.touches(from, to)) {
          ctx.excluded.push({ from, to });
          return false;
        }
        const m = raw.match(/^!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+["']([^"']*)["'])?\s*\)$/);
        if (m) {
          const widget = new ImageWidget(m[2], m[1] || '', m[3] || '', ctx.callbacks);
          ctx.excluded.push({ from, to });
          ctx.addReplace(from, to, Decoration.replace({ widget }));
        }
        return false;
      }

      /* ---- 链接 ---- */
      if (name === 'Link') {
        // `@emoji[...]` / `@emoji[...](url)` 由行级表情指令处理，避免 Lezer 把 `[...]` 当作普通链接
        if (from >= 6 && doc.sliceString(from - 6, from) === '@emoji') return false;
        // `[[双链]]`、`[^脚注]`、`[!TYPE]` / `[!FILE]` 标记不是普通链接，保留原样
        if (raw.startsWith('[[') || raw.startsWith('[^') || raw.startsWith('[!')) return false;
        if (ctx.isReplaced(from, to)) return false;
        const links = childrenByName(node, 'LinkMark');
        const urls = childrenByName(node, 'URL');
        if (links.length >= 2) {
          const textFrom = links[0].to;
          const textTo = links[1].from;
          if (textTo > textFrom) ctx.addMark(textFrom, textTo, 'cm-ink-link-text');
        }
        const urlNode = urls[0];
        const urlText = urlNode ? ctx.doc.sliceString(urlNode.from, urlNode.to).trim() : '';
        // Fg 一致：仅当光标/选区位于 URL 内部，或刚输入 http(s):// 时展开链接源码。
        // 原先只要光标触及链接任意位置（含链接文字或右边界）就展开整段 URL，导致点击标题里的链接、
        // 或按 End / 方向键经过链接时整段 URL 在标题大字号下展开，正文与光标瞬间水平跳动数百像素。
        const selectionInUrl =
          !!urlNode && state.selection.ranges.some((r) => r.from >= urlNode.from && r.to <= urlNode.to);
        const showSource = selectionInUrl || /^https?:\/\/$/i.test(urlText);
        if (!showSource) {
          for (const lm of links) ctx.addReplace(lm.from, lm.to, Decoration.replace({}));
          for (const u of urls) ctx.addReplace(u.from, u.to, Decoration.replace({}));
          if (urlText && !urlText.startsWith('#')) {
            ctx.decorations.push(
              Decoration.widget({ widget: new LinkOpenWidget(urlText, ctx.callbacks), side: 1 }).range(to, to),
            );
          }
        }
        ctx.excluded.push({ from, to });
        return false;
      }

      if (name === 'Autolink') {
        ctx.addMark(from, to, 'cm-ink-link-text');
        return false;
      }

      /* ---- 行内格式 ---- */
      if (name === 'StrongEmphasis' || name === 'Emphasis' || name === 'Strikethrough' || name === 'InlineCode') {
        if (ctx.isReplaced(from, to)) return false;
        // 行内代码整块排除；粗体/斜体/删除线只隐藏自身标记并继续下钻，内部公式/高亮/双链等仍需渲染
        if (name === 'InlineCode') {
          ctx.excluded.push({ from, to });
        }
        let markers: SyntaxNode[] = [];
        if (name === 'StrongEmphasis' || name === 'Emphasis') markers = childrenByName(node, 'EmphasisMark');
        else if (name === 'Strikethrough') markers = childrenByName(node, 'StrikethroughMark');
        else if (name === 'InlineCode') markers = childrenByName(node, 'CodeMark');
        let innerFrom = from;
        let innerTo = to;
        if (markers.length >= 2) {
          innerFrom = markers[0].to;
          innerTo = markers[markers.length - 1].from;
        } else if (markers.length === 1) {
          innerFrom = markers[0].to;
        }
        const cls =
          name === 'StrongEmphasis'
            ? 'cm-ink-strong'
            : name === 'Emphasis'
              ? 'cm-ink-em'
              : name === 'Strikethrough'
                ? 'cm-ink-strike'
                : 'cm-ink-inline-code';
        if (innerTo > innerFrom) ctx.addMark(innerFrom, innerTo, cls);
        if (!ctx.touches(from, to)) {
          for (const mk of markers) ctx.addReplace(mk.from, mk.to, Decoration.replace({}));
        }
        return name !== 'InlineCode';
      }

      /* ---- 脚注定义 ---- */
      if (name === 'LinkReference') {
        if (raw.startsWith('[^')) {
          const line = doc.lineAt(from);
          ctx.addLine(line.from, 'ink-footnote-def-line');
          ctx.excluded.push({ from: line.from, to: line.to });
          return false;
        }
        return false;
      }

      /* ---- 代码相关节点：不继续深入（避免在代码块内做行内匹配） ---- */
      if (
        name === 'CodeText' ||
        name === 'CodeMark' ||
        name === 'CodeInfo' ||
        name === 'HeaderMark' ||
        name === 'EmphasisMark' ||
        name === 'StrikethroughMark' ||
        name === 'InlineCode' ||
        name === 'HTMLTag' ||
        name === 'URL'
      ) {
        return false;
      }

      // 其他未知节点：如果属于行内样式则不再下钻
      if (INLINE_STYLE_NODES.has(name)) return false;
      return false;
    },
  });
  void cursor;

  /* ---------- 1.5 展开态块级公式（$$ 或 \[）：行样式 + 定界符弱化占位 + 排除内部行内匹配 ---------- */
  for (const block of blocks) {
    if (block.kind !== 'math') continue;
    if (replacedRanges.some((r) => r.from === block.from && r.to === block.to)) continue;
    const firstLn = doc.lineAt(block.from).number;
    const lastLn = doc.lineAt(Math.min(block.to, doc.length)).number;
    for (let n = firstLn; n <= lastLn; n++) {
      ctx.addLine(doc.line(n).from, 'ink-math-source');
    }
    ctx.excluded.push({ from: block.from, to: Math.min(doc.length, block.to + 1) });
    if (block.openMarkFrom != null && block.openMarkTo != null && block.openMarkTo > block.openMarkFrom) {
      ctx.decorations.push(
        Decoration.replace({ widget: new MathDelimWidget() }).range(block.openMarkFrom, block.openMarkTo),
      );
    }
    if (block.closeMarkFrom != null && block.closeMarkTo != null && block.closeMarkTo > block.closeMarkFrom) {
      ctx.decorations.push(
        Decoration.replace({ widget: new MathDelimWidget() }).range(block.closeMarkFrom, block.closeMarkTo),
      );
    }
  }

  /* ---------- 2. 行级正则特性（双链 / 嵌入 / 公式 / 高亮 / 脚注引用） ---------- */
  const firstLineNo = doc.lineAt(startPos).number;
  const lastLineNo = doc.lineAt(endPos).number;
  // 由于 frontmatter/代码块/表格等已加入 excluded，逐行扫描时自动跳过
  for (let n = firstLineNo; n <= lastLineNo; n++) {
    const line = doc.line(n);
    if (!line.text.trim()) continue;
    // 脚注定义行 [^id]: 内容：Lezer 可能把它解析为 Link / LinkReference 等不同节点，
    // 这里按行统一识别为定义行（只加行样式、不再把行首 [^id] 当作引用上标渲染）
    if (/^\s*\[\^[^\]\s]+\]:/.test(line.text)) {
      ctx.addLine(line.from, 'ink-footnote-def-line');
      continue;
    }
    // 如果整行被 block widget 覆盖或属于 excluded 区域且不是行内格式，则跳过
    const lineFrom = line.from;
    const lineTo = line.to;

    // 行内公式
    const mathLocale = callbacks.locale?.() || 'zh-CN';
    const inlineMathSpans = scanInlineMath(
      line.text,
      lineFrom,
      (f, t) => ctx.isExcluded(f, t) || ctx.isReplaced(f, t),
    );
    for (const span of inlineMathSpans) {
      if (ctx.isReplaced(span.from, span.to) || ctx.isExcluded(span.from, span.to)) continue;
      if (selectionStrictlyInsideCursor(ctx.sel, span.from, span.to)) {
        // 光标严格进入行内公式内部：显示源码（等宽底色 + 定界符弱化）并在其后插入虚线实时预览 chip
        ctx.addMark(span.from, span.to, 'ink-math-source');
        ctx.addMark(span.from, span.from + span.openLen, 'ink-math-delim-mark');
        ctx.addMark(span.to - span.closeLen, span.to, 'ink-math-delim-mark');
        ctx.decorations.push(
          Decoration.widget({
            widget: new MathWidget(span.tex, false, -1, { preview: true, locale: mathLocale }),
            side: 1,
          }).range(span.to),
        );
        ctx.replaced.push({ from: span.from, to: span.to });
        ctx.excluded.push({ from: span.from, to: span.to });
      } else {
        const widget = new MathWidget(span.tex, false, span.from, {
          to: span.to,
          range: { from: span.from, to: span.to, delim: span.delim },
          locale: mathLocale,
          readOnly: state.readOnly,
        });
        ctx.addReplace(span.from, span.to, Decoration.replace({ widget }));
      }
    }

    // 表情指令：@emoji[code] / @emoji[名称](图片地址)
    {
      let emojiIndex = line.text.indexOf('@emoji[');
      while (emojiIndex >= 0) {
        const parsed = parseEmojiDirectiveAt(line.text, emojiIndex);
        if (parsed) {
          const mFrom = lineFrom + emojiIndex;
          const mTo = lineFrom + parsed.end;
          if (
            mTo <= lineTo &&
            !ctx.isReplaced(mFrom, mTo) &&
            !ctx.isExcluded(mFrom, mTo) &&
            !ctx.touches(mFrom, mTo)
          ) {
            const widget =
              parsed.kind === 'glyph'
                ? new EmojiGlyphWidget(parsed.glyph || '', parsed.name, parsed.code || '')
                : new EmojiImageWidget(parsed.url || '', parsed.name, ctx.callbacks);
            ctx.addReplace(mFrom, mTo, Decoration.replace({ widget }));
          }
          emojiIndex = line.text.indexOf('@emoji[', parsed.end);
          continue;
        }
        emojiIndex = line.text.indexOf('@emoji[', emojiIndex + 1);
      }
    }

    // 组合正则：嵌入 / 双链 / 高亮 / 脚注引用 / 下划线 / 上下标
    const combined =
      /(!?\[\[[^\]\n]+?\]\])|(==[^=\n]+?==)|(\[\^[^\]\s]+\])|(<u>[^<\n]+?<\/u>)|(\^[^\^\n]+?\^)|(~[^~\n]+?~)/g;
    let match: RegExpExecArray | null;
    while ((match = combined.exec(line.text))) {
      const mFrom = lineFrom + match.index;
      const mTo = mFrom + match[0].length;
      if (mTo > lineTo) continue;
      if (ctx.isReplaced(mFrom, mTo)) continue;
      // 跳过被代码/链接等排除的区域，但脚注引用与高亮允许在普通文本中
      const token = match[0];
      const inExcluded = ctx.isExcluded(mFrom, mTo);
      if (inExcluded) continue;

      // 嵌入 / 双链
      if (token.startsWith('[[') || token.startsWith('![[')) {
        if (ctx.touches(mFrom, mTo)) continue; // 光标在范围内显示源码
        const isEmbed = token.startsWith('![[');
        const inner = token.slice(isEmbed ? 3 : 2, -2);
        const pipe = inner.indexOf('|');
        const target = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
        const alias = (pipe >= 0 ? inner.slice(pipe + 1) : inner).trim();
        if (!target) continue;
        if (isEmbed) {
          const widget = new EmbedWidget(target, alias, mFrom, ctx.callbacks);
          ctx.addReplace(mFrom, mTo, Decoration.replace({ widget }));
        } else {
          const widget = new WikiLinkWidget(target, alias, mFrom, ctx.callbacks);
          ctx.addReplace(mFrom, mTo, Decoration.replace({ widget }));
        }
        continue;
      }

      // 高亮 ==text==（支持前置颜色圆点，如 ==🔴text==）
      if (token.startsWith('==')) {
        const parsed = parseHighlightContent(token.slice(2, -2));
        const emojiLen = token.length - 4 - parsed.text.length;
        const innerFrom = mFrom + 2 + emojiLen;
        const innerTo = mTo - 2;
        if (innerTo <= innerFrom) continue;
        const touched = ctx.touches(mFrom, mTo);
        ctx.addMark(innerFrom, innerTo, parsed.color ? `cm-ink-highlight cm-ink-highlight-${parsed.color}` : 'cm-ink-highlight');
        if (!touched) {
          ctx.addReplace(mFrom, innerFrom, Decoration.replace({}));
          ctx.addReplace(innerTo, mTo, Decoration.replace({}));
        }
        continue;
      }

      // 下划线 <u>text</u>
      if (token.startsWith('<u>')) {
        const innerFrom = mFrom + 3;
        const innerTo = mTo - 4;
        if (innerTo <= innerFrom) continue;
        ctx.addMark(innerFrom, innerTo, 'cm-ink-underline');
        if (!ctx.touches(mFrom, mTo)) {
          ctx.addReplace(mFrom, innerFrom, Decoration.replace({}));
          ctx.addReplace(innerTo, mTo, Decoration.replace({}));
        }
        continue;
      }

      // 上标 ^text^ / 下标 ~text~
      if (token.startsWith('^') || token.startsWith('~')) {
        const innerFrom = mFrom + 1;
        const innerTo = mTo - 1;
        if (innerTo <= innerFrom) continue;
        ctx.addMark(innerFrom, innerTo, token.startsWith('^') ? 'cm-ink-sup' : 'cm-ink-sub');
        if (!ctx.touches(mFrom, mTo)) {
          ctx.addReplace(mFrom, innerFrom, Decoration.replace({}));
          ctx.addReplace(innerTo, mTo, Decoration.replace({}));
        }
        continue;
      }

      // 脚注引用 [^id]
      if (token.startsWith('[^')) {
        const id = token.slice(2, -1);
        if (!id) continue;
        const widget = new FootnoteMarkerWidget(id);
        ctx.addReplace(mFrom, mTo, Decoration.replace({ widget }));
        continue;
      }

    }

  }

  /* ---------- 3. 提交行装饰 ---------- */
  for (const [lineFrom, classes] of ctx.lineClasses) {
    const cls = Array.from(classes).join(' ');
    ctx.decorations.push(Decoration.line({ class: cls }).range(lineFrom));
  }

  return {
    decorations: Decoration.set(ctx.decorations, true),
    atomic: buildAtomicRangeSet(ctx.atomicRanges),
  };
}

/* ------------------------------------------------------------------ */
/* 块级 Widget StateField                                              */
/* CodeMirror 6 规定：跨行替换 / block 装饰必须由 StateField 提供，         */
/* ViewPlugin 只能提供行内与行级装饰。因此这里独立扫描文档中的表格、        */
/* Mermaid 代码块、多行公式与 frontmatter，统一生成块级 Widget。           */
/* ------------------------------------------------------------------ */

/** 将落在隐藏原子区间内部的选区端点吸附到区间边界（与 CM skipAtomicRanges 规则一致） */
function skipHiddenAtoms(atomic: RangeSet<Decoration>, pos: number, bias: number): number {
  for (let iter = 0; iter < 10; iter++) {
    let next = pos;
    let side = 0;
    atomic.between(Math.max(0, pos - 1), pos + 1, (from, to) => {
      if (to > from && pos > from && pos < to) {
        const s = side || bias || (pos - from < to - pos ? -1 : 1);
        next = s < 0 ? from : to;
        side = s;
      }
    });
    if (next === pos) return pos;
    pos = next;
  }
  return pos;
}

/** 代码块内按方向键时的字符偏移（用于把 CodeMirror 光标同步进输入区） */
function moveCodeOffset(source: string, offset: number, key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'): number {
  const pos = Math.max(0, Math.min(offset, source.length));
  if (key === 'ArrowLeft') return Math.max(0, pos - 1);
  if (key === 'ArrowRight') return Math.min(source.length, pos + 1);
  const lineStart = pos <= 0 ? 0 : source.lastIndexOf('\n', pos - 1) + 1;
  const col = pos - lineStart;
  if (key === 'ArrowUp') {
    if (lineStart === 0) return pos;
    const prevStart = lineStart - 1 <= 0 ? 0 : source.lastIndexOf('\n', lineStart - 2) + 1;
    const prevLen = lineStart - 1 - prevStart;
    return prevStart + Math.min(col, prevLen);
  }
  const nextNl = source.indexOf('\n', pos);
  if (nextNl < 0) return pos;
  const nextStart = nextNl + 1;
  const nextEndNl = source.indexOf('\n', nextStart);
  const nextLen = (nextEndNl < 0 ? source.length : nextEndNl) - nextStart;
  return nextStart + Math.min(col, nextLen);
}

/**
 * 实时预览代码块方向键导航：
 * 代码块由整块 Widget 渲染（替换范围不参与 CodeMirror 垂直光标移动，默认上下键会整块跳过），
 * 因此在默认光标移动会跨入/跨过代码块时改为进入代码块输入区并把光标放到对应行列。
 */
function handleCodeBlockArrow(
  view: EditorView,
  blocks: readonly BlockDescriptor[],
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
): boolean {
  if (view.state.readOnly) return false;
  const selection = view.state.selection;
  if (selection.ranges.length !== 1) return false;
  const range = selection.main;
  if (!range.empty) return false;
  const codeBlocks = blocks.filter((b) => b.kind === 'code' && b.codeFrom !== undefined);
  if (!codeBlocks.length) return false;
  const doc = view.state.doc;
  const head = range.head;
  const inside = codeBlocks.find((b) => head >= b.from && head <= b.to);
  if (inside) {
    // 光标已在代码块范围内但输入区未聚焦（如程序定位 / Esc 后）：聚焦输入区并移动光标
    const codeFrom = inside.codeFrom ?? inside.from;
    const offset = Math.max(0, Math.min(head - codeFrom, inside.source.length));
    focusCodeBlockInput(view, inside.from, moveCodeOffset(inside.source, offset, key));
    return true;
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const next = view.moveVertically(range, key === 'ArrowDown');
    if (next.head === head) return false;
    const curLine = doc.lineAt(head).number;
    const nextLine = doc.lineAt(next.head).number;
    let target: BlockDescriptor | null = null;
    for (const block of codeBlocks) {
      const startLine = doc.lineAt(block.from).number;
      if (key === 'ArrowDown') {
        if (startLine > curLine && startLine <= nextLine) {
          if (!target || startLine < doc.lineAt(target.from).number) target = block;
        }
      } else {
        const endLine = doc.lineAt(Math.min(block.to, doc.length)).number;
        if (endLine < curLine && startLine > nextLine) {
          if (!target || startLine > doc.lineAt(target.from).number) target = block;
        }
      }
    }
    if (!target) return false;
    const codeFrom = target.codeFrom ?? target.from;
    const curCol = head - doc.lineAt(head).from;
    const lines = target.source.split('\n');
    let pos: number;
    if (key === 'ArrowDown') {
      pos = codeFrom + Math.min(curCol, (lines[0] ?? '').length);
    } else {
      const last = lines[lines.length - 1] ?? '';
      const lastStart = codeFrom + target.source.length - last.length;
      pos = lastStart + Math.min(curCol, last.length);
    }
    view.dispatch({ selection: { anchor: pos }, userEvent: 'select', scrollIntoView: true });
    focusCodeBlockInput(view, target.from, pos - codeFrom);
    return true;
  }
  const next = view.moveByChar(range, key === 'ArrowRight');
  if (next.head === head) return false;
  const block = codeBlocks.find((b) => next.head >= b.from && next.head <= b.to);
  if (!block) return false;
  const codeFrom = block.codeFrom ?? block.from;
  const pos = key === 'ArrowRight' ? codeFrom : codeFrom + block.source.length;
  view.dispatch({ selection: { anchor: pos }, userEvent: 'select', scrollIntoView: true });
  focusCodeBlockInput(view, block.from, pos - codeFrom);
  return true;
}

/** 实时预览扩展（块级 StateField + 行内/行级 ViewPlugin + 原子隐藏区间） */
export function livePreviewExtension(callbacks: LivePreviewConfig): Extension {
  const field = createBlockWidgetField(callbacks);
  // 记录最近一次构建的原子隐藏范围，供 transactionFilter 兜底校正光标位置
  let lastAtomic: RangeSet<Decoration> = RangeSet.empty;
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      atomic: RangeSet<Decoration>;
      view: EditorView;
      onCompositionEnd: () => void;
      refreshTimer: ReturnType<typeof setTimeout> | null = null;
      windowTimer: ReturnType<typeof setTimeout> | null = null;

      constructor(view: EditorView) {
        this.view = view;
        this.decorations = Decoration.none;
        this.atomic = RangeSet.empty;
        this.rebuild(view);
        this.onCompositionEnd = () => {
          this.rebuild(view);
          view.requestMeasure();
        };
        view.contentDOM.addEventListener('compositionend', this.onCompositionEnd);
        this.scheduleRefreshIfNeeded(view);
      }

      rebuild(view: EditorView) {
        if (!callbacks.enabled()) {
          this.decorations = Decoration.none;
          this.atomic = RangeSet.empty;
          lastAtomic = RangeSet.empty;
          return;
        }
        const fieldValue = view.state.field(field, false);
        const result = buildDecorations(
          view,
          callbacks,
          fieldValue?.activeRanges ?? [],
          fieldValue?.visibleBlocks ?? fieldValue?.blocks ?? [],
        );
        this.decorations = result.decorations;
        this.atomic = result.atomic;
        lastAtomic = result.atomic;
      }

      scheduleRefreshIfNeeded(view: EditorView) {
        const value = view.state.field(field, false);
        if (!value?.dirty) return;
        if (this.refreshTimer) clearTimeout(this.refreshTimer);
        // 大文档首次加载：首帧后立即按视口扫描；输入过程中：停止输入 120ms 后再重扫
        const delay = value.blocks.length === 0 ? 0 : 120;
        this.refreshTimer = setTimeout(() => {
          this.refreshTimer = null;
          if (!callbacks.enabled() || view.composing) {
            this.scheduleRefreshIfNeeded(view);
            return;
          }
          if (view.state.field(field, false)?.dirty) {
            const win = blockRenderWindow(view.viewport.from, view.viewport.to, view.state.doc.length);
            const payload: BlockRefreshRange = { from: win.from, to: win.to, rescan: true };
            view.dispatch({ effects: refreshBlockWidgets.of(payload) });
          }
        }, delay);
      }

      /** 大文档滚动到装饰窗口之外时，按新视口重建少量可见块 Widget（复用全文块描述符，不重扫全文） */
      scheduleWindowRefresh(view: EditorView) {
        if (view.state.doc.length <= BLOCK_WINDOW_THRESHOLD) return;
        const value = view.state.field(field, false);
        if (!value || value.dirty || !value.blocks.length) return;
        if (view.viewport.from >= value.renderFrom && view.viewport.to <= value.renderTo) return;
        if (this.windowTimer) return;
        this.windowTimer = setTimeout(() => {
          this.windowTimer = null;
          if (!callbacks.enabled() || view.composing) return;
          const current = view.state.field(field, false);
          if (!current || current.dirty || !current.blocks.length) return;
          if (view.viewport.from >= current.renderFrom && view.viewport.to <= current.renderTo) return;
          const win = blockRenderWindow(view.viewport.from, view.viewport.to, view.state.doc.length);
          const payload: BlockRefreshRange = { from: win.from, to: win.to, rescan: false };
          view.dispatch({ effects: refreshBlockWidgets.of(payload) });
        }, 40);
      }

      update(update: ViewUpdate) {
        if (!callbacks.enabled()) {
          if (this.decorations !== Decoration.none) this.decorations = Decoration.none;
          if (this.atomic !== RangeSet.empty) this.atomic = RangeSet.empty;
          lastAtomic = RangeSet.empty;
          return;
        }
        // IME 组合期间保持旧装饰，避免移动/重建 DOM 打断组合输入。
        // 但 CM6 会自动按事务映射 ViewPlugin 的装饰；当文档行结构变化时，
        // 行内替换装饰可能被映射成跨行替换（插件装饰不允许跨行替换换行符），
        // 抛 RangeError 并破坏 DOMObserver，导致输入法上屏时光标跳到文档末尾。
        // 因此这里主动映射并剔除越界的替换/点装饰，组合结束后再完整重建。
        if (update.view.composing) {
          const doc = update.state.doc;
          this.decorations = this.decorations.map(update.changes).update({
            filter(from, to, value) {
              const spec = value.spec as { replace?: unknown; widget?: unknown };
              if ((spec.replace || spec.widget) && to > doc.lineAt(from).to) return false;
              return true;
            },
          });
          return;
        }
        const fieldValue = update.state.field(field, false);
        if (update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged || update.transactions.length) {
          this.rebuild(update.view);
        }
        if (fieldValue?.dirty) this.scheduleRefreshIfNeeded(update.view);
        else if (update.viewportChanged) this.scheduleWindowRefresh(update.view);
      }

      destroy() {
        if (this.refreshTimer) clearTimeout(this.refreshTimer);
        this.refreshTimer = null;
        if (this.windowTimer) clearTimeout(this.windowTimer);
        this.windowTimer = null;
        this.view.contentDOM.removeEventListener('compositionend', this.onCompositionEnd);
      }
    },
    {
      decorations: (value) => value.decorations,
    },
  );
  const codeArrow = (key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight') => (view: EditorView) => {
    if (!callbacks.enabled() || callbacks.isSlashMenuOpen?.()) return false;
    const value = view.state.field(field, false);
    return handleCodeBlockArrow(view, value?.blocks ?? [], key);
  };
  return [
    field,
    plugin,
    keymap.of([
      { key: 'ArrowUp', run: codeArrow('ArrowUp') },
      { key: 'ArrowDown', run: codeArrow('ArrowDown') },
      { key: 'ArrowLeft', run: codeArrow('ArrowLeft') },
      { key: 'ArrowRight', run: codeArrow('ArrowRight') },
    ]),
    diagramSourceStateExtension(),
    mathSourceStateExtension(),
    EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomic ?? RangeSet.empty),
    // CM6 的 moveToLineBoundary（End/Home/Cmd+左右）和部分坐标换算不会自动跳过 atomicRanges，
    // 可能把光标送进隐藏的 `](url)` 或 `**` 内部；下一次输入/Backspace 就会误删隐藏语法导致光标乱跳。
    // 这里对显式选区事务做兜底：若光标落入隐藏原子区间内部，按移动方向吸附到最近的可见边界。
    EditorState.transactionFilter.of((tr) => {
      const sel = tr.selection;
      if (!sel || lastAtomic.size === 0 || !callbacks.enabled()) return tr;
      const atomic = tr.docChanged ? lastAtomic.map(tr.changes) : lastAtomic;
      let changed = false;
      const ranges = sel.ranges.map((r) => {
        const bias = r.empty ? r.assoc || 1 : r.head >= r.anchor ? 1 : -1;
        const head = skipHiddenAtoms(atomic, r.head, bias);
        if (head === r.head) return r;
        changed = true;
        return r.empty ? EditorSelection.cursor(head, head < r.head ? 1 : -1) : EditorSelection.range(r.anchor, head);
      });
      // 必须保留原事务的 changes/effects/annotations，否则只返回 selection 会吞掉用户输入
      return changed ? { ...tr, selection: EditorSelection.create(ranges, sel.mainIndex) } : tr;
    }),
  ];
}
