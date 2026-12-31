/**
 * <ink-context-menu> 编辑器右键菜单（Web Component）
 * 按默认行为右键菜单：快捷图标组 + 菜单项（勾选 / 快捷键 / 子菜单箭头）+ 多级子菜单。
 * 只负责渲染、定位、键盘导航与回调；菜单项内容与命令由编辑器控制器构建。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import { iconSvg } from '../ui/icons';
import { formatHotkey } from '../utils/dom';
import contextMenuCss from '../styles/components/context-menu.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

export interface ContextMenuItem {
  /** item 普通菜单项（默认）；separator 分隔线；quick 快捷图标按钮（连续项合并为一组） */
  type?: 'item' | 'separator' | 'quick';
  /** 稳定标识（写入 data-id，便于测试与样式定制） */
  id?: string;
  label?: string;
  /** 点击后执行的命令 id */
  command?: string;
  payload?: unknown;
  hotkey?: string;
  icon?: string;
  /** quick 项是否处于激活态 */
  active?: boolean;
  /** 传入即渲染为可勾选菜单项（role=menuitemcheckbox） */
  checked?: boolean;
  disabled?: boolean;
  submenu?: ContextMenuItem[];
}

interface Panel {
  el: HTMLElement;
  items: ContextMenuItem[];
  /** 该面板所属的父级菜单项（一级菜单为 undefined） */
  parentItemEl?: HTMLElement;
}

const CHECK_SVG =
  '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.2 3.1 3.1L13 4.6"/></svg>';
const ARROW_SVG =
  '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg>';

export class InkContextMenuElement extends HTMLElementBase {
  private root: ShadowRoot;
  private panels: Panel[] = [];
  private openState = false;
  /** 点击菜单项回调（分隔线 / 被禁用的项不会触发） */
  onSelect?: (item: ContextMenuItem) => void;

