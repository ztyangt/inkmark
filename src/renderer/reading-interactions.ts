/**
 * 阅读模式 / 纯展示阅读器共用的点击交互委托：
 * 代码块复制、文件卡片下载/复制/打开、双链/嵌入跳转、页内锚点滚动。
 */
import type { InkMarkFileInfo } from '../types';
import { copyText } from '../utils/dom';
import { flashCopied } from '../utils/code';
import { openImageLightbox } from './image-lightbox';

export interface ReadingInteractionHost {
  getHost(): HTMLElement;
  getLocale(): 'zh-CN' | 'en-US';
  handleFileDownload(file: InkMarkFileInfo, event: Event): boolean | void;
  handleFileClick(file: InkMarkFileInfo, event: Event): boolean | void;
  handleLinkClick(target: string, event: MouseEvent): void;
  /** 自定义页内锚点跳转（纯展示阅读器可按内部滚动或页面滚动分别处理）；不提供时使用阅读区相对滚动 */
  scrollToElement?: (el: HTMLElement) => void;
}

export function handleReadingClick(event: MouseEvent, host: ReadingInteractionHost): void {
  const target = event.target as HTMLElement;
  const lightboxTrigger = target.closest<HTMLElement>('[data-ink-lightbox]');
  if (lightboxTrigger) {
    event.preventDefault();
    openImageLightbox(lightboxTrigger, { locale: host.getLocale() });
    return;
  }
  const codeCopy = target.closest<HTMLElement>('.ink-code-copy');
  if (codeCopy) {
    event.preventDefault();
    const pre = codeCopy.closest<HTMLElement>('pre.ink-code-block');
    const code = (pre?.querySelector('code')?.textContent ?? '').replace(/\n$/, '');
    if (code) {
      void copyText(code)
        .then((ok) => {
          if (ok) flashCopied(codeCopy, host.getLocale());
        })
        .catch(() => undefined);
    }
    return;
  }
  const fileCard = target.closest<HTMLElement>('.ink-file-card');
  if (fileCard) {
    event.preventDefault();
    const actionEl = target.closest<HTMLElement>('[data-file-action]');
    const action = actionEl?.dataset.fileAction || 'click';
    const name = fileCard.dataset.fileName || '';
    const url = fileCard.dataset.fileUrl || '';
    const targetName = fileCard.dataset.fileTarget || name;
    const ext = fileCard.dataset.fileExt || '';
    const kind = (fileCard.dataset.fileType || 'file') as InkMarkFileInfo['kind'];
    const file: InkMarkFileInfo = { name, url, target: targetName, ext, kind };
    if (action === 'download') {
      host.handleFileDownload(file, event);
    } else if (action === 'copy') {
      if (url) void copyText(url).catch(() => undefined);
    } else {
      host.handleFileClick(file, event);
    }
    return;
  }
  const wiki = target.closest<HTMLElement>('.ink-wikilink, .ink-embed-note');
  if (wiki) {
    const targetName = wiki.dataset.target || wiki.textContent || '';
    if (wiki.classList.contains('ink-wikilink')) event.preventDefault();
    host.handleLinkClick(targetName, event);
    return;
  }
  const anchor = target.closest<HTMLAnchorElement>('a[href^="#"]');
  if (anchor) {
    const href = anchor.getAttribute('href') || '';
    if (href.length > 1) {
      let id = href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* keep raw id */
      }
      const hostRoot = host.getHost();
      const el =
        hostRoot.querySelector<HTMLElement>(`[id="${cssEscape(id)}"]`) ||
        hostRoot.querySelector<HTMLElement>(`[name="${cssEscape(id)}"]`);
      if (el) {
        event.preventDefault();
        if (host.scrollToElement) {
          host.scrollToElement(el);
          return;
        }
        // 用相对阅读区的实际矩形计算滚动位置：脚注 li / 行内 sup 等元素的 offsetParent
        // 不是阅读区（而是定位祖先 .ink-main），直接使用 offsetTop 会把工具栏/标题/摘要的高度也算进去，
        // 导致脚注引用与脚注回链相互跳转的位置出现偏移。
        const readingHost = host.getHost();
        const hostRect = readingHost.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const top = Math.max(0, readingHost.scrollTop + elRect.top - hostRect.top - 24);
        readingHost.scrollTo({ top, behavior: 'smooth' });
        return;
      }
    }
  }
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/["\\]/g, '\\$&');
}
