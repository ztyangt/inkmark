/**
 * 专注模式
 * - 快捷键 F8 切换；只亮当前语法块（顶层节点覆盖的所有行），其余行以 0.32 透明度淡化
 * - 当前块判定与默认的 LD 扩展一致：从光标位置沿语法树向上找到 Document 的直接子节点
 * - 隐藏左侧大纲面板，保留顶部工具栏（专注按钮高亮）、大纲刻度、底部状态栏与 AI 悬浮球
 * - Esc 不退出专注模式；状态栏显示「专注」徽标，点击可关闭
 */
import { syntaxTree } from '@codemirror/language';
import { EditorView, ViewPlugin, Decoration, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

export class FocusBlockPlugin {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = this.build(view);
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.selectionSet || update.viewportChanged) {
      this.decorations = this.build(update.view);
    }
  }

  private build(view: EditorView): DecorationSet {
    const { state } = view;
    const head = state.selection.main.head;
    let node = syntaxTree(state).resolveInner(head, -1);
    while (node && node.parent && node.parent.name !== 'Document') node = node.parent;
    let from = state.doc.lineAt(head).from;
    let to = state.doc.lineAt(head).to;
    if (node && node.name !== 'Document') {
      from = Math.min(from, node.from);
      to = Math.max(to, node.to);
    }
    const firstLine = state.doc.lineAt(from).number;
    const lastLine = state.doc.lineAt(to).number;
    const ranges = [];
    for (let n = firstLine; n <= lastLine; n++) {
      ranges.push(Decoration.line({ class: 'ink-focus-line' }).range(state.doc.line(n).from));
    }
    return Decoration.set(ranges);
  }
}

const focusBlockField = ViewPlugin.fromClass(FocusBlockPlugin, {
  decorations: (plugin) => plugin.decorations,
});

export function focusModeExtension(): Extension {
  return [
    focusBlockField,
    EditorView.editorAttributes.of({ class: 'ink-focus-mode' }),
  ];
}
