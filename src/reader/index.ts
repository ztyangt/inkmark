/**
 * InkMark 纯展示阅读器入口（按需加载）
 *
 * 独立于编辑器主入口，不引入 CodeMirror / 编辑器控制器 / 工具栏等，适合通过
 * `const { createReader } = await import('inkmark-editor/reader')` 在展示页或预览界面按需加载。
 * 传入 Markdown 内容即可纯展示；可选 `outline` 开启实时联动大纲，大纲样式通过 CSS 变量、
 * ::part()、customCss 或自定义 render / slot 完全自定义。
 */
import { defineVideoPlayer } from '../elements/ink-video-player';
import { InkMarkReaderElement, INK_MARK_READER_TAG, registerReaderElement } from './element';
import type { InkMarkReaderOptions } from './types';

export {
  InkMarkReaderElement,
  INK_MARK_READER_TAG,
  registerReaderElement,
  registerReaderElement as defineReaderElement,
} from './element';
export type {
  InkMarkReaderOptions,
  InkMarkReaderOutlineOptions,
  InkMarkReaderOutlineRenderContext,
  InkMarkReaderScrollOptions,
} from './types';
export type {
  InkMarkCustomBlockDefinition,
  InkMarkCustomBlockMatchContext,
  InkMarkCustomBlockRenderContext,
} from '../types';

/**
 * 创建并挂载一个纯展示阅读器。
 * @param container 容器元素或 CSS 选择器
 * @param options 初始配置；未传 content 时可随后调用 setContent / configure
 */
export function createReader(
  container: HTMLElement | string,
  options: InkMarkReaderOptions = {},
): InkMarkReaderElement {
  registerReaderElement();
  const target = typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container;
  if (!target) throw new Error('[ink-mark] createReader: container not found');
  const el = document.createElement(INK_MARK_READER_TAG) as InkMarkReaderElement;
  el.configure(options);
  target.appendChild(el);
  return el;
}

// 导入本入口即注册自定义元素，便于直接使用 <ink-mark-reader> 标签。
defineVideoPlayer();
registerReaderElement();
