import { describe, expect, it } from 'vitest';
import {
  blockEditRange,
  parseBlockTarget,
  resolveDocumentBlock,
  scanDocumentBlocks,
} from '../../src/ai/document-blocks';

const DOC = [
  '---',
  'title: 示例',
  '---',
  '',
  '# 第一章',
  '',
  '第一段。',
  '仍然是第一段。',
  '',
  '## 小节',
  '',
  '- 条目一',
  '- 条目二',
  '',
  '> [!TIP] 提示',
  '> 提示正文',
  '',
  '```ts',
  'const a = 1;',
  '```',
  '',
  '| A | B |',
  '| --- | --- |',
  '| 1 | 2 |',
  '',
  '$$',
  'E = mc^2',
  '$$',
  '',
  '![图](https://example.com/a.png)',
  '',
  '@video[视频](https://example.com/a.mp4)',
  '',
  '> [!FILE] [文档.pdf](https://example.com/a.pdf)',
  '',
  '---',
  '',
  '# 第二章',
  '',
  '结尾。',
].join('\n');

describe('AI 文档内容块扫描与定位', () => {
  it('识别常见顶层块并保留行号/偏移/标题', () => {
    const blocks = scanDocumentBlocks(DOC);
    expect(blocks.map((b) => b.kind)).toEqual([
      'frontmatter',
      'heading',
      'paragraph',
      'heading',
      'list',
      'callout',
      'code',
      'table',
      'math',
      'image',
      'video',
      'file',
      'hr',
      'heading',
      'paragraph',
    ]);
    expect(blocks[1]).toMatchObject({ kind: 'heading', level: 1, title: '第一章', startLine: 5, endLine: 5 });
    expect(blocks[2]).toMatchObject({ kind: 'paragraph', startLine: 7, endLine: 8 });
    expect(blocks[5]).toMatchObject({ kind: 'callout', title: '提示' });
    expect(blocks[6]).toMatchObject({ kind: 'code', title: 'ts' });
    for (const block of blocks) {
      expect(DOC.slice(block.from, block.to)).toBe(DOC.slice(block.from, block.to).trimEnd());
      expect(block.preview.length).toBeLessThanOrEqual(101);
    }
  });

  it('按 heading 解析整个章节范围，按 index 解析单个块', () => {
    const blocks = scanDocumentBlocks(DOC);
    const section = resolveDocumentBlock(blocks, { heading: '第一章' });
    expect('resolved' in section).toBe(true);
    if ('resolved' in section) {
      expect(section.resolved.section).toBe(true);
      expect(DOC.slice(section.resolved.from, section.resolved.to)).toContain('## 小节');
      expect(DOC.slice(section.resolved.from, section.resolved.to)).toContain('[!FILE]');
      expect(DOC.slice(section.resolved.from, section.resolved.to)).not.toContain('第二章');
    }
    const partial = resolveDocumentBlock(blocks, { heading: '第一' });
    expect('resolved' in partial && partial.resolved.block.title).toBe('第一章');
    const byIndex = resolveDocumentBlock(blocks, { index: 2 });
    expect('resolved' in byIndex && DOC.slice(byIndex.resolved.from, byIndex.resolved.to)).toBe(
      '第一段。\n仍然是第一段。',
    );
    expect('error' in resolveDocumentBlock(blocks, { index: 99 })).toBe(true);
    expect('error' in resolveDocumentBlock(blocks, { heading: '不存在' })).toBe(true);
  });

  it('解析目标参数并校验非法输入', () => {
    expect(parseBlockTarget({ index: 2 })).toEqual({ target: { index: 2 } });
    expect(parseBlockTarget({ heading: '  第一章  ' })).toEqual({ target: { heading: '第一章' } });
    expect('error' in parseBlockTarget({ index: -1 })).toBe(true);
    expect('error' in parseBlockTarget({})).toBe(true);
  });

  it('删除块时合并相邻空行，替换时裁剪首尾空白', () => {
    const doc = 'A\n\nB\n\nC';
    const replace = blockEditRange(doc, 3, 4, '  X  ');
    expect(replace).toEqual({ from: 3, to: 4, insert: 'X', deleted: false });
    const delMiddle = blockEditRange(doc, 3, 4, '');
    expect(doc.slice(0, delMiddle.from) + doc.slice(delMiddle.to)).toBe('A\n\nC');
    const delLast = blockEditRange(doc, 6, 7, '');
    expect(doc.slice(0, delLast.from) + doc.slice(delLast.to)).toBe('A\n\nB');
  });
});
