import type {
  InkMarkCustomBlockDefinition,
  InkMarkFileInfo,
  InkMarkHeading,
  InkMarkLocale,
} from '../types';
import type { RenderMarkdownOptions } from '../renderer/markdown';
import type { InkMarkReaderElement } from './element';

/** 自定义大纲渲染上下文 */
export interface InkMarkReaderOutlineRenderContext {
  /** 全文标题（含 pos 源偏移） */
  headings: readonly InkMarkHeading[];
  /** 当前滚动激活的标题 */
  activeHeading: InkMarkHeading | null;
  /** 当前激活标题在 headings 中的索引（-1 表示无） */
  activeIndex: number;
  /** 当前展示的 Markdown 原文 */
  content: string;
  /** 阅读器元素实例 */
  reader: InkMarkReaderElement;
  /** 选择并滚动到指定标题：索引 / 标题 id / InkMarkHeading */
  select: (target: number | string | InkMarkHeading) => boolean;
}

/** 大纲配置：内置大纲样式通过 CSS 变量与 ::part() 定制；传 render 可完全自定义渲染 */
export interface InkMarkReaderOutlineOptions {
  /** 是否显示大纲（对象形式默认 true） */
  enabled?: boolean;
  /** 大纲位于内容左侧或右侧（默认 left） */
  mode?: 'left' | 'right';
  /** 大纲标题（默认按 locale 取「大纲 / Contents」） */
  title?: string;
  /** 是否显示标题数量（默认 true） */
  showCount?: boolean;
  /** 只显示指定层级范围的标题（默认 1–6） */
  minLevel?: number;
  maxLevel?: number;
  /** 是否在滚动时吸顶（默认 true；false 时静态随页面排布） */
  sticky?: boolean;
  /** 点击标题/跳转时的滚动行为（默认 smooth，受 prefers-reduced-motion 影响） */
  scrollBehavior?: ScrollBehavior;
  /** 追加到内置大纲根容器的额外 class（供 customCss/addStyle 针对自定义样式） */
  className?: string;
  /** 追加到每个内置大纲项的额外 class */
  itemClassName?: string;
  /** 追加到当前激活大纲项的额外 class */
  activeItemClassName?: string;
  /**
   * 完全自定义大纲渲染：返回 DOM 元素 / DocumentFragment / HTML 字符串 / null。
   * 返回内容挂载在阅读器 light DOM 的 `slot="outline"` 容器中，可使用页面 CSS 自由定义样式。
   * 每次标题激活态变化时会重新调用以更新高亮。
   */
  render?: (context: InkMarkReaderOutlineRenderContext) => HTMLElement | DocumentFragment | string | null;
  /** 点击大纲项（或调用 ctx.select）后的回调 */
  onSelect?: (heading: InkMarkHeading, index: number, reader: InkMarkReaderElement) => void;
}

/** 纯展示阅读器配置 */
export interface InkMarkReaderOptions {
  /** Markdown 内容（优先用 setContent() / content 属性设置） */
  content?: string;
  /** 主题 class；默认 'ink-theme-default'，自定义主题在全局 CSS 中定义同名 --ink-* 变量即可 */
  theme?: string;
  /** 界面语言，默认 'zh-CN' */
  locale?: InkMarkLocale;
  /** 实时联动大纲：false(默认不显示) | true | 'left' | 'right' | 大纲配置对象 */
  outline?: boolean | 'left' | 'right' | InkMarkReaderOutlineOptions;
  /** 是否高亮代码块（默认 true） */
  highlightCode?: boolean;
  /** 内容两端对齐（默认 false） */
  justify?: boolean;
  /** Mermaid 图表主题（默认 'default'） */
  mermaidTheme?: string;
  /** 注入阅读器 Shadow DOM 的自定义 CSS（支持覆盖全部样式与大纲样式） */
  customCss?: string;
  /**
   * 自定义内容块定义列表（与编辑器 `ctx.registerCustomBlock` 使用同一套 `InkMarkCustomBlockDefinition`）。
   * 纯展示阅读器只读渲染：上下文 `editor` 为 undefined、`readOnly` 为 true、`update()` 忽略，
   * `refresh()` 会重新渲染当前内容；`renderReading` 优先，未提供时回退到 `render`。
   */
  customBlocks?: readonly InkMarkCustomBlockDefinition[];
  /** 嵌入解析回调 */
  resolveEmbed?: (
    target: string,
    reader: InkMarkReaderElement,
  ) => ReturnType<NonNullable<RenderMarkdownOptions['resolveEmbed']>>;
  /** 链接解析回调 */
  resolveLink?: (
    target: string,
    reader: InkMarkReaderElement,
  ) => ReturnType<NonNullable<RenderMarkdownOptions['resolveLink']>>;
  /** 文件块解析回调 */
  resolveFile?: (
    target: string,
    reader: InkMarkReaderElement,
  ) => ReturnType<NonNullable<RenderMarkdownOptions['resolveFile']>>;
  /** 跳转到标题时的顶部留白（px，默认 24） */
  scrollOffset?: number;
  /** 滚动激活判定参考线距离滚动容器顶部/视口顶部的偏移（px，默认 80） */
  activeOffset?: number;
  /** 大纲激活标题变化回调 */
  onOutlineChange?: (heading: InkMarkHeading | null, index: number, reader: InkMarkReaderElement) => void;
  /** 点击大纲/调用选择标题时回调 */
  onHeadingClick?: (heading: InkMarkHeading, index: number, event: Event | null, reader: InkMarkReaderElement) => void;
  /** 点击双链/嵌入等链接回调 */
  onLinkClick?: (target: string, event: MouseEvent, reader: InkMarkReaderElement) => void;
  /** 文件卡片下载回调；返回 false 可阻止默认下载 */
  onFileDownload?: (file: InkMarkFileInfo, event: Event, reader: InkMarkReaderElement) => boolean | void;
  /** 文件卡片点击回调；返回 false 可阻止默认打开 */
  onFileClick?: (file: InkMarkFileInfo, event: Event, reader: InkMarkReaderElement) => boolean | void;
  /** 渲染完成回调 */
  onRender?: (detail: { headings: InkMarkHeading[]; content: string }, reader: InkMarkReaderElement) => void;
}

export interface InkMarkReaderScrollOptions {
  behavior?: ScrollBehavior;
  offset?: number;
}
