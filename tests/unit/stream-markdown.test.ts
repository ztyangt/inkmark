import { describe, expect, it } from 'vitest';
import { createMarkdownRenderer } from '../../src/renderer/markdown';
import {
  enhanceMarkdownLinks,
  patchMarkdownHtml,
  renderMarkdownInto,
  StreamingMarkdownRenderer,
} from '../../src/ai/stream-markdown';

describe('AI 流式 Markdown 渲染', () => {
  it('patchMarkdownHtml 复用未变化的前缀节点，仅替换尾块', () => {
    const container = document.createElement('div');
    patchMarkdownHtml(container, '<p>第一段</p><p>第二段</p>');
    const first = container.children[0];
    const second = container.children[1];
    expect(patchMarkdownHtml(container, '<p>第一段</p><p>第二段</p>')).toBe(false);
    const changed = patchMarkdownHtml(container, '<p>第一段</p><p>第二段更新</p><p>第三段</p>');
    expect(changed).toBe(true);
    expect(container.children[0]).toBe(first);
    expect(container.children[1]).not.toBe(second);
    expect(container.children[1].textContent).toBe('第二段更新');
    expect(container.children[2].textContent).toBe('第三段');
    expect(container.children.length).toBe(3);
  });

  it('renderMarkdownInto 渲染 Markdown 并为外链添加安全属性', () => {
    const container = document.createElement('div');
    renderMarkdownInto(container, '# 标题\n\n**粗体** [外部](https://example.com)', createMarkdownRenderer(), {
      highlightCode: true,
      locale: 'zh-CN',
    });
    expect(container.querySelector('h1')?.textContent).toBe('标题');
    expect(container.querySelector('strong')?.textContent).toBe('粗体');
    const link = container.querySelector('a[href="https://example.com"]');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('StreamingMarkdownRenderer 支持流式更新与最终同步渲染', () => {
    const container = document.createElement('div');
    const stream = new StreamingMarkdownRenderer({
      container,
      renderer: createMarkdownRenderer(),
      getLocale: () => 'zh-CN',
    });
    stream.setContent('正在生成');
    stream.renderFinal('## 结果\n\n- 第一项\n- 第二项\n\n```ts\nconst a = 1;\n```');
    expect(container.classList.contains('ink-reading-host')).toBe(true);
    expect(container.querySelector('h2')?.textContent).toBe('结果');
    expect(container.querySelectorAll('li').length).toBe(2);
    expect(container.querySelector('pre.ink-code-block')).not.toBeNull();
    stream.destroy();
  });

  it('enhanceMarkdownLinks 只处理外部链接', () => {
    const container = document.createElement('div');
    container.innerHTML = '<a href="https://a.test">外链</a><a href="#sec">锚点</a><a href="/local">站内</a>';
    enhanceMarkdownLinks(container);
    const links = container.querySelectorAll('a');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[1].hasAttribute('target')).toBe(false);
    expect(links[2].hasAttribute('target')).toBe(false);
  });
});
