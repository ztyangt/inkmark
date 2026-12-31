/**
 * AI 流式 Markdown 轻量渲染器：
 * - 复用现有 MarkdownRenderer（markdown-it + InkMark 扩展 + DOMPurify），零新增依赖
 * - requestAnimationFrame 节流（长文本自适应放慢到 60ms），流式期间关闭代码高亮等重能力
 * - 按顶层 DOM 节点比对，只重写发生变化的尾部节点，稳定块复用已有 DOM（保选区/链接/图片状态）
 * - 流式结束后由调用方用完整配置重新渲染（代码高亮、Mermaid 后处理）
 */
import type { MarkdownRenderer, RenderMarkdownOptions } from '../renderer/markdown';

export interface StreamingMarkdownOptions {
  container: HTMLElement;
  renderer: MarkdownRenderer;
  getLocale: () => string;
  onAfterRender?: () => void;
}

function sameNode(a: Node, b: Node): boolean {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType === 3) return a.textContent === b.textContent;
  if (a.nodeType === 1) return (a as Element).outerHTML === (b as Element).outerHTML;
  return a.textContent === b.textContent;
}

/** 将 HTML 片段增量补丁进容器：保留一致的前缀节点，仅替换后续节点 */
export function patchMarkdownHtml(container: HTMLElement, html: string): boolean {
  const template = document.createElement('template');
  template.innerHTML = html;
  const nextNodes = Array.from(template.content.childNodes);
  const currentNodes = Array.from(container.childNodes);
  let common = 0;
  while (common < currentNodes.length && common < nextNodes.length && sameNode(currentNodes[common], nextNodes[common])) {
    common++;
  }
  if (common === currentNodes.length && common === nextNodes.length) return false;
  for (let i = currentNodes.length - 1; i >= common; i--) currentNodes[i].remove();
  if (common < nextNodes.length) {
    const fragment = document.createDocumentFragment();
    for (let i = common; i < nextNodes.length; i++) fragment.appendChild(nextNodes[i]);
    container.appendChild(fragment);
  }
  return true;
}

/** 外部链接统一新标签打开并加 noopener noreferrer */
export function enhanceMarkdownLinks(container: HTMLElement): void {
  container.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((anchor) => {
    const href = anchor.getAttribute('href') || '';
    if (/^(https?:)?\/\//i.test(href)) {
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/** 同步渲染最终 Markdown 到元素（完整代码高亮，按需启用 frontmatter） */
export function renderMarkdownInto(
  container: HTMLElement,
  raw: string,
  renderer: MarkdownRenderer,
  options: RenderMarkdownOptions = {},
): void {
  const { html } = renderer.render(raw, options);
  container.innerHTML = html;
  enhanceMarkdownLinks(container);
}

export class StreamingMarkdownRenderer {
  private raw = '';
  private lastHtml = '';
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastRenderAt = 0;
  private destroyed = false;

  constructor(private readonly options: StreamingMarkdownOptions) {}

  /** 追加/更新流式原文，按帧节流渲染 */
  setContent(raw: string): void {
    this.raw = raw;
    this.schedule();
  }

  /** 立即同步渲染完整内容（流式结束/兜底） */
  renderFinal(raw = this.raw): void {
    this.cancel();
    this.raw = raw;
    this.renderNow(true);
  }

  destroy(): void {
    this.destroyed = true;
    this.cancel();
  }

  private cancel(): void {
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    if (this.destroyed || this.frame || this.timer) return;
    const tick = () => {
      this.frame = 0;
      this.timer = null;
      if (this.destroyed) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const minInterval = this.raw.length > 20_000 ? 60 : 30;
      const elapsed = now - this.lastRenderAt;
      if (elapsed < minInterval) {
        this.timer = setTimeout(tick, minInterval - elapsed);
        return;
      }
      this.lastRenderAt = now;
      this.renderNow(false);
    };
    if (typeof requestAnimationFrame === 'function') this.frame = requestAnimationFrame(tick);
    else this.timer = setTimeout(tick, 0);
  }

  private renderNow(final: boolean): void {
    if (this.destroyed) return;
    this.options.container.classList.add('ink-reading-host');
    const { html } = this.options.renderer.render(this.raw, {
      highlightCode: final,
      frontmatter: final,
      locale: this.options.getLocale(),
    });
    if (html === this.lastHtml && !final) return;
    const changed = patchMarkdownHtml(this.options.container, html);
    this.lastHtml = html;
    if (changed) {
      enhanceMarkdownLinks(this.options.container);
      this.options.onAfterRender?.();
    }
  }
}
