/**
 * 编辑器内置小浮层：表情选择、表格尺寸选择、文本输入对话框。
 * 用于工具栏的「插入表情…」「表格…」「脚注」等交互对齐。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import pickerCss from '../styles/components/picker.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';

import { EMOJI_PICKER_DATA, normalizeEmojiGroups, buildEmojiMarkdown, buildEmojiImageMarkdown } from '../utils/emoji';
import { isImeComposing } from '../utils/dom';
import { t } from '../config/defaults';
import type { InkMarkEmojiGroup, InkMarkEmojiItem, InkMarkLocale } from '../types';
import { createFocusTrap, type FocusTrap } from '../ui/focus-trap';

export class InkEmojiPickerElement extends HTMLElementBase {
  private root: ShadowRoot;
  private resolver: ((value: string | null) => void) | null = null;
  private trap: FocusTrap;
  private locale: InkMarkLocale = 'zh-CN';
  private externalGroups: InkMarkEmojiGroup[] = [];
  private activeGroupId = 'builtin';
  private query = '';
  private tabsResizeObserver: ResizeObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(pickerCss));
    this.root.innerHTML = `
      <div class="picker-backdrop" part="picker-backdrop" hidden>
        <div class="picker-panel emoji-panel" part="picker-panel" role="dialog" aria-modal="true" aria-label="插入表情">
          <div class="emoji-head" part="picker-title">
            <div class="emoji-head-title">
              <span class="emoji-head-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M8.2 14.2c1 1.4 2.3 2.1 3.8 2.1s2.8-.7 3.8-2.1"></path><circle cx="9" cy="9.8" r="1.05" fill="currentColor" stroke="none"></circle><circle cx="15" cy="9.8" r="1.05" fill="currentColor" stroke="none"></circle></svg>
              </span>
              <span class="picker-heading">插入表情</span>
            </div>
            <button type="button" class="picker-close emoji-close" part="picker-close" aria-label="关闭">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>
            </button>
          </div>
          <div class="emoji-search">
            <span class="emoji-search-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.4-3.4"></path></svg>
            </span>
            <input class="picker-input emoji-search-input" part="picker-input" type="search" placeholder="搜索表情…" aria-label="搜索表情" autocomplete="off" spellcheck="false" />
            <button type="button" class="emoji-search-clear" aria-label="清除搜索" hidden>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>
            </button>
          </div>
          <div class="emoji-tabs-wrap" part="emoji-tabs-wrap" hidden>
            <button type="button" class="emoji-tabs-arrow emoji-tabs-prev" part="emoji-tabs-arrow" aria-label="上一组">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"></path></svg>
            </button>
            <div class="emoji-tabs" part="emoji-tabs" role="tablist" aria-label="表情分组" hidden></div>
            <button type="button" class="emoji-tabs-arrow emoji-tabs-next" part="emoji-tabs-arrow" aria-label="下一组">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg>
            </button>
          </div>
          <div class="emoji-grid" part="emoji-grid" role="listbox" aria-label="表情列表"></div>
          <div class="emoji-empty" hidden>
            <span class="emoji-empty-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M8.5 15.5c.9-1 2.1-1.5 3.5-1.5s2.6.5 3.5 1.5"></path><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"></circle><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"></circle></svg>
            </span>
            <span class="emoji-empty-text">没有匹配的表情</span>
          </div>
          <div class="emoji-footer" part="emoji-footer">
            <span class="emoji-hover-info"></span>
            <span class="emoji-count"></span>
          </div>
        </div>
      </div>`;
    this.trap = createFocusTrap(this.root);
    const backdrop = this.q<HTMLElement>('.picker-backdrop');
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) this.finish(null);
    });
    this.q('.emoji-close').addEventListener('click', () => this.finish(null));

    const input = this.q<HTMLInputElement>('.emoji-search-input');
    const clearBtn = this.q<HTMLButtonElement>('.emoji-search-clear');
    input.addEventListener('input', () => {
      this.query = input.value;
      clearBtn.hidden = !input.value;
      this.renderGrid();
    });
    clearBtn.addEventListener('click', () => {
      input.value = '';
      this.query = '';
      clearBtn.hidden = true;
      this.renderGrid();
      input.focus();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.finish(null);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isImeComposing(e)) return;
        const first = this.q<HTMLButtonElement>('.emoji-item');
        if (first) first.click();
      } else if (e.key === 'ArrowDown') {
        const first = this.q<HTMLButtonElement>('.emoji-item');
        if (first) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    this.root.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') {
        e.preventDefault();
        this.finish(null);
      }
    });

    this.q('.emoji-tabs').addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLButtonElement>('.emoji-tab');
      if (!tab?.dataset.groupId) return;
      this.activateGroup(tab.dataset.groupId);
    });
    this.q('.emoji-tabs').addEventListener('keydown', (e) => {
      const key = (e as KeyboardEvent).key;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
      const tabs = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.emoji-tab'));
      if (!tabs.length) return;
      const active = this.root.activeElement;
      const index = tabs.indexOf(active as HTMLButtonElement);
      if (index < 0) return;
      e.preventDefault();
      let nextIndex = index;
      if (key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (key === 'Home') nextIndex = 0;
      else if (key === 'End') nextIndex = tabs.length - 1;
      const nextId = tabs[nextIndex].dataset.groupId;
      if (nextId) this.activateGroup(nextId, true);
    });
    this.q('.emoji-tabs-prev').addEventListener('click', () => this.scrollTabsBy(-1));
    this.q('.emoji-tabs-next').addEventListener('click', () => this.scrollTabsBy(1));
    this.q('.emoji-tabs').addEventListener('scroll', () => this.updateTabScrollState(), { passive: true });
    this.q('.emoji-tabs').addEventListener(
      'wheel',
      (e) => {
        const we = e as WheelEvent;
        const tabs = this.q<HTMLElement>('.emoji-tabs');
        if (tabs.hidden || tabs.scrollWidth <= tabs.clientWidth + 1) return;
        if (Math.abs(we.deltaY) <= Math.abs(we.deltaX)) return;
        we.preventDefault();
        tabs.scrollLeft += we.deltaY;
      },
      { passive: false },
    );
    if (typeof ResizeObserver !== 'undefined') {
      this.tabsResizeObserver = new ResizeObserver(() => this.refreshTabsLayout());
      this.tabsResizeObserver.observe(this.q('.emoji-tabs-wrap'));
    }

    this.q('.emoji-grid').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.emoji-item');
      if (!btn) return;
      if (btn.dataset.kind === 'image') {
        const url = btn.dataset.url || '';
        if (!url) return;
        this.finish(buildEmojiImageMarkdown({ name: btn.dataset.name || '', code: btn.dataset.code || '', url }));
        return;
      }
      if (btn.dataset.code) this.finish(buildEmojiMarkdown(btn.dataset.code));
    });
    // 图片加载失败时显示首字占位（捕获阶段监听 error 事件）
    this.q('.emoji-grid').addEventListener(
      'error',
      (e) => {
        const img = e.target;
        if (img instanceof HTMLImageElement && img.classList.contains('emoji-img')) {
          img.hidden = true;
          img.closest('.emoji-item')?.classList.add('is-error');
        }
      },
      true,
    );
    const setHoverInfo = (btn: HTMLButtonElement | null) => {
      const info = this.q('.emoji-hover-info');
      if (!btn) {
        info.textContent = this.labels().hint;
        return;
      }
      // 底部只展示表情名称，不展示语法/分组说明
      info.textContent = btn.dataset.name || btn.dataset.code || '';
    };
    this.q('.emoji-grid').addEventListener('pointerover', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.emoji-item');
      setHoverInfo(btn);
    });
    this.q('.emoji-grid').addEventListener('pointerleave', () => setHoverInfo(null));
    this.q('.emoji-grid').addEventListener('focusin', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.emoji-item');
      setHoverInfo(btn);
    });
    this.q('.emoji-grid').addEventListener('focusout', () => setHoverInfo(null));
    this.q('.emoji-grid').addEventListener('keydown', (e) => {
      const key = (e as KeyboardEvent).key;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
      const grid = this.q<HTMLElement>('.emoji-grid');
      const items = Array.from(grid.querySelectorAll<HTMLButtonElement>('.emoji-item'));
      if (!items.length) return;
      const current = items.indexOf(this.root.activeElement as HTMLButtonElement);
      if (current < 0) return;
      const firstRect = items[0].getBoundingClientRect();
      const columns = Math.max(
        1,
        items.filter((el) => Math.abs(el.getBoundingClientRect().top - firstRect.top) < 2).length,
      );
      let next = current;
      if (key === 'ArrowRight') next = Math.min(items.length - 1, current + 1);
      else if (key === 'ArrowLeft') next = Math.max(0, current - 1);
      else if (key === 'ArrowDown') next = Math.min(items.length - 1, current + columns);
      else if (key === 'ArrowUp') next = current - columns;
      else if (key === 'Home') next = 0;
      else if (key === 'End') next = items.length - 1;
      e.preventDefault();
      if (next < 0) {
        this.q<HTMLInputElement>('.emoji-search-input').focus();
        return;
      }
      items[next]?.focus();
    });
  }

  connectedCallback() {
    if (this.tabsResizeObserver) this.tabsResizeObserver.observe(this.q('.emoji-tabs-wrap'));
  }

  disconnectedCallback() {
    this.tabsResizeObserver?.disconnect();
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  private labels() {
    const locale = this.locale;
    return {
      title: t('插入表情', 'Insert emoji', locale),
      searchPlaceholder: (group: string) =>
        locale === 'en-US' ? `Search in ${group}…` : `在「${group}」中搜索…`,
      searchAria: (group: string) => (locale === 'en-US' ? `Search emoji in ${group}` : `在「${group}」中搜索表情`),
      clearAria: t('清除搜索', 'Clear search', locale),
      closeAria: t('关闭', 'Close', locale),
      tabsAria: t('表情分组', 'Emoji groups', locale),
      prevGroup: t('上一组', 'Previous group', locale),
      nextGroup: t('下一组', 'Next group', locale),
      gridAria: t('表情列表', 'Emoji list', locale),
      builtin: t('基础表情', 'Emoji', locale),
      empty: (group: string) =>
        locale === 'en-US' ? `No matching emoji in ${group}` : `「${group}」中没有匹配的表情`,
      hint: t('选择表情插入', 'Select an emoji to insert', locale),
      count: (n: number) => (locale === 'en-US' ? `${n} emoji` : `${n} 个表情`),
      results: (n: number) => (locale === 'en-US' ? `${n} result${n === 1 ? '' : 's'}` : `${n} 个结果`),
    };
  }

  private groupLabel(groupId = this.activeGroupId): string {
    if (groupId === 'builtin') return this.labels().builtin;
    return this.externalGroups.find((group) => group.id === groupId)?.name || this.labels().builtin;
  }

  private clearSearch() {
    const input = this.q<HTMLInputElement>('.emoji-search-input');
    if (input) input.value = '';
    this.query = '';
    const clear = this.q<HTMLElement>('.emoji-search-clear');
    if (clear) clear.hidden = true;
  }

  private syncSearchLabels() {
    const labels = this.labels();
    const group = this.groupLabel();
    const input = this.q<HTMLInputElement>('.emoji-search-input');
    if (!input) return;
    input.placeholder = labels.searchPlaceholder(group);
    input.setAttribute('aria-label', labels.searchAria(group));
  }

  private activateGroup(groupId: string, focusTab = false) {
    this.activeGroupId = groupId;
    this.clearSearch();
    this.renderTabs();
    this.syncSearchLabels();
    this.renderGrid();
    if (focusTab) {
      const tab = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.emoji-tab')).find(
        (item) => item.dataset.groupId === groupId,
      );
      tab?.focus();
    }
  }

  /** 配置外部表情包分组（全部按图片处理） */
  setGroups(groups: readonly InkMarkEmojiGroup[]) {
    this.externalGroups = normalizeEmojiGroups(groups);
    if (this.activeGroupId !== 'builtin' && !this.externalGroups.some((group) => group.id === this.activeGroupId)) {
      this.activeGroupId = 'builtin';
    }
    if (this.resolver) {
      this.renderTabs();
      this.syncSearchLabels();
      this.renderGrid();
    }
  }

  setLocale(locale: InkMarkLocale) {
    this.locale = locale;
    const labels = this.labels();
    this.q('.picker-panel').setAttribute('aria-label', labels.title);
    this.q('.picker-heading').textContent = labels.title;
    this.q('.emoji-close').setAttribute('aria-label', labels.closeAria);
    this.q('.emoji-search-clear').setAttribute('aria-label', labels.clearAria);
    this.q('.emoji-tabs').setAttribute('aria-label', labels.tabsAria);
    this.q('.emoji-tabs-prev').setAttribute('aria-label', labels.prevGroup);
    this.q('.emoji-tabs-next').setAttribute('aria-label', labels.nextGroup);
    this.q('.emoji-tabs-prev').setAttribute('title', labels.prevGroup);
    this.q('.emoji-tabs-next').setAttribute('title', labels.nextGroup);
    this.q('.emoji-grid').setAttribute('aria-label', labels.gridAria);
    this.q('.emoji-empty-text').textContent = labels.empty(this.groupLabel());
    this.syncSearchLabels();
    if (this.resolver) {
      this.renderTabs();
      this.syncSearchLabels();
      this.renderGrid();
    } else {
      this.q('.emoji-hover-info').textContent = labels.hint;
    }
  }

  open(): Promise<string | null> {
    if (this.resolver) this.finish(null);
    return new Promise((resolve) => {
      this.resolver = resolve;
      const input = this.q<HTMLInputElement>('.emoji-search-input');
      input.value = '';
      this.query = '';
      this.q<HTMLElement>('.emoji-search-clear').hidden = true;
      if (this.activeGroupId !== 'builtin' && !this.externalGroups.some((group) => group.id === this.activeGroupId)) {
        this.activeGroupId = 'builtin';
      }
      this.renderTabs();
      this.syncSearchLabels();
      this.renderGrid();
      this.q<HTMLElement>('.picker-backdrop').hidden = false;
      this.refreshTabsLayout();
      this.trap.activate(this.q('.emoji-panel'), input);
      requestAnimationFrame(() => {
        this.refreshTabsLayout();
        input.focus();
      });
    });
  }

  private tabIconHtml(group: InkMarkEmojiGroup): string {
    const raw = group.icon || group.items[0]?.url || '';
    if (!raw) return `<span class="emoji-tab-icon">${escapeAttr(group.name.slice(0, 1) || '表')}</span>`;
    const imageRef =
      /^(https?:|data:image\/|blob:|\/|\.\/|\.\.\/)/i.test(raw) ||
      /\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?.*)?$/i.test(raw);
    if (imageRef) {
      return `<img class="emoji-tab-img" src="${escapeAttr(raw)}" alt="" loading="lazy" decoding="async" draggable="false" />`;
    }
    return `<span class="emoji-tab-icon">${escapeAttr(raw)}</span>`;
  }

  private scrollTabsBy(direction: -1 | 1) {
    const tabs = this.q<HTMLElement>('.emoji-tabs');
    const amount = Math.max(120, Math.floor(tabs.clientWidth * 0.6));
    if (typeof tabs.scrollBy === 'function') {
      tabs.scrollBy({ left: direction * amount, behavior: 'smooth' });
    } else {
      tabs.scrollLeft += direction * amount;
    }
  }

  private ensureActiveTabVisible() {
    const tabs = this.q<HTMLElement>('.emoji-tabs');
    if (!tabs || tabs.hidden) return;
    const active = tabs.querySelector<HTMLElement>('.emoji-tab.is-active');
    if (!active) return;
    const tr = tabs.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if (!tr.width) return;
    if (ar.left < tr.left) tabs.scrollLeft = Math.max(0, tabs.scrollLeft - (tr.left - ar.left) - 4);
    else if (ar.right > tr.right) tabs.scrollLeft += ar.right - tr.right + 4;
  }

  private updateTabScrollState() {
    const wrap = this.q<HTMLElement>('.emoji-tabs-wrap');
    const tabs = this.q<HTMLElement>('.emoji-tabs');
    if (!wrap || !tabs || wrap.hidden || tabs.hidden) {
      wrap?.classList.remove('has-overflow');
      return;
    }
    const overflows = () => tabs.scrollWidth > tabs.clientWidth + 1;
    if (!wrap.classList.contains('has-overflow')) {
      if (overflows()) wrap.classList.add('has-overflow');
    } else if (!overflows()) {
      wrap.classList.remove('has-overflow');
    }
    const hasOverflow = wrap.classList.contains('has-overflow');
    const maxScroll = Math.max(0, tabs.scrollWidth - tabs.clientWidth);
    if (tabs.scrollLeft > maxScroll) tabs.scrollLeft = maxScroll;
    const prev = this.q<HTMLButtonElement>('.emoji-tabs-prev');
    const next = this.q<HTMLButtonElement>('.emoji-tabs-next');
    if (prev) prev.disabled = !hasOverflow || tabs.scrollLeft <= 1;
    if (next) next.disabled = !hasOverflow || tabs.scrollLeft >= maxScroll - 1;
  }

  private refreshTabsLayout() {
    const backdrop = this.q<HTMLElement>('.picker-backdrop');
    if (!backdrop || backdrop.hidden) return;
    this.updateTabScrollState();
    this.ensureActiveTabVisible();
    this.updateTabScrollState();
  }

  private renderTabs() {
    const wrap = this.q<HTMLElement>('.emoji-tabs-wrap');
    const tabs = this.q<HTMLElement>('.emoji-tabs');
    if (!this.externalGroups.length) {
      wrap.hidden = true;
      wrap.classList.remove('has-overflow');
      tabs.hidden = true;
      tabs.innerHTML = '';
      return;
    }
    const labels = this.labels();
    const builtinActive = this.activeGroupId === 'builtin';
    const parts = [
      `<button type="button" class="emoji-tab${builtinActive ? ' is-active' : ''}" part="emoji-tab" role="tab" tabindex="${builtinActive ? '0' : '-1'}" aria-selected="${builtinActive}" data-group-id="builtin"><span class="emoji-tab-icon">🙂</span><span class="emoji-tab-label">${escapeAttr(
        labels.builtin,
      )}</span><span class="emoji-tab-count">${EMOJI_PICKER_DATA.length}</span></button>`,
      ...this.externalGroups.map((group) => {
        const active = this.activeGroupId === group.id;
        return `<button type="button" class="emoji-tab${active ? ' is-active' : ''}" part="emoji-tab" role="tab" tabindex="${
          active ? '0' : '-1'
        }" aria-selected="${active}" data-group-id="${escapeAttr(group.id)}">${this.tabIconHtml(group)}<span class="emoji-tab-label">${escapeAttr(
          group.name,
        )}</span><span class="emoji-tab-count">${group.items.length}</span></button>`;
      }),
    ];
    tabs.innerHTML = parts.join('');
    wrap.hidden = false;
    tabs.hidden = false;
    requestAnimationFrame(() => this.refreshTabsLayout());
  }

  private visibleEntries(): Array<
    | { kind: 'unicode'; glyph: string; code: string; name: string }
    | { kind: 'image'; item: InkMarkEmojiItem; group: InkMarkEmojiGroup }
  > {
    const q = this.query.trim().toLowerCase();
    if (this.activeGroupId === 'builtin') {
      return EMOJI_PICKER_DATA.filter(
        (e) => !q || e.glyph.includes(q) || e.code.toLowerCase().includes(q) || e.name.toLowerCase().includes(q),
      ).map((e) => ({ kind: 'unicode' as const, ...e }));
    }
    const group = this.externalGroups.find((g) => g.id === this.activeGroupId);
    if (!group) return [];
    return group.items
      .filter((item) => {
        if (!q) return true;
        const haystack = `${item.name} ${item.code || ''} ${item.keywords || ''} ${group.name}`.toLowerCase();
        return haystack.includes(q);
      })
      .map((item) => ({ kind: 'image' as const, item, group }));
  }

  private renderGrid() {
    const labels = this.labels();
    const entries = this.visibleEntries();
    const grid = this.q<HTMLElement>('.emoji-grid');
    grid.innerHTML = entries
      .map((entry) => {
        if (entry.kind === 'image') {
          const { item, group } = entry;
          const label = `${item.name}${item.code ? ` (${item.code})` : ''} · 图片表情`;
          return `<button type="button" class="emoji-item emoji-item-image" part="emoji-item" role="option" data-kind="image" data-url="${escapeAttr(
            item.url,
          )}" data-name="${escapeAttr(item.name)}" data-code="${escapeAttr(item.code || '')}" data-group="${escapeAttr(
            group.id,
          )}" data-group-name="${escapeAttr(group.name)}" aria-label="${escapeAttr(label)}"><span class="emoji-img-wrap"><img class="emoji-img" src="${escapeAttr(
            item.url,
          )}" alt="${escapeAttr(item.name)}" loading="lazy" decoding="async" draggable="false" /><span class="emoji-img-fallback" aria-hidden="true">${escapeAttr(
            item.name.slice(0, 1) || '表',
          )}</span></span></button>`;
        }
        return `<button type="button" class="emoji-item emoji-item-unicode" part="emoji-item" role="option" data-kind="unicode" data-code="${escapeAttr(
          entry.code,
        )}" data-emoji="${escapeAttr(entry.glyph)}" data-name="${escapeAttr(entry.name)}" aria-label="${escapeAttr(
          `${entry.name} @emoji[${entry.code}]`,
        )}"><span class="emoji-glyph">${entry.glyph}</span></button>`;
      })
      .join('');
    const empty = this.q<HTMLElement>('.emoji-empty');
    empty.hidden = entries.length > 0;
    grid.hidden = entries.length === 0;
    this.q('.emoji-empty-text').textContent = labels.empty(this.groupLabel());
    this.q('.emoji-hover-info').textContent = labels.hint;
    this.q('.emoji-count').textContent = this.query.trim() ? labels.results(entries.length) : labels.count(entries.length);
    grid.scrollTop = 0;
  }

  private finish(value: string | null) {
    if (!this.resolver) return;
    this.q<HTMLElement>('.picker-backdrop').hidden = true;
    this.trap.deactivate();
    const resolve = this.resolver;
    this.resolver = null;
    resolve(value);
  }
}

