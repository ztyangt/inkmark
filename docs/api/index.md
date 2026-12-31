---
description: 'inkmark-editor 的 API 文档导航、入口、导出清单、自定义元素列表与浏览器兼容性说明。'
---

# API 总览

`inkmark-editor` 默认导入会注册全部自定义元素，同时按分类命名导出底层类、默认配置与工具函数。按需求选择入口即可：

| 入口 | 内容 | 适用场景 |
|---|---|---|
| `inkmark-editor` | 编辑器元素、控制器、全部工具函数与类型 | 完整 Markdown 编辑器 |
| `inkmark-editor/renderer` | 仅 Markdown 渲染器与渲染工具，不注册自定义元素 | 只需 Markdown → HTML |
| `inkmark-editor/reader` | 纯展示阅读器，不包含 CodeMirror 与编辑器控制器 | 展示页 / 预览页按需加载 |
| `inkmark-editor/themes.css` | 唯一内置主题 `ink-theme-default` 的 CSS 变量 | 独立引入主题样式 |

## API 文档导航

| 页面 | 内容 |
|---|---|
| [InkMarkElement](/api/element) | `<ink-mark>` 的属性、方法、事件、生命周期与 CSS 定制入口 |
| [InkMarkEditor](/api/editor) | `InkMarkEditor` 控制器构造、完整方法、事件总线与 CommandRegistry |
| [渲染器与工具函数](/api/renderer) | Markdown 渲染、公式/图表、表格/文本/文件/标注工具、AI 客户端与默认值 |
| [纯展示阅读器](/api/reader) | `inkmark-editor/reader` 入口、`InkMarkReaderElement`、自定义大纲与事件 |
| [类型定义](/api/types) | 配置项、事件映射、插件上下文、上传/自定义块/阅读器类型 |
| [配置选项](/guide/configuration) | 全部 `configure()` 选项与 HTML 属性 |
| [内置命令](/guide/commands) | 命令 id、默认工具栏、斜杠命令与快捷键 |
| [主题系统](/guide/themes) | `--ink-*` CSS 变量、`::part()`、`addStyle` 与主题级样式 |

## 导入示例

```ts
// 副作用导入：注册 <ink-mark> 及所有内置子组件
import 'inkmark-editor';

// 元素与控制器
import {
  InkMarkElement, INK_MARK_TAG,
  InkMarkEditor,
  CommandRegistry,
} from 'inkmark-editor';

// 默认配置与常量
import {
  DEFAULT_OPTIONS,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_PROMPTS,
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_TOOLBAR,
  DEFAULT_FOOTER_ITEMS,
  BUILTIN_THEMES,
} from 'inkmark-editor';

// 渲染与解析工具
import {
  renderMarkdown,
  createMarkdownRenderer,
  postProcessReading,
  renderKatex,
  hasMermaid,
  renderMermaid,
  renderMermaidIn,
  renderDiagram,
  detectDiagramLang,
  convertDiagramSource,
  parseMarkdownTable,
  serializeMarkdownTable,
  createEmptyTable,
  extractHeadings,
  extractFrontmatter,
  slugify,
  stripInlineMarkdown,
  streamChatCompletion,
  chatCompletion,
  registerAiProvider,
  AiRequestError,
  iconSvg,
  InkVideoPlayerElement,
  defineVideoPlayer,
  useMarkdownPlugin,
} from 'inkmark-editor';

// 仅有渲染需求时（不注册自定义元素）
import { renderMarkdown, createMarkdownRenderer } from 'inkmark-editor/renderer';

// 纯展示阅读器（独立入口，按需加载）
const { createReader, registerReaderElement, InkMarkReaderElement } = await import('inkmark-editor/reader');

// 主题变量（可选单独引入）
import 'inkmark-editor/themes.css';
```

## 导出分类速查

