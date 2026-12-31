/**
 * 光标上下文状态：根据当前选区计算「所在内容块」与「行内格式」，
 * 供工具栏高亮激活态使用。
 *
 * 块级上下文优先识别块级结构（frontmatter / 代码块 / Mermaid / 公式块 / 表格），
 * 其次按当前行文本识别标题、列表、任务、引用 / Callout、正文。
 * 行内格式由 Lezer 语法树（粗体、斜体、删除线、行内代码、链接、双链）
 * 与行内扩展正则（高亮、下划线、上下标、行内公式、脚注）共同得出。
 */
import type { EditorState, Text } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { syntaxTree } from '@codemirror/language';
import { parseHighlightContent } from '../utils/highlight';

export type BlockKind =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'quote'
  | 'callout'
  | 'codeBlock'
  | 'mermaid'
  | 'mathBlock'
  | 'frontmatter'
  | 'table';

export type InlineFormatKind =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'highlight'
  | 'code'
  | 'link'
  | 'wikilink'
  | 'underline'
  | 'superscript'
  | 'subscript'
  | 'inlineMath'
  | 'footnote';

export interface EditorContextState {
  /** 光标所在内容块类型 */
  block: BlockKind;
  /** 标题级别（1-6），非标题为 0 */
  headingLevel: number;
  /** 光标/选区所在的行内格式集合 */
  formats: Set<InlineFormatKind>;
  /** 命中高亮时的颜色：'default' 或 red/orange/.../white，未命中为 null */
  highlightColor: string | null;
}

/** 光标上下文所用的块级范围提示（可由实时预览块描述符缓存直接提供，避免整篇扫描） */
export interface BlockContextHint {
  kind: string;
  from: number;
  to: number;
}

type BlockRangeKind = 'frontmatter' | 'code' | 'mermaid' | 'math' | 'table';

interface BlockRange {
  kind: BlockRangeKind;
  fromLine: number;
  toLine: number;
}

const blockRangeCache = new WeakMap<Text, BlockRange[]>();

/** 扫描文档中的块级结构（代码块 / Mermaid / 公式块 / 表格 / frontmatter） */
function scanBlockRanges(doc: Text): BlockRange[] {
  const lines: string[] = [];
  for (let n = 1; n <= doc.lines; n++) lines.push(doc.line(n).text);
  const ranges: BlockRange[] = [];
  let i = 0;

  // frontmatter（位于文档最顶部）
  if (lines[0]?.trim() === '---') {
    let j = 1;
    const limit = Math.min(lines.length, 200);
    while (j < limit && !/^(---|\.\.\.)\s*$/.test(lines[j])) j++;
    if (j < limit) {
      ranges.push({ kind: 'frontmatter', fromLine: 1, toLine: j + 1 });
      i = j + 1;
    }
  }

  for (; i < lines.length; i++) {
    const line = lines[i];
    // 围栏代码块（未闭合时延伸到文末，仍视为代码块）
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
      const closed = j < lines.length;
      ranges.push({
        kind: lang === 'mermaid' ? 'mermaid' : 'code',
        fromLine: i + 1,
        toLine: closed ? j + 1 : lines.length,
      });
      i = closed ? j : lines.length - 1;
      continue;
    }

    // GFM 表格：表头行 + 对齐分隔行 + 数据行
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      let j = i + 1;
      while (j + 1 < lines.length && lines[j + 1].trim() && lines[j + 1].includes('|')) j++;
      ranges.push({ kind: 'table', fromLine: i + 1, toLine: j + 1 });
      i = j;
      continue;
    }

    // 跨行块级公式 $$ ... $$
    const trimmed = line.trim();
    if (trimmed.startsWith('$$') && !(trimmed.length > 4 && trimmed.endsWith('$$'))) {
      let j = i + 1;
      for (; j < lines.length; j++) {
        if (lines[j].includes('$$')) break;
      }
      if (j < lines.length) {
        ranges.push({ kind: 'math', fromLine: i + 1, toLine: j + 1 });
        i = j;
        continue;
      }
    }
  }
  return ranges;
}

function blockRangesOf(doc: Text): BlockRange[] {
  let ranges = blockRangeCache.get(doc);
  if (!ranges) {
    ranges = scanBlockRanges(doc);
    blockRangeCache.set(doc, ranges);
  }
  return ranges;
}

