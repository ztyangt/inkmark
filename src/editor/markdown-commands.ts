/**
 * Markdown 编辑命令的底层实现（纯 CodeMirror Transaction，天然支持撤销/重做与多选区）
 * 所有格式化操作都基于「主选区」或「所有选区」，遵循以下约定：
 * - 行级命令（标题、列表、引用）：对选区覆盖的每一行生效，全部已存在该前缀时取消，否则应用
 * - 行内命令（加粗、斜体等）：对每个非空选区包裹/取消包裹；空选区插入占位文本并选中占位符
 */
import type { EditorView } from '@codemirror/view';
import { EditorSelection } from '@codemirror/state';
import { createEmptyTable } from '../utils/table';
import { highlightEmoji } from '../utils/highlight';
import { extractHeadings, findBlockRange, stripInlineMarkdown } from '../utils/markdown-text';
import { normalizeCalloutType } from '../utils/callout';
import { buildFileBlockMarkdown } from '../utils/file';
import { buildVideoBlockMarkdown } from '../utils/video';
import { computeEditorContext, type InlineFormatKind } from './context-state';
import { buildMermaidTemplate, pinDiagramSourceEffect } from './diagram-widget';

/** 获取当前选区文本 */
export function getSelectionText(view: EditorView): { from: number; to: number; text: string } {
  const range = view.state.selection.main;
  return { from: range.from, to: range.to, text: view.state.doc.sliceString(range.from, range.to) };
}

interface DocLike {
  length: number;
  sliceString(from: number, to: number): string;
}

function isUniformMarker(marker: string): boolean {
  return marker.length > 0 && /^(.)\1*$/.test(marker);
}

function runBefore(doc: DocLike, pos: number, ch: string): number {
  let n = 0;
  let p = pos;
  while (p > 0 && doc.sliceString(p - 1, p) === ch) {
    n++;
    p--;
  }
  return n;
}

function runAfter(doc: DocLike, pos: number, ch: string): number {
  let n = 0;
  let p = pos;
  while (p < doc.length && doc.sliceString(p, p + 1) === ch) {
    n++;
    p++;
  }
  return n;
}

/** 同字符标记（* _ ~ = ` 等）在当前层级是否处于“已启用”状态，避免把 ** 内的 * 误判为斜体 */
function uniformLayerActive(run: number, markerLength: number): boolean {
  if (markerLength === 1) return run % 2 === 1;
  if (markerLength === 2) return run === 2 || run === 3;
  return run === markerLength;
}

/** [from,to] 是否恰好被 before/after 包裹（含同字符标记的层级判断） */
function isWrappedBy(doc: DocLike, from: number, to: number, before: string, after: string): boolean {
  if (from < before.length || to + after.length > doc.length) return false;
  if (doc.sliceString(from - before.length, from) !== before) return false;
  if (doc.sliceString(to, to + after.length) !== after) return false;
  if (isUniformMarker(before) && isUniformMarker(after) && before[0] === after[0]) {
    const ch = before[0];
    const left = runBefore(doc, from, ch);
    const right = runAfter(doc, to, ch);
    if (left !== right) return false;
    return uniformLayerActive(left, before.length);
  }
  return true;
}

