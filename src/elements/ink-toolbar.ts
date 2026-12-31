/**
 * <ink-toolbar> 顶部工具栏（Web Component）
 * 只负责展示与点击事件；按钮列表与激活态由编辑器控制器计算。
 * 支持普通按钮、分隔符、弹性空白与下拉子菜单（标题 / 格式 / 高亮颜色）。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import { toolbarIconSvg } from '../ui/icons';
import { formatHotkey } from '../utils/dom';
import toolbarCss from '../styles/components/toolbar.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

export interface ToolbarSubmenuItem {
  type?: 'button' | 'separator';
  command?: string;
  payload?: unknown;
  label?: string;
  title?: string;
  hotkey?: string;
  icon?: string;
  active?: boolean;
  /** 是否作为可勾选菜单项（role=menuitemcheckbox）及其勾选状态 */
  checked?: boolean;
  /** 可选颜色色块（高亮颜色菜单） */
  swatch?: string;
}

export interface ToolbarRenderItem {
  type: 'button' | 'separator' | 'spacer' | 'submenu';
  command?: string;
  payload?: unknown;
  label?: string;
  title?: string;
  ariaLabel?: string;
  icon?: string;
  active?: boolean;
  /** 可切换按钮：始终输出 aria-pressed（true/false） */
  toggle?: boolean;
  /** 子菜单当前激活项标记（写入 data-format-state，如 fmt.strike） */
  formatState?: string;
  items?: ToolbarSubmenuItem[];
}

/** 工具栏边缘固定控件（如大纲展开/收起按钮，与普通功能按钮分开） */
export interface ToolbarAccessoryItem {
  command?: string;
  icon?: string;
  label?: string;
  title?: string;
  ariaLabel?: string;
  active?: boolean;
  toggle?: boolean;
}

export class InkToolbarElement extends HTMLElementBase {
  private root: ShadowRoot;
  private items: ToolbarRenderItem[] = [];
  private menuIndex: number | null = null;
  /** 点击按钮回调 */
  onCommand?: (commandId: string, payload?: unknown) => void;
  private accessory: { side: 'left' | 'right'; item: ToolbarAccessoryItem } | null = null;

