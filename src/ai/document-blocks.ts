/**
 * Markdown 顶层内容块扫描与定位（供 AI 编辑器工具使用）：
 * - 把文档切分为顶层块（标题 / 段落 / 列表 / 引用 / 标注 / 文件块 / 代码 / 表格 / 公式 / 图片 / 视频等）
 * - 支持按块索引或标题（整个章节范围）定位读取与编辑
 * - 纯函数实现，不依赖 CodeMirror / DOM，便于单测与复用
 */
export type AiDocumentBlockKind =
  | 'frontmatter'
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'quote'
  | 'callout'
  | 'file'
  | 'code'
  | 'diagram'
  | 'math'
  | 'table'
  | 'image'
  | 'video'
  | 'hr'
  | 'other';

export interface AiDocumentBlock {
  /** 0 起始的顶层块索引（与 list_document_blocks 返回顺序一致） */
  index: number;
  kind: AiDocumentBlockKind;
  /** 标题层级（仅 heading） */
  level?: number;
  /** 标题文字 / 标注标题 / 代码语言等 */
  title?: string;
  /** 起始行号（1 起始） */
  startLine: number;
  /** 结束行号（1 起始，闭区间） */
  endLine: number;
  /** 块在文档中的字符起点（含） */
  from: number;
  /** 块在文档中的字符终点（不含） */
  to: number;
  /** 单行折叠预览（最多 100 字符） */
  preview: string;
}

export interface AiBlockTarget {
  index?: number;
  heading?: string;
}

export interface AiResolvedBlock {
  block: AiDocumentBlock;
  from: number;
  to: number;
  /** 是否按标题匹配到整个章节范围 */
  section: boolean;
  /** 章节包含的顶层块数量（仅 section 时有意义） */
  blockCount: number;
}

