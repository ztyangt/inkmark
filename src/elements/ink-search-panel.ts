/**
 * <ink-search-panel> 查找与替换悬浮面板
 * 面板只管理 UI 状态与查询参数，实际的搜索高亮/替换由 CodeMirror SearchQuery 完成。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import type { InkMarkLocale } from '../types';
import { t } from '../config/defaults';
import searchCss from '../styles/components/search.css?inline';
import { withScrollbarCss } from '../styles/scrollbar-css';
import { isImeComposing } from '../utils/dom';

export interface SearchPanelState {
  search: string;
  replace: string;
  caseSensitive: boolean;
  regexp: boolean;
  wholeWord: boolean;
}

export class InkSearchPanelElement extends HTMLElementBase {
  private root: ShadowRoot;
  private state: SearchPanelState = {
    search: '',
    replace: '',
    caseSensitive: false,
    regexp: false,
    wholeWord: false,
  };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private replaceMode = false;

  onQueryChange?: (state: SearchPanelState) => void;
  onNext?: () => void;
  onPrev?: () => void;
  onReplace?: () => void;
  onReplaceAll?: () => void;
  onClose?: () => void;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, withScrollbarCss(searchCss));
    this.root.innerHTML = `
      <div class="search-panel" part="search-panel" hidden>
        <div class="search-row" part="search-row">
          <input class="search-input" part="search-input" type="text" spellcheck="false" autocomplete="off" />
          <button type="button" class="icon-btn opt-btn case-btn" part="search-btn" data-opt="caseSensitive" title="Aa">Aa</button>
          <button type="button" class="icon-btn opt-btn word-btn" part="search-btn" data-opt="wholeWord" title="W">W</button>
          <button type="button" class="icon-btn opt-btn regex-btn" part="search-btn" data-opt="regexp" title=".*">.*</button>
          <span class="search-count" part="search-count">0/0</span>
          <button type="button" class="icon-btn prev-btn" part="search-btn" title="">↑</button>
          <button type="button" class="icon-btn next-btn" part="search-btn" title="">↓</button>
          <button type="button" class="icon-btn toggle-replace-btn" part="search-btn" title="">⇄</button>
          <button type="button" class="icon-btn close-btn" part="search-btn" title="">✕</button>
        </div>
        <div class="replace-row" part="replace-row" hidden>
          <input class="replace-input" part="replace-input" type="text" spellcheck="false" autocomplete="off" />
          <button type="button" class="text-btn replace-btn" part="search-btn"></button>
          <button type="button" class="text-btn replace-all-btn" part="search-btn"></button>
        </div>
      </div>`;

    const panel = this.q<HTMLElement>('.search-panel');
    const searchInput = this.q<HTMLInputElement>('.search-input');
    const replaceInput = this.q<HTMLInputElement>('.replace-input');

    searchInput.addEventListener('input', () => {
      this.state.search = searchInput.value;
      this.scheduleChange();
    });
    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (isImeComposing(event)) return;
        this.emitChange();
        if (event.shiftKey) this.onPrev?.();
        else this.onNext?.();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.onClose?.();
      }
    });
    replaceInput.addEventListener('input', () => {
      this.state.replace = replaceInput.value;
      this.scheduleChange();
    });
    replaceInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (isImeComposing(event)) return;
        this.emitChange();
        this.onReplace?.();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.onClose?.();
      }
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.opt as keyof SearchPanelState;
        (this.state[key] as boolean) = !this.state[key];
        btn.classList.toggle('active', Boolean(this.state[key]));
        this.scheduleChange(true);
        searchInput.focus();
      });
    });

    this.q('.prev-btn').addEventListener('click', () => {
      this.emitChange();
      this.onPrev?.();
    });
    this.q('.next-btn').addEventListener('click', () => {
      this.emitChange();
      this.onNext?.();
    });
    this.q('.close-btn').addEventListener('click', () => this.onClose?.());
    this.q('.toggle-replace-btn').addEventListener('click', () => {
      this.replaceMode = !this.replaceMode;
      this.q<HTMLElement>('.replace-row').hidden = !this.replaceMode;
      this.q('.toggle-replace-btn').classList.toggle('active', this.replaceMode);
      if (this.replaceMode) replaceInput.focus();
    });
    this.q('.replace-btn').addEventListener('click', () => {
      this.emitChange();
      this.onReplace?.();
    });
    this.q('.replace-all-btn').addEventListener('click', () => {
      this.emitChange();
      this.onReplaceAll?.();
    });
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  setLocale(locale: InkMarkLocale) {
    const panel = this.q<HTMLElement>('.search-panel');
    this.q<HTMLInputElement>('.search-input').placeholder = t('查找…', 'Find…', locale);
    this.q<HTMLInputElement>('.replace-input').placeholder = t('替换为…', 'Replace with…', locale);
    this.q('.prev-btn').title = t('上一个', 'Previous', locale);
    this.q('.next-btn').title = t('下一个', 'Next', locale);
    this.q('.toggle-replace-btn').title = t('显示/隐藏替换', 'Toggle replace', locale);
    this.q('.close-btn').title = t('关闭', 'Close', locale);
    this.q('.replace-btn').textContent = t('替换', 'Replace', locale);
    this.q('.replace-all-btn').textContent = t('全部替换', 'Replace All', locale);
    this.q('.case-btn').title = t('区分大小写', 'Match case', locale);
    this.q('.word-btn').title = t('全词匹配', 'Whole word', locale);
    this.q('.regex-btn').title = t('正则表达式', 'Regular expression', locale);
    panel.querySelector('.toggle-replace-btn')!.innerHTML = '⇄';
    panel.querySelector('.close-btn')!.innerHTML = '✕';
  }

  getState(): SearchPanelState {
    return { ...this.state };
  }

  setState(partial: Partial<SearchPanelState>) {
    this.state = { ...this.state, ...partial };
    this.q<HTMLInputElement>('.search-input').value = this.state.search;
    this.q<HTMLInputElement>('.replace-input').value = this.state.replace;
    (['caseSensitive', 'wholeWord', 'regexp'] as const).forEach((key) => {
      this.q<HTMLElement>(`[data-opt="${key}"]`).classList.toggle('active', Boolean(this.state[key]));
    });
  }

  open(options: { replace?: boolean; initialValue?: string } = {}) {
    const panel = this.q<HTMLElement>('.search-panel');
    panel.hidden = false;
    const input = this.q<HTMLInputElement>('.search-input');
    if (options.initialValue != null) {
      this.state.search = options.initialValue;
      input.value = options.initialValue;
      this.emitChange();
    }
    if (options.replace) {
      this.replaceMode = true;
      this.q<HTMLElement>('.replace-row').hidden = false;
      this.q('.toggle-replace-btn').classList.add('active');
    }
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }

  close() {
    this.q<HTMLElement>('.search-panel').hidden = true;
  }

  isOpen(): boolean {
    return !this.q<HTMLElement>('.search-panel').hidden;
  }

  focus() {
    this.q<HTMLInputElement>('.search-input').focus();
  }

  setCount(current: number, total: number, valid = true) {
    const el = this.q<HTMLElement>('.search-count');
    if (!this.state.search) el.textContent = '0/0';
    else if (!valid) el.textContent = t('无效', 'Invalid');
    else el.textContent = total ? `${current}/${total}` : '0/0';
    el.classList.toggle('invalid', !valid);
  }

  private scheduleChange(immediate = false) {
    if (this.timer) clearTimeout(this.timer);
    if (immediate) {
      this.emitChange();
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.emitChange();
    }, 90);
  }

  private emitChange() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.onQueryChange?.(this.getState());
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ink-search-panel')) {
  customElements.define('ink-search-panel', InkSearchPanelElement);
}