function rangeKindToBlock(kind: BlockRangeKind): BlockKind {
  switch (kind) {
    case 'frontmatter':
      return 'frontmatter';
    case 'code':
      return 'codeBlock';
    case 'mermaid':
      return 'mermaid';
    case 'math':
      return 'mathBlock';
    case 'table':
      return 'table';
  }
}

/** 按当前行文本判断块级类型（标题 / 引用 / Callout / 列表 / 任务 / 正文） */
function lineBlockAt(doc: Text, lineNumber: number): { block: BlockKind; headingLevel: number } {
  const text = doc.line(lineNumber).text;

  const heading = text.match(/^ {0,3}(#{1,6})[ \t]/);
  if (heading) {
    const level = heading[1].length;
    return { block: `h${level}` as BlockKind, headingLevel: level };
  }

  if (/^\s{0,3}>/.test(text)) {
    // 向上找到连续引用块的首行，判断是否为 Callout（> [!TYPE]）
    let start = lineNumber;
    while (start > 1 && /^\s{0,3}>/.test(doc.line(start - 1).text)) start--;
    const first = doc.line(start).text;
    if (/^\s{0,3}>\s*\[![A-Za-z0-9_-]+\]/.test(first)) {
      return { block: 'callout', headingLevel: 0 };
    }
    return { block: 'quote', headingLevel: 0 };
  }

  if (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\](?:\s|$)/.test(text)) {
    return { block: 'taskList', headingLevel: 0 };
  }
  if (/^\s*\d+[.)]\s+/.test(text)) {
    return { block: 'orderedList', headingLevel: 0 };
  }
  if (/^\s*[-*+]\s+/.test(text)) {
    return { block: 'bulletList', headingLevel: 0 };
  }
  return { block: 'paragraph', headingLevel: 0 };
}

interface SelectionInfo {
  from: number;
  to: number;
  empty: boolean;
}

/** 光标/选区是否位于 [innerFrom, innerTo] 内（选区含标记整体时也算命中） */
function formatActiveAt(
  sel: SelectionInfo,
  doc: Text,
  outerFrom: number,
  outerTo: number,
  innerFrom: number,
  innerTo: number,
): boolean {
  if (innerTo < innerFrom) return false;
  if (sel.empty) return sel.from >= innerFrom && sel.from <= innerTo;
  const raw = doc.sliceString(sel.from, sel.to);
  const trimmed = raw.trim();
  if (!trimmed) {
    const pos = sel.from + (raw.length - raw.trimStart().length);
    return pos >= innerFrom && pos <= innerTo;
  }
  const lead = raw.length - raw.trimStart().length;
  const sFrom = sel.from + lead;
  const sTo = sFrom + trimmed.length;
  if (sFrom < outerFrom || sTo > outerTo) return false;
  return sTo > innerFrom && sFrom < innerTo;
}

const HIGHLIGHT_RE = /==(?:(?:🔴|🟠|🟡|🟢|🔵|🟣|🟤|⚫|⚪))?([^=\n]+?)==/gu;
const UNDERLINE_RE = /<u>([^<\n]+?)<\/u>/g;
const SUPERSCRIPT_RE = /\^([^\^\n]+?)\^/g;
const SUBSCRIPT_RE = /(?<!~)~([^~\n]+?)~(?!~)/g;
const INLINE_MATH_RE = /(?<!\$)\$(?!\s)([^$\n]*?[^$\s])\$(?!\$)/g;
const FOOTNOTE_RE = /\[\^([^\]\s]+)\]/g;

const LOCAL_CONTEXT_DOC_LIMIT = 60000;
const TABLE_DELIM_RE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;

/** 大文档无块描述符缓存时的局部块识别：只检查当前行附近，避免每次光标移动都整篇扫描 */
function localBlockKindAt(doc: Text, lineNo: number): BlockKind | null {
  if (lineNo <= 200 && doc.line(1).text.trim() === '---') {
    const limit = Math.min(doc.lines, 200);
    for (let n = 2; n <= limit; n++) {
      if (/^(---|\.\.\.)\s*$/.test(doc.line(n).text)) {
        return lineNo <= n ? 'frontmatter' : null;
      }
    }
  }
  const current = doc.line(lineNo).text;
  if (current.includes('|')) {
    let start = lineNo;
    let steps = 0;
    while (start > 1 && steps < 120) {
      const prev = doc.line(start - 1).text;
      if (!prev.trim() || !prev.includes('|')) break;
      start--;
      steps++;
    }
    let end = lineNo;
    steps = 0;
    while (end < doc.lines && steps < 120) {
      const next = doc.line(end + 1).text;
      if (!next.trim() || !next.includes('|')) break;
      end++;
      steps++;
    }
    for (let n = start; n < end; n++) {
      if (TABLE_DELIM_RE.test(doc.line(n + 1).text)) return 'table';
    }
  }
  return null;
}

