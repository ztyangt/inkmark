/**
 * 实时预览 Widget 集合
 * CodeMirror 6 的 Decoration.replace + WidgetType 用于把 Markdown 源码在非编辑态渲染为富交互组件。
 * 所有 Widget 都遵循：
 * - eq() 比较轻量字段，避免无意义重建 DOM
 * - ignoreEvent() 为 true，由 Widget 自己处理内部点击/输入事件
 *
 * 具体实现按领域拆分在 inline-widgets / block-widgets / code-widgets / table-widget / math-widget / diagram-widget，
 * 本文件统一导出，外部使用方继续从 './widgets' 引入即可。
 */
import { WidgetType } from '@codemirror/view';

export type { WidgetCallbacks } from './widget-types';
export { CALLOUT_TYPES } from '../utils/callout';

export { MathWidget, type MathWidgetOptions } from './math-widget';
export { MermaidWidget } from './diagram-widget';

export * from './inline-widgets';
export * from './block-widgets';
export * from './code-widgets';
export * from './table-widget';

/** 内置表情指令 `@emoji[smile]` 实时渲染为 Unicode 字形 */
export class EmojiGlyphWidget extends WidgetType {
  constructor(
    readonly glyph: string,
    readonly name = '',
    readonly code = '',
  ) {
    super();
  }
  eq(other: EmojiGlyphWidget) {
    return other.glyph === this.glyph && other.name === this.name && other.code === this.code;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'ink-emoji-glyph';
    el.textContent = this.glyph;
    if (this.name) {
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', this.name);
    }
    if (this.code) el.title = `@emoji[${this.code}]`;
    return el;
  }
  ignoreEvent() {
    return false;
  }
}

