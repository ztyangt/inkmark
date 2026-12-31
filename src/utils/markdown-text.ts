/**
 * 轻量 Markdown 结构扫描工具：标题提取、frontmatter 提取、块范围计算。
 * 这些操作频繁用于大纲、阅读模式定位与块拖拽，使用行级扫描避免引入重型解析器。
 */
import type { Text } from '@codemirror/state';
import type { InkMarkHeading } from '../types';

/** 生成标题锚点 id：保留中英文数字，空白转 '-'，重复时追加序号 */
export function slugify(text: string, used?: Set<string>): string {
  const base =
    text
      .trim()
      .toLowerCase()
      .replace(/[`*_~[\]()#!]/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'section';
  if (!used) return base;
  let slug = base;
  let index = 1;
  while (used.has(slug)) slug = `${base}-${index++}`;
  used.add(slug);
  return slug;
}

/** 去掉行内 Markdown 标记得到纯文本标题 */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/==(.*?)==/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

/**
 * 提取 ATX 标题（# 开头），自动跳过 fenced code / frontmatter / 缩进代码块。
 * pos 为文档字符偏移，供编辑器定位使用。
 */
export function extractHeadings(source: string): InkMarkHeading[] {
  const headings: InkMarkHeading[] = [];
  const used = new Set<string>();
  const lines = source.split('\n');
  let offset = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let inFrontmatter = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.replace(/\r$/, '');
    if (i === 0 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      offset += raw.length + 1;
      continue;
    }
    if (inFrontmatter) {
      if (/^(---|\.\.\.)\s*$/.test(line)) inFrontmatter = false;
      offset += raw.length + 1;
      continue;
    }
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const ch = fence[1][0];
      const len = fence[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
      } else if (fenceChar === ch && len >= fenceLen && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)) {
        inFence = false;
      }
      offset += raw.length + 1;
      continue;
    }
    if (!inFence) {
      const m = line.match(/^\s{0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*\s*$/);
      if (m) {
        const text = stripInlineMarkdown(m[2]);
        headings.push({
          level: m[1].length,
          text,
          pos: offset,
          id: slugify(text, used),
        });
      }
    }
    offset += raw.length + 1;
  }
  return headings;
}

/**
 * 直接从 CodeMirror Text 提取 ATX 标题（避免为百万字文档复制整串/拆分全部行）。
 * 语义与 extractHeadings(source) 保持一致：跳过 frontmatter、围栏代码块与缩进代码块。
 */
export function extractHeadingsFromDoc(doc: Text): InkMarkHeading[] {
  const headings: InkMarkHeading[] = [];
  const used = new Set<string>();
  const lines = doc.lines;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let inFrontmatter = false;
  for (let i = 1; i <= lines; i++) {
    const lineObj = doc.line(i);
    const raw = lineObj.text;
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (i === 1 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (/^(---|\.\.\.)\s*$/.test(line)) inFrontmatter = false;
      continue;
    }
    // 快速路径：只有行首出现 ```/~~~ 才需要走围栏正则
    let firstNonSpace = 0;
    while (firstNonSpace < line.length && firstNonSpace < 4 && line[firstNonSpace] === ' ') firstNonSpace++;
    const ch = line[firstNonSpace];
    if (line[firstNonSpace] === '`' || line[firstNonSpace] === '~') {
      const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
      if (fence) {
        const fc = fence[1][0];
        const fl = fence[1].length;
        if (!inFence) {
          inFence = true;
          fenceChar = fc;
          fenceLen = fl;
        } else if (fenceChar === fc && fl >= fenceLen && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)) {
          inFence = false;
        }
        continue;
      }
    }
    if (inFence || ch !== '#') continue;
    if (firstNonSpace > 3) continue;
    const m = line.slice(firstNonSpace).match(/^(#{1,6})[ \t]+(.+?)[ \t]*#*\s*$/);
    if (m) {
      const text = stripInlineMarkdown(m[2]);
      headings.push({
        level: m[1].length,
        text,
        pos: lineObj.from,
        id: slugify(text, used),
      });
    }
  }
  return headings;
}

export interface FrontmatterBlock {
  /** 不含 --- 的原始行 */
  raw: string;
  /** 起始偏移 */
  from: number;
  /** 结束偏移（含结尾换行） */
  to: number;
  /** 简单 key: value 解析 */
  entries: Array<{ key: string; value: string; items?: string[] }>;
}

/** 解析 `[a, b, c]` 形式的行内数组值 */
function parseInlineList(value: string): string[] | null {
  const m = value.trim().match(/^\[([\s\S]*)\]$/);
  if (!m) return null;
  return m[1]
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

/** 提取文首 YAML frontmatter（仅做浅解析用于展示） */
export function extractFrontmatter(source: string): FrontmatterBlock | null {
  const m = source.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
  if (!m) return null;
  const raw = m[1];
  const entries: FrontmatterBlock['entries'] = [];
  let currentKey = '';
  for (const line of raw.split(/\r?\n/)) {
    const pair = line.match(/^([^\s:#][^:]*):\s*(.*)$/);
    if (pair) {
      currentKey = pair[1].trim();
      const value = pair[2].trim();
      const items = parseInlineList(value);
      entries.push({ key: currentKey, value, ...(items ? { items } : {}) });
    } else if (/^\s*-\s+/.test(line) && currentKey && entries.length) {
      const last = entries[entries.length - 1];
      const part = line.trim().replace(/^-\s*/, '').replace(/^['"]|['"]$/g, '');
      if (part) {
        last.items = [...(last.items || []), part];
        last.value = last.items.join(', ');
      }
    } else if (/^\s+/i.test(line) && entries.length) {
      const last = entries[entries.length - 1];
      const part = line.trim().replace(/^-\s*/, '').replace(/^['"]|['"]$/g, '');
      if (part) {
        if (last.items) {
          last.items = [...last.items, part];
          last.value = last.items.join(', ');
        } else {
          last.value = last.value ? `${last.value}, ${part}` : part;
        }
      }
    }
  }
  return { raw, from: m.index || 0, to: (m.index || 0) + m[0].length, entries };
}

/** 找到某个偏移所在的顶层块（用空行分隔）的起止行号 */
export function findBlockRange(source: string, pos: number): { fromLine: number; toLine: number; from: number; to: number } {
  const lines = source.split('\n');
  let targetLine = 0;
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const end = offset + lines[i].length;
    // 行内容范围 [offset, end]；换行后的下一位置 end+1 属于下一行
    if (pos >= offset && pos <= end) {
      targetLine = i;
      break;
    }
    offset = end + 1;
  }
  // 空行视为单独块
  if (!lines[targetLine]?.trim()) {
    const from = lines.slice(0, targetLine).reduce((sum, l) => sum + l.length + 1, 0);
    return { fromLine: targetLine, toLine: targetLine, from, to: from + (lines[targetLine]?.length || 0) };
  }
  let fromLine = targetLine;
  let toLine = targetLine;
  // 若在 fenced code 中，扩展到整个围栏
  let fenceStart = -1;
  let inFence = false;
  let fenceChar = '';
  for (let i = 0; i <= targetLine; i++) {
    const m = lines[i].match(/^\s{0,3}(`{3,}|~{3,})/);
    if (m) {
      if (!inFence) {
        inFence = true;
        fenceChar = m[1][0];
        fenceStart = i;
      } else if (m[1][0] === fenceChar) {
        inFence = false;
        fenceStart = -1;
      }
    }
  }
  if (inFence && fenceStart >= 0) {
    fromLine = fenceStart;
    let end = lines.length - 1;
    for (let i = targetLine + 1; i < lines.length; i++) {
      const m = lines[i].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (m && m[1][0] === fenceChar) {
        end = i;
        break;
      }
    }
    toLine = end;
  } else {
    while (fromLine > 0 && lines[fromLine - 1].trim()) fromLine--;
    while (toLine < lines.length - 1 && lines[toLine + 1].trim()) toLine++;
  }
  const from = lines.slice(0, fromLine).reduce((sum, l) => sum + l.length + 1, 0);
  const to =
    lines.slice(0, toLine + 1).reduce((sum, l) => sum + l.length + 1, 0) - 1;
  return { fromLine, toLine, from, to };
}
