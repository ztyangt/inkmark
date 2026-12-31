/**
 * 内置图片灯箱（图片预览）：
 * - 点击带 `data-ink-lightbox` 的图片打开；
 * - 在同一阅读区 / 编辑区内的所有可预览图片间切换；
 * - 支持上一张 / 下一张按钮、方向键 / Home / End、Esc / 点击遮罩关闭、焦点陷阱与焦点归还；
 * - 纯 DOM 实现，不依赖 CodeMirror，阅读模式与纯展示阅读器共用。
 */
import { createFocusTrap, type FocusTrap } from '../ui/focus-trap';

export interface ImageLightboxOptions {
  locale?: string;
}

interface LightboxItem {
  src: string;
  alt: string;
}

interface LightboxLabels {
  dialog: string;
  close: string;
  prev: string;
  next: string;
  untitled: string;
  loadError: string;
}

interface ActiveLightbox {
  el: HTMLElement;
  close: () => void;
}

let activeLightbox: ActiveLightbox | null = null;

function labelsFor(locale = 'zh-CN'): LightboxLabels {
  const zh = !locale || locale.toLowerCase().startsWith('zh');
  return {
    dialog: zh ? '图片预览' : 'Image preview',
    close: zh ? '关闭' : 'Close',
    prev: zh ? '上一张' : 'Previous image',
    next: zh ? '下一张' : 'Next image',
    untitled: zh ? '图片' : 'Image',
    loadError: zh ? '图片加载失败' : 'Failed to load image',
  };
}

const CLOSE_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
const PREV_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"></path></svg>';
const NEXT_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"></path></svg>';

function imageOf(node: HTMLElement): HTMLImageElement | null {
  if (node instanceof HTMLImageElement) return node;
  return node.querySelector<HTMLImageElement>('img');
}

function collectLightboxItems(trigger: HTMLElement): { items: LightboxItem[]; index: number } | null {
  const currentImg = imageOf(trigger);
  if (!currentImg) return null;
  const root = trigger.getRootNode() as Document | ShadowRoot;
  const scope: ParentNode = trigger.closest<HTMLElement>('.ink-reading-host, .cm-content, .ink-reader-content') ?? root;
  const nodes = Array.from(scope.querySelectorAll<HTMLElement>('[data-ink-lightbox]'));
  const items: LightboxItem[] = [];
  let index = -1;
  for (const node of nodes) {
    const img = imageOf(node);
    if (!img) continue;
    const src = img.currentSrc || img.src || img.getAttribute('src') || '';
    if (!src) continue;
    if (img === currentImg) index = items.length;
    items.push({ src, alt: img.alt || img.getAttribute('data-alt') || '' });
  }
  if (!items.length) return null;
  if (index < 0) {
    const fallbackSrc = currentImg.currentSrc || currentImg.src || currentImg.getAttribute('src') || '';
    index = Math.max(0, items.findIndex((item) => item.src === fallbackSrc));
  }
  return { items, index };
}

export function closeImageLightbox(): void {
  const active = activeLightbox;
  activeLightbox = null;
  active?.close();
}

/** 返回当前打开的图片灯箱元素（仅用于测试与调试） */
export function getOpenImageLightboxElement(): HTMLElement | null {
  return activeLightbox?.el ?? null;
}

