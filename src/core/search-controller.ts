/**
 * 搜索/替换子系统：封装 CodeMirror SearchQuery、匹配高亮、查找步进与替换逻辑，
 * 通过 host 适配器与编辑器主控制器解耦。
 */
import { findNext, findPrevious, replaceAll, replaceNext, SearchQuery, setSearchQuery } from '@codemirror/search';
import type { EditorView } from '@codemirror/view';
import type { InkSearchPanelElement, SearchPanelState } from '../elements/ink-search-panel';
import { setSearchHighlights } from '../editor/search-highlight';
import type { InkMarkMode } from '../types';

export interface SearchControllerHost {
  getView(): EditorView | null;
  getMode(): InkMarkMode;
  setMode(mode: InkMarkMode): void;
  getSelection(): { from: number; to: number; text: string };
  isReadonly(): boolean;
  focusEditor(): void;
}

export class SearchController {
  private state: SearchPanelState = {
    search: '',
    replace: '',
    caseSensitive: false,
    regexp: false,
    wholeWord: false,
  };
  private matches: Array<{ from: number; to: number }> = [];
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly panel: InkSearchPanelElement,
    private readonly host: SearchControllerHost,
  ) {
    panel.onQueryChange = (state) => {
      this.state = state;
      this.apply();
    };
    panel.onNext = () => this.step(1);
    panel.onPrev = () => this.step(-1);
    panel.onReplace = () => this.replaceCurrent();
    panel.onReplaceAll = () => this.replaceEvery();
    panel.onClose = () => this.close();
  }

  open(withReplace = false): void {
    if (this.host.getMode() === 'reading') this.host.setMode('live');
    const sel = this.host.getSelection();
    const initial = sel.text && !sel.text.includes('\n') ? sel.text : undefined;
    this.panel.open({ replace: withReplace, initialValue: initial });
    this.state = this.panel.getState();
    this.apply();
  }

  close(restoreFocus = true): void {
    this.panel.close();
    this.matches = [];
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    const view = this.host.getView();
    if (view) {
      view.dispatch({
        effects: [setSearchQuery.of(new SearchQuery({ search: '' })), setSearchHighlights.of([])],
      });
    }
    if (restoreFocus) view?.focus();
  }

  isOpen(): boolean {
    return this.panel.isOpen();
  }

  /** 文档变化时防抖刷新匹配（仅在面板打开时） */
  scheduleRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.panel.isOpen()) this.apply();
    }, 60);
  }

  destroy(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private currentQuery(): SearchQuery {
    const s = this.state;
    return new SearchQuery({
      search: s.search,
      replace: s.replace,
      caseSensitive: s.caseSensitive,
      regexp: s.regexp,
      wholeWord: s.wholeWord,
    });
  }

  private apply(): void {
    const view = this.host.getView();
    if (!view) return;
    const query = this.currentQuery();
    const matches: Array<{ from: number; to: number }> = [];
    if (this.state.search && query.valid) {
      const max = 5000;
      const cursor = query.getCursor(view.state.doc);
      for (let next = cursor.next(); !next.done && matches.length < max; next = cursor.next()) {
        matches.push({ from: next.value.from, to: next.value.to });
      }
    }
    view.dispatch({
      effects: [setSearchQuery.of(query), setSearchHighlights.of(matches)],
    });
    if (!this.state.search || !query.valid) {
      this.matches = [];
      this.panel.setCount(0, 0, query.valid || !this.state.search);
      return;
    }
    this.matches = matches;
    this.refreshCount();
  }

  private refreshCount(): void {
    const view = this.host.getView();
    if (!view) return;
    const sel = view.state.selection.main;
    const total = this.matches.length;
    let index = this.matches.findIndex((m) => m.from === sel.from && m.to === sel.to);
    if (index < 0) {
      const next = this.matches.findIndex((m) => m.from >= sel.from);
      index = next >= 0 ? next : total ? 0 : -1;
    }
    this.panel.setCount(total ? index + 1 : 0, total, true);
  }

  step(direction: 1 | -1): void {
    const view = this.host.getView();
    if (!view || !this.state.search) return;
    const query = this.currentQuery();
    if (!query.valid) {
      this.panel.setCount(0, 0, false);
      return;
    }
    view.dispatch({ effects: setSearchQuery.of(query) });
    if (direction > 0) findNext(view);
    else findPrevious(view);
    this.refreshCount();
  }

  private replaceCurrent(): void {
    const view = this.host.getView();
    if (!view || this.host.isReadonly() || !this.state.search) return;
    const query = this.currentQuery();
    view.dispatch({ effects: setSearchQuery.of(query) });
    replaceNext(view);
    this.apply();
  }

  private replaceEvery(): void {
    const view = this.host.getView();
    if (!view || this.host.isReadonly() || !this.state.search) return;
    const query = this.currentQuery();
    if (!query.valid) {
      this.panel.setCount(0, 0, false);
      return;
    }
    view.dispatch({ effects: setSearchQuery.of(query) });
    replaceAll(view);
    this.apply();
  }
}