/** 选区文本本身已包含首尾标记时返回内部文本，否则返回 null */
function unwrapSelected(text: string, before: string, after: string): string | null {
  if (text.length <= before.length + after.length) return null;
  if (!text.startsWith(before) || !text.endsWith(after)) return null;
  if (isUniformMarker(before) && isUniformMarker(after) && before[0] === after[0]) {
    const ch = before[0];
    let left = 0;
    while (left < text.length && text[left] === ch) left++;
    let right = 0;
    while (right < text.length && text[text.length - 1 - right] === ch) right++;
    if (left !== right) return null;
    if (!uniformLayerActive(left, before.length)) return null;
    return text.slice(before.length, text.length - after.length);
  }
  return text.slice(before.length, text.length - after.length);
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** 获取光标所在的单词范围（用于空选区格式化时包裹当前词） */
function wordAt(doc: DocLike, pos: number): { from: number; to: number; text: string } | null {
  const isWord = (ch: string) => ch.length > 0 && WORD_CHAR.test(ch);
  const leftChar = pos > 0 ? doc.sliceString(pos - 1, pos) : '';
  const rightChar = pos < doc.length ? doc.sliceString(pos, pos + 1) : '';
  if (!isWord(leftChar) && !isWord(rightChar)) return null;
  let start = pos;
  let end = pos;
  while (start > 0 && isWord(doc.sliceString(start - 1, start))) start--;
  while (end < doc.length && isWord(doc.sliceString(end, end + 1))) end++;
  if (start === end) return null;
  return { from: start, to: end, text: doc.sliceString(start, end) };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 行内格式命令对应的上下文格式类型（用于判断光标处该格式是否已激活） */
function formatKindOf(before: string, after: string): InlineFormatKind | null {
  if (before === '**' && after === '**') return 'bold';
  if (before === '*' && after === '*') return 'italic';
  if (before === '~~' && after === '~~') return 'strike';
  if (before === '~' && after === '~') return 'subscript';
  if (before === '^' && after === '^') return 'superscript';
  if (before === '`' && after === '`') return 'code';
  if (before === '$' && after === '$') return 'inlineMath';
  if (before === '<u>' && after === '</u>') return 'underline';
  return null;
}

/** 同一格式的替代标记写法（如 __粗体__、_斜体_） */
const ALT_MARKERS: Partial<Record<InlineFormatKind, Array<[string, string]>>> = {
  bold: [['__', '__']],
  italic: [['_', '_']],
};

interface WrappedSpan {
  openStart: number;
  contentStart: number;
  contentEnd: number;
  closeEnd: number;
}

/** 收集光标左侧/右侧（同一行内、由近到远）的同字符标记段 */
function collectMarkerRuns(
  doc: DocLike,
  pos: number,
  ch: string,
  direction: -1 | 1,
): Array<{ start: number; len: number }> {
  const runs: Array<{ start: number; len: number }> = [];
  if (direction < 0) {
    let p = pos;
    while (p > 0) {
      const c = doc.sliceString(p - 1, p);
      if (c === '\n') break;
      if (c === ch) {
        let start = p - 1;
        while (start > 0 && doc.sliceString(start - 1, start) === ch) start--;
        runs.push({ start, len: p - start });
        p = start;
        continue;
      }
      p--;
    }
  } else {
    let p = pos;
    while (p < doc.length) {
      const c = doc.sliceString(p, p + 1);
      if (c === '\n') break;
      if (c === ch) {
        let end = p + 1;
        while (end < doc.length && doc.sliceString(end, end + 1) === ch) end++;
        runs.push({ start: p, len: end - p });
        p = end;
        continue;
      }
      p++;
    }
  }
  return runs;
}

/**
 * 光标/选区位于 before…after 包裹内时返回该包裹范围（再次点击同一格式按钮时用于取消格式）：
 * - 同字符标记（**、*、~~、~、^、$、`）按标记层级判断，支持嵌套（如 ***x*** 内取消加粗 → *x*）
 * - 成对标记（如 <u>…</u>）按最近的开闭标记匹配
 */
function wrappedSpanAt(doc: DocLike, from: number, to: number, before: string, after: string): WrappedSpan | null {
  if (isUniformMarker(before) && isUniformMarker(after) && before[0] === after[0]) {
    const ch = before[0];
    const leftRuns = collectMarkerRuns(doc, from, ch, -1);
    const rightRuns = collectMarkerRuns(doc, to, ch, 1);
    const tooLong = new RegExp(`${escapeRegExp(ch)}{${before.length},}`);
    for (const left of leftRuns) {
      if (left.len < before.length || !uniformLayerActive(left.len, before.length)) continue;
      const contentStart = left.start + left.len;
      for (const right of rightRuns) {
        if (right.len !== left.len) continue;
        const contentEnd = right.start;
        if (contentEnd < contentStart || from < contentStart || to > contentEnd) continue;
        const content = doc.sliceString(contentStart, contentEnd);
        // 内容中若出现同长度及以上的同字符标记，说明跨越了多个独立格式片段
        if (content.includes('\n') || tooLong.test(content)) continue;
        return {
          openStart: contentStart - before.length,
          contentStart,
          contentEnd,
          closeEnd: contentEnd + after.length,
        };
      }
    }
    return null;
  }
  const openCore = before.trim();
  const closeCore = after.trim();
  if (!openCore || !closeCore) return null;
  const full = doc.sliceString(0, doc.length);
  const re = new RegExp(`${escapeRegExp(openCore)}([\\s\\S]*?)${escapeRegExp(closeCore)}`, 'gd');
  let m: RegExpExecArray | null;
  while ((m = re.exec(full))) {
    const span = m.indices?.[1];
    if (!span) continue;
    const openStart = m.index;
    const closeEnd = openStart + m[0].length;
    const innerStart = openStart + openCore.length;
    const innerEnd = closeEnd - closeCore.length;
    if (from < innerStart) {
      if (openStart > from) break;
      continue;
    }
    if (to > innerEnd) continue;
    // 实际文档中的开闭标记可能不带空格，按实际匹配长度移除
    const openLen = full.slice(openStart, openStart + before.length) === before ? before.length : openCore.length;
    const closeLen = full.slice(closeEnd - after.length, closeEnd) === after ? after.length : closeCore.length;
    return {
      openStart,
      contentStart: openStart + openLen,
      contentEnd: closeEnd - closeLen,
      closeEnd,
    };
  }
  return null;
}

/** 在选区两侧包裹/取消包裹标记 */
export function wrapSelection(
  view: EditorView,
  before: string,
  after: string,
  placeholder = '文本',
): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const changes: { from: number; to: number; insert: string }[] = [];
  const ranges: { anchor: number; head?: number }[] = [];
  const rangesList = state.selection.ranges.length ? state.selection.ranges : [state.selection.main];
  // 光标处该格式已激活时，再次点击同一按钮应取消格式（与工具栏联动激活态一致）
  const formatKind = formatKindOf(before, after);
  const activeFormats = formatKind ? computeEditorContext(state).formats : null;

  for (const range of rangesList) {
    const doc = state.doc;
    const selected = doc.sliceString(range.from, range.to);
    const trimmed = selected.trim();
    const lead = selected.length - selected.trimStart().length;

    if (!trimmed) {
      // 空选区 / 纯空白选区：按光标位置处理
      const pos = range.from + lead;
      if (formatKind && activeFormats?.has(formatKind)) {
        // 光标位于已有格式内：再次点击取消该格式
        let span = wrappedSpanAt(doc, pos, pos, before, after);
        let openLen = before.length;
        let closeLen = after.length;
        if (!span) {
          for (const [altBefore, altAfter] of ALT_MARKERS[formatKind] ?? []) {
            span = wrappedSpanAt(doc, pos, pos, altBefore, altAfter);
            if (span) {
              openLen = altBefore.length;
              closeLen = altAfter.length;
              break;
            }
          }
        }
        if (span) {
          changes.push(
            { from: span.openStart, to: span.openStart + openLen, insert: '' },
            { from: span.closeEnd - closeLen, to: span.closeEnd, insert: '' },
          );
          const clamped = Math.min(Math.max(pos, span.openStart + openLen), span.closeEnd - closeLen);
          ranges.push({ anchor: span.openStart + (clamped - (span.openStart + openLen)) });
          continue;
        }
      }
      const word = wordAt(doc, pos);
      if (word) {
        // 光标位于词内：包裹整个词并保持光标的相对位置
        changes.push({ from: word.from, to: word.to, insert: `${before}${word.text}${after}` });
        ranges.push({ anchor: pos + before.length });
      } else {
        const content = placeholder;
        changes.push({ from: pos, to: pos, insert: `${before}${content}${after}` });
        const start = pos + before.length;
        ranges.push({ anchor: start, head: start + content.length });
      }
      continue;
    }

    const from = range.from + lead;
    const to = from + trimmed.length;

    // 选区本身包含首尾标记（如选中了 **text** 再点加粗）：剥离标记
    const inner = unwrapSelected(trimmed, before, after);
    if (inner != null) {
      changes.push({ from, to, insert: inner });
      ranges.push({ anchor: from, head: from + inner.length });
      continue;
    }

    // 外侧已被同一标记包裹：取消包裹
    if (isWrappedBy(doc, from, to, before, after)) {
      changes.push(
        { from: from - before.length, to: from, insert: '' },
        { from: to, to: to + after.length, insert: '' },
      );
      ranges.push({ anchor: from - before.length, head: to - before.length });
      continue;
    }

    // 选区位于已有格式内（含嵌套，如 **外层 *内层* 结尾** 内选中内层再点加粗）：取消该格式
    if (formatKind && activeFormats?.has(formatKind)) {
      let span = wrappedSpanAt(doc, from, to, before, after);
      let openLen = before.length;
      let closeLen = after.length;
      if (!span) {
        for (const [altBefore, altAfter] of ALT_MARKERS[formatKind] ?? []) {
          span = wrappedSpanAt(doc, from, to, altBefore, altAfter);
          if (span) {
            openLen = altBefore.length;
            closeLen = altAfter.length;
            break;
          }
        }
      }
      if (span) {
        changes.push(
          { from: span.openStart, to: span.openStart + openLen, insert: '' },
          { from: span.closeEnd - closeLen, to: span.closeEnd, insert: '' },
        );
        ranges.push({ anchor: from - openLen, head: to - openLen });
        continue;
      }
    }

    // 默认：仅包裹去除首尾空白后的内容，空白保留在标记外侧，支持与已有格式嵌套
    changes.push({ from, to, insert: `${before}${trimmed}${after}` });
    const start = from + before.length;
    ranges.push({ anchor: start, head: start + trimmed.length });
  }
  // 从后往前应用避免位置偏移问题（CodeMirror 允许无序 changes 但按源坐标）
  const sorted = changes.sort((a, b) => a.from - b.from);
  view.dispatch({
    changes: sorted,
    selection: EditorSelection.create(ranges.map((r) => EditorSelection.range(r.anchor, r.head ?? r.anchor))),
    scrollIntoView: true,
    userEvent: 'input.format',
  });
  view.focus();
}

/** 获取选区覆盖的行（去重） */
function selectedLines(view: EditorView): { from: number; to: number; text: string; number: number }[] {
  const { state } = view;
  const seen = new Set<number>();
  const result: { from: number; to: number; text: string; number: number }[] = [];
  for (const range of state.selection.ranges) {
    let pos = range.from;
    const end = range.to;
    while (pos <= end) {
      const line = state.doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        result.push({ from: line.from, to: line.to, text: line.text, number: line.number });
      }
      if (line.to >= end) break;
      pos = line.to + 1;
    }
  }
  return result.sort((a, b) => a.from - b.from);
}

