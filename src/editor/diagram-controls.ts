/**
 * 图表工具栏、缩放/平移、导出 SVG/PNG、复制图片与全屏查看器
 *
 * 复用范围：
 * - 实时预览的 Mermaid/flow/sequence 卡片与「源码展开」预览卡
 * - 阅读模式渲染后的 Mermaid 块
 * - 全屏图表查看器（独立于卡片缩放模型，支持平移与缩放）
 */
import { writeClipboard } from '../utils/clipboard';

export interface DiagramLabels {
  source: string;
  zoomOut: string;
  zoomIn: string;
  fit: string;
  download: string;
  downloadPng: string;
  fullscreen: string;
  close: string;
  viewer: string;
  empty: string;
  errorPrefix: string;
  copied: string;
  copyFailed: string;
}

export function diagramLabels(locale = 'zh-CN'): DiagramLabels {
  if (locale === 'en-US') {
    return {
      source: 'Source',
      zoomOut: 'Zoom out',
      zoomIn: 'Zoom in',
      fit: 'Reset zoom',
      download: 'Download SVG',
      downloadPng: 'Download PNG',
      fullscreen: 'Fullscreen',
      close: 'Close',
      viewer: 'Diagram viewer',
      empty: 'Empty diagram',
      errorPrefix: 'Diagram error: ',
      copied: 'Image copied',
      copyFailed: 'Copy failed',
    };
  }
  return {
    source: '源码',
    zoomOut: '缩小',
    zoomIn: '放大',
    fit: '重置缩放',
    download: '下载 SVG',
    downloadPng: '下载 PNG',
    fullscreen: '全屏',
    close: '关闭',
    viewer: '图表查看器',
    empty: '空图表',
    errorPrefix: '图表错误：',
    copied: '图片已复制',
    copyFailed: '复制失败',
  };
}

const SVG_OPEN =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

const ICONS = {
  source: `${SVG_OPEN}<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"></path></svg>`,
  zoomOut: `${SVG_OPEN}<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5M8.5 11h5"></path></svg>`,
  zoomIn: `${SVG_OPEN}<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5M8.5 11h5M11 8.5v5"></path></svg>`,
  fit: `${SVG_OPEN}<path d="M9 4v3a2 2 0 0 1-2 2H4M15 4v3a2 2 0 0 0 2 2h3M9 20v-3a2 2 0 0 0-2-2H4M15 20v-3a2 2 0 0 1 2-2h3"></path></svg>`,
  download: `${SVG_OPEN}<path d="M12 4v11M7 10l5 5 5-5M5 20h14"></path></svg>`,
  expand: `${SVG_OPEN}<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>`,
  image: `${SVG_OPEN}<rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="9" cy="10" r="1.8"></circle><path d="m21 16-5-5L5 20"></path></svg>`,
  close: `${SVG_OPEN}<path d="M6 6l12 12M18 6 6 18"></path></svg>`,
};

/** 缩放步进倍率 */
const ZOOM_STEP = 1.25;

