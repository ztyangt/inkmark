import { describe, it, expect } from 'vitest';
import { estimateMarkdownHeight, hasGlobalReadingSyntax, splitMarkdownChunks } from '../../src/utils/markdown-chunks';

describe('markdown-chunks', () => {
  it('切分后的片段拼接后与原文完全一致', () => {
    const sections = Array.from({ length: 80 }, (_, i) => `## 章节 ${i + 1}\n\n${'这是正文内容。'.repeat(40)}\n`);
    const source = sections.join('\n');
    const chunks = splitMarkdownChunks(source, 2000);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe(source);
  });

  it('在顶层标题前切分，不拆分围栏代码块、frontmatter 与块级公式', () => {
    const code = '```js\n' + Array.from({ length: 80 }, (_, i) => `const v${i} = ${i};`).join('\n') + '\n```\n';
    const math = '$$\n' + Array.from({ length: 40 }, (_, i) => `a_${i} + b_${i}`).join(' + \\\\\n') + '\n$$\n';
    const source =
      '---\ntitle: 测试\n---\n\n' +
      `## 第一章\n\n${'正文。'.repeat(200)}\n\n` +
      `${code}\n${'正文。'.repeat(200)}\n\n${math}\n` +
      `## 第二章\n\n${'正文。'.repeat(200)}\n\n## 第三章\n\n${'正文。'.repeat(200)}\n`;
    const chunks = splitMarkdownChunks(source, 500);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe(source);
    // 围栏代码块 / 公式块完整落在单个分块内
    expect(chunks.some((c) => c.includes('```js') && c.includes('\n```'))).toBe(true);
    expect(chunks.filter((c) => c.includes('```js')).length).toBe(1);
    expect(chunks.filter((c) => c.includes('$$\n')).length).toBe(1);
    // frontmatter 只在首块
    expect(chunks[0].startsWith('---\ntitle: 测试')).toBe(true);
    expect(chunks.slice(1).every((c) => !c.includes('title: 测试'))).toBe(true);
  });

  it('无标题的超长文档按空行/行边界切分', () => {
    const source = Array.from({ length: 120 }, (_, i) => `第 ${i + 1} 段。${'内容。'.repeat(30)}`).join('\n\n');
    const chunks = splitMarkdownChunks(source, 1000);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe(source);
  });

  it('短文档不切分', () => {
    expect(splitMarkdownChunks('## 标题\n\n正文', 12000)).toEqual(['## 标题\n\n正文']);
  });

  it('识别需要整篇渲染的全局语法（脚注 / TOC）', () => {
    expect(hasGlobalReadingSyntax('正文[^1]\n\n[^1]: 注释')).toBe(true);
    expect(hasGlobalReadingSyntax('[TOC]\n\n# 标题')).toBe(true);
    expect(hasGlobalReadingSyntax('# 标题\n\n正文')).toBe(false);
  });

  it('估算高度随内容与块类型增长', () => {
    const short = estimateMarkdownHeight('一段正文');
    const long = estimateMarkdownHeight(Array.from({ length: 20 }, () => '一段正文').join('\n'));
    const code = estimateMarkdownHeight('```js\nconst a = 1;\nconst b = 2;\n```');
    expect(long).toBeGreaterThan(short);
    expect(code).toBeGreaterThan(short);
    expect(estimateMarkdownHeight('')).toBe(0);
  });
});
