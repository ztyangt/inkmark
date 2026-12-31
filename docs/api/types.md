---
description: 'InkMark 导出的 TypeScript 类型定义：配置项、事件映射、插件上下文、阅读器类型等。'
---

# 类型定义

所有类型从包入口导出（完整声明见 `dist/types.d.ts` 及各模块 `.d.ts`）。以下列出最常用的类型。

## `InkMarkMode` / `InkMarkLocale`

```ts
type InkMarkMode = 'live' | 'source' | 'reading';
type InkMarkLocale = 'zh-CN' | 'en-US';
type InkMarkLineWidth = 'narrow' | 'standard' | 'wide' | 'full';
type InkMarkOutlineMode = 'left' | 'right' | 'floating';
type InkMarkRailSide = 'left' | 'right';
type InkMarkFooterItemKey = 'stats' | 'focus' | 'position' | 'mode';

interface InkMarkFooterRenderContext {
  editor: InkMarkEditorApi;
  locale: InkMarkLocale;
}

interface InkMarkFooterItem {
  id: string;
  align?: 'left' | 'right';
  order?: number;
  render: (context: InkMarkFooterRenderContext) => string | HTMLElement | null | undefined;
}
```

## `InkMarkOptions` / `InkMarkPartialOptions`

完整配置对象与部分配置对象，字段说明见 [配置选项](/guide/configuration)（每个字段都有默认值；函数型回调可通过 `configure()` 更新或传入 `undefined` 清除）。

```ts
type InkMarkPartialOptions = Partial<Omit<InkMarkOptions, 'aiConfig'>> & {
  aiConfig?: Partial<InkMarkAiConfig>;
};
```

## `InkMarkUploadContext` / `InkMarkUploadHandler`

图片 / 文件 / 视频上传回调的通用签名（分别对应 `uploadImage` / `uploadFile` / `uploadVideo` 配置项）：

```ts
interface InkMarkUploadContext {
  /** 上传进度回调（0–100），调用后驱动界面进度条百分比 */
  onProgress?: (percent: number) => void;
}

type InkMarkUploadHandler = (
  file: File,
  editor: InkMarkEditorApi,
  context: InkMarkUploadContext,
) => Promise<string> | string;
```

- 返回链接会按类型校验：图片允许 `http(s)` / `data:image` / `blob` / 相对路径；文件允许 `http(s)` / `data` / `blob` / 相对路径；视频允许 `http(s)` / `data:video` / `blob` / 相对路径。
- 配置了上传回调时，对应插入对话框与编辑弹窗显示本地上传按钮和进度条；未配置时隐藏按钮与进度条，仅支持填入远程 URL。

## `InkMarkAiConfig` / `InkMarkAiMessage` / `InkMarkAiPrompt`

```ts
interface InkMarkAiConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  temperature: number;
  systemPrompt: string;
  headers?: Record<string, string>;
  /** Provider 名称，默认 'openai' */
  provider?: string;
  /** 单次请求超时 ms，默认 60000 */
  timeoutMs?: number;
  /** 未输出内容前自动重试次数，默认 1 */
  maxRetries?: number;
  /** 外接 HTTP MCP 服务列表 */
  mcpServers?: InkMarkAiMcpServer[];
  /** 多模型快速切换列表（同一 Provider 下可切换的模型名；面板标题栏显示切换菜单） */
  models?: string[];
}

interface InkMarkAiMcpServer {
  name?: string;
  url: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

type InkMarkAiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } };

interface InkMarkAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  /** 纯文本，或携带图片附件时的 OpenAI 兼容多模态 content 数组 */
  content: string | InkMarkAiContentPart[];
  tool_calls?: InkMarkAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

interface InkMarkAiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface InkMarkAiToolDefinition {
  type: 'function';
  function: { name: string; description?: string; parameters?: Record<string, unknown> };
}

interface InkMarkAiProviderRequest {
  config: InkMarkAiConfig;
  messages: InkMarkAiMessage[];
  tools?: InkMarkAiToolDefinition[];
  signal?: AbortSignal;
  onDelta?: (delta: string, full: string) => void;
  /** 思考过程流式增量回调（reasoning_content / reasoning） */
  onReasoning?: (delta: string, full: string) => void;
}

interface InkMarkAiProviderResult {
  content: string;
  /** 思考过程（reasoning_content / reasoning） */
  reasoning?: string;
  toolCalls?: InkMarkAiToolCall[];
  finishReason?: string;
}

interface InkMarkAiProvider {
  chat(request: InkMarkAiProviderRequest): Promise<InkMarkAiProviderResult>;
}

interface InkMarkAiPrompt {
  label: string;
  prompt: string;
  apply?: 'replace' | 'insert' | 'append';
  /** 是否在快捷指令栏隐藏（管理面板可切换） */
  hidden?: boolean;
}

/** @ 引用上下文条目（文档块 / 选区 / 标题 / 摘要 / 全文） */
interface InkMarkAiMention {
  id: string;
  label: string;
  kind: 'document' | 'selection' | 'title' | 'abstract' | 'heading' | 'block';
  content: string;
  detail?: string;
}

/** 对话附件（文本内容或图片 data URL） */
interface InkMarkAiAttachment {
  id: string;
  name: string;
  kind: 'text' | 'image';
  content: string;
  mime?: string;
  size?: number;
}
```

