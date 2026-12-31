/**
 * Markdown 表格解析 / 序列化工具（被实时预览的表格 Widget 与命令复用）
 * 支持对齐、首尾竖线省略、单元格内转义竖线 \|。
 */

export type TableAlign = 'left' | 'center' | 'right' | 'none';

export interface MarkdownTableData {
  /** 第一行为表头 */
  rows: string[][];
  aligns: TableAlign[];
}

/** 按未转义的 | 拆分一行 */
export function splitTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  let escaped = false;
  for (const ch of text) {
    if (escaped) {
      current += ch;
      escaped = false;
    } else if (ch === '\\') {
      current += ch;
      escaped = true;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells.map((cell) => cell.replace(/\\\|/g, '|'));
}

/** 判断一行是否为表格分隔行 | --- | :---: | */
export function isTableDelimiter(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  if (!cells.length) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
}

/** 解析对齐分隔行 */
export function parseAligns(line: string): TableAlign[] {
  return splitTableRow(line).map((cell) => {
    const v = cell.trim();
    const left = v.startsWith(':');
    const right = v.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return 'none';
  });
}

/** 序列化对齐为分隔行单元格 */
function alignToMarker(align: TableAlign): string {
  switch (align) {
    case 'left':
      return ':---';
    case 'center':
      return ':---:';
    case 'right':
      return '---:';
    default:
      return '---';
  }
}

/** 解析 Markdown 表格文本 */
export function parseMarkdownTable(source: string): MarkdownTableData | null {
  const lines = source.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return null;
  if (!isTableDelimiter(lines[1])) return null;
  const header = splitTableRow(lines[0]);
  const aligns = parseAligns(lines[1]);
  const colCount = Math.max(header.length, aligns.length);
  const normalize = (cells: string[]): string[] => {
    const out = cells.slice(0, colCount);
    while (out.length < colCount) out.push('');
    return out;
  };
  const rows = [normalize(header)];
  for (let i = 2; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    rows.push(normalize(splitTableRow(lines[i])));
  }
  const finalAligns: TableAlign[] = [];
  for (let i = 0; i < colCount; i++) finalAligns.push(aligns[i] || 'none');
  return { rows, aligns: finalAligns };
}

/** 把单元格内容清理为单行并转义竖线 */
function escapeCell(value: string): string {
  return value.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|').trim();
}

/** 序列化表格为 Markdown；padEmpty 用于新建空表格时保持默认列宽 */
export function serializeMarkdownTable(data: MarkdownTableData, padEmpty = false): string {
  const colCount = Math.max(1, data.rows[0]?.length || 1, data.aligns.length);
  const normalize = (cells: string[]) => {
    const out = cells.slice(0, colCount).map((c) => escapeCell(c || ''));
    while (out.length < colCount) out.push('');
    return padEmpty ? out.map((c) => (c ? c.padEnd(3, ' ') : '   ')) : out;
  };
  const header = normalize(data.rows[0] || []);
  const alignRow = Array.from({ length: colCount }, (_, i) => alignToMarker(data.aligns[i] || 'none'));
  const body = data.rows.slice(1).map(normalize);
  const renderRow = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [renderRow(header), `| ${alignRow.join(' | ')} |`, ...body.map(renderRow)].join('\n');
}

/** 新建一个空表格（默认 2 列 3 行；blank 为 true 时所有单元格留空） */
export function createEmptyTable(rows = 3, cols = 2, blank = false): string {
  const data: MarkdownTableData = {
    rows: Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => (blank ? ' ' : r === 0 ? `标题 ${c + 1}` : ' ')),
    ),
    aligns: Array.from({ length: cols }, () => 'none'),
  };
  return serializeMarkdownTable(data, blank);
}
