/**
 * 文档整理操作：
 * 整理中文排版 / 删除行尾空白 / 压缩连续空行 / 去除空行 / 表格前后补空行。
 * 所有操作都跳过 frontmatter、围栏代码块与公式块，并通过 CodeMirror Transaction 提交（可撤销）。
 */
import type { EditorView } from '@codemirror/view';
import type { Text } from '@codemirror/state';

interface LineInfo {
  text: string;
  from: number;
  to: number;
  /** 受保护行（frontmatter / 代码块 / 公式块）不参与整理 */
  protected: boolean;
}

function collectLines(doc: Text): LineInfo[] {
  const count = doc.lines;
  const raw: string[] = [];
  for (let n = 1; n <= count; n++) raw.push(doc.line(n).text);
  const prot = new Array<boolean>(count).fill(false);
  let i = 0;
  // frontmatter
  if (raw[0]?.trim() === '---') {
    let j = 1;
    const limit = Math.min(count, 200);
    while (j < limit && !/^(---|\.\.\.)\s*$/.test(raw[j])) j++;
    if (j < limit) {
      for (let k = 0; k <= j; k++) prot[k] = true;
      i = j + 1;
    }
  }
  for (; i < count; i++) {
    const line = raw[i];
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const ch = fence[1][0];
      const len = fence[1].length;
      let j = i + 1;
      for (; j < count; j++) {
        const close = raw[j].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === ch && close[1].length >= len) break;
      }
      const end = j < count ? j : count - 1;
      for (let k = i; k <= end; k++) prot[k] = true;
      i = end;
      continue;
    }
    const trimmed = line.trim();
    if (trimmed.startsWith('$$') && !(trimmed.length > 4 && trimmed.endsWith('$$'))) {
      let j = i + 1;
      for (; j < count; j++) if (raw[j].includes('$$')) break;
      const end = j < count ? j : count - 1;
      for (let k = i; k <= end; k++) prot[k] = true;
      i = end;
    }
  }
  const lines: LineInfo[] = [];
  for (let n = 1; n <= count; n++) {
    const line = doc.line(n);
    lines.push({ text: raw[n - 1], from: line.from, to: line.to, protected: prot[n - 1] });
  }
  return lines;
}

/** 用新的行文本数组提交差异（仅替换变化的行） */
function applyTextEdits(view: EditorView, lines: LineInfo[], next: string[]): boolean {
  const changes: Array<{ from: number; to: number; insert: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    if (next[i] !== lines[i].text) {
      changes.push({ from: lines[i].from, to: lines[i].to, insert: next[i] });
    }
  }
  if (!changes.length) return false;
  view.dispatch({ changes, scrollIntoView: true, userEvent: 'input.tidy' });
  view.focus();
  return true;
}

