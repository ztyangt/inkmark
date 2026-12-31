/**
 * <ink-outline-rail> 章节刻度条
 *
 * 功能：
 * - 每个标题渲染一条刻度线，按层级分级（strong / lv-N / data-rank）
 * - 当前章节高亮（蓝/主题色 + 光晕），点击刻度跳转到对应标题
 * - 悬停显示标题提示，指针沿刻度条移动产生波峰动画
 * - 形态切换：刻度 / 图标 / 面板；外观：等长刻度 / 按标题层级、悬停显示标题 / 展开面板
 * - 左右位置切换、复制大纲、回到顶部/底部、关闭与重新展开
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import type { InkMarkHeading, InkMarkLocale } from '../types';
import { t } from '../config/defaults';
import outlineRailCss from '../styles/components/outline-rail.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

export type RailSide = 'left' | 'right';
export type RailForm = 'tick' | 'icon' | 'panel';
export type RailTickLength = 'uniform' | 'level';
export type RailHoverBehavior = 'tip' | 'panel';

interface RailMenuItem {
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  separator?: boolean;
  submenu?: RailMenuItem[];
  run?: () => void;
}

const WAVE_RADIUS = 52;
/** 标题数量超过该阈值时刻度条启用窗口化渲染（仅挂载视口附近刻度） */
const RAIL_VIRTUALIZE_THRESHOLD = 160;
const RAIL_ITEM_HEIGHT = 10;
const RAIL_OVERSCAN = 10;

const ICON_PATHS: Record<string, string> = {
  outline: '<path d="M4 6h16"/><path d="M4 12h10"/><path d="M4 18h13"/>',
  form: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="M13 9h5"/><path d="M13 13h5"/>',
  pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z"/>',
  top: '<path d="m7 13 5-5 5 5"/><path d="m7 18 5-5 5 5"/>',
  bottom: '<path d="m7 6 5 5 5-5"/><path d="m7 11 5 5 5-5"/>',
  copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
};

function iconSvg(name: string, size = 15): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}

export class InkOutlineRailElement extends HTMLElementBase {
  private root: ShadowRoot;
  private rail!: HTMLElement;
  private panel!: HTMLElement;
  private tip!: HTMLElement;
  private launcher!: HTMLButtonElement;
  private toolbar!: HTMLElement;
  private menuEl!: HTMLElement;

  private headings: InkMarkHeading[] = [];
  private activePos = -1;
  private locale: InkMarkLocale = 'zh-CN';

  side: RailSide = 'left';
  form: RailForm = 'tick';
  tickLength: RailTickLength = 'uniform';
  hoverBehavior: RailHoverBehavior = 'tip';
  wrapTitles = true;

  /** 点击刻度回调 */
  onSelect?: (heading: InkMarkHeading) => void;
  /** 跳转文档位置（0 = 顶部，doc.length = 底部） */
  onJump?: (pos: number) => void;
  /** 复制大纲文本 */
  onCopy?: (text: string) => void;

  private items: { pos: number; el: HTMLButtonElement; tick: HTMLElement }[] = [];
  private centers: number[] = [];
  private waveValues: number[] = [];
  private waveRange = { start: 0, end: 0 };
  private waveFrame = 0;
  private waveClientY = 0;
  private activeIndex = -1;
  private virtual = false;
  private virtualStart = 0;
  private virtualEnd = 0;
  private renderedEls = new Map<number, HTMLButtonElement>();
  private renderedTicks = new Map<number, HTMLElement>();
  private scrollFrame = 0;
  private panelHeight = 960;
  private resizeObserver: ResizeObserver | null = null;
  private levelMeta: Array<{ lv: number; rank: number; label: string }> = [];

  private tipTimer = 0;
  private hoverTimer = 0;
  private hoverPanelOpenTimer = 0;
  private hoverPanelCloseTimer = 0;
  private showTipTimer = 0;
  private hideTipTimer = 0;
  private hoverIndex = -1;
  private hoverPanel = false;
  private iconPreview = false;