/** 行级编辑映射信息：保留光标在内容中的相对位置 */
interface LineEditInfo {
  lineNumber: number;
  from: number;
  to: number;
  insert: string;
  oldContentStart: number;
  newContentStart: number;
  contentLength: number;
}

/** 应用行级修改，并手动手动映射选区（避免整行替换把光标重置到行首/行尾） */
function dispatchLineEdits(view: EditorView, edits: LineEditInfo[], userEvent = 'input.format'): void {
  if (!edits.length) return;
  const doc = view.state.doc;
  const sorted = [...edits].sort((a, b) => a.from - b.from);
  let shift = 0;
  const infos = sorted.map((edit) => {
    const info = { ...edit, shiftBefore: shift, delta: edit.insert.length - (edit.to - edit.from) };
    shift += info.delta;
    return info;
  });
  const byLine = new Map<number, (typeof infos)[number]>();
  for (const info of infos) byLine.set(info.lineNumber, info);
  const mapPos = (pos: number): number => {
    const line = doc.lineAt(Math.max(0, Math.min(pos, doc.length)));
    const info = byLine.get(line.number);
    if (info) {
      const offset = pos - line.from;
      const contentOffset = Math.max(0, offset - info.oldContentStart);
      return info.from + info.shiftBefore + info.newContentStart + Math.min(contentOffset, info.contentLength);
    }
    let s = 0;
    for (const i of infos) {
      if (i.to <= pos) s += i.delta;
      else break;
    }
    return Math.max(0, Math.min(doc.length + shift, pos + s));
  };
  const ranges = view.state.selection.ranges.map((r) => EditorSelection.range(mapPos(r.anchor), mapPos(r.head)));
  view.dispatch({
    changes: sorted.map(({ from, to, insert }) => ({ from, to, insert })),
    selection: EditorSelection.create(ranges, view.state.selection.mainIndex),
    scrollIntoView: true,
    userEvent,
  });
  view.focus();
}

const LIST_PREFIX_RE = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
const TASK_PREFIX_RE = /^(\s*)[-*+]\s+\[[ xX]\]\s+/;
const QUOTE_PREFIX_RE = /^(\s*)>\s?/;