interface DocLine {
  text: string;
  from: number;
  to: number;
}

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const HEADING_RE = /^\s{0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const HR_RE = /^\s{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const LIST_RE = /^\s{0,3}(?:[-*+]|\d+[.)])[ \t]+/;
const QUOTE_RE = /^\s{0,3}>/;
const TABLE_DELIM_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const FILE_LINE_RE = /^\s{0,3}>\s*\[!FILE\]/i;
const CALLOUT_LINE_RE = /^\s{0,3}>\s*\[![A-Za-z0-9_-]+\][+-]?[ \t]*(.*)$/;
const IMAGE_LINE_RE = /^\s{0,3}!\[.*\]\(.*\)\s*$/;
const VIDEO_LINE_RE = /^\s{0,3}@video\[/i;

function splitLines(doc: string): DocLine[] {
  const out: DocLine[] = [];
  let pos = 0;
  for (const text of doc.split('\n')) {
    out.push({ text, from: pos, to: pos + text.length });
    pos += text.length + 1;
  }
  return out;
}

function isBlank(text: string): boolean {
  return !text.trim();
}

function isTableStart(lines: DocLine[], index: number): boolean {
  const line = lines[index]?.text || '';
  if (!line.includes('|')) return false;
  const next = lines[index + 1]?.text;
  return !!next && TABLE_DELIM_RE.test(next);
}

function startsNewBlock(lines: DocLine[], index: number): boolean {
  const text = lines[index]?.text || '';
  if (isBlank(text)) return true;
  if (FENCE_RE.test(text) || HEADING_RE.test(text) || HR_RE.test(text)) return true;
  if (QUOTE_RE.test(text) || LIST_RE.test(text) || VIDEO_LINE_RE.test(text) || IMAGE_LINE_RE.test(text)) return true;
  const trimmed = text.trim();
  if (trimmed === '$$' || trimmed === '\\[') return true;
  return isTableStart(lines, index);
}

function collapsePreview(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  return text.length > 100 ? `${text.slice(0, 100)}…` : text;
}

/** 扫描文档顶层块（忽略空行） */
export function scanDocumentBlocks(doc: string): AiDocumentBlock[] {
  const lines = splitLines(doc || '');
  const blocks: AiDocumentBlock[] = [];
  let index = 0;

  const push = (
    kind: AiDocumentBlockKind,
    start: number,
    end: number,
    extra: { level?: number; title?: string } = {},
  ) => {
    const from = lines[start].from;
    const to = lines[end].to;
    blocks.push({
      index: index++,
      kind,
      ...extra,
      startLine: start + 1,
      endLine: end + 1,
      from,
      to,
      preview: collapsePreview(doc.slice(from, to)),
    });
  };

  let i = 0;
  while (i < lines.length) {
    const text = lines[i].text;
    if (isBlank(text)) {
      i++;
      continue;
    }

    // YAML frontmatter（仅文首）
    if (i === 0 && text.trim() === '---') {
      let end = -1;
      for (let j = 1; j < lines.length; j++) {
        if (lines[j].text.trim() === '---') {
          end = j;
          break;
        }
      }
      if (end > 0) {
        push('frontmatter', i, end);
        i = end + 1;
        continue;
      }
    }

    // 围栏代码 / 图表
    const fence = text.match(FENCE_RE);
    if (fence) {
      const marker = fence[1];
      const char = marker[0] === '`' ? '`' : '~';
      const lang = (fence[2] || '').trim().split(/\s+/)[0].toLowerCase();
      const closeRe = new RegExp(`^\\s{0,3}${char}{${marker.length},}\\s*$`);
      let end = lines.length - 1;
      for (let j = i + 1; j < lines.length; j++) {
        if (closeRe.test(lines[j].text)) {
          end = j;
          break;
        }
      }
      const kind: AiDocumentBlockKind = ['mermaid', 'flow', 'sequence'].includes(lang) ? 'diagram' : 'code';
      push(kind, i, end, lang ? { title: lang } : {});
      i = end + 1;
      continue;
    }

    // 块级公式 $$ ... $$ / \[ ... \]
    const trimmed = text.trim();
    if (trimmed === '$$' || trimmed === '\\[') {
      const close = trimmed === '$$' ? '$$' : '\\]';
      let end = lines.length - 1;
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].text.trim().endsWith(close)) {
          end = j;
          break;
        }
      }
      push('math', i, end);
      i = end + 1;
      continue;
    }

    // 标题（单行）
    const heading = text.match(HEADING_RE);
    if (heading) {
      push('heading', i, i, { level: heading[1].length, title: heading[2].replace(/\\s+/g, ' ').trim() });
      i++;
      continue;
    }

    // 分隔线
    if (HR_RE.test(text)) {
      push('hr', i, i);
      i++;
      continue;
    }

    // 文件块（单行）
    if (FILE_LINE_RE.test(text)) {
      const title = text.replace(/^\s{0,3}>\s*\[!FILE\]\s*/i, '').trim();
      push('file', i, i, title ? { title } : {});
      i++;
      continue;
    }

    // 引用块 / 标注
    if (QUOTE_RE.test(text)) {
      let end = i;
      let j = i + 1;
      while (j < lines.length && QUOTE_RE.test(lines[j].text)) {
        end = j;
        j++;
      }
      const callout = text.match(CALLOUT_LINE_RE);
      if (callout) {
        const title = (callout[1] || '').replace(/\s+/g, ' ').trim();
        push('callout', i, end, title ? { title } : {});
      } else {
        push('quote', i, end);
      }
      i = end + 1;
      continue;
    }

    // 表格
    if (isTableStart(lines, i)) {
      let end = i + 1;
      while (end + 1 < lines.length && lines[end + 1].text.includes('|') && !isBlank(lines[end + 1].text)) {
        end++;
      }
      push('table', i, end);
      i = end + 1;
      continue;
    }

    // 列表（含嵌套 / 续行；空行仅在后续仍是列表项/缩进时并入）
    if (LIST_RE.test(text)) {
      let end = i;
      let j = i + 1;
      while (j < lines.length) {
        const line = lines[j].text;
        if (isBlank(line)) {
          j++;
          continue;
        }
        const isListLine = LIST_RE.test(line);
        const isIndented = /^(?:\t| {2,})\S/.test(line);
        if (isListLine || isIndented) {
          end = j;
          j++;
          continue;
        }
        break;
      }
      push('list', i, end);
      i = end + 1;
      continue;
    }

    // 图片 / 视频单行块
    if (IMAGE_LINE_RE.test(text)) {
      push('image', i, i);
      i++;
      continue;
    }
    if (VIDEO_LINE_RE.test(text)) {
      push('video', i, i);
      i++;
      continue;
    }

    // 段落（连续非空行，遇到新块起始行停止）
    let end = i;
    let j = i + 1;
    while (j < lines.length && !startsNewBlock(lines, j)) {
      end = j;
      j++;
    }
    push('paragraph', i, end);
    i = end + 1;
  }

  return blocks;
}