export class InkTablePickerElement extends HTMLElementBase {
  private root: ShadowRoot;
  private resolver: ((value: { rows: number; cols: number } | null) => void) | null = null;
  private readonly maxRows = 8;
  private readonly maxCols = 8;
  private trap: FocusTrap;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(pickerCss));
    this.root.innerHTML = `
      <div class="picker-backdrop" part="picker-backdrop" hidden>
        <div class="picker-panel table-panel" part="picker-panel" role="dialog" aria-modal="true" aria-label="插入表格" tabindex="-1">
          <div class="picker-title" part="picker-title"><span class="table-title">插入表格</span><span class="table-dims">3 × 3</span></div>
          <div class="table-grid" part="table-grid" role="grid" aria-label="选择表格尺寸"></div>
          <div class="table-custom">
            <span class="table-custom-label">自定义行列</span>
            <input class="table-rows" type="number" min="1" max="20" value="3" aria-label="行数" />
            <span>×</span>
            <input class="table-cols" type="number" min="1" max="20" value="3" aria-label="列数" />
            <button type="button" class="picker-table-btn" part="picker-btn">插入</button>
          </div>
        </div>
      </div>`;
    this.trap = createFocusTrap(this.root);
    const backdrop = this.q<HTMLElement>('.picker-backdrop');
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) this.finish(null);
    });
    const grid = this.q('.table-grid');
    let cells = '';
    for (let r = 1; r <= this.maxRows; r++) {
      for (let c = 1; c <= this.maxCols; c++) {
        cells += `<button type="button" class="table-cell" part="table-cell" role="gridcell" data-row="${r}" data-col="${c}" aria-label="${r} × ${c}"></button>`;
      }
    }
    grid.innerHTML = cells;
    grid.addEventListener('mouseover', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLButtonElement>('.table-cell');
      if (!cell) return;
      this.highlight(Number(cell.dataset.row), Number(cell.dataset.col));
    });
    grid.addEventListener('click', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLButtonElement>('.table-cell');
      if (!cell) return;
      this.finish({ rows: Number(cell.dataset.row), cols: Number(cell.dataset.col) });
    });
    this.q('.picker-table-btn').addEventListener('click', () => {
      const rows = clampInt(this.q<HTMLInputElement>('.table-rows').value, 1, 20, 3);
      const cols = clampInt(this.q<HTMLInputElement>('.table-cols').value, 1, 20, 3);
      this.finish({ rows, cols });
    });
    this.root.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') {
        e.preventDefault();
        this.finish(null);
      }
    });
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  setLocale(locale: InkMarkLocale) {
    const panel = this.q('.table-panel');
    panel.setAttribute('aria-label', t('插入表格', 'Insert table', locale));
    this.q('.table-title').textContent = t('插入表格', 'Insert table', locale);
    this.q('.table-grid').setAttribute('aria-label', t('选择表格尺寸', 'Choose table size', locale));
    this.q('.table-custom-label').textContent = t('自定义行列', 'Custom size', locale);
    const rows = this.q<HTMLInputElement>('.table-rows');
    const cols = this.q<HTMLInputElement>('.table-cols');
    rows.setAttribute('aria-label', t('行数', 'Rows', locale));
    cols.setAttribute('aria-label', t('列数', 'Columns', locale));
    this.q('.picker-table-btn').textContent = t('插入', 'Insert', locale);
  }

  open(): Promise<{ rows: number; cols: number } | null> {
    if (this.resolver) this.finish(null);
    return new Promise((resolve) => {
      this.resolver = resolve;
      this.q<HTMLElement>('.picker-backdrop').hidden = false;
      this.highlight(3, 3);
      const panel = this.q<HTMLElement>('.table-panel');
      this.trap.activate(panel, panel);
      requestAnimationFrame(() => panel.focus());
    });
  }

  private highlight(rows: number, cols: number) {
    this.root.querySelectorAll<HTMLButtonElement>('.table-cell').forEach((cell) => {
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);
      cell.classList.toggle('on', r <= rows && c <= cols);
    });
    const dims = this.q('.table-dims');
    if (dims) dims.textContent = `${rows} × ${cols}`;
  }

  private finish(value: { rows: number; cols: number } | null) {
    if (!this.resolver) return;
    this.q<HTMLElement>('.picker-backdrop').hidden = true;
    this.trap.deactivate();
    const resolve = this.resolver;
    this.resolver = null;
    resolve(value);
  }
}

