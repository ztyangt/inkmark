/**
 * 编辑模式（实时预览 / 源码）下的顶层段落行标记：
 * - 通过 Lezer Markdown 语法树识别顶层 Paragraph（不包含引用、列表内的嵌套段落）
 * - 给段落首行/末行添加行级装饰类 `ink-paragraph-first` / `ink-paragraph-last`
 * - 样式层用 padding 提供段落上下留白（不使用 margin，避免 CodeMirror 高度图偏移）
 */
import { syntaxTree } from '@codemirror/language';
import { type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';

function buildParagraphDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  if (!doc.length) return Decoration.none;
  const tree = syntaxTree(state);
  const from = Math.max(0, view.viewport.from - 1);
  const to = Math.min(doc.length, view.viewport.to + 1);
  if (to <= from) return Decoration.none;

  const classes = new Map<number, Set<string>>();
  const addClass = (pos: number, cls: string) => {
    let set = classes.get(pos);
    if (!set) {
      set = new Set();
      classes.set(pos, set);
    }
    set.add(cls);
  };

  tree.iterate({
    from,
    to,
    enter(node) {
      if (node.name !== 'Paragraph') return true;
      const parentName = node.node.parent?.name;
      if (parentName && parentName !== 'Document') return false;
      if (node.to <= node.from) return false;
      const first = doc.lineAt(node.from);
      const last = doc.lineAt(Math.max(node.from, node.to - 1));
      if (!first.text.trim() || !last.text.trim()) return false;
      const firstLine = first.number;
      const lastLine = last.number;
      for (let n = firstLine; n <= lastLine; n++) {
        addClass(doc.line(n).from, 'ink-paragraph-line');
      }
      addClass(first.from, 'ink-paragraph-first');
      addClass(last.from, 'ink-paragraph-last');
      return false;
    },
  });

  if (!classes.size) return Decoration.none;
  const decorations: Range<Decoration>[] = [...classes.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pos, set]) => Decoration.line({ class: Array.from(set).join(' ') }).range(pos));
  return Decoration.set(decorations, true);
}

/** 段落行装饰扩展：在编辑模式下始终启用（阅读模式不使用 CodeMirror 视图） */
export function paragraphLinesExtension(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildParagraphDecorations(view);
      }

      update(update: ViewUpdate) {
        // 段落边界仅依赖文档内容与视口，无需在纯选区/焦点等事务中重建
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildParagraphDecorations(update.view);
        }
      }
    },
    {
      decorations: (value) => value.decorations,
    },
  );
}
