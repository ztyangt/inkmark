/**
 * AI 文档工具纯函数：搜索 / 替换 / 检查 / 整理（不依赖 CodeMirror / DOM，便于单测）。
 */

export interface DocumentSearchMatch {
  line: number;
  column: number;
  from: number;
  to: number;
  match: string;
  text: string;
}

export interface DocumentSearchResult {
  query: string;
  total: number;
  returned: number;
  truncated: boolean;
  matches: DocumentSearchMatch[];
}

export interface SearchOptions {
  regex?: unknown;
  caseSensitive?: unknown;
  limit?: unknown;
}

const DEFAULT_SEARCH_LIMIT = 50;
const MAX_SEARCH_LIMIT = 200;
const MAX_SEARCH_SCAN_MATCHES = 10_000;

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function compilePattern(query: string, regex: boolean, caseSensitive: boolean): RegExp {
  const source = regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(source, caseSensitive ? 'g' : 'gi');
}

function previewLine(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > 160 ? `${trimmed.slice(0, 160)}…` : trimmed;
}

/** 按行搜索文档，返回 1 起始行号/列号、绝对偏移与匹配行预览 */
export function searchDocumentContent(
  doc: string,
  query: string,
  options: SearchOptions = {},
): { result?: DocumentSearchResult; error?: string } {
  const needle = typeof query === 'string' ? query : '';
  if (!needle) return { error: 'The "query" argument must be a non-empty string.' };
  const isRegex = options.regex === true;
  const caseSensitive = options.caseSensitive === true;
  let re: RegExp;
  try {
    re = compilePattern(needle, isRegex, caseSensitive);
  } catch (error) {
    return { error: `Invalid regular expression: ${error instanceof Error ? error.message : String(error)}` };
  }
  const limit = clampInt(options.limit, DEFAULT_SEARCH_LIMIT, 1, MAX_SEARCH_LIMIT);
  const source = typeof doc === 'string' ? doc : '';
  const lines = source.split('\n');
  const matches: DocumentSearchMatch[] = [];
  let total = 0;
  let lineFrom = 0;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const text = lines[lineIndex];
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text))) {
      if (!match[0].length) {
        re.lastIndex++;
        if (re.lastIndex > text.length) break;
        continue;
      }
      total++;
      if (matches.length < limit) {
        matches.push({
          line: lineIndex + 1,
          column: match.index + 1,
          from: lineFrom + match.index,
          to: lineFrom + match.index + match[0].length,
          match: match[0],
          text: previewLine(text),
        });
      }
      if (total >= MAX_SEARCH_SCAN_MATCHES) break;
      if (!isRegex && re.lastIndex === match.index) re.lastIndex++;
    }
    lineFrom += text.length + 1;
    if (total >= MAX_SEARCH_SCAN_MATCHES) break;
  }
  return {
    result: {
      query: needle,
      total,
      returned: matches.length,
      truncated: total > matches.length,
      matches,
    },
  };
}

/** 全文替换（默认全部替换；plain 模式按字面量替换，regex 模式支持 $1 捕获组） */
export function replaceDocumentContent(
  doc: string,
  query: string,
  replacement: string,
  options: { regex?: unknown; caseSensitive?: unknown; all?: unknown } = {},
): { content?: string; replacements?: number; error?: string } {
  const needle = typeof query === 'string' ? query : '';
  if (!needle) return { error: 'The "query" argument must be a non-empty string.' };
  if (typeof replacement !== 'string') return { error: 'The "replacement" argument must be a string.' };
  const isRegex = options.regex === true;
  const caseSensitive = options.caseSensitive === true;
  let re: RegExp;
  try {
    re = compilePattern(needle, isRegex, caseSensitive);
    if (options.all === false) re = new RegExp(re.source, re.flags.replace('g', ''));
  } catch (error) {
    return { error: `Invalid regular expression: ${error instanceof Error ? error.message : String(error)}` };
  }
  let replacements = 0;
  const source = typeof doc === 'string' ? doc : '';
  const next = source.replace(re, (...args) => {
    replacements++;
    if (!isRegex) return replacement;
    // 回调节奏：匹配文本、捕获组...、offset、string；将 $1/FORM 替换为捕获组
    const groups = args.slice(0, -2);
    return replacement.replace(/\$(\$|\d{1,2})/g, (token, key: string) => {
      if (key === '$') return '$';
      const index = Number(key);
      const value = groups[index];
      return value === undefined ? token : value;
    });
  });
  return { content: next, replacements };
}