/** 对选区覆盖的每一行应用/取消前缀（支持无序/有序/任务列表互转与引用切换） */
export function toggleLinePrefix(
  view: EditorView,
  options: {
    prefix: string;
    /** 判断某行是否已具备“目标类型”前缀（全部具备时再次执行则取消前缀） */
    activeMatcher?: RegExp;
    /** 兼容旧参数：当未传 activeMatcher 时用于判断目标前缀 */
    matcher?: RegExp;
    /** 每行不同的前缀生成函数（如有序列表） */
    prefixFor?: (index: number) => string;
    placeholder?: string;
  },
): void {
  if (view.state.readOnly) return;
  const lines = selectedLines(view);
  if (!lines.length) return;
  const { prefix, activeMatcher, matcher, prefixFor, placeholder = '列表项' } = options;
  const isQuote = prefix.startsWith('>');
  const hasTarget = (text: string): boolean => {
    if (activeMatcher) return activeMatcher.test(text);
    if (prefixFor) return /^\s*\d+[.)]\s+/.test(text);
    if (matcher) return matcher.test(text);
    return text.startsWith(prefix);
  };
  const allHavePrefix = lines.every((line) => hasTarget(line.text));

  const edits: LineEditInfo[] = [];
  lines.forEach((line, index) => {
    const text = line.text;
    let oldContentStart = 0;
    let next = '';
    let newContentStart = 0;

    if (allHavePrefix) {
      // 取消目标前缀（任务列表取消时退为普通列表还是正文：保持与取消列表一致去掉标记）
      let stripped = text;
      if (isQuote) {
        const m = text.match(QUOTE_PREFIX_RE);
        if (m) {
          oldContentStart = m[0].length;
          stripped = text.slice(m[0].length);
        }
      } else if (prefix.startsWith('- ') && prefix.includes('[')) {
        const m = text.match(TASK_PREFIX_RE);
        if (m) {
          oldContentStart = m[0].length;
          stripped = text.slice(m[0].length);
        }
      } else {
        const m = text.match(LIST_PREFIX_RE);
        if (m) {
          oldContentStart = m[0].length;
          stripped = text.slice(m[0].length);
        } else {
          stripped = text.slice(prefix.length);
          oldContentStart = text.length - stripped.length;
        }
      }
      next = stripped;
      newContentStart = 0;
    } else {
      // 应用目标前缀：列表类之间互转（去掉旧列表标记），引用则保留原有行内/块级内容仅补 >
      let body = text;
      let indent = (text.match(/^\s*/) || [''])[0] || '';
      if (isQuote) {
        const m = text.match(QUOTE_PREFIX_RE);
        if (m) {
          oldContentStart = m[0].length;
          indent = m[1] || '';
          body = text.slice(m[0].length);
        }
      } else {
        const m = text.match(LIST_PREFIX_RE);
        if (m) {
          oldContentStart = m[0].length;
          indent = m[1] || '';
          body = text.slice(m[0].length);
        }
      }
      const p = indent + (prefixFor ? prefixFor(index) : prefix);
      const content = body || placeholder || '';
      next = p + content;
      newContentStart = p.length;
    }

    if (next !== text) {
      const contentLength = next.length - newContentStart;
      edits.push({
        lineNumber: line.number,
        from: line.from,
        to: line.to,
        insert: next,
        oldContentStart,
        newContentStart,
        contentLength,
      });
    }
  });
  dispatchLineEdits(view, edits);
}

/** 设置标题级别（1-6，0 表示正文）；选区内各行已是目标级别时取消标题 */
export function setHeading(view: EditorView, level: number): void {
  if (view.state.readOnly) return;
  const lines = selectedLines(view);
  if (!lines.length) return;
  const levelOf = (text: string): number => {
    const m = text.match(/^\s{0,3}(#{1,6})\s+/);
    return m ? m[1].length : 0;
  };
  const targetLevel = level > 0 && lines.every((line) => levelOf(line.text) === level) ? 0 : level;
  const edits: LineEditInfo[] = [];
  for (const line of lines) {
    const prefixMatch = line.text.match(/^\s{0,3}(?:#{1,6}\s+)/);
    const oldPrefixLen = prefixMatch ? prefixMatch[0].length : 0;
    const content = line.text.slice(oldPrefixLen);
    const newPrefix = targetLevel > 0 ? `${'#'.repeat(targetLevel)} ` : '';
    const next = newPrefix + content;
    if (next !== line.text) {
      edits.push({
        lineNumber: line.number,
        from: line.from,
        to: line.to,
        insert: next,
        oldContentStart: oldPrefixLen,
        newContentStart: newPrefix.length,
        contentLength: content.length,
      });
    }
  }
  dispatchLineEdits(view, edits);
}

/** 在当前位置或当前行后插入块级内容 */
export function insertBlock(view: EditorView, text: string, cursorOffset?: number, trailingNewline = true): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const line = state.doc.lineAt(range.to);
  const hasText = line.text.trim().length > 0;
  const prevHasText = !hasText && line.number > 1 && state.doc.line(line.number - 1).text.trim().length > 0;
  const prefix = hasText ? '\n\n' : prevHasText ? '\n' : '';
  const suffix = trailingNewline && !text.endsWith('\n') ? '\n' : '';
  const insertText = `${prefix}${text}${suffix}`;
  const insertFrom = hasText ? line.to : line.from;
  const selectionAnchor = cursorOffset != null ? insertFrom + prefix.length + cursorOffset : insertFrom + insertText.length;
  view.dispatch({
    changes: { from: insertFrom, to: hasText ? insertFrom : line.to, insert: insertText },
    selection: { anchor: selectionAnchor },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/** 在光标处插入文本（替换选区） */
export function insertAtSelection(view: EditorView, text: string, selectOffset?: number): void {
  if (view.state.readOnly) return;
  const range = view.state.selection.main;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: text },
    selection: { anchor: range.from + (selectOffset ?? text.length) },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

interface LinkSpan {
  kind: 'md' | 'wiki';
  outerStart: number;
  outerEnd: number;
  labelStart: number;
  labelEnd: number;
}

/** 光标/选区命中的现有链接（Markdown 链接或双链），用于再次点击「链接」时取消链接 */
function linkSpanAt(doc: DocLike, from: number, to: number): LinkSpan | null {
  const full = doc.sliceString(0, doc.length);
  const patterns: Array<{ kind: LinkSpan['kind']; re: RegExp }> = [
    { kind: 'md', re: /(?<!!)\[([^\]\n]*)\]\(([^)\n]*)\)/gd },
    { kind: 'wiki', re: /\[\[([^\]\n]*)\]\]/gd },
  ];
  for (const { kind, re } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(full))) {
      const label = m.indices?.[1];
      if (!label) continue;
      const outerStart = m.index;
      const outerEnd = outerStart + m[0].length;
      const inside =
        from === to
          ? kind === 'md'
            ? from >= outerStart + 1 && from <= outerEnd - 1
            : from >= label[0] && from <= label[1]
          : from >= outerStart && to <= outerEnd;
      if (!inside) continue;
      return { kind, outerStart, outerEnd, labelStart: label[0], labelEnd: label[1] };
    }
  }
  return null;
}

/** 插入链接 [text](url)；光标/选区位于已有链接内时取消链接，空选区在词内时使用整词作为文字 */
export function insertLink(view: EditorView, wiki = false): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const doc = state.doc;
  const range = state.selection.main;
  const existing = linkSpanAt(doc, range.from, range.to);
  if (existing) {
    // 已有链接：再次点击取消链接，保留文字内容并映射光标/选区
    const label = doc.sliceString(existing.labelStart, existing.labelEnd);
    const mapPos = (pos: number) =>
      existing.outerStart + Math.min(Math.max(pos, existing.labelStart), existing.labelEnd) - existing.labelStart;
    view.dispatch({
      changes: { from: existing.outerStart, to: existing.outerEnd, insert: label },
      selection: EditorSelection.range(mapPos(range.anchor), mapPos(range.head)),
      scrollIntoView: true,
      userEvent: 'input.format',
    });
    view.focus();
    return;
  }
  const selected = doc.sliceString(range.from, range.to);
  const trimmed = selected.trim();
  const lead = selected.length - selected.trimStart().length;
  let label = trimmed;
  let from = range.from + lead;
  let to = from + trimmed.length;
  if (!label) {
    // 空选区：优先使用光标所在词，否则使用占位文字
    const word = wordAt(doc, range.from);
    if (word) {
      label = word.text;
      from = word.from;
      to = word.to;
    }
  }
  if (wiki) {
    const content = label || '页面名';
    const text = `[[${content}]]`;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + 2, head: from + 2 + content.length },
      scrollIntoView: true,
      userEvent: 'input',
    });
  } else {
    const content = label || '链接文字';
    const text = `[${content}](https://)`;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + content.length + 3, head: from + content.length + 11 },
      scrollIntoView: true,
      userEvent: 'input',
    });
  }
  view.focus();
}