export function openImageLightbox(trigger: HTMLElement, options: ImageLightboxOptions = {}): HTMLElement | null {
  const collected = collectLightboxItems(trigger);
  if (!collected || !collected.items.length) return null;
  closeImageLightbox();

  const { items } = collected;
  let index = collected.index;
  const labels = labelsFor(options.locale);
  const hasMultiple = items.length > 1;

  const overlay = document.createElement('div');
  overlay.className = 'ink-image-lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', labels.dialog);
  overlay.dataset.activeIndex = String(index);
  overlay.dataset.total = String(items.length);

  const backdrop = document.createElement('div');
  backdrop.className = 'ink-image-lightbox-backdrop';

  const topbar = document.createElement('div');
  topbar.className = 'ink-image-lightbox-topbar';
  const counter = document.createElement('span');
  counter.className = 'ink-image-lightbox-counter';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ink-image-lightbox-close';
  closeBtn.setAttribute('aria-label', labels.close);
  closeBtn.title = labels.close;
  closeBtn.innerHTML = CLOSE_SVG;
  topbar.append(counter, closeBtn);

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'ink-image-lightbox-prev';
  prevBtn.setAttribute('aria-label', labels.prev);
  prevBtn.title = labels.prev;
  prevBtn.innerHTML = PREV_SVG;
  prevBtn.hidden = !hasMultiple;

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'ink-image-lightbox-next';
  nextBtn.setAttribute('aria-label', labels.next);
  nextBtn.title = labels.next;
  nextBtn.innerHTML = NEXT_SVG;
  nextBtn.hidden = !hasMultiple;

  const stage = document.createElement('figure');
  stage.className = 'ink-image-lightbox-stage';
  const img = document.createElement('img');
  img.className = 'ink-image-lightbox-img';
  img.decoding = 'async';
  img.draggable = false;
  const caption = document.createElement('figcaption');
  caption.className = 'ink-image-lightbox-caption';
  stage.append(img, caption);

  overlay.append(backdrop, topbar, prevBtn, stage, nextBtn);

  if (!hasMultiple) overlay.classList.add('is-single');

  const render = () => {
    const item = items[index];
    overlay.dataset.activeIndex = String(index);
    counter.textContent = `${index + 1} / ${items.length}`;
    img.classList.remove('is-error');
    img.alt = item.alt || labels.untitled;
    img.title = item.alt || '';
    img.src = item.src;
    img.onerror = () => {
      img.classList.add('is-error');
      caption.textContent = labels.loadError;
    };
    caption.textContent = item.alt || `${labels.untitled} ${index + 1} / ${items.length}`;
    if (hasMultiple) {
      if (prevBtn instanceof HTMLButtonElement) prevBtn.disabled = false;
      if (nextBtn instanceof HTMLButtonElement) nextBtn.disabled = false;
    }
  };
  const go = (delta: number) => {
    if (!hasMultiple) return;
    index = (index + delta + items.length) % items.length;
    render();
  };
  const goTo = (nextIndex: number) => {
    if (!hasMultiple) return;
    index = Math.max(0, Math.min(items.length - 1, nextIndex));
    render();
  };
  render();

  let closed = false;
  let trap: FocusTrap | null = null;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (!hasMultiple) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      go(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      go(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      goTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      goTo(items.length - 1);
    }
  };
  const rootNodeAtBind = trigger.getRootNode() as Document | ShadowRoot;

  const close = () => {
    if (closed) return;
    closed = true;
    rootNodeAtBind.removeEventListener('keydown', onKeyDown as EventListener, true);
    try {
      trap?.deactivate(true);
    } catch {
      /* 焦点归还失败忽略 */
    }
    overlay.remove();
    if (activeLightbox?.el === overlay) activeLightbox = null;
  };

  backdrop.addEventListener('click', (event) => {
    event.preventDefault();
    close();
  });
  closeBtn.addEventListener('click', (event) => {
    event.preventDefault();
    close();
  });
  prevBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    go(-1);
  });
  nextBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    go(1);
  });
  // 点击舞台空白处关闭（点击图片本身不关闭）
  stage.addEventListener('click', (event) => {
    if (event.target === stage) close();
  });

  // 挂载到触发元素所在的 ShadowRoot 或 document.body（复用所在作用域样式变量）
  const mountRoot = trigger.getRootNode() as Document | ShadowRoot;
  if ('body' in mountRoot && mountRoot.body) mountRoot.body.appendChild(overlay);
  else mountRoot.appendChild(overlay);

  const eventRoot = overlay.getRootNode() as Document | ShadowRoot;
  eventRoot.addEventListener('keydown', onKeyDown as EventListener, true);
  try {
    trap = createFocusTrap(eventRoot);
    trap.activate(overlay, closeBtn);
  } catch {
    closeBtn.focus();
  }
  activeLightbox = { el: overlay, close };
  return overlay;
}