## `InkMarkEmojiGroup` / `InkMarkEmojiItem`

通过 `configure({ emojiGroups })` 注入外部表情包分组；注入的表情条目全部按图片处理，选中后插入图片表情指令 `@emoji[名称](图片地址)`（内置表情为 `@emoji[shortcode]`；旧 `:shortcode:` 语法不再解析）。

```ts
interface InkMarkEmojiItem {
  name: string;      // 显示名称 / 搜索 / alt 文本（缺省回退 code → 文件名 → "表情"）
  url: string;       // 图片地址（拒绝 javascript:/vbscript:/非图片 data:）
  code?: string;     // 可选短码 / 别名（搜索与悬浮提示用）
  keywords?: string; // 可选额外搜索关键词
}

interface InkMarkEmojiGroup {
  id: string;        // 分组唯一 id；缺省自动生成，重复 id 仅保留首个
  name: string;      // 分组名称（分组标签）
  icon?: string;     // 可选：文本 / emoji，或图片链接；省略时使用首项图片缩略图
  items: InkMarkEmojiItem[];
}
```

## `InkMarkCommand` / `InkMarkSlashCommand`

```ts
interface InkMarkCommand {
  id: string;
  label: string;
  labelEn?: string;
  keywords?: string;
  icon?: string;
  hotkey?: string;
  palette?: boolean;
  /** 是否修改文档；只读模式下 mutating !== false 的命令会被阻止（插件命令不传时默认拦截） */
  mutating?: boolean;
  run: (editor: InkMarkEditorApi, payload?: unknown) => void | Promise<void>;
}

interface InkMarkSlashCommand {
  id: string;
  label: string;
  labelEn?: string;
  description?: string;
  icon?: string;
  keywords?: string;
  template?: string; // ${cursor} 占位
  run?: (editor: InkMarkEditorApi) => void;
}
```

## `InkMarkPlugin` / `InkMarkPluginContext`

```ts
interface InkMarkPlugin {
  name: string;
  install(context: InkMarkPluginContext): void | (() => void);
}

type InkMarkStyleTarget =
  | 'all' | 'root' | 'toolbar' | 'outline' | 'outline-rail' | 'statusbar'
  | 'search' | 'command-palette' | 'ai' | 'slash' | 'pickers' | 'context-menu';

interface InkMarkPluginContext {
  editor: InkMarkEditorApi;
  registerCommand(command: InkMarkCommand): () => void;
  registerSlashCommand(command: InkMarkSlashCommand): () => void;
  addToolbarItem(item: InkMarkToolbarItem, after?: string): () => void;
  addStyle(css: string, target?: InkMarkStyleTarget | InkMarkStyleTarget[]): () => void;
  addMarkdownPlugin(plugin: (md: MarkdownIt) => void): () => void; // MarkdownIt 来自 'markdown-it'
  registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void;
  registerFooterItem(item: InkMarkFooterItem): () => void;
  on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void;
  host: HTMLElement;
}

interface InkMarkPlugin {
  name: string;
  install(context: InkMarkPluginContext): void | (() => void);
}
```

## `InkMarkCustomBlockDefinition` / 渲染上下文