/** 删除指定行（连同换行符），同时提交其它行的文本修改 */
function applyRemovalAndEdits(
  view: EditorView,
  lines: LineInfo[],
  next: string[],
  remove: boolean[],
): boolean {
  const changes: Array<{ from: number; to: number; insert: string }> = [];
  const doc = view.state.doc;
  const total = lines.length;
  for (let i = 0; i < total; i++) {
    if (!remove[i] && next[i] !== lines[i].text) {
      changes.push({ from: lines[i].from, to: lines[i].to, insert: next[i] });
    }
  }
  let i = 0;
  while (i < total) {
    if (!remove[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < total && remove[j + 1]) j++;
    if (i === 0) {
      const to = j + 1 < total ? doc.line(j + 2).from : doc.line(total).to;
      changes.push({ from: 0, to, insert: '' });
    } else {
      changes.push({ from: lines[i].from - 1, to: lines[j].to, insert: '' });
    }
    i = j + 1;
  }
  if (!changes.length) return false;
  changes.sort((a, b) => a.from - b.from);
  view.dispatch({ changes, scrollIntoView: true, userEvent: 'input.tidy' });
  view.focus();
  return true;
}

/** 删除行尾空白 */
export function trimTrailingWhitespace(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const lines = collectLines(view.state.doc);
  const next = lines.map((line) => (line.protected ? line.text : line.text.replace(/[ \t]+$/, '')));
  return applyTextEdits(view, lines, next);
}

/** 压缩连续空行：多个连续空行合并为一个 */
export function collapseBlankLines(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const lines = collectLines(view.state.doc);
  const next: string[] = [];
  const remove: boolean[] = [];
  let blankRun = 0;
  for (const line of lines) {
    const blank = !line.protected && line.text.trim() === '';
    if (blank) {
      blankRun++;
      if (blankRun > 1) {
        next.push(line.text);
        remove.push(true);
        continue;
      }
    } else {
      blankRun = 0;
    }
    next.push(line.text);
    remove.push(false);
  }
  return applyRemovalAndEdits(view, lines, next, remove);
}

/** 去除空行：删除所有（受保护区域之外的）空行 */
export function removeBlankLines(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const lines = collectLines(view.state.doc);
  const next: string[] = [];
  const remove: boolean[] = [];
  for (const line of lines) {
    const blank = !line.protected && line.text.trim() === '';
    next.push(line.text);
    remove.push(blank);
  }
  if (remove.every(Boolean)) return false;
  return applyRemovalAndEdits(view, lines, next, remove);
}

/** 表格前后补空行 */
export function padTables(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const doc = view.state.doc;
  const lines = collectLines(doc);
  const changes: Array<{ from: number; to: number; insert: string }> = [];
  const delimRe = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;
  for (let i = 0; i + 1 < lines.length; i++) {
    const header = lines[i];
    const delim = lines[i + 1];
    if (header.protected || delim.protected) continue;
    if (!header.text.includes('|') || !delimRe.test(delim.text)) continue;
    // 表格结束行
    let end = i + 1;
    while (end + 1 < lines.length && !lines[end + 1].protected && lines[end + 1].text.trim() && lines[end + 1].text.includes('|')) {
      end++;
    }
    if (i > 0 && lines[i - 1].text.trim() !== '') {
      changes.push({ from: header.from, to: header.from, insert: '\n' });
    }
    if (end + 1 < lines.length && lines[end + 1].text.trim() !== '') {
      const nextLine = doc.line(end + 2);
      changes.push({ from: nextLine.from, to: nextLine.from, insert: '\n' });
    }
    i = end;
  }
  if (!changes.length) return false;
  view.dispatch({ changes, scrollIntoView: true, userEvent: 'input.tidy' });
  view.focus();
  return true;
}

const CJK = '\\u3400-\\u9fff\\uf900-\\ufaff';
const CJK_LATIN_RE = new RegExp(`([${CJK}])([A-Za-z0-9])`, 'g');
const LATIN_CJK_RE = new RegExp(`([A-Za-z0-9])([${CJK}])`, 'g');
const SPACE_BEFORE_FULLWIDTH_RE = /\s+([，。！？；：、）】》」』”’])/g;
const SPACE_AFTER_FULLWIDTH_RE = /([（【《「『“‘])\s+/g;
const SPACE_AFTER_PUNCT_RE = /([，。！？；：、）】》」』”’])\s+/g;
const MULTI_SPACE_RE = /[ \t]{2,}/g;

function tidyInlineSegment(segment: string): string {
  return segment
    .replace(CJK_LATIN_RE, '$1 $2')
    .replace(LATIN_CJK_RE, '$1 $2')
    .replace(SPACE_BEFORE_FULLWIDTH_RE, '$1')
    .replace(SPACE_AFTER_FULLWIDTH_RE, '$1')
    .replace(SPACE_AFTER_PUNCT_RE, '$1')
    .replace(MULTI_SPACE_RE, ' ');
}

function tidyTypographyLine(text: string): string {
  // 保留行尾空白（由「删除行尾空白」单独处理），行内代码保持原样
  const trailMatch = text.match(/[ \t]+$/);
  const trail = trailMatch ? trailMatch[0] : '';
  const body = trail ? text.slice(0, -trail.length) : text;
  const parts = body.split(/(`+[^`]*`+)/g);
  return parts.map((part, index) => (index % 2 === 1 ? part : tidyInlineSegment(part))).join('') + trail;
}

/** 整理中文排版：中英文之间补空格、去除全角标点两侧空格、压缩连续空格 */
export function tidyChineseTypography(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const lines = collectLines(view.state.doc);
  const next = lines.map((line) => (line.protected ? line.text : tidyTypographyLine(line.text)));
  return applyTextEdits(view, lines, next);
}