export interface DiagramZoomController {
  readonly scale: number;
  zoomBy(factor: number): void;
  reset(): void;
  destroy(): void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** 规范化 SVG 根属性：确保 viewBox 与显式宽高与原始尺寸一致 */
function normalizeSvgForZoom(svg: SVGSVGElement) {
  const vb = svg.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    if (Number(svg.getAttribute('width')) !== vb.width) svg.setAttribute('width', String(vb.width));
    if (Number(svg.getAttribute('height')) !== vb.height) svg.setAttribute('height', String(vb.height));
  } else {
    const r = svg.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) svg.setAttribute('viewBox', `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
  }
}

/**
 * 卡片内缩放器：使用的 pele `enableZoom` 一致采用 **viewBox** 缩放/平移
 * - 卡片自身外框高度保持稳定，不推动下方文档跳动
 * - 缩放范围：[fit, max(fit, 8)]；缩回最小倍率时恢复初始视图
 * - Ctrl/⌘ + 滚轮围绕指针缩放；双击在 2x 与复位之间切换；放大后可拖拽平移
 */
class CardDiagramZoomer implements DiagramZoomController {
  private container: HTMLElement;
  private maxScale: number;
  private svg: SVGSVGElement | null = null;
  private natural = { width: 0, height: 0 };
  private homeViewBox = '';
  private homeOrigin = { x: 0, y: 0 };
  private box = { width: 0, height: 0 };
  private expand = false;
  private fit = 1;
  private cur = 0; // 0 表示未缩放（home）
  private panX = 0;
  private panY = 0;
  private ro: ResizeObserver | null = null;
  private drag: { id: number; x: number; y: number } | null = null;
  private moved = false;
  private destroyed = false;

  constructor(container: HTMLElement, maxScale = 8) {
    this.container = container;
    this.maxScale = maxScale;
    this.mount();
  }

  private mount() {
    this.svg = this.container.querySelector('svg');
    if (!this.svg) return;
    normalizeSvgForZoom(this.svg);
    const vb = this.svg.viewBox.baseVal;
    this.natural = { width: vb.width || 0, height: vb.height || 0 };
    this.homeViewBox = this.svg.getAttribute('viewBox') || `0 0 ${this.natural.width} ${this.natural.height}`;
    this.homeOrigin = { x: vb.x || 0, y: vb.y || 0 };
    this.panX = this.homeOrigin.x;
    this.panY = this.homeOrigin.y;
    this.measureHome();
    this.reset();

    this.svg.setAttribute('tabindex', '0');
    this.container.addEventListener('wheel', this.onWheel, { passive: false });
    this.container.addEventListener('dblclick', this.onDblClick);
    this.container.addEventListener('pointerdown', this.onPointerDown);
    this.container.addEventListener('pointermove', this.onPointerMove);
    this.container.addEventListener('pointerup', this.onPointerEnd);
    this.container.addEventListener('pointercancel', this.onPointerEnd);
    this.container.addEventListener('click', this.onClickCapture, true);
    this.svg.addEventListener('keydown', this.onKeyDown);
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => {
        if (this.cur === 0) this.measureHome();
      });
      this.ro.observe(this.container);
    }
  }

  private measureHome() {
    if (!this.svg) return;
    // 先清除上次缩放留下的内联尺寸，测量自然布局尺寸
    this.svg.style.width = '';
    this.svg.style.height = '';
    this.svg.style.maxWidth = '';
    this.svg.style.maxHeight = '';
    this.svg.style.display = '';
    this.svg.style.margin = '';
    const r = this.svg.getBoundingClientRect();
    this.fit = r.width > 0 && this.natural.width > 0 ? r.width / this.natural.width : 1;
    const cs = getComputedStyle(this.container);
    const padX = parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
    const padY = parseFloat(cs.paddingTop || '0') + parseFloat(cs.paddingBottom || '0');
    const bw = Math.max(r.width, this.container.clientWidth - padX) || r.width || this.natural.width;
    const bh = Math.max(r.height, this.container.clientHeight - padY) || r.height || this.natural.height;
    this.expand = bw > r.width + 1 || bh > r.height + 1;
    this.box = this.expand ? { width: bw, height: bh } : { width: r.width, height: r.height };
  }

  get scale(): number {
    return this.cur || this.fit;
  }

  private applyViewBox(x: number, y: number, w: number, h: number) {
    if (!this.svg) return;
    const nw = this.natural.width || w;
    const nh = this.natural.height || h;
    const cx = w >= nw ? Math.min(Math.max(x, nw - w), 0) : clamp(x, 0, nw - w);
    const cy = h >= nh ? Math.min(Math.max(y, nh - h), 0) : clamp(y, 0, nh - h);
    this.panX = cx;
    this.panY = cy;
    this.svg.setAttribute('viewBox', `${cx} ${cy} ${w} ${h}`);
  }

  private zoomToScale(nextScale: number, clientX?: number, clientY?: number) {
    if (!this.svg || this.natural.width <= 0) return;
    const minS = this.fit;
    const maxS = Math.max(this.fit, this.maxScale);
    const next = clamp(nextScale, minS, maxS);
    if (next <= minS * 1.001) {
      this.reset();
      return;
    }
    if (this.cur === 0) this.measureHome();
    const prevScale = this.cur || this.fit;
    const rect = this.svg.getBoundingClientRect();
    const ax = clientX ?? rect.left + rect.width / 2;
    const ay = clientY ?? rect.top + rect.height / 2;
    const wx = this.panX + (ax - rect.left) / prevScale;
    const wy = this.panY + (ay - rect.top) / prevScale;

    this.cur = next;
    let newRect = rect;
    if (this.expand) {
      this.svg.style.maxWidth = 'none';
      this.svg.style.maxHeight = 'none';
      this.svg.style.margin = '0';
      this.svg.style.display = 'block';
      this.svg.style.width = `${this.box.width}px`;
      this.svg.style.height = `${this.box.height}px`;
      newRect = this.svg.getBoundingClientRect();
    }
    const vw = this.box.width / next;
    const vh = this.box.height / next;
    const newLeft = wx - (ax - newRect.left) / next;
    const newTop = wy - (ay - newRect.top) / next;
    this.applyViewBox(newLeft, newTop, vw, vh);
    this.svg.style.cursor = 'grab';
    this.svg.style.userSelect = 'none';
    this.svg.style.touchAction = 'none';
  }

  zoomBy(factor: number) {
    this.zoomToScale(this.scale * factor);
  }

  reset() {
    if (!this.svg) return;
    this.cur = 0;
    this.panX = this.homeOrigin.x;
    this.panY = this.homeOrigin.y;
    // 精确恢复初始 viewBox（保留 Mermaid 原始 minX/minY）
    if (this.homeViewBox) {
      this.svg.setAttribute('viewBox', this.homeViewBox);
    }
    this.svg.style.width = '';
    this.svg.style.height = '';
    this.svg.style.maxWidth = '';
    this.svg.style.maxHeight = '';
    this.svg.style.display = '';
    this.svg.style.margin = '';
    this.svg.style.cursor = '';
    this.svg.style.userSelect = '';
    this.svg.style.touchAction = '';
    this.measureHome();
  }

  private onWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    const dy = clamp(-e.deltaY, -24, 24);
    this.zoomToScale(this.scale * 2 ** (dy * 0.02), e.clientX, e.clientY);
  };

  private onDblClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest?.('.ink-diagram-toolbar')) return;
    e.preventDefault();
    if (this.cur === 0) this.zoomToScale(Math.max(1, this.fit * 2), e.clientX, e.clientY);
    else this.reset();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.cur === 0 || e.button !== 0) return;
    if ((e.target as HTMLElement).closest?.('.ink-diagram-toolbar')) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.moved = false;
    try {
      this.container.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (this.svg) this.svg.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag || this.drag.id !== e.pointerId || this.cur === 0) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 1) this.moved = true;
    const vb = this.svg?.viewBox.baseVal;
    const vw = vb && vb.width ? vb.width : this.box.width / this.cur;
    const vh = vb && vb.height ? vb.height : this.box.height / this.cur;
    this.applyViewBox(this.panX - dx / this.cur, this.panY - dy / this.cur, vw, vh);
  };

  private onPointerEnd = (e: PointerEvent) => {
    if (!this.drag || this.drag.id !== e.pointerId) return;
    this.drag = null;
    try {
      this.container.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (this.svg) this.svg.style.cursor = 'grab';
  };

  private onClickCapture = (e: MouseEvent) => {
    if (!this.moved) return;
    this.moved = false;
    e.preventDefault();
    e.stopPropagation();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === '+' || k === '=') this.zoomBy(ZOOM_STEP);
    else if (k === '-') this.zoomBy(1 / ZOOM_STEP);
    else if ((k === '0' || k === 'Escape') && this.cur !== 0) this.reset();
    else if (this.cur !== 0 && (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown')) {
      const d = 48 / this.cur;
      const vb = this.svg?.viewBox.baseVal;
      if (vb) {
        const dx = k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0;
        const dy = k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0;
        this.applyViewBox(this.panX + dx, this.panY + dy, vb.width, vb.height);
      }
    } else return;
    e.preventDefault();
  };

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.ro?.disconnect();
    this.container.removeEventListener('wheel', this.onWheel);
    this.container.removeEventListener('dblclick', this.onDblClick);
    this.container.removeEventListener('pointerdown', this.onPointerDown);
    this.container.removeEventListener('pointermove', this.onPointerMove);
    this.container.removeEventListener('pointerup', this.onPointerEnd);
    this.container.removeEventListener('pointercancel', this.onPointerEnd);
    this.container.removeEventListener('click', this.onClickCapture, true);
    this.svg?.removeEventListener('keydown', this.onKeyDown);
    this.svg?.removeAttribute('tabindex');
  }
}

/**
 * 全屏查看器缩放器：CSS transform 平移/缩放，自适应容器居中
 */
class ViewerDiagramZoomer implements DiagramZoomController {
  private canvas: HTMLElement;
  private svg: SVGSVGElement;
  private baseW: number;
  private baseH: number;
  private curScale = 1;
  private tx = 0;
  private ty = 0;
  private drag: { id: number; x: number; y: number } | null = null;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    this.svg = canvas.querySelector('svg')!;
    this.baseW = 0;
    this.baseH = 0;
    this.computeBase();
    this.reset();
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerEnd);
    canvas.addEventListener('pointercancel', this.onPointerEnd);
    canvas.addEventListener('dblclick', this.onDblClick);
  }

  private computeBase() {
    const vb = this.svg.viewBox?.baseVal;
    this.baseW = vb && vb.width > 0 ? vb.width : this.svg.getBoundingClientRect().width || 800;
    this.baseH = vb && vb.height > 0 ? vb.height : this.svg.getBoundingClientRect().height || 600;
  }

  private fitScale(): number {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height || !this.baseW || !this.baseH) return 1;
    return clamp(Math.min((r.width - 40) / this.baseW, (r.height - 40) / this.baseH), 0.05, 8);
  }

  get scale(): number {
    return this.curScale;
  }

  private apply() {
    this.svg.style.flex = 'none';
    this.svg.style.maxWidth = 'none';
    this.svg.style.maxHeight = 'none';
    this.svg.style.width = `${Math.round(this.baseW)}px`;
    this.svg.style.height = `${Math.round(this.baseH)}px`;
    this.svg.style.transformOrigin = '50% 50%';
    this.svg.style.transform = `translate(${this.tx.toFixed(1)}px, ${this.ty.toFixed(1)}px) scale(${this.curScale.toFixed(4)})`;
  }

  zoomBy(factor: number, cx?: number, cy?: number) {
    const next = clamp(this.curScale * factor, 0.05, 32);
    const r = this.canvas.getBoundingClientRect();
    const ax = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2);
    const ay = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const ratio = next / this.curScale;
    this.tx = ax - (ax - this.tx) * ratio;
    this.ty = ay - (ay - this.ty) * ratio;
    this.curScale = next;
    this.apply();
  }

  reset() {
    this.curScale = this.fitScale();
    this.tx = 0;
    this.ty = 0;
    this.apply();
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const dy = clamp(-e.deltaY, -60, 60);
    this.zoomBy(Math.exp(dy * 0.003), e.clientX, e.clientY);
  };

  private onDblClick = (e: MouseEvent) => {
    if (Math.abs(this.curScale - this.fitScale()) < 0.05) this.zoomBy(2, e.clientX, e.clientY);
    else this.reset();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.canvas.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag || this.drag.id !== e.pointerId) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    this.tx += dx;
    this.ty += dy;
    this.apply();
  };

  private onPointerEnd = (e: PointerEvent) => {
    if (!this.drag || this.drag.id !== e.pointerId) return;
    this.drag = null;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.canvas.style.cursor = 'grab';
  };

  destroy() {
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerEnd);
    this.canvas.removeEventListener('pointercancel', this.onPointerEnd);
    this.canvas.removeEventListener('dblclick', this.onDblClick);
  }
}

function makeButton(
  cls: string,
  action: string,
  title: string,
  icon: string,
  onClick: (e: MouseEvent) => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = cls;
  btn.dataset.action = action;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.tabIndex = -1;
  btn.innerHTML = icon;
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick(e);
  });
  return btn;
}

const zoomers = new WeakMap<HTMLElement, DiagramZoomController>();

/** 获取（或惰性创建）某个图表容器的缩放器 */
export function getCardZoomer(container: HTMLElement): DiagramZoomController | null {
  if (!container.querySelector('svg')) return null;
  let z = zoomers.get(container);
  if (!z) {
    z = new CardDiagramZoomer(container, 8);
    zoomers.set(container, z);
  }
  return z;
}

/** 重新渲染前调用：销毁旧缩放器避免残留事件监听 */
export function detachDiagramZoomer(container: HTMLElement) {
  const z = zoomers.get(container);
  if (z) {
    z.destroy();
    zoomers.delete(container);
  }
}

export interface DiagramToolbarOptions {
  /** 是否为源码展开态下方的预览卡（预览卡无「源码」按钮） */
  preview?: boolean;
  locale?: string;
  /** 「源码」按钮回调（非预览卡传入） */
  onSource?: (e: MouseEvent) => void;
}

/**
 * 挂载 对齐的图表悬浮工具栏（追加到 root 右上角）
 * 按钮顺序：源码(可选) / 缩小 / 放大 / 重置缩放 / 下载 SVG / 全屏
 */
export function attachDiagramToolbar(
  root: HTMLElement,
  body: HTMLElement,
  options: DiagramToolbarOptions = {},
): HTMLDivElement {
  if (root.querySelector(':scope > .ink-diagram-toolbar')) return root.querySelector(':scope > .ink-diagram-toolbar')!;
  const labels = diagramLabels(options.locale);
  const toolbar = document.createElement('div');
  toolbar.className = 'ink-diagram-toolbar';

  if (!options.preview && options.onSource) {
    toolbar.appendChild(
      makeButton('ink-diagram-source', 'source', labels.source, ICONS.source, options.onSource),
    );
  }
  toolbar.append(
    makeButton('ink-diagram-action', 'zoom-out', labels.zoomOut, ICONS.zoomOut, () => {
      getCardZoomer(body)?.zoomBy(1 / ZOOM_STEP);
    }),
    makeButton('ink-diagram-action', 'zoom-in', labels.zoomIn, ICONS.zoomIn, () => {
      getCardZoomer(body)?.zoomBy(ZOOM_STEP);
    }),
    makeButton('ink-diagram-action', 'reset-zoom', labels.fit, ICONS.fit, () => {
      getCardZoomer(body)?.reset();
    }),
    makeButton('ink-diagram-action', 'download-svg', labels.download, ICONS.download, () => {
      downloadDiagramSvg(body);
    }),
    makeButton('ink-diagram-action', 'fullscreen', labels.fullscreen, ICONS.expand, () => {
      openDiagramViewer(body, { locale: options.locale });
    }),
  );
  root.appendChild(toolbar);
  return toolbar;
}

/* ------------------------------------------------------------------ */
/* 导出 SVG / PNG / 复制图片                                            */
/* ------------------------------------------------------------------ */

let downloadSeq = 0;

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function buildStandaloneSvg(body: HTMLElement): { blob: Blob; width: number; height: number; svgText: string } | null {
  const svg = body.querySelector('svg');
  if (!svg) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const vb = svg.viewBox?.baseVal;
  const rect = svg.getBoundingClientRect();
  const w = vb && vb.width > 0 ? vb.width : parseFloat(svg.getAttribute('width') || '') || rect.width || 800;
  const h = vb && vb.height > 0 ? vb.height : parseFloat(svg.getAttribute('height') || '') || rect.height || 600;
  if (vb && vb.width > 0) clone.setAttribute('viewBox', `0 0 ${vb.width} ${vb.height}`);
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  // 清理由缩放产生的内联 transform，保证导出的是原图比例
  clone.style.transform = '';
  const svgText = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  return { blob, width: w, height: h, svgText };
}

export function downloadDiagramSvg(body: HTMLElement): boolean {
  const info = buildStandaloneSvg(body);
  if (!info) return false;
  downloadSeq += 1;
  triggerDownload(info.blob, `diagram-${downloadSeq}.svg`);
  return true;
}

export async function renderDiagramPngBlob(body: HTMLElement): Promise<Blob | null> {
  const info = buildStandaloneSvg(body);
  if (!info) return null;
  const url = URL.createObjectURL(info.blob);
  try {
    const img = new Image();
    img.decoding = 'sync';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(info.width * 2));
    canvas.height = Math.max(1, Math.round(info.height * 2));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadDiagramPng(body: HTMLElement): Promise<boolean> {
  const blob = await renderDiagramPngBlob(body);
  if (!blob) return false;
  downloadSeq += 1;
  triggerDownload(blob, `diagram-${downloadSeq}.png`);
  return true;
}

/** 复制图片：优先写 PNG 到剪贴板，失败回退复制 SVG 源码文本（按默认行为） */
export async function copyDiagramImage(body: HTMLElement): Promise<boolean> {
  const blob = await renderDiagramPngBlob(body);
  if (blob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      /* 回退到 SVG 文本 */
    }
  }
  const svg = body.querySelector('svg');
  if (!svg) return false;
  return writeClipboard(new XMLSerializer().serializeToString(svg));
}

/** 轻提示，渲染在指定节点所在的 ShadowRoot / document 内 */
export function showDiagramToast(anchorEl: HTMLElement, text: string, kind: 'success' | 'error' = 'success') {
  const root = (anchorEl.getRootNode() as Document | ShadowRoot) || document;
  root.querySelectorAll('.ink-diagram-toast').forEach((n) => n.remove());
  const el = document.createElement('div');
  el.className = `ink-diagram-toast ${kind}`;
  el.setAttribute('role', 'status');
  el.textContent = text;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-hiding');
    setTimeout(() => el.remove(), 180);
  }, 2000);
}

/* ------------------------------------------------------------------ */
/* 全屏图表查看器                            */
/* ------------------------------------------------------------------ */

let activeViewer: { close: () => void; el: HTMLElement } | null = null;

export interface DiagramViewerHandle {
  el: HTMLElement;
  close: () => void;
}

export function isDiagramViewerOpen(): boolean {
  return !!activeViewer;
}

export function closeDiagramViewer(): void {
  activeViewer?.close();
}

export function openDiagramViewer(
  sourceBody: HTMLElement,
  options: { locale?: string; host?: Document | ShadowRoot; restoreFocusTo?: HTMLElement | null } = {},
): DiagramViewerHandle | null {
  const sourceSvg = sourceBody.querySelector('svg');
  if (!sourceSvg || activeViewer) return null;

  const labels = diagramLabels(options.locale || 'zh-CN');
  const prevActive = (options.restoreFocusTo ?? document.activeElement) as HTMLElement | null;
  const prevBodyOverflow = document.body.style.overflow;

  const canvas = document.createElement('div');
  canvas.className = 'ink-diagram-viewer-canvas';
  const clone = sourceSvg.cloneNode(true) as SVGSVGElement;
  if (clone.getAttribute('preserveAspectRatio') === 'none') clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const vb = sourceSvg.viewBox?.baseVal;
  if (!(vb && vb.width > 0)) {
    const r = sourceSvg.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) clone.setAttribute('viewBox', `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
  }
  clone.removeAttribute('tabindex');
  clone.style.cursor = '';
  clone.style.transform = '';
  canvas.appendChild(clone);