function hintKindToBlock(kind: string): BlockKind | null {
  switch (kind) {
    case 'frontmatter':
      return 'frontmatter';
    case 'code':
      return 'codeBlock';
    case 'mermaid':
      return 'mermaid';
    case 'math':
    case 'math-fence':
      return 'mathBlock';
    case 'table':
      return 'table';
    default:
      return null;
  }
}

export function computeEditorContext(state: EditorState, hints?: readonly BlockContextHint[]): EditorContextState {
  const doc = state.doc;
  const main = state.selection.main;
  const sel: SelectionInfo = { from: main.from, to: main.to, empty: main.empty };
  const headLine = doc.lineAt(main.head);

  /* ---------- 1. 块级上下文 ---------- */
  let block: BlockKind = 'paragraph';
  let headingLevel = 0;
  let matchedRange = false;
  if (hints !== undefined) {
    // 实时预览传入的块描述符（按 from 升序）：二分查找包含光标的块，O(log n)
    let lo = 0;
    let hi = hints.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (hints[mid].from <= main.head) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const hint = idx >= 0 && main.head <= hints[idx].to ? hints[idx] : null;
    if (hint) {
      const mapped = hintKindToBlock(hint.kind);
      if (mapped) {
        block = mapped;
        matchedRange = true;
      }
    }
  } else if (doc.length <= LOCAL_CONTEXT_DOC_LIMIT) {
    for (const range of blockRangesOf(doc)) {
      if (headLine.number >= range.fromLine && headLine.number <= range.toLine) {
        block = rangeKindToBlock(range.kind);
        matchedRange = true;
        break;
      }
    }
  } else {
    const local = localBlockKindAt(doc, headLine.number);
    if (local) {
      block = local;
      matchedRange = true;
    }
  }
  if (!matchedRange) {
    const info = lineBlockAt(doc, headLine.number);
    block = info.block;
    headingLevel = info.headingLevel;
    // 大文档源码等无块描述符缓存的场景：借助语法树祖先节点识别围栏代码块 / 表格
    if (doc.length > LOCAL_CONTEXT_DOC_LIMIT) {
      const node = syntaxTree(state).resolveInner(main.head, -1);
      for (let cur: SyntaxNode | null = node; cur; cur = cur.parent) {
        if (cur.name === 'FencedCode' || cur.name === 'CodeBlock') {
          block = 'codeBlock';
          headingLevel = 0;
          break;
        }
        if (cur.name === 'Table') {
          block = 'table';
          headingLevel = 0;
          break;
        }
      }
    }
  }

  /* ---------- 2. 行内格式 ---------- */
  const formats = new Set<InlineFormatKind>();
  let highlightColor: string | null = null;

  // 代码块 / frontmatter 内不识别行内格式
  if (block !== 'codeBlock' && block !== 'mermaid' && block !== 'mathBlock' && block !== 'frontmatter') {
    const tree = syntaxTree(state);
    const codeRanges: Array<{ from: number; to: number }> = [];
    const seen = new Set<string>();

    const addFormat = (
      format: InlineFormatKind,
      outerFrom: number,
      outerTo: number,
      innerFrom: number,
      innerTo: number,
      extra?: { highlight?: string },
    ) => {
      if (innerTo < innerFrom) return;
      if (!formatActiveAt(sel, doc, outerFrom, outerTo, innerFrom, innerTo)) return;
      formats.add(format);
      if (format === 'highlight' && highlightColor == null) {
        highlightColor = extra?.highlight ?? 'default';
      }
    };

    const firstLine = doc.lineAt(sel.from).number;
    const lastLineRaw = doc.lineAt(sel.to).number;
    const lastLine = Math.min(lastLineRaw, firstLine + 200);

    for (let n = firstLine; n <= lastLine; n++) {
      const line = doc.line(n);
      const lineFrom = line.from;
      const lineTo = line.to;

      // 2.1 Lezer 语法树：粗体 / 斜体 / 删除线 / 行内代码 / 链接 / 双链
      tree.iterate({
        from: lineFrom,
        to: lineTo,
        enter(nodeRef) {
          const name = nodeRef.name;
          const from = nodeRef.from;
          const to = nodeRef.to;
          if (to <= lineFrom || from >= lineTo) return;
          const key = `${name}:${from}:${to}`;
          if (seen.has(key)) return;
          const text = doc.sliceString(from, to);

          switch (name) {
            case 'StrongEmphasis': {
              seen.add(key);
              if (text.length > 4) addFormat('bold', from, to, from + 2, to - 2);
              return;
            }
            case 'Emphasis': {
              seen.add(key);
              if (text.length > 2) addFormat('italic', from, to, from + 1, to - 1);
              return;
            }
            case 'Strikethrough': {
              seen.add(key);
              if (text.length > 4) addFormat('strike', from, to, from + 2, to - 2);
              return;
            }
            case 'InlineCode': {
              seen.add(key);
              codeRanges.push({ from, to });
              let ticks = 0;
              while (ticks < text.length && text[ticks] === '`') ticks++;
              if (ticks > 0 && text.length > ticks * 2) {
                addFormat('code', from, to, from + ticks, to - ticks);
              }
              return false;
            }
            case 'Link': {
              seen.add(key);
              if (text.startsWith('!') || text.startsWith('[[') || text.startsWith('[^')) return;
              addFormat('link', from, to, from + 1, Math.max(from + 1, to - 1));
              return;
            }
            case 'WikiLink': {
              seen.add(key);
              if (text.length > 4) {
                addFormat('wikilink', from, to, from + 2, to - 2);
                addFormat('link', from, to, from + 2, to - 2);
              }
              return false;
            }
            case 'Image':
              return false;
            default:
              return;
          }
        },
      });

      // 2.2 行内扩展正则：高亮 / 下划线 / 上下标 / 行内公式 / 脚注
      const text = line.text;
      if (!text) continue;
      const inCode = (from: number, to: number) => codeRanges.some((r) => from < r.to && to > r.from);

      const scanRegex = (
        re: RegExp,
        format: InlineFormatKind,
        offsets: (m: RegExpExecArray) => { innerStart: number; innerEnd: number },
        onMatch?: (m: RegExpExecArray) => void,
      ) => {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          if (!m[0].length) {
            re.lastIndex++;
            continue;
          }
          const outerFrom = lineFrom + m.index;
          const outerTo = outerFrom + m[0].length;
          if (inCode(outerFrom, outerTo)) continue;
          const { innerStart, innerEnd } = offsets(m);
          addFormat(format, outerFrom, outerTo, lineFrom + innerStart, lineFrom + innerEnd);
          onMatch?.(m);
        }
      };

      // 高亮：==text== / ==🔴text==
      HIGHLIGHT_RE.lastIndex = 0;
      {
        let m: RegExpExecArray | null;
        while ((m = HIGHLIGHT_RE.exec(text))) {
          if (!m[0].length) {
            HIGHLIGHT_RE.lastIndex++;
            continue;
          }
          const outerFrom = lineFrom + m.index;
          const outerTo = outerFrom + m[0].length;
          if (inCode(outerFrom, outerTo)) continue;
          const parsed = parseHighlightContent(m[0].slice(2, -2));
          const openLen = m[0].length - 2 - parsed.text.length;
          const innerStart = lineFrom + m.index + openLen;
          const innerEnd = innerStart + parsed.text.length;
          if (innerEnd < innerStart) continue;
          if (!formatActiveAt(sel, doc, outerFrom, outerTo, innerStart, innerEnd)) continue;
          formats.add('highlight');
          if (highlightColor == null) highlightColor = parsed.color ?? 'default';
        }
      }

      scanRegex(UNDERLINE_RE, 'underline', (m) => ({
        innerStart: m.index + 3,
        innerEnd: m.index + m[0].length - 4,
      }));
      scanRegex(SUPERSCRIPT_RE, 'superscript', (m) => ({
        innerStart: m.index + 1,
        innerEnd: m.index + m[0].length - 1,
      }));
      scanRegex(SUBSCRIPT_RE, 'subscript', (m) => ({
        innerStart: m.index + 1,
        innerEnd: m.index + m[0].length - 1,
      }));
      scanRegex(
        INLINE_MATH_RE,
        'inlineMath',
        (m) => ({ innerStart: m.index + 1, innerEnd: m.index + m[0].length - 1 }),
      );
      scanRegex(FOOTNOTE_RE, 'footnote', (m) => ({
        innerStart: m.index + 2,
        innerEnd: m.index + m[0].length - 1,
      }));
    }
  }

  return { block, headingLevel, formats, highlightColor };
}