  private onDocPointerDown = (event: Event) => {
    if (!this.openState) return;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.includes(this)) return;
    this.close();
  };
  private onDocKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
  private onViewportChange = () => this.close();
  private onWindowBlur = () => this.close();

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(contextMenuCss));
    this.root.innerHTML = ``;
    this.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(items: ContextMenuItem[], x: number, y: number): void {
    this.close();
    if (!items.length) return;
    this.openState = true;
    const panel = this.createPanel(items);
    const rect = panel.el.getBoundingClientRect();
    const pad = 6;
    const left = Math.max(pad, Math.min(x, Math.max(pad, window.innerWidth - rect.width - pad)));
    const top = Math.max(pad, Math.min(y, Math.max(pad, window.innerHeight - rect.height - pad)));
    panel.el.style.left = `${left}px`;
    panel.el.style.top = `${top}px`;
    document.addEventListener('pointerdown', this.onDocPointerDown, true);
    document.addEventListener('keydown', this.onDocKeyDown, true);
    window.addEventListener('resize', this.onViewportChange);
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('blur', this.onWindowBlur);
  }

  close(): void {
    if (!this.openState && !this.panels.length) return;
    this.openState = false;
    this.panels.forEach((panel) => panel.el.remove());
    this.panels = [];
    document.removeEventListener('pointerdown', this.onDocPointerDown, true);
    document.removeEventListener('keydown', this.onDocKeyDown, true);
    window.removeEventListener('resize', this.onViewportChange);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  /* ------------------------------ 渲染 ------------------------------ */

  private createPanel(items: ContextMenuItem[]): Panel {
    const el = document.createElement('div');
    el.className = 'ctx-menu';
    el.setAttribute('part', 'context-menu-root');
    el.setAttribute('role', 'menu');
    el.tabIndex = -1;
    const panel: Panel = { el, items };
    let quickGroup: HTMLElement | null = null;
    for (const item of items) {
      if (item.type === 'separator') {
        quickGroup = null;
        const sep = document.createElement('div');
        sep.className = 'ctx-sep';
        sep.setAttribute('part', 'context-sep');
        sep.setAttribute('role', 'separator');
        el.appendChild(sep);
        continue;
      }
      if (item.type === 'quick') {
        if (!quickGroup) {
          quickGroup = document.createElement('div');
          quickGroup.className = 'ctx-quick-group';
          quickGroup.setAttribute('role', 'group');
          el.appendChild(quickGroup);
        }
        quickGroup.appendChild(this.createQuickButton(item));
        continue;
      }
      quickGroup = null;
      el.appendChild(this.createItemButton(panel, item));
    }
    this.root.appendChild(el);
    this.panels.push(panel);
    return panel;
  }

  private createQuickButton(item: ContextMenuItem): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ctx-quick-item' + (item.active ? ' active' : '');
    btn.setAttribute('part', 'context-quick-item');
    btn.setAttribute('role', 'menuitem');
    if (item.id) btn.dataset.id = item.id;
    if (item.command) btn.dataset.command = item.command;
    const label = item.label || '';
    btn.title = item.hotkey ? `${label} (${formatHotkey(item.hotkey)})` : label;
    btn.setAttribute('aria-label', label);
    if (item.active) btn.setAttribute('aria-pressed', 'true');
    if (item.disabled) btn.disabled = true;
    btn.innerHTML = item.icon ? iconSvg(item.icon, 17) : `<span class="ctx-label">${escapeHtml(label)}</span>`;
    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.activate(item);
    });
    return btn;
  }

  private createItemButton(panel: Panel, item: ContextMenuItem): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    const checkable = item.checked !== undefined;
    btn.className =
      'ctx-item' + (checkable ? ' checkable' : '') + (item.checked ? ' checked' : '') + (item.submenu ? ' has-submenu' : '');
    btn.setAttribute('part', 'context-item');
    btn.setAttribute('role', checkable ? 'menuitemcheckbox' : 'menuitem');
    if (checkable) btn.setAttribute('aria-checked', item.checked ? 'true' : 'false');
    if (item.submenu) btn.setAttribute('aria-haspopup', 'menu');
    if (item.id) btn.dataset.id = item.id;
    if (item.command) btn.dataset.command = item.command;
    const label = item.label || item.command || '';
    btn.title = item.hotkey ? `${label} (${formatHotkey(item.hotkey)})` : label;
    if (item.disabled) btn.disabled = true;

    const check = document.createElement('span');
    check.className = 'ctx-check' + (!checkable && item.icon ? ' ctx-item-icon' : '');
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = !checkable && item.icon ? iconSvg(item.icon, 14) : CHECK_SVG;
    btn.appendChild(check);

    const text = document.createElement('span');
    text.className = 'ctx-label';
    text.textContent = label;
    btn.appendChild(text);

    if (item.hotkey) {
      const key = document.createElement('span');
      key.className = 'ctx-shortcut';
      key.textContent = formatHotkey(item.hotkey);
      btn.appendChild(key);
    }
    if (item.submenu) {
      const arrow = document.createElement('span');
      arrow.className = 'ctx-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.innerHTML = ARROW_SVG;
      btn.appendChild(arrow);
    }

    btn.addEventListener('mousedown', (event) => event.preventDefault());
    btn.addEventListener('mouseenter', () => {
      if (btn.disabled) return;
      const index = this.panels.indexOf(panel);
      if (index < 0) return;
      this.closePanelsFrom(index + 1);
      if (item.submenu) this.openSubmenu(index, btn, item);
    });
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (btn.disabled) return;
      if (item.submenu) {
        const index = this.panels.indexOf(panel);
        if (index >= 0) {
          this.openSubmenu(index, btn, item);
          const sub = this.panels[index + 1];
          if (sub) this.focusFirst(sub);
        }
        return;
      }
      this.activate(item);
    });
    return btn;
  }

  private openSubmenu(parentIndex: number, itemEl: HTMLElement, item: ContextMenuItem): void {
    if (!item.submenu?.length) return;
    this.closePanelsFrom(parentIndex + 1);
    const panel = this.createPanel(item.submenu);
    panel.parentItemEl = itemEl;
    itemEl.classList.add('open');
    itemEl.setAttribute('aria-expanded', 'true');
    const anchor = itemEl.getBoundingClientRect();
    const rect = panel.el.getBoundingClientRect();
    const pad = 6;
    let left = anchor.right + 2;
    if (left + rect.width > window.innerWidth - pad) left = Math.max(pad, anchor.left - rect.width - 2);
    let top = anchor.top - 5;
    if (top + rect.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - rect.height - pad);
    panel.el.style.left = `${left}px`;
    panel.el.style.top = `${Math.max(pad, top)}px`;
  }

  private closePanelsFrom(index: number): void {
    while (this.panels.length > index) {
      const panel = this.panels.pop()!;
      panel.parentItemEl?.classList.remove('open');
      panel.parentItemEl?.setAttribute('aria-expanded', 'false');
      panel.el.remove();
    }
  }

  private activate(item: ContextMenuItem): void {
    if (item.disabled) return;
    this.close();
    this.onSelect?.(item);
  }

  /* ------------------------------ 键盘导航 ------------------------------ */

  private enabledButtons(panel: Panel): HTMLButtonElement[] {
    return Array.from(panel.el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  }

  private focusFirst(panel: Panel): void {
    const buttons = this.enabledButtons(panel);
    (buttons[0] || panel.el).focus({ preventScroll: true });
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.openState) return;
    const activePanel = this.panels[this.panels.length - 1];
    if (!activePanel) return;
    const buttons = this.enabledButtons(activePanel);
    const focused = this.root.activeElement as HTMLElement | null;
    const currentIndex = focused ? buttons.indexOf(focused as HTMLButtonElement) : -1;
    const focusAt = (index: number) => {
      if (!buttons.length) return;
      const wrapped = ((index % buttons.length) + buttons.length) % buttons.length;
      buttons[wrapped].focus({ preventScroll: true });
    };
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        focusAt(currentIndex < 0 ? 0 : currentIndex + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        focusAt(currentIndex < 0 ? buttons.length - 1 : currentIndex - 1);
        break;
      case 'Home':
        event.preventDefault();
        event.stopPropagation();
        focusAt(0);
        break;
      case 'End':
        event.preventDefault();
        event.stopPropagation();
        focusAt(buttons.length - 1);
        break;
      case 'ArrowRight': {
        if (currentIndex < 0) return;
        const btn = buttons[currentIndex];
        if (!btn.classList.contains('has-submenu')) return;
        event.preventDefault();
        event.stopPropagation();
        btn.click();
        break;
      }
      case 'ArrowLeft': {
        if (this.panels.length <= 1) return;
        event.preventDefault();
        event.stopPropagation();
        const closing = this.panels[this.panels.length - 1];
        const parentItem = closing.parentItemEl;
        this.closePanelsFrom(this.panels.length - 1);
        parentItem?.focus({ preventScroll: true });
        break;
      }
      case 'Enter':
      case ' ': {
        if (currentIndex < 0) {
          event.preventDefault();
          event.stopPropagation();
          focusAt(0);
          return;
        }
        const btn = buttons[currentIndex];
        event.preventDefault();
        event.stopPropagation();
        btn.click();
        break;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.close();
        break;
      case 'Tab':
        event.preventDefault();
        event.stopPropagation();
        this.close();
        break;
      default:
        break;
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-context-menu')) {
  customElements.define('ink-context-menu', InkContextMenuElement);
}
