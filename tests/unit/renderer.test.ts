import { describe, expect, it } from 'vitest';
import { createMarkdownRenderer, renderMarkdown } from '../../src/renderer/markdown';

describe('renderMarkdown', () => {
  it('渲染标题、表格、代码块与 TOC 占位', () => {
    const src = '# 标题\n\n[TOC]\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```ts\nconst a = 1;\n```\n';
    const { html, headings } = renderMarkdown(src);
    expect(html).toContain('<h1');
    expect(html).toContain('<table');
    expect(html).toContain('ink-code-block');
    expect(html).toContain('ink-toc');
    expect(headings.map((h) => h.text)).toEqual(['标题']);
  });

  it('DOMPurify 清洗脚本与危险链接', () => {
    const { html } = renderMarkdown('[x](javascript:alert(1))\n\n<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('href="javascript');
    expect(html).not.toContain('src="javascript');
  });

  it('支持数学公式、Callout、任务列表与高亮', () => {
    const src = '> [!TIP] 标题\n> 内容\n\n- [x] 完成\n\n==🔴高亮==\n\n$E=mc^2$';
    const { html } = renderMarkdown(src);
    expect(html).toContain('ink-callout');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('ink-mark-red');
    expect(html).toContain('ink-math');
  });

  it('resolveEmbed 返回的 html 也会被清洗', () => {
    const { html } = renderMarkdown('![[note]]', {
      resolveEmbed: () => ({ html: '<img src=x onerror=alert(1)><b>ok</b>' }),
    });
    expect(html).not.toContain('onerror');
    expect(html).toContain('<b>ok</b>');
  });

  it('过滤 DOM clobbering 相关危险标签与协议', () => {
    const src = [
      '<iframe src="javascript:alert(1)"></iframe>',
      '<form id="x" action="javascript:alert(1)"><input name="y"></form>',
      '<svg onload="alert(1)"></svg>',
      '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
      '<a href="data:text/html,<script>alert(1)</script>">x</a>',
      '',
      '[bad](data:text/html;base64,PHNjcmlwdD4=)',
    ].join('\n');
    const { html } = renderMarkdown(src);
    expect(html).not.toMatch(/<iframe|<form|<meta|<object|<embed|<svg[^>]*onload/i);
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('href="data:text/html');
    expect(html).not.toContain('onload');
    expect(html).not.toContain('formaction');
  });

  it('保留标题锚点 id 但剥离内联事件属性', () => {
    const { html } = renderMarkdown('<h2 id="custom-anchor" onclick="alert(1)">原样 HTML 标题</h2>');
    expect(html).toContain('id="custom-anchor"');
    expect(html).not.toContain('onclick');
  });

  it('首尾 yaml frontmatter 渲染为属性卡片且不进入正文标题', () => {
    const { html, headings } = renderMarkdown('---\ntitle: Demo\n---\n# H');
    expect(html).toContain('ink-frontmatter');
    expect(headings.map((h) => h.text)).toEqual(['H']);
  });
});

describe('阅读模式数学公式兼容回归', () => {
  it('行内 $$...$$ 与块级 \\[...\\] 正确渲染，且不误把说明文字当作块公式起始', () => {
    const src = [
      '同行双美元行内公式：$$a+b=c$$。',
      '',
      '\\[ ... \\] 块级语法（开闭定界符独占一行）：',
      '',
      '\\[',
      '\\lim_{n \\to \\infty} \\left(1 + \\frac{1}{n}\\right)^n = e',
      '\\]',
      '',
      'math 代码围栏公式：',
      '',
      '```math',
      '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}',
      '```',
    ].join('\n');
    const { html } = renderMarkdown(src);
    expect(html).not.toContain('ink-math-error');
    expect(html).toContain('ink-math-inline');
    expect(html).toContain('ink-math-block');
    expect(html).toContain('块级语法（开闭定界符独占一行）');
    expect((html.match(/ink-math-block/g) || []).length).toBe(2);
  });

  it('单行独占一行的 $$...$$ 按行内公式渲染；未闭合的 $$ 与 \\[ 不生成公式块', () => {
    const inline = renderMarkdown('$$y = kx + b$$', {}).html;
    expect(inline).toContain('ink-math-inline');
    expect(inline).not.toContain('ink-math-block');
    expect(inline).not.toContain('ink-math-error');

    const unclosedDollar = renderMarkdown('$$\nE = mc^2', {}).html;
    expect(unclosedDollar).not.toContain('ink-math-block');
    expect(unclosedDollar).not.toContain('ink-math-error');

    const unclosedBracket = renderMarkdown('\\[\nE = mc^2', {}).html;
    expect(unclosedBracket).not.toContain('ink-math-block');
    expect(unclosedBracket).not.toContain('ink-math-error');
  });
});

describe('健壮表情语法 @emoji[...]', () => {
  it('内置表情 @emoji[smile] 渲染为字形，旧 :smile: 不再解析', () => {
    const { html } = renderMarkdown('@emoji[smile] 与 :smile: 都保留');
    expect(html).toContain('class="ink-emoji-glyph"');
    expect(html).toContain('😄');
    expect(html).toContain('data-emoji-code="smile"');
    expect(html).toContain(':smile:');
  });

  it('外部图片表情 @emoji[名称](地址) 渲染为图片并带灯箱属性', () => {
    const { html } = renderMarkdown('前 @emoji[开心](https://cdn.example/happy.png) 后');
    expect(html).toContain('<img class="ink-emoji-image" data-ink-lightbox');
    expect(html).toContain('src="https://cdn.example/happy.png"');
    expect(html).toContain('alt="开心"');
    expect(html).not.toContain('<a ');
  });

  it('文件块在阅读模式渲染为文件卡片（不再落入 Callout）并支持 resolveFile', () => {
    const { html } = renderMarkdown(
      '> [!FILE] [白皮书.pdf](https://example.com/a.pdf)\n\n> [!FILE] 设计规范.pdf\n\n> [!FILE] 报表.xlsx | https://example.com/b.xlsx',
      {
        locale: 'zh-CN',
        resolveFile: (target) =>
          target === '设计规范.pdf'
            ? { url: 'https://example.com/spec.pdf', name: '设计规范.pdf', size: 20480 }
            : null,
      },
    );
    expect(html).not.toContain('ink-callout-file');
    expect(html.match(/class="ink-file-card"/g)).toHaveLength(3);
    expect(html).toContain('data-file-name="白皮书.pdf"');
    expect(html).toContain('data-file-url="https://example.com/a.pdf"');
    expect(html).toContain('data-file-url="https://example.com/spec.pdf"');
    expect(html).toContain('data-file-url="https://example.com/b.xlsx"');
    expect(html).toContain('ink-file-download');
    expect(html).toContain('ink-file-copy');
  });

  it('代码、转义不触发解析；内置后普通括号保留；危险地址不渲染图片', () => {
    const code = renderMarkdown('`@emoji[smile]`\n\n```\n@emoji[smile]\n```').html;
    expect(code).not.toContain('ink-emoji-glyph');

    const escaped = renderMarkdown('\\@emoji[smile]').html;
    expect(escaped).not.toContain('ink-emoji-glyph');
    expect(escaped).toContain('@emoji[smile]');

    const prose = renderMarkdown('@emoji[smile](说明)').html;
    expect(prose).toContain('ink-emoji-glyph');
    expect(prose).toContain('(说明)');

    const bad = renderMarkdown('@emoji[bad](javascript:alert(1))').html;
    expect(bad).not.toContain('ink-emoji-image');
    expect(bad).not.toMatch(/(?:src|href)="javascript:/);
  });
});

describe('createMarkdownRenderer', () => {
  it('插件仅作用于独立渲染器，不污染全局 renderMarkdown', () => {
    const isolated = createMarkdownRenderer([
      (md: any) => {
        md.renderer.rules.paragraph_open = () => '<p class="custom-plugin">';
      },
    ]);
    const isolatedHtml = isolated.render('hello').html;
    const globalHtml = renderMarkdown('hello').html;
    expect(isolatedHtml).toContain('custom-plugin');
    expect(globalHtml).not.toContain('custom-plugin');
  });
});