export interface DocumentIssue {
  severity: 'error' | 'warning';
  kind: string;
  line?: number;
  message: string;
}

/** 文档结构检查：标题层级跳跃 / 重复标题 / 空标题 / 空链接与图片 / 未闭合代码围栏 / 连续空行 */
export function analyzeDocument(doc: string): { issues: DocumentIssue[]; counts: Record<string, number> } {
  const source = typeof doc === 'string' ? doc : '';
  const lines = source.split('\n');
  const issues: DocumentIssue[] = [];
  const headingTitles = new Map<string, number>();
  let fence: { char: string; len: number; line: number } | null = null;
  let previousHeadingLevel = 0;
  let blankRun = 0;

  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const lineNo = i + 1;
    const fenceMatch = text.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const close = text.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) fence = null;
      blankRun = 0;
      continue;
    }
    if (fenceMatch) {
      fence = { char: fenceMatch[1][0], len: fenceMatch[1].length, line: lineNo };
      blankRun = 0;
      continue;
    }

    if (!text.trim()) {
      blankRun++;
      if (blankRun >= 3) {
        // 只报告一次连续空行块的末尾即可，避免刷屏
        if (blankRun === 3) {
          issues.push({ severity: 'warning', kind: 'blank-lines', line: lineNo, message: '连续 3 行及以上空行' });
        }
      }
      continue;
    }
    blankRun = 0;

    const heading = text.match(/^\s{0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/);
    if (heading) {
      const level = heading[1].length;
      const title = (heading[2] || '').replace(/[ \t]+#+$/, '').trim();
      if (!title) {
        issues.push({ severity: 'warning', kind: 'empty-heading', line: lineNo, message: `空标题 H${level}` });
      } else {
        if (previousHeadingLevel > 0 && level - previousHeadingLevel > 1) {
          issues.push({
            severity: 'warning',
            kind: 'heading-jump',
            line: lineNo,
            message: `标题层级从 H${previousHeadingLevel} 跳到 H${level}`,
          });
        }
        const key = title.toLowerCase();
        const prev = headingTitles.get(key);
        if (prev) {
          issues.push({
            severity: 'warning',
            kind: 'duplicate-heading',
            line: lineNo,
            message: `标题「${title}」与第 ${prev} 行重复`,
          });
        } else {
          headingTitles.set(key, lineNo);
        }
      }
      previousHeadingLevel = level;
    }

    const linkRe = /!?\[[^\]]*\]\(\s*(?:<[^>]*>)?\s*\)/g;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRe.exec(text))) {
      issues.push({
        severity: 'warning',
        kind: 'empty-link',
        line: lineNo,
        message: `空链接或图片地址：${linkMatch[0].slice(0, 40)}`,
      });
    }
  }
  if (fence) {
    issues.push({
      severity: 'error',
      kind: 'unclosed-fence',
      line: fence.line,
      message: '代码围栏未闭合',
    });
  }
  const counts: Record<string, number> = {};
  for (const issue of issues) counts[issue.kind] = (counts[issue.kind] || 0) + 1;
  return { issues, counts };
}

interface ProtectedLine {
  text: string;
  protected: boolean;
}

function collectProtectedLines(source: string): ProtectedLine[] {
  const lines = source.split('\n');
  const out: ProtectedLine[] = lines.map((text) => ({ text, protected: false }));
  let i = 0;
  if (lines[0]?.trim() === '---') {
    for (let j = 1; j < lines.length; j++) {
      if (/^(---|\.\.\.)\s*$/.test(lines[j])) {
        for (let k = 0; k <= j; k++) out[k].protected = true;
        i = j + 1;
        break;
      }
    }
  }
  for (; i < lines.length; i++) {
    const fence = lines[i].match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const ch = fence[1][0];
      const len = fence[1].length;
      let j = i + 1;
      for (; j < lines.length; j++) {
        const close = lines[j].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === ch && close[1].length >= len) break;
      }
      const end = j < lines.length ? j : lines.length - 1;
      for (let k = i; k <= end; k++) out[k].protected = true;
      i = end;
      continue;
    }
    const trimmed = lines[i].trim();
    if (trimmed === '$$' || trimmed === '\\[') {
      const close = trimmed === '$$' ? '$$' : '\\]';
      let j = i + 1;
      for (; j < lines.length; j++) if (lines[j].trim().endsWith(close)) break;
      const end = j < lines.length ? j : lines.length - 1;
      for (let k = i; k <= end; k++) out[k].protected = true;
      i = end;
    }
  }
  return out;
}