  private menuItems: RailMenuItem[] = [];
  private menuStack: { label: string; items: RailMenuItem[] }[] = [];
  private menuOpen = false;
  private docPointerDown = (event: PointerEvent) => {
    if (!this.menuOpen) return;
    const path = event.composedPath();
    if (!path.includes(this) && !path.includes(this.menuEl)) this.closeMenu();
  };

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(outlineRailCss));
    this.root.innerHTML = `
      <div class="outline-rail is-left" part="rail-root" role="navigation" tabindex="0">
        <div class="outline-toolbar" part="rail-toolbar" role="toolbar"></div>
        <div class="outline-rail-panel" part="rail-panel" role="group"></div>
        <div class="outline-rail-tip" part="rail-tip" role="tooltip" aria-hidden="true"></div>
        <button class="outline-rail-launcher" part="rail-launcher" type="button"></button>
      </div>
      <div class="outline-rail-menu" part="rail-menu" hidden></div>`;
    this.rail = this.root.querySelector('.outline-rail')!;
    this.panel = this.root.querySelector('.outline-rail-panel')!;
    this.tip = this.root.querySelector('.outline-rail-tip')!;
    this.launcher = this.root.querySelector('.outline-rail-launcher')!;
    this.toolbar = this.root.querySelector('.outline-toolbar')!;
    this.menuEl = this.root.querySelector('.outline-rail-menu')!;

    this.buildToolbar();
    this.bindEvents();
    this.applyState();
    this.render();
  }

  connectedCallback(): void {
    document.addEventListener('pointerdown', this.docPointerDown, true);
    if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(() => {
        const h = this.panel.clientHeight;
        if (h > 0 && Math.abs(h - this.panelHeight) > 1) {
          this.panelHeight = h;
          if (this.virtual) this.renderVirtualWindow(false);
        }
      });
      this.resizeObserver.observe(this.panel);
    }
  }

  disconnectedCallback(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    document.removeEventListener('pointerdown', this.docPointerDown, true);
    this.clearTimers();
    if (this.waveFrame) cancelAnimationFrame(this.waveFrame);
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = 0;
  }

  setLocale(locale: InkMarkLocale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    this.buildToolbar();
    this.renderMenu();
  }

  setHeadings(headings: InkMarkHeading[]): void {
    this.headings = headings;
    this.render();
  }

  setActive(pos: number): void {
    if (this.activePos === pos) return;
    this.activePos = pos;
    this.updateActive();
  }

  setSide(side: RailSide): void {
    this.side = side;
    this.applyState();
  }

  setForm(form: RailForm): void {
    this.form = form;
    this.closeHoverPanel();
    this.closeIconPreview();
    this.applyState();
    this.render();
  }

  setTickLength(length: RailTickLength): void {
    this.tickLength = length;
    this.applyState();
  }

  setHoverBehavior(behavior: RailHoverBehavior): void {
    this.hoverBehavior = behavior;
    if (behavior === 'panel') {
      this.clearWave();
      this.hideTip(0);
    }
    this.applyState();
  }

  setWrapTitles(wrap: boolean): void {
    this.wrapTitles = wrap;
    this.applyState();
  }

  refresh(): void {
    this.clearWave();
    this.measureTicks();
    this.measureOpenWidth();
    this.updateActive();
  }

  /* ------------------------------- 渲染 ------------------------------- */

  private tr(zh: string, en: string): string {
    return t(zh, en, this.locale);
  }

  private applyState(): void {
    this.rail.classList.toggle('is-left', this.side === 'left');
    this.rail.classList.toggle('is-right', this.side === 'right');
    this.rail.classList.toggle('tick-level', this.tickLength === 'level');
    this.rail.classList.toggle('wrap-titles', this.wrapTitles);
    this.rail.classList.toggle('open', this.form === 'panel');
    this.rail.classList.toggle('closed', this.form === 'icon');
    this.rail.classList.toggle('empty', this.headings.length === 0);
    this.rail.setAttribute('aria-label', this.tr('文档大纲', 'Document outline'));
    this.launcher.title = this.tr('展开大纲', 'Expand outline');
    this.launcher.setAttribute('aria-label', this.launcher.title);
    this.launcher.innerHTML = iconSvg('outline', 16);
    this.toolbar.setAttribute('aria-label', this.tr('大纲操作', 'Outline actions'));
  }

  private prepareLevelMeta(): void {
    let minLevel = 6;
    for (const h of this.headings) if (h.level < minLevel) minLevel = h.level;
    const emptyLabel = this.tr('(无标题)', '(untitled)');
    this.levelMeta = this.headings.map((heading) => ({
      lv: Math.min(6, Math.max(1, heading.level - minLevel + 1)),
      rank: Math.min(3, Math.max(0, heading.level - minLevel)),
      label: heading.text || emptyLabel,
    }));
  }

  private createRailItem(index: number): HTMLButtonElement {
    const heading = this.headings[index];
    const meta = this.levelMeta[index];
    const tick = document.createElement('span');
    tick.className = 'outline-rail-tick';
    tick.setAttribute('part', 'rail-tick');
    tick.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'outline-rail-text';
    text.textContent = meta.label;
    const level = document.createElement('span');
    level.className = 'outline-rail-level';
    level.setAttribute('aria-hidden', 'true');
    level.textContent = `H${heading.level}`;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = `outline-rail-item lv-${meta.lv}${heading.level <= 2 ? ' strong' : ''}`;
    button.setAttribute('part', 'rail-item');
    button.dataset.index = String(index);
    button.dataset.level = String(heading.level);
    button.dataset.rank = String(meta.rank);
    button.dataset.pos = String(heading.pos);
    button.setAttribute('aria-label', meta.label);
    button.title = meta.label;
    button.append(tick, text, level);
    return button;
  }

  private render(): void {
    this.clearWave();
    this.hideTip(0);
    this.items = [];
    this.centers = [];
    this.waveValues = [];
    this.activeIndex = -1;
    this.renderedEls.clear();
    this.renderedTicks.clear();
    this.panel.replaceChildren();
    this.rail.classList.toggle('empty', this.headings.length === 0);
    if (!this.headings.length) {
      this.virtual = false;
      this.hideTip(0);
      this.closeHoverPanel();
      return;
    }
    this.prepareLevelMeta();
    this.virtual =
      this.headings.length > RAIL_VIRTUALIZE_THRESHOLD && this.form === 'tick' && !this.hoverPanel && !this.iconPreview;
    if (this.virtual) {
      this.renderVirtualWindow(true);
    } else {
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < this.headings.length; i++) {
        const button = this.createRailItem(i);
        const tick = button.querySelector<HTMLElement>('.outline-rail-tick')!;
        fragment.appendChild(button);
        this.items.push({ pos: this.headings[i].pos, el: button, tick });
      }
      this.panel.appendChild(fragment);
    }
    this.updateActive();
    this.measureTicks();
    this.measureOpenWidth();
  }

  /** 虚拟刻度窗口：仅挂载当前滚动视口附近的刻度项，保持面板总高度不变 */
  private renderVirtualWindow(force: boolean): void {
    if (!this.virtual) return;
    const total = this.headings.length;
    const viewportH = this.panelHeight;
    let start = Math.max(0, Math.floor(this.panel.scrollTop / RAIL_ITEM_HEIGHT) - RAIL_OVERSCAN);
    let end = Math.min(total, Math.ceil((this.panel.scrollTop + viewportH) / RAIL_ITEM_HEIGHT) + RAIL_OVERSCAN);
    if (start >= end) end = Math.min(total, start + 1);
    if (!force && start === this.virtualStart && end === this.virtualEnd) return;
    this.virtualStart = start;
    this.virtualEnd = end;
    this.renderedEls.clear();
    this.renderedTicks.clear();
    const fragment = document.createDocumentFragment();
    if (start > 0) {
      const spacer = document.createElement('div');
      spacer.className = 'outline-rail-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.style.height = `${start * RAIL_ITEM_HEIGHT}px`;
      fragment.appendChild(spacer);
    }
    for (let i = start; i < end; i++) {
      const button = this.createRailItem(i);
      const tick = button.querySelector<HTMLElement>('.outline-rail-tick')!;
      this.renderedEls.set(i, button);
      this.renderedTicks.set(i, tick);
      fragment.appendChild(button);
    }
    if (end < total) {
      const spacer = document.createElement('div');
      spacer.className = 'outline-rail-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.style.height = `${(total - end) * RAIL_ITEM_HEIGHT}px`;
      fragment.appendChild(spacer);
    }
    this.panel.replaceChildren(fragment);
    this.applyActiveToRendered();
  }

  private tickAt(index: number): HTMLElement | undefined {
    return this.virtual ? this.renderedTicks.get(index) : this.items[index]?.tick;
  }

  private applyActiveToRendered(): void {
    if (!this.virtual) return;
    for (const [index, el] of this.renderedEls) {
      const on = index === this.activeIndex;
      el.classList.toggle('active', on);
      this.renderedTicks.get(index)?.classList.toggle('active', on);
      if (on) el.setAttribute('aria-current', 'location');
      else el.removeAttribute('aria-current');
    }
  }

  private updateActive(): void {
    // 二分查找当前章节对应的刻度，仅切换旧/新两项 class（海量标题时 O(log n)）
    let lo = 0;
    let hi = this.headings.length - 1;
    let active = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (this.headings[mid].pos <= this.activePos) {
        active = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (active === this.activeIndex) return;
    if (this.virtual) {
      this.activeIndex = active;
      this.applyActiveToRendered();
      return;
    }
    const prev = this.items[this.activeIndex];
    if (prev) {
      prev.el.classList.remove('active');
      prev.tick.classList.remove('active');
      prev.el.removeAttribute('aria-current');
    }
    this.activeIndex = active;
    const cur = this.items[active];
    if (cur) {
      cur.el.classList.add('active');
      cur.tick.classList.add('active');
      cur.el.setAttribute('aria-current', 'location');
    }
    this.syncActivePanelScroll(active);
  }

  private syncActivePanelScroll(active: number): void {
    const el = this.virtual ? this.renderedEls.get(active) : this.items[active]?.el;
    if (!el || (this.form !== 'panel' && !this.hoverPanel)) return;
    const rect = el.getBoundingClientRect();
    const panelRect = this.panel.getBoundingClientRect();
    if (rect.top < panelRect.top || rect.bottom > panelRect.bottom) {
      this.panel.scrollTop = el.offsetTop - this.panel.clientHeight / 2 + el.offsetHeight / 2;
    }
  }

  private measureTicks(): void {
    this.waveRange = { start: 0, end: 0 };
    const total = this.headings.length;
    this.waveValues = Array(total).fill(0);
    // 刻度态条目高度固定 10px（见 outline-rail.css），按索引计算中心点，避免逐项读取 offsetTop 触发布局抖动；
    // 面板/图标/悬停展开态不需要波峰计算，跳过测量。
    if (this.form !== 'tick' || this.hoverPanel || this.iconPreview) {
      this.centers = [];
      return;
    }
    const centers = new Array<number>(total);
    for (let i = 0; i < centers.length; i++) centers[i] = i * RAIL_ITEM_HEIGHT + RAIL_ITEM_HEIGHT / 2;
    this.centers = centers;
  }

  private measureOpenWidth(): void {
    const width = Math.max(176, Math.min(272, Math.round(window.innerWidth * 0.42)));
    this.rail.style.setProperty('--outline-open-width', `${width}px`);
  }

  /* ---------------------------- 悬停与波峰 ---------------------------- */

  private showTip(index: number): void {
    if (this.form !== 'tick' || this.hoverPanel || this.iconPreview || this.hoverBehavior !== 'tip') return;
    const heading = this.headings[index];
    if (!heading) return;
    clearTimeout(this.tipTimer);
    const meta = this.levelMeta[index];
    this.tip.textContent = meta?.label || heading.text || this.tr('(无标题)', '(untitled)');
    let center: number;
    if (this.virtual) {
      center = this.panel.offsetTop + index * RAIL_ITEM_HEIGHT + RAIL_ITEM_HEIGHT / 2 + 3 - this.panel.scrollTop;
    } else {
      const item = this.items[index];
      if (!item) return;
      center = this.panel.offsetTop + item.el.offsetTop + item.el.offsetHeight / 2 - this.panel.scrollTop;
    }
    this.tip.style.top = `${center}px`;
    this.tip.classList.add('visible');
  }

  private hideTip(delay = 0): void {
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => {
      this.tip.classList.remove('visible');
      this.hideTipTimer = 0;
    }, delay);
  }

  private openHoverPanel(): void {
    if (this.form !== 'tick' || this.hoverBehavior !== 'panel' || !this.headings.length) return;
    this.hideTip(0);
    this.hoverPanel = true;
    this.rail.classList.add('is-hover-panel');
    this.panel.scrollTop = 0;
    if (this.headings.length > RAIL_VIRTUALIZE_THRESHOLD) {
      // 大文档悬停展开面板：从窗口化刻度切换为完整条目
      this.render();
    } else {
      this.measureTicks();
      this.updateActive();
    }
  }

  private closeHoverPanel(): void {
    clearTimeout(this.hoverPanelOpenTimer);
    clearTimeout(this.hoverPanelCloseTimer);
    if (!this.hoverPanel) return;
    this.hoverPanel = false;
    this.rail.classList.remove('is-hover-panel');
    if (this.headings.length > RAIL_VIRTUALIZE_THRESHOLD) {
      this.render();
    } else {
      this.measureTicks();
    }
  }

  private scheduleCloseHoverPanel(): void {
    clearTimeout(this.hoverPanelCloseTimer);
    this.hoverPanelCloseTimer = window.setTimeout(() => this.closeHoverPanel(), 180);
  }

  private openIconPreview(): void {
    if (this.form !== 'icon' || !this.headings.length) return;
    this.iconPreview = true;
    this.rail.classList.add('is-icon-preview');
    if (this.headings.length > RAIL_VIRTUALIZE_THRESHOLD) {
      this.render();
    } else {
      this.measureTicks();
      this.updateActive();
    }
  }

  private closeIconPreview(): void {
    clearTimeout(this.hoverTimer);
    if (!this.iconPreview) return;
    this.iconPreview = false;
    this.rail.classList.remove('is-icon-preview');
    if (this.headings.length > RAIL_VIRTUALIZE_THRESHOLD) this.render();
  }

  private setWaveValue(index: number, value: number): void {
    if (Math.abs((this.waveValues[index] ?? 0) - value) < 0.002) return;
    this.waveValues[index] = value;
    this.tickAt(index)?.style.setProperty('--wave', value.toFixed(3));
  }

  private wave(clientY: number): void {
    if (this.form !== 'tick' || this.hoverPanel || this.hoverBehavior === 'panel' || !this.headings.length) {
      return;
    }
    this.waveClientY = clientY;
    if (this.waveFrame) return;
    this.waveFrame = requestAnimationFrame(() => {
      this.waveFrame = 0;
      const rect = this.panel.getBoundingClientRect();
      const waveY = this.waveClientY - rect.top + this.panel.scrollTop;
      const start = Math.max(0, this.lowerBound(this.centers, waveY - WAVE_RADIUS));
      const end = Math.min(this.headings.length, this.lowerBound(this.centers, waveY + WAVE_RADIUS));
      const range = this.waveRange;
      for (let i = range.start; i < range.end; i++) {
        if (i < start || i >= end) this.setWaveValue(i, 0);
      }
      this.waveRange = { start, end };
      for (let i = start; i < end; i++) {
        const ratio = Math.max(0, 1 - Math.abs((this.centers[i] ?? 0) - waveY) / WAVE_RADIUS);
        this.setWaveValue(i, ratio * ratio * (3 - 2 * ratio));
      }
    });
  }

  private lowerBound(arr: number[], target: number): number {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private clearWave(): void {
    if (this.waveFrame) cancelAnimationFrame(this.waveFrame);
    this.waveFrame = 0;
    const { start, end } = this.waveRange;
    for (let i = start; i < end; i++) this.setWaveValue(i, 0);
    this.waveRange = { start: 0, end: 0 };
  }

  private clearTimers(): void {
    clearTimeout(this.tipTimer);
    clearTimeout(this.hoverTimer);
    clearTimeout(this.hoverPanelOpenTimer);
    clearTimeout(this.hoverPanelCloseTimer);
    clearTimeout(this.showTipTimer);
    clearTimeout(this.hideTipTimer);
  }

  /* ---------------------------- 工具栏与菜单 --------------------------- */

  private toolButton(name: string, title: string, run: (button: HTMLButtonElement) => void, active = false): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `outline-tool outline-tool-${name}${active ? ' is-active' : ''}`;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.innerHTML = iconSvg(name, 15);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      run(button);
    });
    return button;
  }

  private buildToolbar(): void {
    this.toolbar.replaceChildren(
      this.toolButton('form', this.tr('切换刻度 / 图标 / 面板', 'Switch ticks / icon / panel'), (button) => {
        const rect = button.getBoundingClientRect();
        this.openMenu(rect.left, rect.bottom + 4, this.formMenu());
      }),
      this.toolButton(
        'pin',
        this.form === 'panel' ? this.tr('取消固定', 'Unpin') : this.tr('固定大纲', 'Pin outline'),
        () => this.setForm(this.form === 'panel' ? 'tick' : 'panel'),
        this.form === 'panel',
      ),
      this.toolButton('top', this.tr('滚动到顶部', 'Scroll to top'), () => this.onJump?.(0)),
      this.toolButton('bottom', this.tr('滚动到底部', 'Scroll to bottom'), () => this.onJump?.(Number.MAX_SAFE_INTEGER)),
      this.toolButton('copy', this.tr('复制大纲', 'Copy outline'), () => this.copyOutline()),
      this.toolButton('close', this.tr('关闭大纲', 'Close outline'), () => this.setForm('icon')),
    );
  }

  private appearanceMenu(): RailMenuItem[] {
    return [
      {
        label: this.tr('等长刻度', 'Uniform ticks'),
        checked: this.tickLength !== 'level',
        run: () => this.setTickLength('uniform'),
      },
      {
        label: this.tr('按标题层级', 'By heading level'),
        checked: this.tickLength === 'level',
        run: () => this.setTickLength('level'),
      },
      { separator: true },
      {
        label: this.tr('悬停行为', 'Hover action'),
        submenu: [
          {
            label: this.tr('显示标题', 'Show heading'),
            checked: this.hoverBehavior !== 'panel',
            run: () => this.setHoverBehavior('tip'),
          },
          {
            label: this.tr('展开面板', 'Open panel'),
            checked: this.hoverBehavior === 'panel',
            run: () => this.setHoverBehavior('panel'),
          },
        ],
      },
      {
        label: this.tr('标题换行', 'Wrap headings'),
        checked: this.wrapTitles,
        run: () => this.setWrapTitles(!this.wrapTitles),
      },
    ];
  }

  private formMenu(): RailMenuItem[] {
    return [
      { label: this.tr('刻度', 'Ticks'), checked: this.form === 'tick', run: () => this.setForm('tick') },
      { label: this.tr('图标', 'Icon'), checked: this.form === 'icon', run: () => this.setForm('icon') },
      { label: this.tr('面板', 'Panel'), checked: this.form === 'panel', run: () => this.setForm('panel') },
    ];
  }

  private contextMenu(): RailMenuItem[] {
    const items: RailMenuItem[] = [
      { label: this.tr('复制', 'Copy'), run: () => this.copyOutline() },
      {
        label: this.form === 'panel' ? this.tr('取消固定', 'Unpin') : this.tr('固定', 'Pin'),
        run: () => this.setForm(this.form === 'panel' ? 'tick' : 'panel'),
      },
      {
        label: this.side === 'left' ? this.tr('移到右侧', 'Move right') : this.tr('移到左侧', 'Move left'),
        run: () => this.setSide(this.side === 'left' ? 'right' : 'left'),
      },
      { label: this.tr('收成刻度条', 'Use ticks'), run: () => this.setForm('tick') },
      { label: this.tr('收成悬浮', 'To floating'), run: () => this.setForm('icon') },
      { label: this.tr('形态', 'Form'), submenu: this.formMenu() },
      { label: this.tr('外观', 'Appearance'), submenu: this.appearanceMenu() },
      { separator: true },
      { label: this.tr('回到顶部', 'Top'), run: () => this.onJump?.(0) },
      { label: this.tr('到底部', 'Bottom'), run: () => this.onJump?.(Number.MAX_SAFE_INTEGER) },
      { separator: true },
      { label: this.tr('关闭大纲', 'Close outline'), run: () => this.setForm('icon') },
    ];
    return items;
  }

  private copyOutline(): void {
    if (!this.headings.length) return;
    const minLevel = Math.min(...this.headings.map((h) => h.level));
    const text = this.headings
      .map((h) => `${'  '.repeat(Math.max(0, h.level - minLevel))}- ${h.text}`)
      .join('\n');
    if (this.onCopy) this.onCopy(text);
    else navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  private openMenu(clientX: number, clientY: number, items: RailMenuItem[]): void {
    this.menuStack = [];
    this.menuItems = items;
    this.menuOpen = true;
    this.renderMenu();
    this.menuEl.hidden = false;
    const rect = this.menuEl.getBoundingClientRect();
    const x = Math.max(6, Math.min(clientX, window.innerWidth - rect.width - 6));
    const y = Math.max(6, Math.min(clientY, window.innerHeight - rect.height - 6));
    this.menuEl.style.left = `${x}px`;
    this.menuEl.style.top = `${y}px`;
  }

  private closeMenu(): void {
    this.menuOpen = false;
    this.menuEl.hidden = true;
    this.menuEl.replaceChildren();
    this.menuStack = [];
  }

  private renderMenu(): void {
    const fragment = document.createDocumentFragment();
    const back = this.menuStack[this.menuStack.length - 1];
    if (back) {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'rail-menu-item';
      backBtn.setAttribute('part', 'rail-menu-item');
      backBtn.innerHTML = `<span class="rail-arrow">‹</span><span></span>`;
      backBtn.lastElementChild!.textContent = back.label;
      backBtn.addEventListener('click', () => {
        const parent = this.menuStack.pop();
        if (parent) this.menuItems = parent.items;
        this.renderMenu();
      });
      fragment.appendChild(backBtn);
      const sep = document.createElement('div');
      sep.className = 'rail-menu-sep';
      fragment.appendChild(sep);
    }
    for (const item of this.menuItems) {
      if (item.separator) {
        const sep = document.createElement('div');
        sep.className = 'rail-menu-sep';
        fragment.appendChild(sep);
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rail-menu-item';
      button.setAttribute('part', 'rail-menu-item');
      if (item.disabled) button.disabled = true;
      const check = document.createElement('span');
      check.className = 'rail-check';
      check.textContent = item.checked ? '✓' : '';
      const label = document.createElement('span');
      label.textContent = item.label || '';
      button.append(check, label);
      if (item.submenu) {
        const arrow = document.createElement('span');
        arrow.className = 'rail-arrow';
        arrow.textContent = '›';
        button.appendChild(arrow);
        button.addEventListener('click', () => {
          this.menuStack.push({ label: item.label || '', items: this.menuItems });
          this.menuItems = item.submenu!;
          this.renderMenu();
        });
      } else if (item.run) {
        button.addEventListener('click', () => {
          this.closeMenu();
          item.run!();
        });
      }
      fragment.appendChild(button);
    }
    this.menuEl.replaceChildren(fragment);
  }

  /* ------------------------------ 事件绑定 ----------------------------- */

  private bindEvents(): void {
    this.panel.addEventListener(
      'scroll',
      () => {
        if (!this.virtual || this.scrollFrame) return;
        this.scrollFrame = requestAnimationFrame(() => {
          this.scrollFrame = 0;
          const h = this.panel.clientHeight;
          if (h > 0) this.panelHeight = h;
          this.renderVirtualWindow(false);
        });
      },
      { passive: true },
    );
    // 刻度项事件委托：避免为数千个标题逐项绑定 5 个监听器
    this.panel.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.outline-rail-item');
      if (!target) return;
      const heading = this.headings[Number(target.dataset.index)];
      if (!heading) return;
      event.preventDefault();
      this.onSelect?.(heading);
    });
    this.panel.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.outline-rail-item');
      if (!target) return;
      const heading = this.headings[Number(target.dataset.index)];
      if (!heading) return;
      event.preventDefault();
      this.onSelect?.(heading);
    });
    this.panel.addEventListener('mouseover', (event) => {
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.outline-rail-item');
      if (!target) return;
      const related = (event.relatedTarget as HTMLElement | null)?.closest?.<HTMLElement>('.outline-rail-item');
      if (related === target) return;
      const index = Number(target.dataset.index);
      if (!Number.isFinite(index)) return;
      this.hoverIndex = index;
      if (this.form !== 'tick' || this.hoverPanel || this.iconPreview) return;
      if (this.hoverBehavior === 'tip') {
        clearTimeout(this.showTipTimer);
        this.showTipTimer = window.setTimeout(() => {
          if (this.hoverIndex === index) this.showTip(index);
        }, 100);
      } else {
        clearTimeout(this.hoverPanelOpenTimer);
        this.hoverPanelOpenTimer = window.setTimeout(() => this.openHoverPanel(), 360);
      }
    });
    this.panel.addEventListener('mouseout', (event) => {
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.outline-rail-item');
      if (!target) return;
      const related = (event.relatedTarget as HTMLElement | null)?.closest?.<HTMLElement>('.outline-rail-item');
      if (related === target) return;
      const index = Number(target.dataset.index);
      if (this.hoverIndex === index) this.hoverIndex = -1;
      this.hideTip(80);
      clearTimeout(this.hoverPanelOpenTimer);
      if (this.hoverBehavior === 'panel') this.scheduleCloseHoverPanel();
    });
    this.rail.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openMenu(event.clientX, event.clientY, this.contextMenu());
    });
    this.panel.addEventListener('pointermove', (event) => {
      this.wave(event.clientY);
    });
    this.rail.addEventListener('pointerleave', () => {
      this.clearWave();
      this.hideTip(80);
      this.hoverIndex = -1;
      if (this.hoverBehavior === 'panel') this.scheduleCloseHoverPanel();
      if (this.iconPreview) {
        this.hoverTimer = window.setTimeout(() => this.closeIconPreview(), 180);
      }
    });
    this.rail.addEventListener('mouseenter', () => {
      if (this.iconPreview) clearTimeout(this.hoverTimer);
      if (this.form === 'icon') {
        this.hoverTimer = window.setTimeout(() => this.openIconPreview(), 360);
      }
    });
    this.launcher.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeIconPreview();
      this.setForm('panel');
    });
    this.menuEl.addEventListener('contextmenu', (event) => event.preventDefault());
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-outline-rail')) {
  customElements.define('ink-outline-rail', InkOutlineRailElement);
}
