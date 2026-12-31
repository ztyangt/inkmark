import type { InkMarkCustomBlockDefinition } from '../types';
import { matchCustomBlockAt } from './custom-block';

/**
 * 大文档阅读模式分块工具：按顶层标题 / 空行边界切分 Markdown，避免百万字文档一次性同步渲染阻塞主线程。
 * 切分时跳过 frontmatter、围栏代码块与块级公式，保证单个块结构不会被拆散。
 */

/** 这些语法需要跨全文环境（脚注编号 / 目录聚合），遇到时退回整篇渲染 */
export function hasGlobalReadingSyntax(source: string): boolean {
  if (/\[\^[^\]\s]+\]/.test(source)) return true; // 脚注引用/定义
  if (/^\s{0,3}(?:\[TOC\]|\[\[toc\]\])\s*$/im.test(source)) return true; // [TOC] 目录占位
  return false;
}

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING_RE = /^ {0,3}#{1,6}[ \t]/;

/**
 * 将 Markdown 切分为多块（每块约 targetSize 字符以上，优先在顶层标题前切分，其次在空行/行边界切分）。
 * 返回的片段按顺序拼接后与原文完全一致。
 */
export function splitMarkdownChunks(
  source: string,
  targetSize = 12000,
  customBlocks: readonly InkMarkCustomBlockDefinition[] = [],
): string[] {
  if (source.length <= targetSize) return [source];
  const lines = source.split('\n');
  const chunks: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let inFrontmatter = false;
  let inMath = false;
  let customUntil = -1;
  let chunkStart = 0;
  let offset = 0;

  const pushChunk = (cut: number) => {
    if (cut <= chunkStart || cut >= source.length) return;
    chunks.push(source.slice(chunkStart, cut));
    chunkStart = cut;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineStart = offset;
    const lineEnd = lineStart + line.length;

    if (i === 0 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      offset = lineEnd + 1;
      continue;
    }
    if (inFrontmatter) {
      if (/^(---|\.\.\.)\s*$/.test(line)) inFrontmatter = false;
      offset = lineEnd + 1;
      continue;
    }
    // 自定义块内部不切分（即使块内出现空行/标题/围栏标记），保证 markdown-it 能完整匹配整个块
    if (i <= customUntil) {
      offset = lineEnd + 1;
      continue;
    }

    const fence = inFence || !inMath ? line.match(FENCE_RE) : null;
    if (fence && !inMath) {
      const ch = fence[1][0];
      const len = fence[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
      } else if (fenceChar === ch && len >= fenceLen && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)) {
        inFence = false;
      }
      offset = lineEnd + 1;
      continue;
    }
    if (inFence) {
      offset = lineEnd + 1;
      continue;
    }

    const trimmed = line.trim();
    if (trimmed === '$$') {
      inMath = !inMath;
      offset = lineEnd + 1;
      continue;
    }
    if (inMath) {
      offset = lineEnd + 1;
      continue;
    }
    if (customBlocks.length) {
      const customMatch = matchCustomBlockAt(customBlocks, lines, i);
      if (customMatch) {
        customUntil = customMatch.endLine;
        offset = lineEnd + 1;
        continue;
      }
    }

    const chunkLen = lineStart - chunkStart;
    if (chunkLen >= targetSize && HEADING_RE.test(line)) {
      pushChunk(lineStart);
      offset = lineEnd + 1;
      continue;
    }
    if (chunkLen >= targetSize && !line.trim()) {
      // 空行边界：把空行留在上一块末尾，下一行作为新块起点
      pushChunk(Math.min(source.length, lineEnd + 1));
      offset = lineEnd + 1;
      continue;
    }
    if (chunkLen >= targetSize * 2) {
      // 没有任何标题/空行的超长文档：退化为行边界切分
      pushChunk(lineStart);
    }
    offset = lineEnd + 1;
  }
  if (chunkStart < source.length) chunks.push(source.slice(chunkStart));
  return chunks.length ? chunks : [source];
}

/** 视觉宽度：CJK/全角字符按 2 个半角单位计，用于估算折行数 */
function visualWidth(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    width += code >= 0x2e80 && code <= 0xffef ? 2 : 1;
  }
  return width;
}

const CHARS_PER_LINE = 92;

/**
 * 粗略估算一段 Markdown 在阅读模式下的渲染高度（像素）：用于大文档渐进渲染时为屏幕外分块提供
 * contain-intrinsic-size，避免滚动条高度失真；首块会以真实测量高度做比例校准。
 */
export function estimateMarkdownHeight(source: string): number {
  if (!source) return 0;
  const lines = source.split('\n');
  let height = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let prevWasText = false;
  for (const line of lines) {
    const fence = line.match(FENCE_RE);
    if (fence) {
      const ch = fence[1][0];
      const len = fence[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
        height += 62; // 代码头 + 上下内边距
      } else if (fenceChar === ch && len >= fenceLen && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)) {
        inFence = false;
      }
      prevWasText = false;
      continue;
    }
    if (inFence) {
      height += 21.5 * Math.max(1, Math.ceil(visualWidth(line) / 108));
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) {
      if (prevWasText) height += 12;
      prevWasText = false;
      continue;
    }
    if (/^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(line)) {
      continue; // 表格对齐分隔行不渲染
    }
    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      height += 43 * Math.max(1, Math.ceil(visualWidth(line) / 118));
      prevWasText = true;
      continue;
    }
    const heading = /^ {0,3}(#{1,6})[ \t]+/.exec(line);
    if (heading) {
      const sizes = [0, 60, 50, 44, 38, 34, 30];
      height += sizes[heading[1].length] + 14;
      prevWasText = true;
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      height += 30 + 28 * Math.max(0, Math.ceil(visualWidth(line) / CHARS_PER_LINE) - 1);
      prevWasText = true;
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      height += 33 + 28 * Math.max(0, Math.ceil(visualWidth(line) / CHARS_PER_LINE) - 1);
      prevWasText = true;
      continue;
    }
    if (/^\s{0,3}(?:\[TOC\]|\[\[toc\]\])\s*$/i.test(line)) {
      height += 80;
      prevWasText = true;
      continue;
    }
    if (/^\s{0,3}(?:---|\*\*\*|___)\s*$/.test(line)) {
      height += 30;
      prevWasText = false;
      continue;
    }
    height += 28.8 * Math.max(1, Math.ceil(visualWidth(line) / CHARS_PER_LINE));
    prevWasText = true;
  }
  return Math.max(80, height);
}
