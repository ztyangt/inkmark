/**
 * 标题章节折叠
 * 折叠后在标题行末显示省略号按钮，点击或光标进入折叠区自动展开。
 */
import { StateEffect, StateField, type EditorState } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

export const foldHeadingEffect = StateEffect.define<number>();

interface FoldRange {
  line: number;
  /** 标题行行首位置（用于文档变化后稳健重算章节范围） */
  headingFrom: number;
  /** 被折叠正文的起始行首（块级替换要求整行边界） */
  from: number;
  /** 被折叠正文的结束行尾（不跨行吞掉换行，避免与下一标题合并到同一行） */
  to: number;
}

const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+/;

export function headingLevel(state: EditorState, lineNo: number): number {
  const line = state.doc.line(lineNo);
  const m = line.text.match(HEADING_RE);
  return m ? m[1].length : 0;
}

/** 计算某个标题所覆盖的章节正文范围（不含标题行，到下一个同级或更高级标题为止） */
export function headingSectionRange(state: EditorState, lineNo: number): FoldRange | null {
  const level = headingLevel(state, lineNo);
  if (!level) return null;
  const line = state.doc.line(lineNo);
  let endLineNo = state.doc.lines;
  for (let n = lineNo + 1; n <= state.doc.lines; n++) {
    const nextLevel = headingLevel(state, n);
    if (nextLevel && nextLevel <= level) {
      endLineNo = n - 1;
      break;
    }
  }
  const firstBodyLineNo = lineNo + 1;
  if (firstBodyLineNo > endLineNo || firstBodyLineNo > state.doc.lines) return null;
  const from = state.doc.line(firstBodyLineNo).from;
  const to = state.doc.line(Math.min(endLineNo, state.doc.lines)).to;
  if (to <= from) return null;
  return { line: lineNo, headingFrom: line.from, from, to };
}

class FoldedSectionWidget extends WidgetType {
  constructor(readonly line: number) {
    super();
  }
  eq(other: FoldedSectionWidget) {
    return other.line === this.line;
  }
  toDOM(view: EditorView) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-heading-fold-ellipsis';
    btn.textContent = '…';
    btn.title = '展开章节';
    btn.setAttribute('aria-label', '展开章节');
    btn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ effects: foldHeadingEffect.of(this.line) });
      view.focus();
    });
    return btn;
  }
  ignoreEvent() {
    return true;
  }
}

/** 标题折叠按钮 */
export class HeadingFoldButtonWidget extends WidgetType {
  constructor(
    readonly line: number,
    readonly folded: boolean,
  ) {
    super();
  }
  eq(other: HeadingFoldButtonWidget) {
    return other.line === this.line && other.folded === this.folded;
  }
  toDOM(view: EditorView) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-heading-fold-btn';
    btn.textContent = this.folded ? '▸' : '▾';
    btn.title = this.folded ? '展开章节' : '折叠章节';
    btn.setAttribute('aria-label', btn.title);
    btn.tabIndex = -1;
    btn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ effects: foldHeadingEffect.of(this.line) });
    });
    return btn;
  }
  ignoreEvent() {
    return true;
  }
}

const headingFoldField = StateField.define<FoldRange[]>({
  create: () => [],
  update(folds, tr) {
    let next: FoldRange[] = [];
    for (const f of folds) {
      const hp = Math.min(tr.changes.mapPos(f.headingFrom, 1), tr.state.doc.length);
      const lineNo = tr.state.doc.lineAt(hp).number;
      const range = headingSectionRange(tr.state, lineNo);
      if (range) next.push(range);
    }
    for (const effect of tr.effects) {
      if (effect.is(foldHeadingEffect)) {
        const lineNo = effect.value;
        const idx = next.findIndex((f) => f.line === lineNo);
        if (idx >= 0) next.splice(idx, 1);
        else {
          const range = headingSectionRange(tr.state, lineNo);
          if (range && range.to > range.from) next.push(range);
        }
      }
    }
    // 规范化：剔除彼此重叠的折叠区间，避免块级 replace 装饰相交
    next.sort((a, b) => a.from - b.from || b.to - a.to);
    const nonOverlapping: FoldRange[] = [];
    for (const f of next) {
      const prev = nonOverlapping[nonOverlapping.length - 1];
      if (prev && f.from < prev.to) continue;
      nonOverlapping.push(f);
    }
    return nonOverlapping;
  },
  provide: (field) =>
    EditorView.decorations.compute([field], (state) => {
      const folds = state.field(field);
      const ranges = folds.map((f) =>
        Decoration.replace({ widget: new FoldedSectionWidget(f.line), block: true }).range(f.from, f.to),
      );
      return Decoration.set(ranges, true);
    }),
});

/** 光标进入已折叠章节时自动展开 */
const unfoldOnSelection = EditorView.updateListener.of((update) => {
  if (!update.selectionSet) return;
  const folds = update.state.field(headingFoldField, false);
  if (!folds?.length) return;
  const effects = update.state.selection.ranges
    .flatMap((range) => folds.filter((f) => range.from >= f.from && range.from <= f.to).map((f) => f.line));
  if (effects.length) {
    update.view.dispatch({ effects: effects.map((line) => foldHeadingEffect.of(line)) });
  }
});

export const headingFoldExtension = [headingFoldField, unfoldOnSelection];

export function isHeadingFolded(state: EditorState, lineNo: number): boolean {
  return state.field(headingFoldField, false)?.some((f) => f.line === lineNo) ?? false;
}

export function toggleHeadingFold(view: EditorView, lineNo: number): void {
  view.dispatch({ effects: foldHeadingEffect.of(lineNo) });
}