| 分类 | 主要导出 | 详见 |
|---|---|---|
| 主元素与控制器 | `InkMarkElement`、`INK_MARK_TAG`、`InkMarkEditor`、`CommandRegistry` | [Element](/api/element) · [Editor](/api/editor) |
| 子组件元素 | `InkToolbarElement`、`InkOutlineElement`、`InkOutlineRailElement`、`InkSearchPanelElement`、`InkCommandPaletteElement`、`InkAiPanelElement`、`InkSlashMenuElement`、`InkStatusBarElement`、`InkEmojiPickerElement`、`InkTablePickerElement`、`InkPromptDialogElement`、`InkContextMenuElement`、`InkVideoPlayerElement`、`INK_VIDEO_PLAYER_TAG`、`defineVideoPlayer` | 下方元素列表 |
| 配置与常量 | `DEFAULT_OPTIONS`、`DEFAULT_AI_CONFIG`、`DEFAULT_AI_PROMPTS`、`DEFAULT_AI_SYSTEM_PROMPT`、`resolveAiSystemPrompt`、`DEFAULT_TOOLBAR`、`DEFAULT_FOOTER_ITEMS`、`BUILTIN_THEMES` | [渲染器与工具函数](/api/renderer#默认值) |
| Markdown 渲染 | `renderMarkdown`、`createMarkdownRenderer`、`postProcessReading`、`useMarkdownPlugin` | [渲染器](/api/renderer#rendermarkdown-source-options) |
| 公式 / 图表 | `renderKatex`、`hasMermaid`、`renderMermaid`、`renderMermaidIn`、`renderDiagram`、`detectDiagramLang`、`convertDiagramSource`、`openMathPopover`、`closeMathPopover`、`MATH_SYMBOLS`、`MATH_SYMBOL_GROUPS`、`MATH_SPACE_COMMANDS`、`scanInlineMath`、`selectionStrictlyInsideCursor` | [公式与图表](/api/renderer#renderkatex-tex-displaymode) |
| 表格 / 文本工具 | `parseMarkdownTable`、`serializeMarkdownTable`、`createEmptyTable`、`splitTableRow`、`isTableDelimiter`、`parseAligns`、`extractHeadings`、`extractFrontmatter`、`slugify`、`stripInlineMarkdown` | [表格工具](/api/renderer#表格工具) · [文本工具](/api/renderer#markdown-文本工具) |
| 文件 / 标注 / 代码 / 图标 | 文件：`getFileExt`、`getFileKind`、`fileIconSvg`、`fileKindLabel`、`formatFileSize`、`parseFileBlockContent`、`buildFileBlockMarkdown`、`resolveFileBlock`、`fileMetaText`、`FILE_KIND_LABELS`、`FILE_ICON_PATHS`；标注：`CALLOUT_TYPES` 等；代码：`codeLangLabel`、`highlightCodeHtml`、`codeCopyButtonHtml`、`flashCopied`；图标：`iconSvg`、`ICON_NAMES` | [文件工具](/api/renderer#文件工具) · [标注](/api/renderer#标注工具) · [代码](/api/renderer#代码工具) |
| AI | `chatCompletion`、`streamChatCompletion`、`registerAiProvider`、`listAiProviders`、`DEFAULT_AI_PROVIDER`、`AiRequestError`、`isAiRequestError`、`isAbortLike`、`formatAiError`、`resolveAiSystemPrompt` | [AI 客户端](/api/renderer#ai-客户端与-provider) |
| 类型 | 配置、事件、插件、上传、自定义块、阅读器等全部公共类型 | [类型定义](/api/types) |

## 自定义元素列表

| 标签 | 类 | 说明 |
|---|---|---|
| `<ink-mark>` | `InkMarkElement` | 主编辑器组件（对外入口） |
| `<ink-mark-reader>` | `InkMarkReaderElement` | 纯展示阅读器（来自 `inkmark-editor/reader`） |
| `<ink-toolbar>` | `InkToolbarElement` | 工具栏（内部子组件，也可独立使用） |
| `<ink-outline>` | `InkOutlineElement` | 大纲 |
| `<ink-outline-rail>` | `InkOutlineRailElement` | 章节刻度条 |
| `<ink-search-panel>` | `InkSearchPanelElement` | 查找替换面板 |
| `<ink-command-palette>` | `InkCommandPaletteElement` | 命令面板 |
| `<ink-ai-panel>` | `InkAiPanelElement` | AI 助手对话弹窗（由工具栏 `view.ai` 工具打开，可拖拽/左右停靠） |
| `<ink-slash-menu>` | `InkSlashMenuElement` | 斜杠命令菜单 |
| `<ink-status-bar>` | `InkStatusBarElement` | 页脚状态栏 |
| `<ink-emoji-picker>` | `InkEmojiPickerElement` | 表情选择器 |
| `<ink-table-picker>` | `InkTablePickerElement` | 表格尺寸选择器 |
| `<ink-prompt-dialog>` | `InkPromptDialogElement` | 文本输入弹窗 |
| `<ink-context-menu>` | `InkContextMenuElement` | 编辑器右键菜单（`open(items, x, y)` / `close()`，`onSelect` 回调） |
| `<ink-video-player>` | `InkVideoPlayerElement` | 轻量主题视频播放器（包裹原生 `<video>`，自定义控制条；支持 `locale` 属性与 `::part()`；`defineVideoPlayer()` 幂等注册，标签名常量 `INK_VIDEO_PLAYER_TAG`） |

## 版本、SSR 与浏览器兼容

- 当前版本：<VersionBadge />
- License：MIT
- 需要现代浏览器支持（Custom Elements v1、Shadow DOM、ES2022、CSS `color-mix()`、`ResizeObserver` 等；Chrome / Edge / Safari / Firefox 近两年版本均可）。
- SSR：所有元素继承 `HTMLElementBase`，`customElements.define` 带存在性守卫，主入口可在 Node 中安全 `import`；挂载元素与调用 `renderMarkdown()` 仍需浏览器 DOM。
