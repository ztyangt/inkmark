/**
 * 自定义搜索高亮装饰：与内置查找面板协同工作。
 * CodeMirror 自带的 searchHighlighter 只在它自己的面板打开时才渲染，
 * 因此这里用独立的 StateField 渲染匹配高亮（普通命中 / 当前命中）。
 */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';

export interface SearchHighlightRange {
  from: number;
  to: number;
}

interface SearchHighlightState {
  matches: SearchHighlightRange[];
  decorations: DecorationSet;
}

export const setSearchHighlights = StateEffect.define<SearchHighlightRange[]>();

function buildDecorations(matches: SearchHighlightRange[], selection: { from: number; to: number }): DecorationSet {
  if (!matches.length) return Decoration.none;
  const ranges = matches
    .filter((m) => m.to > m.from)
    .map((m) =>
      Decoration.mark({
        class:
          selection.from === m.from && selection.to === m.to
            ? 'cm-searchMatch cm-searchMatch-selected'
            : 'cm-searchMatch',
      }).range(m.from, m.to),
    );
  return Decoration.set(ranges, true);
}

const searchHighlightField = StateField.define<SearchHighlightState>({
  create() {
    return { matches: [], decorations: Decoration.none };
  },
  update(value, tr) {
    let matches = value.matches;
    let changed = false;
    if (tr.docChanged) {
      matches = matches
        .map((m) => ({
          from: tr.changes.mapPos(m.from, 1),
          to: tr.changes.mapPos(m.to, -1),
        }))
        .filter((m) => m.to > m.from);
      changed = true;
    }
    for (const effect of tr.effects) {
      if (effect.is(setSearchHighlights)) {
        matches = effect.value;
        changed = true;
      }
    }
    const selectionChanged = tr.selection !== undefined;
    if (!changed && !selectionChanged) return value;
    const sel = tr.state.selection.main;
    return { matches, decorations: buildDecorations(matches, { from: sel.from, to: sel.to }) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

export const searchHighlightExtension = searchHighlightField;
