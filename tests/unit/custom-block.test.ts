import { describe, expect, it } from 'vitest';
import type { InkMarkCustomBlockDefinition } from '../../src/types';
import { createMarkdownRenderer, renderMarkdown } from '../../src/renderer/markdown';
import { splitMarkdownChunks } from '../../src/utils/markdown-chunks';
import { matchCustomBlockAt, resolveCustomBlockEnd } from '../../src/utils/custom-block';

const cardBlock: InkMarkCustomBlockDefinition = {
  name: 'card',
  match: (line) => /^:::card(?:\s|$)/.test(line),
  endLine: (start, lines) => {
    for (let i = start + 1; i < lines.length; i++) {
      if (lines[i].trim() === ':::') return i;
    }
    return -1;
  },
  allowedTags: ['my-card'],
  allowedAttributes: ['variant'],
  renderReading: (ctx) => {
    const title = (ctx.lines[0] || '').replace(/^:::card\s*/, '').trim();
    return `<my-card variant="info" onclick="alert(1)" data-block="${ctx.name}"><h4>${title}</h4><p>${ctx.body.replace(/</g, '&lt;')}</p><script>alert(2)</script></my-card>`;
  },
};

describe('自定义内容块：块范围匹配', () => {
  it('按注册顺序匹配并返回闭合范围；未闭合返回 -1 放弃匹配', () => {
    const lines = [':::card 标题', '正文', ':::', '', ':::card 未闭合', '正文'];
    const match = matchCustomBlockAt([cardBlock], lines, 0);
    expect(match?.def.name).toBe('card');
    expect(match?.endLine).toBe(2);
    expect(matchCustomBlockAt([cardBlock], lines, 4)).toBeNull();
    expect(resolveCustomBlockEnd(cardBlock, 4, lines)).toBe(-1);
  });

  it('match / endLine 抛错时安全降级为未匹配', () => {
    const broken: InkMarkCustomBlockDefinition = {
      name: 'broken',
      match: () => {
        throw new Error('boom');
      },
      render: () => '<div>broken</div>',
    };
    expect(matchCustomBlockAt([broken, cardBlock], [':::card 标题', ':::', ':::'], 0)?.def.name).toBe('card');
  });
});

describe('自定义内容块：阅读模式渲染', () => {
  it('渲染 markdown-it 块、放行 allowedTags/allowedAttributes 并剥离危险属性/脚本', () => {
    const renderer = createMarkdownRenderer([], [cardBlock]);
    const source = '前言\n\n:::card 你好\n第一行\n第二行\n:::\n\n结尾';
    const { html } = renderer.render(source, { locale: 'zh-CN' });
    expect(html).toContain('class="ink-custom-block" data-custom-block="card"');
    expect(html).toContain('<my-card');
    expect(html).toContain('variant="info"');
    expect(html).toContain('<h4>你好</h4>');
    expect(html).toContain('第一行\n第二行');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('<script');
    // 全局渲染器不注册该自定义块
    expect(renderMarkdown(source).html).not.toContain('ink-custom-block');
  });

  it('未闭合块按普通 Markdown 渲染；渲染异常时输出错误占位而不影响整篇', () => {
    const throwing: InkMarkCustomBlockDefinition = {
      name: 'explode',
      match: (line) => line === '@@boom',
      renderReading: () => {
        throw new Error('render failed');
      },
    };
    const renderer = createMarkdownRenderer([], [cardBlock, throwing]);
    const unclosed = renderer.render(':::card 未闭合\n普通段落').html;
    expect(unclosed).not.toContain('ink-custom-block');
    expect(unclosed).toContain('普通段落');
    const broken = renderer.render('@@boom\n\n后文').html;
    expect(broken).toContain('ink-custom-block-error');
    expect(broken).toContain('render failed');
    expect(broken).toContain('后文');
  });

  it('上下文包含完整偏移/行号/正文，renderReading 优先于 render', () => {
    const seen: unknown[] = [];
    const def: InkMarkCustomBlockDefinition = {
      name: 'probe',
      match: (line) => line.startsWith('@@probe'),
      endLine: (start, lines) => {
        for (let i = start + 1; i < lines.length; i++) if (lines[i] === '@@') return i;
        return -1;
      },
      render: () => '<div class="live-fallback">live</div>',
      renderReading: (ctx) => {
        seen.push({
          from: ctx.from,
          to: ctx.to,
          line: ctx.line,
          endLine: ctx.endLine,
          body: ctx.body,
          mode: ctx.mode,
        });
        return '<div class="probe-reading">reading</div>';
      },
    };
    const renderer = createMarkdownRenderer([], [def]);
    const source = '第一行\n\n@@probe\n正文\n@@';
    const { html } = renderer.render(source);
    expect(html).toContain('probe-reading');
    expect(html).not.toContain('live-fallback');
    expect(seen[0]).toEqual({
      from: source.indexOf('@@probe'),
      to: source.length,
      line: 2,
      endLine: 4,
      body: '正文\n@@',
      mode: 'reading',
    });
  });
});

describe('自定义内容块：大文档分块', () => {
  it('分块时不会从多行自定义块中间切开', () => {
    const body = Array.from({ length: 40 }, (_, i) => `段落 ${i} `.repeat(20)).join('\n\n');
    const custom = [':::card 跨块卡片', '块内段落 '.repeat(30), '', '空行后内容 '.repeat(30), '', ':::'].join('\n');
    const source = `${body}\n\n${custom}\n\n${body}`;
    const chunks = splitMarkdownChunks(source, 600, [cardBlock]);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.some((chunk) => chunk.includes(':::card 跨块卡片') && chunk.includes('\n:::\n'))).toBe(true);
    expect(chunks.join('')).toBe(source);
  });
});