/** 解析 block 工具目标参数（index 或 heading 二选一） */
export function parseBlockTarget(
  raw: { index?: unknown; heading?: unknown },
): { target: AiBlockTarget } | { error: string } {
  const hasHeading = typeof raw.heading === 'string' && raw.heading.trim().length > 0;
  const hasIndex = typeof raw.index === 'number' && Number.isFinite(raw.index);
  if (hasHeading) return { target: { heading: (raw.heading as string).trim() } };
  if (hasIndex) {
    const index = Math.trunc(raw.index as number);
    if (index < 0) return { error: 'The "index" argument must be a non-negative integer.' };
    return { target: { index } };
  }
  return { error: 'Provide either "index" (from list_document_blocks) or "heading" (heading text).' };
}

/** 按块索引或标题定位块/章节范围 */
export function resolveDocumentBlock(
  blocks: AiDocumentBlock[],
  target: AiBlockTarget,
): { resolved: AiResolvedBlock } | { error: string } {
  if (target.heading) {
    const query = target.heading.trim().toLowerCase();
    const headings = blocks.filter((block) => block.kind === 'heading');
    const exact = headings.find((block) => (block.title || '').toLowerCase() === query);
    const matched =
      exact ||
      headings.find((block) => (block.title || '').toLowerCase().includes(query)) ||
      headings.find((block) => query.includes((block.title || '').toLowerCase()));
    if (!matched) {
      const available = headings.slice(0, 20).map((block) => block.title).filter(Boolean);
      return {
        error: available.length
          ? `No heading matched "${target.heading}". Available headings: ${available.join(' / ')}`
          : `No heading matched "${target.heading}". The document has no headings.`,
      };
    }
    const level = matched.level || 1;
    let last = matched;
    let count = 1;
    for (const next of blocks) {
      if (next.index <= matched.index) continue;
      if (next.kind === 'heading' && (next.level || 1) <= level) break;
      last = next;
      count++;
    }
    return {
      resolved: {
        block: matched,
        from: matched.from,
        to: last.to,
        section: true,
        blockCount: count,
      },
    };
  }

  const index = target.index ?? 0;
  const block = blocks.find((item) => item.index === index);
  if (!block) {
    return {
      error: `Block index ${index} is out of range (document has ${blocks.length} blocks, valid 0–${blocks.length - 1}).`,
    };
  }
  return {
    resolved: {
      block,
      from: block.from,
      to: block.to,
      section: false,
      blockCount: 1,
    },
  };
}

/**
 * 计算替换/删除块时的实际编辑范围：
 * - 非空内容：替换块/章节原文（首尾空白自行裁剪）
 * - 空内容（删除）：并入相邻一个空行，避免留下多余空行
 */
export function blockEditRange(
  doc: string,
  from: number,
  to: number,
  content: string,
): { from: number; to: number; insert: string; deleted: boolean } {
  const insert = content.trim();
  if (insert) return { from, to, insert, deleted: false };
  let deleteFrom = from;
  let deleteTo = to;
  if (doc.slice(deleteTo, deleteTo + 2) === '\n\n') {
    deleteTo += 2;
  } else if (doc.slice(deleteTo, deleteTo + 1) === '\n') {
    deleteTo += 1;
  } else if (deleteFrom >= 2 && doc.slice(deleteFrom - 2, deleteFrom) === '\n\n') {
    deleteFrom -= 2;
  } else if (deleteFrom >= 1 && doc.slice(deleteFrom - 1, deleteFrom) === '\n') {
    deleteFrom -= 1;
  }
  return { from: deleteFrom, to: deleteTo, insert: '', deleted: true };
}
