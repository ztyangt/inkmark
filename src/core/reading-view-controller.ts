/**
 * 阅读模式视图控制器：渲染队列串行化 + 阅读区交互事件委托。
 */
import type { InkMarkFileInfo, InkMarkOptions } from '../types';
import type { MarkdownRenderer, RenderMarkdownOptions } from '../renderer/markdown';
import { renderReadingDocument } from '../renderer/reading-document';
import { handleReadingClick } from '../renderer/reading-interactions';

export interface ReadingViewHost {
  isReading(): boolean;
  isDestroyed(): boolean;
  getValue(): string;
  getMarkdownRenderer(): MarkdownRenderer;
  getRenderOptions(): RenderMarkdownOptions;
  getReadingHost(): HTMLElement;
  getMermaidTheme(): string;
  getLocale(): 'zh-CN' | 'en-US';
  getJustify(): boolean;
  getOptions(): Readonly<InkMarkOptions>;
  handleFileDownload(file: InkMarkFileInfo, event: Event): boolean | void;
  handleFileClick(file: InkMarkFileInfo, event: Event): boolean | void;
  handleLinkClick(target: string, event: MouseEvent): void;
}

export class ReadingViewController {
  private rendering = false;
  private dirty = false;

  constructor(private readonly host: ReadingViewHost) {}

  /** 串行渲染阅读模式：渲染过程中再次触发时合并为完成后的最新一次重渲染，避免异步 Mermaid 互相踩踏 */
  async render(): Promise<void> {
    if (!this.host.isReading() || this.host.isDestroyed()) return;
    // 串行化阅读模式渲染：渲染过程中再次触发时，合并为完成后的最新一次重渲染，避免异步 Mermaid 互相踩踏
    if (this.rendering) {
      this.dirty = true;
      return;
    }
    this.rendering = true;
    try {
      do {
        this.dirty = false;
        if (!this.host.isReading() || this.host.isDestroyed()) break;
        const hostEl = this.host.getReadingHost();
        hostEl.classList.toggle('ink-reading-justify', Boolean(this.host.getJustify()));
        const status = await renderReadingDocument(hostEl, {
          source: this.host.getValue(),
          renderer: this.host.getMarkdownRenderer(),
          renderOptions: this.host.getRenderOptions(),
          mermaidTheme: this.host.getMermaidTheme(),
          shouldAbort: () => !this.host.isReading() || this.host.isDestroyed() || this.dirty,
        });
        if (status === 'aborted') continue;
      } while (this.dirty && this.host.isReading() && !this.host.isDestroyed());
    } finally {
      this.rendering = false;
    }
  }

  handleClick(event: MouseEvent): void {
    handleReadingClick(event, {
      getHost: () => this.host.getReadingHost(),
      getLocale: () => this.host.getLocale(),
      handleFileDownload: (file, ev) => this.host.handleFileDownload(file, ev),
      handleFileClick: (file, ev) => this.host.handleFileClick(file, ev),
      handleLinkClick: (target, ev) => this.host.handleLinkClick(target, ev),
    });
  }
}

