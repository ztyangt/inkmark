/**
 * 自定义内容块实时预览 Widget：
 * - 将匹配到的整块 Markdown 源码替换为插件返回的 DOM / HTML
 * - 光标进入（cursorSensitive !== false）时由 activeRanges 移除替换，恢复源码编辑
 * - 向插件提供 update(nextSource) 与 refresh() 能力，并保持与内置块相同的块级 Widget 语义
 */
import { WidgetType, type EditorView } from '@codemirror/view';
import type {
  InkMarkCustomBlockDefinition,
  InkMarkCustomBlockRenderContext,
  InkMarkEditorApi,
  InkMarkLocale,
} from '../types';
import { reportError } from '../utils/errors';

export interface CustomBlockWidgetHost {
  editor?: InkMarkEditorApi;
  locale: string;
  readOnly: boolean;
  /** 请求重新渲染自定义块（实时预览 + 阅读模式） */
  onRefresh?: () => void;
}

export interface CustomBlockWidgetBlock {
  from: number;
  to: number;
  source: string;
  /** 起始行索引（0 开始） */
  line: number;
  /** 结束行索引（0 开始，包含） */
  endLine: number;
}

/** 记录 wrapper -> 插件实际渲染的根节点，Widget 销毁时回传给 def.destroy */
const customBlockRoots = new WeakMap<HTMLElement, HTMLElement>();

export class CustomBlockWidget extends WidgetType {
  constructor(
    readonly def: InkMarkCustomBlockDefinition,
    readonly block: CustomBlockWidgetBlock,
    readonly host: CustomBlockWidgetHost,
  ) {
    super();
  }

  eq(other: CustomBlockWidget): boolean {
    return (
      other.def === this.def &&
      other.block.from === this.block.from &&
      other.block.to === this.block.to &&
      other.block.source === this.block.source &&
      other.block.line === this.block.line &&
      other.block.endLine === this.block.endLine &&
      other.host.locale === this.host.locale &&
      other.host.readOnly === this.host.readOnly &&
      other.host.editor === this.host.editor
    );
  }

  private buildContext(view: EditorView): InkMarkCustomBlockRenderContext {
    const { def, block } = this;
    const lines = block.source.split('\n');
    const locale = (this.host.locale || 'zh-CN') as InkMarkLocale;
    return {
      name: def.name,
      source: block.source,
      lines,
      body: lines.slice(1).join('\n'),
      from: block.from,
      to: block.to,
      line: block.line,
      endLine: block.endLine,
      mode: 'live',
      locale,
      readOnly: this.host.readOnly || view.state.readOnly,
      editor: this.host.editor as InkMarkEditorApi,
      update: (nextSource) => {
        if (typeof nextSource !== 'string') return;
        const state = view.state;
        if (state.readOnly) return;
        if (block.from < 0 || block.to > state.doc.length || block.to < block.from) return;
        view.dispatch({
          changes: { from: block.from, to: block.to, insert: nextSource },
          userEvent: 'input.custom-block',
        });
      },
      refresh: () => {
        this.host.onRefresh?.();
      },
    };
  }

  toDOM(view: EditorView): HTMLElement {
    const { def } = this;
    const wrapper = document.createElement('div');
    wrapper.className = 'ink-custom-block';
    wrapper.dataset.customBlock = def.name;
    const ctx = this.buildContext(view);
    try {
      const renderer = def.render || def.renderReading;
      const out = renderer?.(ctx);
      if (typeof out === 'string') {
        wrapper.innerHTML = out;
        customBlockRoots.set(wrapper, wrapper);
      } else if (out instanceof HTMLElement) {
        wrapper.appendChild(out);
        customBlockRoots.set(wrapper, out);
      } else {
        customBlockRoots.set(wrapper, wrapper);
      }
    } catch (error) {
      reportError(`custom block "${def.name}" render`, error);
      wrapper.classList.add('ink-custom-block-error');
      wrapper.textContent = error instanceof Error ? error.message : String(error);
      customBlockRoots.set(wrapper, wrapper);
    }
    // 与内置块（视频/公式/代码）一致：阻止编辑区/全局快捷键处理自定义块内部事件；
    // 插件应把事件监听器绑定在 render 返回的元素（或其子元素）上。
    for (const type of ['mousedown', 'pointerdown', 'click', 'keydown', 'contextmenu']) {
      wrapper.addEventListener(type, (event) => event.stopPropagation());
    }
    return wrapper;
  }

  ignoreEvent(): boolean {
    return true;
  }

  destroy(dom: HTMLElement): void {
    const root = customBlockRoots.get(dom) ?? dom;
    customBlockRoots.delete(dom);
    try {
      this.def.destroy?.(root);
    } catch (error) {
      reportError(`custom block "${this.def.name}" destroy`, error);
    }
  }
}