  const stage = document.createElement('div');
  stage.className = 'ink-diagram-viewer-stage';
  stage.appendChild(canvas);

  const viewer = document.createElement('div');
  viewer.className = 'ink-diagram-viewer';
  viewer.setAttribute('role', 'dialog');
  viewer.setAttribute('aria-modal', 'true');
  viewer.setAttribute('aria-label', labels.viewer);

  let zoomer: ViewerDiagramZoomer | null = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    zoomer?.destroy();
    zoomer = null;
    viewer.remove();
    document.body.style.overflow = prevBodyOverflow;
    document.body.classList.remove('ink-diagram-viewer-open');
    activeViewer = null;
    const target = prevActive && prevActive.isConnected ? prevActive : null;
    target?.focus?.();
  };

  const actions = document.createElement('div');
  actions.className = 'ink-diagram-viewer-actions';
  const viewerAction = (
    cls: string,
    act: string,
    title: string,
    icon: string,
    fn: (e: MouseEvent) => void,
  ) => {
    const btn = makeButton(cls, act, title, icon, fn);
    btn.tabIndex = -1;
    return btn;
  };
  actions.append(
    viewerAction('ink-diagram-action', 'zoom-out', labels.zoomOut, ICONS.zoomOut, () => zoomer?.zoomBy(1 / ZOOM_STEP)),
    viewerAction('ink-diagram-action', 'zoom-in', labels.zoomIn, ICONS.zoomIn, () => zoomer?.zoomBy(ZOOM_STEP)),
    viewerAction('ink-diagram-action', 'reset-zoom', labels.fit, ICONS.fit, () => zoomer?.reset()),
    viewerAction('ink-diagram-action', 'download-svg', labels.download, ICONS.download, () => downloadDiagramSvg(canvas)),
    viewerAction('ink-diagram-action', 'download-png', labels.downloadPng, ICONS.image, () => void downloadDiagramPng(canvas)),
  );
  const closeBtn = viewerAction('ink-diagram-action ink-diagram-viewer-close', 'close', labels.close, ICONS.close, close);
  actions.appendChild(closeBtn);

  viewer.append(stage, actions);
  viewer.addEventListener('mousedown', (e) => {
    if (e.target === viewer || e.target === stage) {
      e.preventDefault();
      close();
    }
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
      e.preventDefault();
      e.stopPropagation();
      zoomer?.zoomBy(ZOOM_STEP);
    } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault();
      e.stopPropagation();
      zoomer?.zoomBy(1 / ZOOM_STEP);
    }
  };

  const mountHost = options.host ?? (sourceBody.getRootNode() as Document | ShadowRoot) ?? document;
  if ((mountHost as Document).body) (mountHost as Document).body.appendChild(viewer);
  else (mountHost as ShadowRoot).appendChild(viewer);
  document.addEventListener('keydown', onKeyDown, true);
  document.body.classList.add('ink-diagram-viewer-open');
  document.body.style.overflow = 'hidden';
  activeViewer = { close, el: viewer };

  zoomer = new ViewerDiagramZoomer(canvas);
  // 将关闭按钮聚焦但用 mousedown preventDefault 避免抢编辑器焦点记录
  closeBtn.focus({ preventScroll: true });
  return { el: viewer, close };
}
