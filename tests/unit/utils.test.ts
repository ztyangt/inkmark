import { describe, expect, it } from 'vitest';
import { createEmptyTable, parseAligns, parseMarkdownTable, serializeMarkdownTable, splitTableRow } from '../../src/utils/table';
import { normalizeCalloutType, calloutColor, calloutDefaultTitle, DEFAULT_CALLOUT_COLOR } from '../../src/utils/callout';
import {
  buildFileBlockMarkdown,
  formatFileSize,
  getFileExt,
  getFileKind,
  parseFileBlockContent,
  safeFileUrl,
} from '../../src/utils/file';
import { extractFrontmatter, extractHeadings, slugify, stripInlineMarkdown } from '../../src/utils/markdown-text';
import { parseHighlightContent, highlightEmoji } from '../../src/utils/highlight';

describe('table utils', () => {
  it('拆分带转义竖线的单元格', () => {
    expect(splitTableRow('| a | b\\|c | d |')).toEqual(['a', 'b|c', 'd']);
  });

  it('解析对齐分隔行', () => {
    expect(parseAligns('| :--- | :---: | ---: | --- |')).toEqual(['left', 'center', 'right', 'none']);
  });

  it('解析并序列化表格', () => {
    const src = '| A | B |\n| :--- | ---: |\n| 1 | 2 |';
    const data = parseMarkdownTable(src);
    expect(data).not.toBeNull();
    expect(data!.rows).toEqual([
      ['A', 'B'],
      ['1', '2'],
    ]);
    expect(data!.aligns).toEqual(['left', 'right']);
    expect(serializeMarkdownTable(data!)).toBe(src);
  });

  it('生成空表格与非法输入返回 null', () => {
    expect(parseMarkdownTable('not a table')).toBeNull();
    const table = createEmptyTable(2, 3);
    expect(table.split('\n')).toHaveLength(3);
    expect(table).toContain('| --- | --- | --- |');
    expect(createEmptyTable(1, 1, true)).toContain('| --- |');
  });
});

describe('callout utils', () => {
  it('归一化别名与未知类型', () => {
    expect(normalizeCalloutType('tip')).toBe('tip');
    expect(normalizeCalloutType('hint')).toBe('tip');
    expect(normalizeCalloutType('unknown')).toBe('unknown');
    expect(normalizeCalloutType('')).toBe('note');
    expect(calloutColor('unknown')).toBe(DEFAULT_CALLOUT_COLOR);
    expect(calloutDefaultTitle('warning')).toBeTruthy();
  });
});

describe('file utils', () => {
  it('识别扩展名、大类与大小', () => {
    expect(getFileExt('Report.PDF')).toBe('pdf');
    expect(getFileKind('Report.PDF')).toBe('pdf');
    expect(getFileKind('sheet.xlsx')).toBe('excel');
    expect(getFileKind('archive.unknown')).toBe('file');
    expect(formatFileSize(1536)).toMatch(/KB/);
    expect(formatFileSize(undefined)).toBe('');
  });

  it('解析/构建文件块并过滤危险协议', () => {
    expect(parseFileBlockContent('报告.pdf | https://example.com/report.pdf')).toEqual({
      name: '报告.pdf',
      url: 'https://example.com/report.pdf',
    });
    expect(parseFileBlockContent('[报告.pdf](https://example.com/r.pdf)')).toEqual({
      name: '报告.pdf',
      url: 'https://example.com/r.pdf',
    });
    expect(buildFileBlockMarkdown('a b.pdf', 'https://example.com/a-b.pdf')).toBe('> [!FILE] [a b.pdf](https://example.com/a-b.pdf)');
    expect(buildFileBlockMarkdown('a [b].pdf')).toBe('> [!FILE] a \\[b\\].pdf');
    expect(safeFileUrl('javascript:alert(1)')).toBe('');
    expect(safeFileUrl('https://example.com/a.pdf')).toBe('https://example.com/a.pdf');
  });
});

describe('markdown text utils', () => {
  it('slugify 处理中文、重复与空标题', () => {
    const used = new Set<string>();
    expect(slugify('Hello World', used)).toBe('hello-world');
    expect(slugify('Hello World', used)).toBe('hello-world-1');
    expect(slugify('！！', new Set())).toBe('section');
  });

  it('stripInlineMarkdown 去除行内标记', () => {
    expect(stripInlineMarkdown('**bold** and [[note|别名]] and `code`')).toBe('bold and 别名 and code');
  });

  it('extractHeadings 跳过代码围栏与 frontmatter', () => {
    const src = '---\ntitle: t\n---\n# 标题一\n\n```md\n# 不是标题\n```\n\n## 子标题\n';
    const headings = extractHeadings(src);
    expect(headings.map((h) => [h.level, h.text])).toEqual([
      [1, '标题一'],
      [2, '子标题'],
    ]);
    expect(headings[1].pos).toBe(src.indexOf('## 子标题'));
  });

  it('extractFrontmatter 解析键值与数组', () => {
    const fm = extractFrontmatter('---\ntitle: Demo\ntags: [a, b]\n---\n# Body');
    expect(fm).not.toBeNull();
    expect(fm!.entries.map((e) => e.key)).toEqual(['title', 'tags']);
    expect(fm!.entries[1].items).toEqual(['a', 'b']);
    expect(extractFrontmatter('# no fm')).toBeNull();
  });
});

describe('highlight utils', () => {
  it('解析彩色高亮与 emoji 映射', () => {
    expect(parseHighlightContent('🔴重要')).toEqual({ color: 'red', text: '重要' });
    expect(parseHighlightContent('普通')).toEqual({ color: null, text: '普通' });
    expect(highlightEmoji('blue')).toBeTruthy();
    expect(highlightEmoji('none')).toBe('');
  });
});