const CJK = '\\u3400-\\u9fff\\uf900-\\ufaff';
const TIDY_RULES: Array<[RegExp, string]> = [
  [new RegExp(`([${CJK}])([A-Za-z0-9])`, 'g'), '$1 $2'],
  [new RegExp(`([A-Za-z0-9])([${CJK}])`, 'g'), '$1 $2'],
  [/\s+([，。！？；：、）】》」』”’])/g, '$1'],
  [/([（【《「『“‘])\s+/g, '$1'],
  [/([，。！？；：、）】》」』”’])\s+/g, '$1'],
  [/[ \t]{2,}/g, ' '],
];

function tidyTypographyLine(text: string): string {
  const trailMatch = text.match(/[ \t]+$/);
  const trail = trailMatch ? trailMatch[0] : '';
  const body = trail ? text.slice(0, -trail.length) : text;
  const parts = body.split(/(`+[^`]*`+)/g);
  return parts
    .map((part, index) =>
      index % 2 === 1
        ? part
        : TIDY_RULES.reduce((acc, [re, replacement]) => acc.replace(re, replacement), part),
    )
    .join('') + trail;
}

export interface TidyOptions {
  trimTrailing?: unknown;
  collapseBlank?: unknown;
  removeBlank?: unknown;
  chineseTypography?: unknown;
  padTables?: unknown;
}

/** 文档整理（纯文本）：默认整理中文排版 + 删除行尾空白 + 压缩连续空行 + 表格前后补空行 */
export function tidyDocumentText(doc: string, options: TidyOptions = {}): { content: string; changed: boolean } {
  const source = typeof doc === 'string' ? doc : '';
  const doTrim = options.trimTrailing !== false;
  const doCollapse = options.collapseBlank !== false;
  const doRemove = options.removeBlank === true;
  const doTypography = options.chineseTypography !== false;
  const doPadTables = options.padTables !== false;

  let lines = collectProtectedLines(source);
  lines = lines.map((line) => {
    if (line.protected) return line;
    let text = line.text;
    if (doTypography) text = tidyTypographyLine(text);
    if (doTrim) text = text.replace(/[ \t]+$/, '');
    return { ...line, text };
  });

  let out: ProtectedLine[] = [];
  let blankRun = 0;
  for (const line of lines) {
    const blank = !line.protected && line.text.trim() === '';
    if (blank) {
      if (doRemove) continue;
      blankRun++;
      if (doCollapse && blankRun > 1) continue;
      out.push(line);
    } else {
      blankRun = 0;
      out.push(line);
    }
  }

  if (doPadTables) {
    const padded: ProtectedLine[] = [];
    const delimRe = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;
    for (let i = 0; i < out.length; i++) {
      const header = out[i];
      const delim = out[i + 1];
      if (!delim || header.protected || delim.protected || !header.text.includes('|') || !delimRe.test(delim.text)) {
        padded.push(header);
        continue;
      }
      if (padded.length && padded[padded.length - 1].text.trim() !== '') padded.push({ text: '', protected: false });
      padded.push(header, delim);
      let end = i + 1;
      while (
        end + 1 < out.length &&
        !out[end + 1].protected &&
        out[end + 1].text.trim() &&
        out[end + 1].text.includes('|')
      ) {
        end++;
        padded.push(out[end]);
      }
      const next = out[end + 1];
      if (next && next.text.trim() !== '') padded.push({ text: '', protected: false });
      i = end;
    }
    out = padded;
  }

  const content = out.map((line) => line.text).join('\n');
  return { content, changed: content !== source };
}