/** 插入表格 */
export function insertTable(view: EditorView, rows = 3, cols = 2, blank = true): void {
  insertBlock(view, createEmptyTable(rows, cols, blank), 2);
}

/** 插入代码块 */
export function insertCodeBlock(view: EditorView, lang = ''): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const selected = state.doc.sliceString(range.from, range.to);
  if (selected) {
    const text = `\`\`\`${lang}\n${selected}\n\`\`\``;
    view.dispatch({
      changes: { from: range.from, to: range.to, insert: text },
      selection: { anchor: range.from + 3 + lang.length + 1, head: range.from + 3 + lang.length + 1 + selected.length },
      userEvent: 'input',
    });
    view.focus();
    return;
  }
  const line = state.doc.lineAt(range.from);
  const prefix = line.text.trim() ? '\n\n' : '';
  const text = `${prefix}\`\`\`${lang}\n\n\`\`\`\n`;
  const from = line.text.trim() ? line.to : line.from;
  view.dispatch({
    changes: { from, to: line.text.trim() ? from : line.to, insert: text },
    selection: { anchor: from + prefix.length + 3 + lang.length + 1 },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/** 插入数学公式块 */
export function insertMathBlock(view: EditorView): void {
  insertBlock(view, '$$\n\n$$', 3, false);
}

/**
 * 插入 Mermaid 图表（按默认行为）：
 * 按当前文档标题大纲生成模板，插到当前行之后，选中图表正文源码并钉住源码展开（下方实时预览）。
 */
export function insertMermaid(view: EditorView, locale = 'zh-CN'): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const line = state.doc.lineAt(range.from);
  const hasText = line.text.trim().length > 0;
  const prefix = hasText ? '\n\n' : '';
  const body = buildMermaidTemplate(state.doc.toString(), locale);
  const fence = `\`\`\`mermaid\n${body}\n\`\`\``;
  const insertPos = hasText ? line.to : line.from;
  const blockFrom = insertPos + prefix.length;
  const blockTo = blockFrom + fence.length;
  view.dispatch({
    changes: { from: insertPos, to: hasText ? insertPos : line.to, insert: `${prefix}${fence}` },
    selection: { anchor: blockFrom + 11, head: blockFrom + 11 + body.length },
    effects: pinDiagramSourceEffect.of({ from: blockFrom, to: blockTo }),
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/**
 * 插入 Callout（默认行为：在当前行后新增独立块 `> [!type]\n> `，
 * 类型小写、正文为空，光标停在正文行首；type 可指定其它 Callout 类型）
 */
export function insertCallout(view: EditorView, type = 'note'): void {
  if (view.state.readOnly) return;
  const key = normalizeCalloutType(type) || 'note';
  const text = `> [!${key}]\n> `;
  insertBlock(view, text, text.length);
}

/** 插入文件块（`> [!FILE] [文件名](地址)`），作为独立块插入并将光标移到块后 */
export function insertFileBlock(view: EditorView, name: string, url = ''): void {
  if (view.state.readOnly) return;
  insertBlock(view, buildFileBlockMarkdown(name, url));
}

/** 批量插入文件块（用于本地文件选择 / 多文件分享） */
export function insertFileBlocks(view: EditorView, files: Array<{ name: string; url: string }>): void {
  if (!files.length) return;
  const markdown = files.map(({ name, url }) => buildFileBlockMarkdown(name, url)).join('\n\n');
  insertBlock(view, markdown);
}

/** 插入视频块（`@video[标题](地址)`），作为独立块插入并将光标移到块后 */
export function insertVideoBlock(view: EditorView, name: string, url = ''): void {
  if (view.state.readOnly) return;
  insertBlock(view, buildVideoBlockMarkdown(name, url));
}

/** 批量插入视频块（用于本地视频选择 / 多视频插入） */
export function insertVideoBlocks(view: EditorView, videos: Array<{ name: string; url: string }>): void {
  if (!videos.length) return;
  const markdown = videos.map(({ name, url }) => buildVideoBlockMarkdown(name, url)).join('\n\n');
  insertBlock(view, markdown);
}

/** 提升 / 降低标题级别 */
export function shiftHeading(view: EditorView, direction: 'promote' | 'demote'): void {
  if (view.state.readOnly) return;
  const lines = selectedLines(view);
  if (!lines.length) return;
  const edits: LineEditInfo[] = [];
  for (const line of lines) {
    const m = line.text.match(/^\s{0,3}(#{1,6})\s+/);
    const current = m ? m[1].length : 0;
    let nextLevel: number;
    if (direction === 'promote') nextLevel = current === 0 ? 6 : Math.max(1, current - 1);
    else nextLevel = current === 0 ? 0 : current >= 6 ? 0 : current + 1;
    if (nextLevel === current) continue;
    const oldPrefixLen = m ? m[0].length : 0;
    const content = line.text.slice(oldPrefixLen);
    const newPrefix = nextLevel > 0 ? `${'#'.repeat(nextLevel)} ` : '';
    const next = newPrefix + content;
    if (next !== line.text) {
      edits.push({
        lineNumber: line.number,
        from: line.from,
        to: line.to,
        insert: next,
        oldContentStart: oldPrefixLen,
        newContentStart: newPrefix.length,
        contentLength: content.length,
      });
    }
  }
  dispatchLineEdits(view, edits);
}

/** 切换 / 设置任务列表状态 */
export function setTaskState(view: EditorView, mode: 'toggle' | 'done' | 'undone'): void {
  if (view.state.readOnly) return;
  const lines = selectedLines(view);
  const taskRe = /^(\s*[-*+]\s+\[)([ xX])(\])/;
  const changes: { from: number; to: number; insert: string }[] = [];
  for (const line of lines) {
    const m = line.text.match(taskRe);
    if (!m) continue;
    const cur = m[2];
    const next = mode === 'toggle' ? (cur === ' ' ? 'x' : ' ') : mode === 'done' ? 'x' : ' ';
    if (next === cur) continue;
    const pos = line.from + m[1].length;
    changes.push({ from: pos, to: pos + 1, insert: next });
  }
  if (changes.length) {
    view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' });
  }
  view.focus();
}

/** 在当前块上方/下方插入空段落并把光标移入新行 */
export function insertParagraphNear(view: EditorView, direction: 'above' | 'below'): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const doc = state.doc;
  const block = findBlockRange(doc.toString(), range.from);
  if (direction === 'above') {
    if (block.from === 0) {
      view.dispatch({
        changes: { from: 0, to: 0, insert: '\n' },
        selection: { anchor: 0 },
        scrollIntoView: true,
        userEvent: 'input',
      });
      view.focus();
      return;
    }
    // 上一行已是空行时直接复用，否则在块前插入一个空行
    const prevBlank = block.fromLine > 0 && doc.line(block.fromLine).text.trim() === '';
    if (prevBlank) {
      view.dispatch({ selection: { anchor: Math.max(0, block.from - 1) }, scrollIntoView: true });
    } else {
      view.dispatch({
        changes: { from: block.from, to: block.from, insert: '\n' },
        selection: { anchor: block.from },
        scrollIntoView: true,
        userEvent: 'input',
      });
    }
  } else {
    const totalLines = doc.lines;
    if (block.to >= doc.length) {
      view.dispatch({
        changes: { from: doc.length, to: doc.length, insert: '\n' },
        selection: { anchor: doc.length + 1 },
        scrollIntoView: true,
        userEvent: 'input',
      });
      view.focus();
      return;
    }
    const nextBlank = block.toLine + 1 < totalLines && doc.line(block.toLine + 2).text.trim() === '';
    if (nextBlank) {
      view.dispatch({ selection: { anchor: block.to + 1 }, scrollIntoView: true });
    } else {
      view.dispatch({
        changes: { from: block.to + 1, to: block.to + 1, insert: '\n' },
        selection: { anchor: block.to + 1 },
        scrollIntoView: true,
        userEvent: 'input',
      });
    }
  }
  view.focus();
}

/** 插入链接引用定义 `[label]: https://`（作为独立块放在当前块下方，选中 URL 占位） */
export function insertLinkRef(view: EditorView): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const selected = state.doc.sliceString(range.from, range.to).trim();
  const label = (selected || 'link').replace(/[\[\]\n]/g, '').slice(0, 40) || 'link';
  const text = `[${label}]: https://`;
  const line = state.doc.lineAt(range.to);
  const hasText = line.text.trim().length > 0;
  const prefix = hasText ? '\n\n' : '';
  const insertFrom = hasText ? line.to : line.from;
  const insert = `${prefix}${text}\n`;
  const urlStart = insertFrom + prefix.length + label.length + 4;
  view.dispatch({
    changes: { from: insertFrom, to: hasText ? insertFrom : line.to, insert },
    selection: { anchor: urlStart, head: urlStart + 8 },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/** 将选区文本（无选区时为当前块）转换为纯文本：去除 Markdown 行内与块级标记 */
export function toPlainText(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) =>
      stripInlineMarkdown(
        line
          .replace(/^\s{0,3}#{1,6}\s+/, '')
          .replace(/^\s{0,3}>\s?/, '')
          .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')
          .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
          .replace(/^==(?:(?:🔴|🟠|🟡|🟢|🔵|🟣|🟤|⚫|⚪))?([^=\n]+?)==$/u, '$1')
          .replace(/==(?:(?:🔴|🟠|🟡|🟢|🔵|🟣|🟤|⚫|⚪))?([^=\n]+?)==/gu, '$1')
          .replace(/<u>([\s\S]*?)<\/u>/g, '$1')
          .replace(/\^([^\^\n]+?)\^/g, '$1')
          .replace(/(?<!~)~([^~\n]+?)~(?!~)/g, '$1')
          .replace(/\$([^$\n]+?)\$/g, '$1'),
      ),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 获取复制内容：有选区用选区，否则取当前块（代码块/公式块/表格取整块，其它取当前行） */
export function getCopySource(view: EditorView): string {
  const { state } = view;
  const range = state.selection.main;
  if (!range.empty) return state.doc.sliceString(range.from, range.to);
  const doc = state.doc;
  const source = doc.toString();
  const block = findBlockRange(source, range.from);
  const first = doc.line(block.fromLine + 1);
  const isFenced = /^\s{0,3}(`{3,}|~{3,})/.test(first.text);
  const isMath = /^\s*\$\$/.test(first.text);
  const isTable = first.text.includes('|') && block.toLine > block.fromLine;
  if (isFenced || isMath || isTable) {
    return doc.sliceString(block.from, block.to);
  }
  return first.text;
}

/** 复制块链接文本：当前块所属标题的 `[[#标题]]`（无标题时退回当前行纯文本链接） */
export function getBlockLink(view: EditorView): string {
  const { state } = view;
  const range = state.selection.main;
  const source = state.doc.toString();
  const headings = extractHeadings(source);
  const currentLine = state.doc.lineAt(range.from);
  const headingLineStart = currentLine.from;
  let target: { text: string } | null = null;
  for (const h of headings) {
    if (h.pos <= headingLineStart || h.pos <= range.from) target = h;
    else break;
  }
  // 光标正好在标题行内时链接到该标题
  const exact = headings.find((h) => {
    const line = state.doc.lineAt(h.pos);
    return line.number === currentLine.number;
  });
  if (exact) target = exact;
  if (target) return `[[#${target.text}]]`;
  const plain = toPlainText(currentLine.text).slice(0, 30) || '段落';
  return `[[#${plain}]]`;
}

/** 插入脚注引用与定义（保留选区，把标记插在选区末尾，符合常见脚注操作习惯） */
export function insertFootnote(view: EditorView, content = '脚注内容'): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const doc = state.doc.toString();
  const used = new Set<number>();
  for (const m of doc.matchAll(/\[\^(\d+)\]/g)) used.add(Number(m[1]));
  let id = 1;
  while (used.has(id)) id++;
  const marker = `[^${id}]`;
  const definition = content.trim() || '脚注内容';
  const sep = doc.length === 0 ? '' : doc.endsWith('\n\n') ? '' : doc.endsWith('\n') ? '\n' : '\n\n';
  const docEnd = state.doc.length;
  view.dispatch({
    changes: [
      { from: range.to, insert: marker },
      { from: docEnd, insert: `${sep}[^${id}]: ${definition}` },
    ],
    selection: { anchor: range.to + marker.length },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/** 插入目录占位 */
export function insertToc(view: EditorView): void {
  insertBlock(view, '[TOC]\n', 6);
}

/** 在文首插入或定位 YAML 元信息 */
export function insertYaml(view: EditorView): void {
  const doc = view.state.doc.toString();
  if (view.state.readOnly) return;
  if (/^---\r?\n/.test(doc)) {
    const close = doc.indexOf('\n---', 3);
    if (close >= 0) {
      const line = view.state.doc.lineAt(4);
      view.dispatch({ selection: { anchor: line.from + Math.min(0, line.length) } });
      view.focus();
      return;
    }
  }
  const text = '---\n\n---\n\n' + doc;
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
    selection: { anchor: 4 },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/** 插入一组图片（用于本地图片选择），作为独立块插入 */
export function insertImages(view: EditorView, images: Array<{ alt: string; url: string }>): void {
  if (!images.length) return;
  const markdown = images
    .map(({ alt, url }) => `![${alt.replace(/\]/g, '\\]')}](${url})`)
    .join('\n\n');
  // 光标放到图片块之后，使图片立即进入实时预览渲染态而不是停留在源码态
  insertBlock(view, markdown);
}

/** 应用/切换高亮；colorKey 为空时使用默认高亮，remove 为 true 时移除高亮 */
export function applyHighlight(view: EditorView, colorKey?: string, remove?: boolean): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const doc = state.doc;
  const rangesList = state.selection.ranges.length ? state.selection.ranges : [state.selection.main];
  const emoji = highlightEmoji(colorKey);
  const desiredOpen = emoji ? `==${emoji}` : '==';
  const hlRe = /==(?:(?:🔴|🟠|🟡|🟢|🔵|🟣|🟤|⚫|⚪))?([^=\n]+?)==/gu;
  const changes: { from: number; to: number; insert: string }[] = [];
  const seenOpen = new Set<number>();

  // 识别光标/选区命中的现有高亮节点：同色取消、异色换色、remove 时全部移除（避免嵌套出 ==🔵==🔴…====）
  for (const range of rangesList) {
    const raw = doc.sliceString(range.from, range.to);
    const trimmed = raw.trim();
    if (!trimmed && !range.empty) continue;
    const lead = raw.length - raw.trimStart().length;
    const from = range.from + lead;
    const to = from + trimmed.length;
    const firstLine = doc.lineAt(from).number;
    const lastLine = doc.lineAt(Math.max(from, to - 1)).number;
    for (let n = firstLine; n <= lastLine; n++) {
      const line = doc.line(n);
      hlRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = hlRe.exec(line.text))) {
        const openStart = line.from + m.index;
        if (seenOpen.has(openStart)) continue;
        if (openStart > line.from && doc.sliceString(openStart - 1, openStart) === '=') continue;
        const closeEnd = openStart + m[0].length;
        const innerEnd = closeEnd - 2;
        const innerStart = innerEnd - m[1].length;
        const hit = range.empty
          ? from >= innerStart && from <= innerEnd
          : from < innerEnd && to > innerStart;
        if (!hit) continue;
        seenOpen.add(openStart);
        const open = doc.sliceString(openStart, innerStart);
        if (remove || open === desiredOpen) {
          changes.push(
            { from: openStart, to: innerStart, insert: '' },
            { from: innerEnd, to: closeEnd, insert: '' },
          );
        } else {
          changes.push({ from: openStart, to: innerStart, insert: desiredOpen });
        }
      }
    }
  }

  if (changes.length) {
    view.dispatch({
      changes: changes.sort((a, b) => a.from - b.from),
      scrollIntoView: true,
      userEvent: 'input.format',
    });
    view.focus();
    return;
  }
  if (remove) {
    view.focus();
    return;
  }
  wrapSelection(view, desiredOpen, '==', '高亮文本');
}

const INLINE_CLEAR_PATTERNS: Array<{ re: RegExp; keep: number }> = [
  { re: /<u>([\s\S]*?)<\/u>/dg, keep: 1 },
  { re: /\*\*([\s\S]+?)\*\*/dg, keep: 1 },
  { re: /__([\s\S]+?)__/dg, keep: 1 },
  { re: /~~([\s\S]+?)~~/dg, keep: 1 },
  { re: /==(?:(?:🔴|🟠|🟡|🟢|🔵|🟣|🟤|⚫|⚪))?([^=\n]+?)==/dg, keep: 1 },
  { re: /`([^`\n]+?)`/dg, keep: 1 },
  { re: /\$([^$\n]+?)\$/dg, keep: 1 },
  { re: /(?<!~)~([^~\n]+?)~(?!~)/dg, keep: 1 },
  { re: /\^([^\^\n]+?)\^/dg, keep: 1 },
  { re: /(?<!!)\[([^\]\n]+?)\]\([^)\n]+?\)/dg, keep: 1 },
  { re: /(?<!\*)\*(?!\*)([^*\n]+?)(?<!\*)\*(?!\*)/dg, keep: 1 },
  { re: /(?<!_)_(?!_)([^_\n]+?)(?<!_)_(?!_)/dg, keep: 1 },
];

/** 清除选中内容/当前行上的块级与行内格式 */
export function clearFormat(view: EditorView): void {
  if (view.state.readOnly) return;
  const lines = selectedLines(view);
  if (!lines.length) return;

  // 1. 移除行首块级标记（标题 / 引用 / 列表 / 任务列表）
  const blockRe = /^\s{0,3}(?:(?:#{1,6}\s+)|(?:>\s?)|(?:[-*+]\s+(?:\[[ xX]\]\s+)?)|(?:\d+[.)]\s+))+/;
  const blockChanges: { from: number; to: number; insert: string }[] = [];
  for (const line of lines) {
    const m = line.text.match(blockRe);
    if (m && m[0].length) blockChanges.push({ from: line.from, to: line.from + m[0].length, insert: '' });
  }
  if (blockChanges.length) {
    view.dispatch({ changes: blockChanges, userEvent: 'input.format' });
  }

  // 2. 移除选区覆盖范围内的行内标记（两轮处理以剥离三层嵌套标记）
  for (let pass = 0; pass < 2; pass++) {
    const nextState = view.state;
    const ranges = nextState.selection.ranges;
    const removals: Array<{ from: number; to: number }> = [];
    for (const range of ranges) {
      const min = nextState.doc.lineAt(range.from).from;
      const endProbe = range.to > range.from ? Math.max(range.from, range.to - 1) : range.to;
      const max = nextState.doc.lineAt(endProbe).to;
      const slice = nextState.doc.sliceString(min, max);
      for (const { re, keep } of INLINE_CLEAR_PATTERNS) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(slice))) {
          const from = min + m.index;
          const to = from + m[0].length;
          const touches = range.empty
            ? from <= range.from && to >= range.to
            : from < range.to && to > range.from;
          if (!touches) continue;
          const span = m.indices?.[keep];
          if (!span || span[1] <= span[0]) continue;
          const innerStart = min + span[0];
          const innerEnd = min + span[1];
          if (from < innerStart) removals.push({ from, to: innerStart });
          if (innerEnd < to) removals.push({ from: innerEnd, to });
        }
      }
    }
    if (!removals.length) break;
    removals.sort((a, b) => a.from - b.from || a.to - b.to);
    const merged: Array<{ from: number; to: number }> = [];
    for (const r of removals) {
      const last = merged[merged.length - 1];
      if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
      else merged.push({ ...r });
    }
    view.dispatch({
      changes: merged.map((r) => ({ from: r.from, to: r.to, insert: '' })),
      scrollIntoView: true,
      userEvent: 'input.format',
    });
  }
  view.focus();
}

/** 插入图片 */
export function insertImage(view: EditorView): void {
  if (view.state.readOnly) return;
  const { state } = view;
  const range = state.selection.main;
  const label = state.doc.sliceString(range.from, range.to) || '图片描述';
  const text = `![${label}](https://)`;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: text },
    selection: { anchor: range.from + label.length + 4, head: range.from + label.length + 12 },
    userEvent: 'input',
  });
  view.focus();
}

/** 插入水平线（光标落在分隔线下方的空行，避免紧接着输入污染 --- 行） */
export function insertHr(view: EditorView): void {
  insertBlock(view, '---\n\n', 4, false);
}

/** 插入当前日期时间 */
export function insertDateTime(view: EditorView): void {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const text = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(
    now.getMinutes(),
  )}`;
  insertAtSelection(view, text);
}
