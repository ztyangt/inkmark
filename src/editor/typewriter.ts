/**
 * 打字机模式
 * - 快捷键 F9 切换
 * - 触发时机：键盘移动选区（userEvent `select`）、输入/删除/粘贴（`docChanged` / `input` / `delete`）；
 *   鼠标点击选区（`select.pointer`）不触发滚动；按 Enter 插入换行的瞬间不滚动（避免换行跳动），下一个输入再对齐
 * - 对齐位置：光标垂直中心位于编辑区 `clientHeight` 的比例位置，比例限制在 0.4–0.7
 */
import { EditorState, StateEffect, type Extension, type Transaction } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

const typewriterAlignEffect = StateEffect.define<number>();

function insertsNewline(tr: Transaction): boolean {
  let found = false;
  tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
    if (!found && inserted.toString().includes('\n')) found = true;
  });
  return found;
}

const typewriterTransactionExtender = EditorState.transactionExtender.of((tr) => {
  if (!tr.selection || tr.isUserEvent('select.pointer') || (tr.docChanged && insertsNewline(tr))) return null;
  if (tr.docChanged || tr.isUserEvent('select') || tr.isUserEvent('input') || tr.isUserEvent('delete')) {
    return { effects: typewriterAlignEffect.of(tr.selection.main.head) };
  }
  return null;
});

export function typewriterExtension(ratio: number): Extension {
  const percent = Math.min(70, Math.max(40, Number.isFinite(ratio) ? ratio * 100 : 50));

  class TypewriterAlignPlugin {
    pending = -1;
    frame = 0;
    tries = 0;

    constructor(private view: EditorView) {}

    update(update: ViewUpdate): void {
      for (const tr of update.transactions) {
        for (const effect of tr.effects) {
          if (effect.is(typewriterAlignEffect)) {
            this.pending = effect.value;
            this.tries = 0;
          }
        }
      }
      if (this.pending < 0 || this.frame) return;
      const tick = () => {
        this.frame = 0;
        const pos = this.pending;
        if (pos < 0) return;
        if (this.align(this.view, pos) || this.tries >= 12) {
          this.pending = -1;
          this.tries = 0;
          return;
        }
        this.tries++;
        this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    }

    /** 返回 true 表示已对齐或无法继续滚动（可结束重试） */
    private align(view: EditorView, pos: number): boolean {
      try {
        const coords = view.coordsAtPos(pos);
        if (!coords) return false;
        const scroller = view.scrollDOM;
        const rect = scroller.getBoundingClientRect();
        const caretCenterY = (coords.top + coords.bottom) / 2;
        const targetY = rect.top + scroller.clientHeight * (percent / 100);
        const delta = caretCenterY - targetY;
        if (Math.abs(delta) < 1.25) return true;
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        if (maxScroll <= 0) return true;
        const prev = scroller.scrollTop;
        scroller.scrollTop = Math.min(maxScroll, Math.max(0, prev + delta));
        // 若滚动位置确实发生了变化，下一帧再校验一次以收敛布局测量误差
        return Math.abs(scroller.scrollTop - prev) <= 0.5;
      } catch {
        return true;
      }
    }

    destroy(): void {
      if (this.frame) cancelAnimationFrame(this.frame);
    }
  }

  return [typewriterTransactionExtender, ViewPlugin.fromClass(TypewriterAlignPlugin)];
}