export interface PromptOptions {
  title?: string;
  placeholder?: string;
  value?: string;
  confirmLabel?: string;
}

export class InkPromptDialogElement extends HTMLElementBase {
  private root: ShadowRoot;
  private resolver: ((value: string | null) => void) | null = null;
  private locale: InkMarkLocale = 'zh-CN';
  private trap: FocusTrap;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(pickerCss));
    this.root.innerHTML = `
      <div class="picker-backdrop" part="picker-backdrop" hidden>
        <div class="picker-panel prompt-panel" part="picker-panel" role="dialog" aria-modal="true">
          <div class="picker-title" part="picker-title"><span class="prompt-title">输入</span></div>
          <input class="picker-input prompt-input" part="picker-input" type="text" />
          <div class="prompt-actions" part="prompt-actions">
            <button type="button" class="picker-btn prompt-cancel" part="picker-btn">取消</button>
            <button type="button" class="picker-btn primary prompt-ok" part="picker-btn">确定</button>
          </div>
        </div>
      </div>`;
    this.trap = createFocusTrap(this.root);
    const backdrop = this.q<HTMLElement>('.picker-backdrop');
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) this.finish(null);
    });
    this.q('.prompt-cancel').addEventListener('click', () => this.finish(null));
    this.q('.prompt-ok').addEventListener('click', () => this.finish(this.q<HTMLInputElement>('.prompt-input').value));
    const input = this.q<HTMLInputElement>('.prompt-input');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isImeComposing(e)) return;
        this.finish(input.value);
      }
    });
    this.root.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') {
        e.preventDefault();
        this.finish(null);
      }
    });
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  setLocale(locale: InkMarkLocale) {
    this.locale = locale;
    this.q('.prompt-cancel').textContent = t('取消', 'Cancel', locale);
  }

  open(options: PromptOptions = {}): Promise<string | null> {
    if (this.resolver) this.finish(null);
    return new Promise((resolve) => {
      this.resolver = resolve;
      this.q('.prompt-title').textContent = options.title || t('输入', 'Input', this.locale);
      const input = this.q<HTMLInputElement>('.prompt-input');
      input.placeholder = options.placeholder || '';
      input.value = options.value || '';
      this.q('.prompt-ok').textContent = options.confirmLabel || t('确定', 'OK', this.locale);
      this.q<HTMLElement>('.picker-backdrop').hidden = false;
      const panel = this.q<HTMLElement>('.prompt-panel');
      this.trap.activate(panel, input);
      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
    });
  }

  private finish(value: string | null) {
    if (!this.resolver) return;
    this.q<HTMLElement>('.picker-backdrop').hidden = true;
    this.trap.deactivate();
    const resolve = this.resolver;
    this.resolver = null;
    resolve(value);
  }
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-emoji-picker')) customElements.define('ink-emoji-picker', InkEmojiPickerElement);
if (typeof customElements !== 'undefined' && !customElements.get('ink-table-picker')) customElements.define('ink-table-picker', InkTablePickerElement);
if (typeof customElements !== 'undefined' && !customElements.get('ink-prompt-dialog')) customElements.define('ink-prompt-dialog', InkPromptDialogElement);
