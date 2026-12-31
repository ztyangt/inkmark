import { describe, expect, it } from 'vitest';
import { createMarkdownRenderer, renderMarkdown } from '../../src/renderer/markdown';
import {
  buildImageBlockMarkdown,
  IMAGE_LINE_RE,
  imageAltFromFileName,
  imageEmptyLabel,
  normalizeImageUrl,
  parseImageBlockContent,
  parseMarkdownImageLine,
  resolveImageBlock,
  safeImageUrl,
} from '../../src/utils/image-block';

describe('图片块工具（标准 Markdown 图片语法）', () => {
  it('解析独立成行的标准 Markdown 图片：描述/空描述/尖括号地址/可选 title/转义', () => {
    const line = '![演示图](<https://example.com/a b(1).png>)';
    expect(IMAGE_LINE_RE.test(line)).toBe(true);
    expect(parseMarkdownImageLine(line)).toEqual({ name: '演示图', url: 'https://example.com/a b(1).png', title: '' });
    expect(parseMarkdownImageLine('![](https://example.com/photo.png)')).toEqual({
      name: '',
      url: 'https://example.com/photo.png',
      title: '',
    });
    expect(parseMarkdownImageLine('![a\\]b](https://x/y.png "标题")')).toEqual({
      name: 'a]b',
      url: 'https://x/y.png',
      title: '标题',
    });
    expect(parseMarkdownImageLine('![空占位]()')).toEqual({ name: '空占位', url: '', title: '' });
    expect(parseMarkdownImageLine('文字 ![行内](https://x/y.png) 文字')).toBeNull();
    expect(IMAGE_LINE_RE.test('- ![列表内](https://x/y.png)')).toBe(false);
    expect(parseImageBlockContent('标题 | https://x/y.png')).toEqual({ name: '标题', url: 'https://x/y.png' });
  });

  it('清洗图片地址：拒绝 javascript:/vbscript:/危险 data，允许 http(s)/data:image/blob/相对路径', () => {
    expect(safeImageUrl(' https://example.com/a.png ')).toBe('https://example.com/a.png');
    expect(safeImageUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(safeImageUrl('/assets/a.png')).toBe('/assets/a.png');
    expect(safeImageUrl('blob:https://x/y')).toBe('blob:https://x/y');
    expect(safeImageUrl('javascript:alert(1)')).toBe('');
    expect(safeImageUrl('vbscript:msgbox(1)')).toBe('');
    expect(safeImageUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(safeImageUrl('')).toBe('');
    expect(normalizeImageUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeImageUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
  });

  it('生成标准 Markdown 图片语法：空地址占位 / 描述转义 / 含空格括号 URL 用 <...> 包裹', () => {
    expect(buildImageBlockMarkdown('标题', 'https://x/a.png')).toBe('![标题](https://x/a.png)');
    expect(buildImageBlockMarkdown('a]b', 'https://x/a b(1).png')).toBe('![a\\]b](<https://x/a b(1).png>)');
    expect(buildImageBlockMarkdown('', '')).toBe('![图片]()');
    expect(imageAltFromFileName('photo.final.png')).toBe('photo.final');
    expect(imageEmptyLabel('zh-CN')).toBe('未设置图片地址');
    expect(imageEmptyLabel('en-US')).toBe('No image source');
  });

  it('resolveImageBlock 支持 resolveLink 相对路径解析、resolveFile 解析与危险地址拒绝', () => {
    const linked = resolveImageBlock({ name: '图', url: 'assets/a.png' }, undefined, (t) => `https://cdn.example/${t}`);
    expect(linked.url).toBe('https://cdn.example/assets/a.png');
    const resolved = resolveImageBlock({ name: '图', url: '' }, (target) => `https://cdn.example/${target}.png`);
    expect(resolved.url).toBe('https://cdn.example/图.png');
    const safe = resolveImageBlock({ name: '坏图', url: 'javascript:alert(1)' });
    expect(safe.url).toBe('');
    expect(safe.name).toBe('坏图');
  });
});

describe('标准 Markdown 图片阅读模式渲染', () => {
  it('图片渲染 img.ink-image + data-ink-lightbox；空地址（描述非空）渲染占位', () => {
    const { html } = renderMarkdown('![标题](https://example.com/photo.png)\n\n![空占位]()');
    expect(html).toContain('<img class="ink-image" data-ink-lightbox="" src="https://example.com/photo.png" alt="标题"');
    expect(html).toContain('class="ink-image-empty-inline"');
    expect(html).toContain('未设置图片地址');
    expect(html).not.toContain('@image');
  });

  it('危险图片地址不进入 img src；带尖括号/空格的标准图片正常渲染', () => {
    const { html } = renderMarkdown('![危险](javascript:alert(1))\n\n![说明](<https://example.com/a b.png>)');
    expect(html).not.toMatch(/<img[^>]+src="javascript:/i);
    expect(html).toContain('alt="说明"');
  });

  it('独立渲染器支持 resolveLink 解析图片地址', () => {
    const renderer = createMarkdownRenderer();
    const { html } = renderer.render('![封面](assets/cover.png)', {
      resolveLink: (target) => `https://cdn.example/${target}`,
    });
    expect(html).toContain('src="https://cdn.example/assets/cover.png"');
  });
});
