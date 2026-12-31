/**
 * <ink-slash-menu> 斜杠命令浮动菜单
 * 定位使用 fixed 坐标（来自 CodeMirror view.coordsAtPos），键盘导航由控制器转发。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import { iconSvg } from '../ui/icons';
import slashCss from '../styles/components/slash.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

export interface SlashMenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: string;
}

export class InkSlashMenuElement extends HTMLElementBase {
  private root: ShadowRoot;
  private items: SlashMenuItem[] = [];
  private activeIndex = 0;
  private visible = false;

  onSelect?: (item: SlashMenuItem) => void;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(slashCss));
    this.root.innerHTML = `
      <div class="slash-menu" part="slash-menu" role="listbox" hidden></div>`;
    this.root.querySelector('.slash-menu')!.addEventListener('mousedown', (event) => {
      event.preventDefault();
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (!row) return;
      const item = this.items[Number(row.dataset.index)];
      if (item) this.onSelect?.(item);
    });
    this.root.querySelector('.slash-menu')!.addEventListener('mousemove', (event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (!row) return;
      const idx = Number(row.dataset.index);
      if (idx !== this.activeIndex) {
        this.activeIndex = idx;
        this.updateHighlight();
      }
    });
  }

  setItems(
    items: SlashMenuItem[],
    position?: { left: number; top: number; caretTop?: number; maxHeight?: number },
    resetIndex?: number,
  ) {
    this.items = items;
    this.activeIndex = resetIndex ?? Math.min(this.activeIndex, Math.max(0, items.length - 1));
    const menu = this.root.querySelector<HTMLElement>('.slash-menu')!;
    if (!items.length) {
      this.hide();
      return;
    }
    menu.innerHTML = items
      .map(
        (item, index) => `<div class="slash-item${index === this.activeIndex ? ' active' : ''}" part="slash-item" data-index="${index}" role="option">
          <span class="slash-icon">${iconSvg(item.icon || 'paragraph', 15)}</span>
          <span class="slash-text"><span class="slash-label">${escapeHtml(item.label)}</span>${
            item.description ? `<span class="slash-desc">${escapeHtml(item.description)}</span>` : ''
          }</span>
        </div>`,
      )
      .join('');
    menu.hidden = false;
    if (position) {
      const gap = 8;
      const maxHeight = Math.min(280, Math.max(120, window.innerHeight - gap * 2));
      menu.style.maxHeight = `${maxHeight}px`;
      const rect = menu.getBoundingClientRect();
      const left = Math.max(gap, Math.min(position.left, window.innerWidth - rect.width - gap));
      let top = position.top;
      if (top + rect.height > window.innerHeight - gap) {
        const above = (position.caretTop ?? position.top - 24) - rect.height - 6;
        top = above >= gap ? above : Math.max(gap, window.innerHeight - rect.height - gap);
      }
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
    }
    this.visible = true;
  }

  move(delta: number) {
    if (!this.items.length) return;
    this.activeIndex = (this.activeIndex + delta + this.items.length) % this.items.length;
    this.updateHighlight();
  }

  getActive(): SlashMenuItem | undefined {
    return this.items[this.activeIndex];
  }

  private updateHighlight() {
    const rows = this.root.querySelectorAll<HTMLElement>('.slash-item');
    rows.forEach((row, i) => row.classList.toggle('active', i === this.activeIndex));
    rows[this.activeIndex]?.scrollIntoView({ block: 'nearest' });
  }

  hide() {
    this.root.querySelector<HTMLElement>('.slash-menu')!.hidden = true;
    this.visible = false;
    this.items = [];
    this.activeIndex = 0;
  }

  isOpen(): boolean {
    return this.visible;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-slash-menu')) {
  customElements.define('ink-slash-menu', InkSlashMenuElement);
}
