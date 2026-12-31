/**
 * <ink-command-palette> 命令面板（Mod-P 唤起）
 * - 支持中英文模糊筛选（子序列匹配 + 关键词）
 * - 键盘上下选择、Enter 执行、Esc 关闭
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import type { InkMarkLocale } from '../types';
import { t } from '../config/defaults';
import { iconSvg } from '../ui/icons';
import { formatHotkey } from '../utils/dom';
import paletteCss from '../styles/components/palette.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';
import { createFocusTrap, type FocusTrap } from '../ui/focus-trap';

export interface PaletteItem {
  id: string;
  label: string;
  keywords?: string;
  icon?: string;
  hotkey?: string;
}

/** 简单子序列模糊匹配，返回得分（越高越匹配），不匹配返回 -1 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const target = text.toLowerCase();
  const direct = target.indexOf(q);
  if (direct >= 0) return 1000 - direct * 2 + (direct === 0 ? 100 : 0);
  let ti = 0;
  let score = 0;
  let streak = 0;
  for (const ch of q) {
    const found = target.indexOf(ch, ti);
    if (found < 0) return -1;
    streak = found === ti ? streak + 1 : 1;
    score += 10 + streak * 4 - Math.min(20, found - ti);
    ti = found + 1;
  }
  return score;
}

export class InkCommandPaletteElement extends HTMLElementBase {
  private root: ShadowRoot;
  private items: PaletteItem[] = [];
  private filtered: PaletteItem[] = [];
  private activeIndex = 0;
  private trap: FocusTrap;

  onSelect?: (item: PaletteItem) => void;
  onClose?: () => void;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(paletteCss));
    this.root.innerHTML = `
      <div class="palette-backdrop" part="command-palette-backdrop" hidden>
        <div class="palette" part="palette" role="dialog" aria-modal="true">
          <div class="palette-search" part="palette-search">
            <span class="palette-search-icon">⌘</span>
            <input class="palette-input" part="palette-input" type="text" spellcheck="false" autocomplete="off" />
          </div>
          <div class="palette-list" part="palette-list" role="listbox"></div>
          <div class="palette-empty" part="palette-empty" hidden></div>
          <div class="palette-foot" part="palette-foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>Enter</kbd> 执行</span>
            <span><kbd>Esc</kbd> 关闭</span>
          </div>
        </div>
      </div>`;

    this.trap = createFocusTrap(this.root);
    const backdrop = this.q<HTMLElement>('.palette-backdrop');
    const input = this.q<HTMLInputElement>('.palette-input');
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) this.close();
    });
    input.addEventListener('input', () => {
      this.activeIndex = 0;
      this.filter(input.value);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.move(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.move(-1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        this.selectActive();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
      }
    });
    this.q('.palette-list').addEventListener('click', (event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (!row) return;
      this.activeIndex = Number(row.dataset.index);
      this.selectActive();
    });
    this.q('.palette-list').addEventListener('mousemove', (event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (!row) return;
      const idx = Number(row.dataset.index);
      if (idx !== this.activeIndex) {
        this.activeIndex = idx;
        this.updateHighlight();
      }
    });
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  setLocale(locale: InkMarkLocale) {
    this.q<HTMLInputElement>('.palette-input').placeholder = t('输入命令名称…', 'Type a command…', locale);
    this.q('.palette-empty').textContent = t('没有匹配的命令', 'No matching commands', locale);
  }

  open(items: PaletteItem[]) {
    this.items = items;
    this.filtered = items;
    this.activeIndex = 0;
    const input = this.q<HTMLInputElement>('.palette-input');
    input.value = '';
    this.q<HTMLElement>('.palette-backdrop').hidden = false;
    this.renderList();
    this.trap.activate(this.q('.palette'), input);
    requestAnimationFrame(() => input.focus());
  }

  close() {
    const backdrop = this.q<HTMLElement>('.palette-backdrop');
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    this.trap.deactivate();
    this.onClose?.();
  }

  isOpen(): boolean {
    return !this.q<HTMLElement>('.palette-backdrop').hidden;
  }

  private filter(query: string) {
    if (!query.trim()) {
      this.filtered = this.items;
    } else {
      this.filtered = this.items
        .map((item) => {
          const labelScore = fuzzyScore(query, `${item.label} ${item.keywords || ''}`);
          const idScore = fuzzyScore(query, item.id);
          return { item, score: Math.max(labelScore, idScore * 0.9) };
        })
        .filter((entry) => entry.score >= 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item);
    }
    this.activeIndex = Math.min(this.activeIndex, Math.max(0, this.filtered.length - 1));
    this.renderList();
  }

  private move(delta: number) {
    if (!this.filtered.length) return;
    this.activeIndex = (this.activeIndex + delta + this.filtered.length) % this.filtered.length;
    this.updateHighlight();
    this.scrollActiveIntoView();
  }

  private selectActive() {
    const item = this.filtered[this.activeIndex];
    if (!item) return;
    this.close();
    this.onSelect?.(item);
  }

  private renderList() {
    const list = this.q('.palette-list');
    const empty = this.q<HTMLElement>('.palette-empty');
    list.replaceChildren();
    if (!this.filtered.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    const fragment = document.createDocumentFragment();
    this.filtered.forEach((item, index) => {
      const row = document.createElement('div');
      row.setAttribute('part', 'palette-item');
      row.className = 'palette-item' + (index === this.activeIndex ? ' active' : '');
      row.dataset.index = String(index);
      row.setAttribute('role', 'option');
      row.innerHTML = `<span class="palette-item-icon">${
        item.icon ? iconSvg(item.icon, 15) : '<span class="dot"></span>'
      }</span><span class="palette-item-label"></span>${
        item.hotkey ? `<kbd class="palette-item-key">${escapeHtml(formatHotkey(item.hotkey))}</kbd>` : ''
      }`;
      row.querySelector('.palette-item-label')!.textContent = item.label;
      fragment.appendChild(row);
    });
    list.appendChild(fragment);
  }

  private updateHighlight() {
    const rows = this.root.querySelectorAll<HTMLElement>('.palette-item');
    rows.forEach((row, index) => row.classList.toggle('active', index === this.activeIndex));
  }

  private scrollActiveIntoView() {
    const row = this.root.querySelectorAll<HTMLElement>('.palette-item')[this.activeIndex];
    row?.scrollIntoView({ block: 'nearest' });
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-command-palette')) {
  customElements.define('ink-command-palette', InkCommandPaletteElement);
}