用于插件 `ctx.registerCustomBlock()` 或 `editor.registerCustomBlock()` 注册自定义内容块（详见 [插件与扩展开发 · 自定义内容块](/guide/plugins#自定义内容块-registercustomblock)）。

```ts
interface InkMarkCustomBlockMatchContext {
  lineIndex: number;   // 0 开始
  lineNumber: number;  // 1 开始
  lines: readonly string[];
  isFirstLine: boolean;
}

interface InkMarkCustomBlockRenderContext {
  name: string;
  source: string;
  lines: readonly string[];
  body: string;        // 首行之外的全部行（含插件自己的闭合标记行）
  from: number;
  to: number;
  line: number;        // 0 开始
  endLine: number;     // 0 开始、闭区间
  mode: 'live' | 'reading';
  locale: InkMarkLocale;
  readOnly: boolean;
  editor?: InkMarkEditorApi; // 编辑器插件场景提供；纯展示阅读器为 undefined
  update(nextSource: string): void; // 只读模式 / 纯展示阅读器忽略
  refresh(): void;
}

interface InkMarkCustomBlockDefinition {
  name: string; // /^[a-z][a-z0-9_-]*$/
  label?: string;
  match(line: string, context: InkMarkCustomBlockMatchContext): boolean;
  endLine?: (startLine: number, lines: readonly string[]) => number; // 返回结束行（闭区间），-1 放弃匹配
  cursorSensitive?: boolean; // 默认 true
  render?: (context: InkMarkCustomBlockRenderContext) => HTMLElement | string | null | undefined;
  renderReading?: (context: InkMarkCustomBlockRenderContext) => string | HTMLElement | null | undefined;
  allowedTags?: string[]; // DOMPurify ADD_TAGS
  allowedAttributes?: string[]; // DOMPurify ADD_ATTR
  destroy?: (element: HTMLElement) => void;
}
```

## `InkMarkEditorApi`

`<ink-mark>` 的 `getEditorApi()`、插件上下文 `ctx.editor` 以及命令 `run(editor, payload)` 中的编辑器接口，包含内容读写、模式/主题/行宽、命令与插件注册、大纲/工具栏/页脚、媒体选择与上传、AI 与事件订阅等方法（完整方法表见 [InkMarkEditor](/api/editor) 与 [InkMarkElement](/api/element)）。

## `InkMarkEventMap`

```ts
interface InkMarkEventMap {
  change: { value: string };
  'title-change': { title: string };
  'abstract-change': { abstract: string };
  'abstract-collapse-change': { collapsed: boolean };
  'mode-change': { mode: InkMarkMode };
  'theme-change': { theme: string; previous: string };
  'focus-change': { focusMode: boolean };
  'typewriter-change': { typewriter: boolean };
  'active-line-change': { highlightActiveLine: boolean };
  'outline-change': { outline: boolean };
  'outline-mode-change': { mode: InkMarkOutlineMode };
  'outline-collapse-change': { collapsed: boolean };
  'outline-rail-side-change': { side: InkMarkRailSide; visible: boolean };
  'footer-change': { footer: boolean; items: InkMarkFooterItemKey[] };
  'line-width-change': { width: InkMarkLineWidth };
  'ai-toggle': { open: boolean };
  'selection-change': { from: number; to: number; text: string };
  save: { value: string };
  'link-click': { target: string };
  'file-click': InkMarkFileInfo;
  'file-download': InkMarkFileInfo;
  command: { id: string; payload?: unknown };
  'ai-message': { role: 'user' | 'assistant'; content: string };
  'ai-stream': { content: string; delta: string };
  'ai-error': { message: string };
  'ai-tool-call': { id: string; name: string; arguments: string };
  'ai-tool-result': { id: string; name: string; result: string; error: boolean };
  'ai-mcp-error': { server: string; message: string };
  'ai-applied': { mode: 'replace' | 'insert' | 'append' };
  'table-commit': { source: string };
}
```

## 阅读器类型（`inkmark-editor/reader`）

从阅读器入口单独导出，详见 [纯展示阅读器 API](/api/reader) 与 [纯展示阅读器指南](/guide/reader)。

```ts
interface InkMarkReaderOutlineOptions {
  enabled?: boolean;
  mode?: 'left' | 'right';
  title?: string;
  showCount?: boolean;
  minLevel?: number;
  maxLevel?: number;
  sticky?: boolean;
  scrollBehavior?: ScrollBehavior;
  className?: string;
  itemClassName?: string;
  activeItemClassName?: string;
  render?: (ctx: InkMarkReaderOutlineRenderContext) => HTMLElement | DocumentFragment | string | null;
  onSelect?: (heading: InkMarkHeading, index: number, reader: InkMarkReaderElement) => void;
}

interface InkMarkReaderOutlineRenderContext {
  headings: readonly InkMarkHeading[];
  activeHeading: InkMarkHeading | null;
  activeIndex: number;
  content: string;
  reader: InkMarkReaderElement;
  select: (target: number | string | InkMarkHeading) => boolean;
}

interface InkMarkReaderScrollOptions {
  behavior?: ScrollBehavior;
  offset?: number;
}

interface InkMarkReaderOptions {
  content?: string;
  theme?: string;
  locale?: InkMarkLocale;
  outline?: boolean | 'left' | 'right' | InkMarkReaderOutlineOptions;
  highlightCode?: boolean;
  justify?: boolean;
  mermaidTheme?: string;
  customCss?: string;
  resolveEmbed?: (target: string, reader: InkMarkReaderElement) => InkMarkEmbedResult | null | undefined;
  resolveLink?: (target: string, reader: InkMarkReaderElement) => string | null | undefined;
  resolveFile?: (target: string, reader: InkMarkReaderElement) => InkMarkFileResult | string | null | undefined;
  scrollOffset?: number;
  activeOffset?: number;
  onRender?: (result: { headings: InkMarkHeading[]; content: string }, reader: InkMarkReaderElement) => void;
  onOutlineChange?: (heading: InkMarkHeading | null, index: number, reader: InkMarkReaderElement) => void;
  onHeadingClick?: (heading: InkMarkHeading, index: number, event: Event | null, reader: InkMarkReaderElement) => void;
  onLinkClick?: (target: string, event: MouseEvent, reader: InkMarkReaderElement) => void;
  onFileDownload?: (file: InkMarkFileInfo, event: Event, reader: InkMarkReaderElement) => boolean | void;
  onFileClick?: (file: InkMarkFileInfo, event: Event, reader: InkMarkReaderElement) => boolean | void;
}
```

## 子组件与渲染器类型

除上述核心类型外，包入口还导出以下类型，分别用于自定义子组件与复用渲染器：

| 类型 | 来源模块 | 说明 |
|---|---|---|
| `ToolbarRenderItem` | `elements/ink-toolbar` | 工具栏渲染项 |
| `RailSide` / `RailForm` / `RailTickLength` / `RailHoverBehavior` | `elements/ink-outline-rail` | 章节刻度配置类型 |
| `SearchPanelState` | `elements/ink-search-panel` | 查找替换面板状态 |
| `PaletteItem` | `elements/ink-command-palette` | 命令面板条目 |
| `SlashMenuItem` | `elements/ink-slash-menu` | 斜杠菜单条目 |
| `RenderMarkdownOptions` / `RenderMarkdownResult` / `MarkdownRenderer` | `renderer/markdown` | 渲染器配置与返回值（见 [渲染器与工具函数](/api/renderer)） |
| `MathPaletteItem` / `MathSymbolGroup` / `MathPopoverLabels` | `editor/math-popover` | 公式编辑弹窗符号面板类型 |
| `DiagramLang` / `DiagramRenderResult` | `renderer/mermaid` | 图表语言与结构化渲染结果 |
| `CalloutTypeDef` | `utils/callout` | 标注类型定义 |
| `InkMarkStyleTarget` | `types` | `addStyle` 的样式作用域（界面块） |
| `InkMarkFooterItem` / `InkMarkFooterItemKey` / `InkMarkFooterRenderContext` | `types` | 页脚自定义项与内置项 |
| `InkMarkEmojiGroup` / `InkMarkEmojiItem` | `types` | 通过 `emojiGroups` 注入的外部图片表情包分组与条目 |
| `InkMarkCustomBlockDefinition` / `InkMarkCustomBlockMatchContext` / `InkMarkCustomBlockRenderContext` | `types` | 自定义内容块定义、行匹配上下文与渲染上下文（`inkmark-editor/reader` 也透传导出；reader 通过 `customBlocks` 选项渲染） |
| `InkMarkUploadContext` / `InkMarkUploadHandler` | `types` | 图片 / 文件 / 视频上传回调上下文（含 `onProgress`）与回调签名 |
| `InkMarkSearchOptions` | `types` | 搜索 / 替换相关配置（见 `InkMarkEditorApi`） |

## 其他类型

```ts
interface InkMarkHeading {
  level: number;
  text: string;
  pos: number;
  id: string;
}

interface InkMarkEmbedResult {
  title?: string;
  html?: string;   // 会经过 DOMPurify 清洗
  url?: string;
  href?: string;
}

type InkMarkFileKind =
  | 'pdf' | 'word' | 'excel' | 'ppt' | 'archive' | 'audio' | 'video'
  | 'image' | 'markdown' | 'text' | 'html' | 'code' | 'font'
  | 'design' | 'ebook' | 'package' | 'file';

/** resolveFile 回调返回值 */
interface InkMarkFileResult {
  url?: string;    // 下载 / 打开地址
  name?: string;   // 覆盖显示的文件名
  size?: number;   // 文件大小（字节）
}

/** 文件块事件 / 回调携带的信息 */
interface InkMarkFileInfo {
  name: string;
  url: string;
  target: string;  // 源码中的原始目标
  ext: string;     // 扩展名（小写，不含点）
  kind: InkMarkFileKind;
  size?: number;
}

interface InkMarkToolbarItem {
  type: 'button' | 'separator' | 'mode' | 'spacer';
  command?: string;
  label?: string;
  icon?: string;
  active?: boolean;
}

/** `<ink-context-menu>` 菜单项；type 缺省为 item */
interface ContextMenuItem {
  type?: 'item' | 'separator' | 'quick';
  id?: string;
  label?: string;
  command?: string;
  payload?: unknown;
  hotkey?: string;
  icon?: string;
  active?: boolean;
  checked?: boolean;
  disabled?: boolean;
  submenu?: ContextMenuItem[];
}
```