  private onDocumentPointerDown = (event: Event) => {
    if (this.menuIndex == null) return;
    const path = event.composedPath?.() || [];
    if (path.includes(this)) return;
    this.closeMenu();
  };
  private onDocumentKeyDown = (event: KeyboardEvent) => {
    if (this.menuIndex != null && event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu();
    }
  };
  private onViewportChange = () => {
    if (this.menuIndex != null) this.closeMenu();
  };

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(toolbarCss));
    this.root.innerHTML = `
      <div class="toolbar" part="toolbar-root" role="toolbar">
        <div class="toolbar-accessory toolbar-accessory-left" part="toolbar-accessory-left"></div>
        <div class="toolbar-scroll" part="toolbar-scroll"><div class="toolbar-inner" part="toolbar-inner"></div></div>
        <div class="toolbar-accessory toolbar-accessory-right" part="toolbar-accessory-right"></div>
      </div>
      <div class="toolbar-menu" part="toolbar-menu" role="menu" hidden></div>`;
    this.root.querySelector('.toolbar')!.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      event.preventDefault();
      if (btn.dataset.submenu !== undefined) {
        const index = Number(btn.dataset.submenu);
        if (this.menuIndex === index) this.closeMenu();
        else this.openMenu(index, btn);
        return;
      }
      if (btn.dataset.command !== undefined) {
        this.closeMenu();
        this.onCommand?.(btn.dataset.command || '');
      }
    });
    // 横向滚动工具栏时收起已展开的菜单，避免菜单悬浮在错误位置
    this.root.querySelector('.toolbar-scroll')!.addEventListener('scroll', this.onViewportChange, { passive: true });
    this.root.querySelector('.toolbar-menu')!.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-menu-command]');
      if (!btn) return;
      event.preventDefault();
      const item = this.findSubmenuItem(btn.dataset.menuCommand || '');
      this.closeMenu();
      if (item) this.onCommand?.(item.command || '', item.payload);
    });
  }

  /** 设置工具栏最左侧/最右侧的独立控件（与功能按钮分离） */
  setAccessory(side: 'left' | 'right', item: ToolbarAccessoryItem | null): void {
    if (!item) {
      if (!this.accessory) return;
      this.accessory = null;
      this.renderAccessory();
      return;
    }
    const current = this.accessory;
    if (
      current &&
      current.side === side &&
      current.item.command === item.command &&
      current.item.icon === item.icon &&
      current.item.label === item.label &&
      current.item.title === item.title &&
      current.item.ariaLabel === item.ariaLabel &&
      current.item.active === item.active &&
      current.item.toggle === item.toggle
    ) {
      return;
    }
    this.accessory = { side, item: { ...item } };
    this.renderAccessory();
  }

  private renderAccessory(): void {
    const bar = this.root.querySelector<HTMLElement>('.toolbar')!;
    const left = this.root.querySelector<HTMLElement>('.toolbar-accessory-left')!;
    const right = this.root.querySelector<HTMLElement>('.toolbar-accessory-right')!;
    left.replaceChildren();
    right.replaceChildren();
    bar.classList.toggle('has-accessory-left', Boolean(this.accessory && this.accessory.side === 'left'));
    bar.classList.toggle('has-accessory-right', Boolean(this.accessory && this.accessory.side === 'right'));
    if (!this.accessory) return;
    const { side, item } = this.accessory;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toolbar-btn toolbar-accessory-btn' + (item.active ? ' active' : '');
    button.setAttribute('part', 'toolbar-btn toolbar-accessory-btn');
    button.dataset.command = item.command || '';
    button.dataset.accessory = 'true';
    const title = item.title || item.label || item.command || '';
    button.title = title;
    button.setAttribute('aria-label', item.ariaLabel || item.label || title);
    if (item.toggle) button.setAttribute('aria-pressed', String(Boolean(item.active)));
    if (item.icon) button.innerHTML = toolbarIconSvg(item.icon, 18);
    else button.innerHTML = `<span class="toolbar-text">${escapeText(item.label || item.command || '')}</span>`;
    (side === 'right' ? right : left).appendChild(button);
  }

  setItems(items: ToolbarRenderItem[]) {
    this.items = items;
    this.closeMenu();
    this.render();
  }

  /**
   * 仅同步激活态 / 标题 / 勾选状态（光标移动或文档变化时调用）：
   * 结构未变化时原地更新 DOM，不重建按钮、不关闭已展开的菜单。
   */
  updateItems(items: ToolbarRenderItem[]) {
    if (
      this.items.length !== items.length ||
      !this.items.every((prev, index) => sameItemStructure(prev, items[index]))
    ) {
      this.setItems(items);
      return;
    }
    this.items = items;
    items.forEach((item, index) => {
      if (item.type === 'separator' || item.type === 'spacer') return;
      const button = this.root.querySelector<HTMLButtonElement>(`.toolbar-btn[data-index="${index}"]`);
      if (!button) return;
      button.classList.toggle('active', Boolean(item.active));
      if (item.active) button.setAttribute('aria-pressed', 'true');
      else if (item.toggle) button.setAttribute('aria-pressed', 'false');
      else if (item.type === 'submenu') button.removeAttribute('aria-pressed');
      const title = item.title || item.label || item.command || '';
      if (button.title !== title) button.title = title;
      const aria = item.ariaLabel || item.label || item.title || item.command || '';
      if (button.getAttribute('aria-label') !== aria) button.setAttribute('aria-label', aria);
      if (item.formatState !== undefined) {
        if (button.getAttribute('data-format-state') !== item.formatState) {
          button.setAttribute('data-format-state', item.formatState);
        }
      } else if (button.hasAttribute('data-format-state')) {
        button.removeAttribute('data-format-state');
      }
    });
    this.refreshMenuStates();
  }

  /** 已展开的子菜单同步勾选 / 激活态 */
  private refreshMenuStates() {
    if (this.menuIndex == null) return;
    const menu = this.root.querySelector<HTMLElement>('.toolbar-menu');
    if (!menu) return;
    menu.querySelectorAll<HTMLButtonElement>('button[data-menu-command]').forEach((btn) => {
      const item = this.findSubmenuItem(btn.dataset.menuCommand || '');
      if (!item) return;
      const active = item.checked !== undefined ? item.checked : item.active;
      btn.classList.toggle('active', Boolean(active));
      if (item.checked !== undefined) btn.setAttribute('aria-checked', item.checked ? 'true' : 'false');
    });
  }

  private findSubmenuItem(token: string): ToolbarSubmenuItem | undefined {
    if (this.menuIndex == null) return undefined;
    const parent = this.items[this.menuIndex];
    return parent?.items?.find((_it, idx) => `${this.menuIndex}-${idx}` === token);
  }

  private render() {
    const inner = this.root.querySelector('.toolbar-inner')!;
    const fragment = document.createDocumentFragment();
    let group: HTMLDivElement | null = null;
    this.items.forEach((item, index) => {
      if (item.type === 'separator') {
        group = null;
        const sep = document.createElement('span');
        sep.className = 'toolbar-sep';
        sep.setAttribute('part', 'toolbar-sep');
        sep.setAttribute('aria-hidden', 'true');
        fragment.appendChild(sep);
        return;
      }
      if (item.type === 'spacer') {
        group = null;
        const spacer = document.createElement('span');
        spacer.className = 'toolbar-spacer';
        fragment.appendChild(spacer);
        return;
      }
      if (!group) {
        group = document.createElement('div');
        group.className = 'toolbar-group';
        group.setAttribute('part', 'toolbar-group');
        fragment.appendChild(group);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.index = String(index);
      button.className =
        'toolbar-btn' + (item.active ? ' active' : '') + (item.type === 'submenu' ? ' toolbar-submenu' : '');
      button.setAttribute('part', 'toolbar-btn');
      button.title = item.title || item.label || item.command || '';
      button.setAttribute('aria-label', item.ariaLabel || item.label || item.title || item.command || '');
      if (item.type === 'submenu') {
        button.dataset.submenu = String(index);
        button.dataset.command = item.command || '';
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
      } else {
        button.dataset.command = item.command || '';
      }
      if (item.formatState !== undefined) button.setAttribute('data-format-state', item.formatState);
      if (item.active) button.setAttribute('aria-pressed', 'true');
      else if (item.toggle) button.setAttribute('aria-pressed', 'false');
      // 优先显示图标，没有图标时显示文字标签
      if (item.icon) {
        button.innerHTML = toolbarIconSvg(item.icon, 18);
      } else {
        button.innerHTML = `<span class="toolbar-text">${escapeText(item.label || item.command || '')}</span>`;
      }
      group.appendChild(button);
    });
    inner.replaceChildren(fragment);
  }

  private openMenu(index: number, anchor: HTMLButtonElement) {
    const item = this.items[index];
    if (!item?.items?.length) return;
    this.closeMenu();
    const menu = this.root.querySelector<HTMLElement>('.toolbar-menu')!;
    const frag = document.createDocumentFragment();
    item.items.forEach((sub, subIndex) => {
      if (sub.type === 'separator') {
        const sep = document.createElement('div');
        sep.className = 'toolbar-menu-sep';
        sep.setAttribute('role', 'separator');
        frag.appendChild(sep);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      const checkable = sub.checked !== undefined;
      const isActive = checkable ? sub.checked : sub.active;
      btn.className = 'toolbar-menu-item' + (isActive ? ' active' : '');
      btn.setAttribute('part', 'toolbar-menu-item');
      btn.setAttribute('role', checkable ? 'menuitemcheckbox' : 'menuitem');
      if (checkable) btn.setAttribute('aria-checked', sub.checked ? 'true' : 'false');
      btn.dataset.menuCommand = `${index}-${subIndex}`;
      btn.title = sub.title || sub.label || sub.command || '';
      const check = document.createElement('span');
      check.className = 'toolbar-menu-check';
      check.setAttribute('aria-hidden', 'true');
      check.innerHTML = CHECK_SVG;
      btn.appendChild(check);
      if (sub.swatch) {
        const sw = document.createElement('span');
        sw.className = 'toolbar-menu-swatch';
        sw.style.background = sub.swatch;
        btn.appendChild(sw);
      }
      const label = document.createElement('span');
      label.className = 'toolbar-menu-label';
      label.textContent = sub.label || sub.command || '';
      btn.appendChild(label);
      if (sub.hotkey) {
        const key = document.createElement('span');
        key.className = 'toolbar-menu-shortcut';
        key.textContent = formatHotkey(sub.hotkey);
        btn.appendChild(key);
      }
      frag.appendChild(btn);
    });
    menu.replaceChildren(frag);
    menu.hidden = false;
    this.menuIndex = index;
    anchor.setAttribute('aria-expanded', 'true');
    // 固定定位，避免被工具栏横向滚动区域裁切
    const rect = anchor.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - menuRect.width - 8));
    const top = Math.min(rect.bottom + 4, Math.max(8, window.innerHeight - menuRect.height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    document.addEventListener('pointerdown', this.onDocumentPointerDown, true);
    document.addEventListener('keydown', this.onDocumentKeyDown, true);
    window.addEventListener('resize', this.onViewportChange);
    window.addEventListener('scroll', this.onViewportChange, true);
  }

  closeMenu() {
    if (this.menuIndex == null) return;
    const menu = this.root.querySelector<HTMLElement>('.toolbar-menu');
    if (menu) menu.hidden = true;
    this.root.querySelectorAll<HTMLButtonElement>('.toolbar-submenu').forEach((btn) =>
      btn.setAttribute('aria-expanded', 'false'),
    );
    this.menuIndex = null;
    document.removeEventListener('pointerdown', this.onDocumentPointerDown, true);
    document.removeEventListener('keydown', this.onDocumentKeyDown, true);
    window.removeEventListener('resize', this.onViewportChange);
    window.removeEventListener('scroll', this.onViewportChange, true);
  }
}

function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

const CHECK_SVG =
  '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.2 3.1 3.1L13 4.6"/></svg>';

/** 判断工具栏结构是否一致（忽略 active / checked / title 等动态状态） */
function sameItemStructure(a: ToolbarRenderItem, b: ToolbarRenderItem): boolean {
  if (!a || !b) return false;
  if (a.type !== b.type || a.command !== b.command || a.icon !== b.icon || a.label !== b.label) return false;
  if (JSON.stringify(a.payload) !== JSON.stringify(b.payload)) return false;
  const aItems = a.items || [];
  const bItems = b.items || [];
  if (aItems.length !== bItems.length) return false;
  for (let i = 0; i < aItems.length; i++) {
    const x = aItems[i];
    const y = bItems[i];
    if (x.type !== y.type || x.command !== y.command || x.label !== y.label || x.icon !== y.icon) return false;
    if (JSON.stringify(x.payload) !== JSON.stringify(y.payload)) return false;
    if (x.swatch !== y.swatch || x.hotkey !== y.hotkey) return false;
    if ((x.checked !== undefined) !== (y.checked !== undefined)) return false;
  }
  return true;
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-toolbar')) {
  customElements.define('ink-toolbar', InkToolbarElement);
}
