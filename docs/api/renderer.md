---
description: 'InkMark 导出的渲染器、解析工具、公式/图表/代码/文件/标注工具函数与默认值。'
---

# 渲染器与工具函数

这些导出可用于在 InkMark 之外复用相同的 Markdown 渲染、公式/图表渲染与解析能力。

## 导出速查

| 模块 | 主要导出 | 本文位置 |
|---|---|---|
| Markdown 渲染 | `renderMarkdown`、`createMarkdownRenderer`、`postProcessReading`、`useMarkdownPlugin` | 下方「渲染入口」 |
| 公式 | `renderKatex`、`openMathPopover`、`closeMathPopover`、`MATH_SYMBOLS`、`MATH_SYMBOL_GROUPS`、`MATH_SPACE_COMMANDS`、`scanInlineMath` | 下方「公式」 |
| 图表 | `hasMermaid`、`renderMermaid`、`renderMermaidIn`、`renderDiagram`、`detectDiagramLang`、`convertDiagramSource` | 下方「Mermaid / 图表」 |
| 表格与文本 | `parseMarkdownTable`、`serializeMarkdownTable`、`createEmptyTable`、`extractHeadings`、`extractFrontmatter`、`slugify`、`stripInlineMarkdown` | 下方「表格工具」「Markdown 文本工具」 |
| AI | `chatCompletion`、`streamChatCompletion`、`registerAiProvider`、`listAiProviders`、`AiRequestError`、`formatAiError` | 下方「AI 客户端与 Provider」 |
| 文件 / 标注 / 代码 / 图标 | `getFileExt`、`buildFileBlockMarkdown`、`CALLOUT_TYPES`、`highlightCodeHtml`、`iconSvg` 等 | 下方对应小节 |
| 默认值 | `DEFAULT_OPTIONS`、`DEFAULT_AI_CONFIG`、`DEFAULT_TOOLBAR`、`BUILTIN_THEMES` | 下方「默认值」 |
| 视频元素 | `InkVideoPlayerElement`、`INK_VIDEO_PLAYER_TAG`、`defineVideoPlayer` | [API 总览 · 元素列表](/api/index#自定义元素列表) |

> 只有渲染需求时可从 `inkmark-editor/renderer` 子路径导入（不含自定义元素注册）；纯展示阅读器见 [Reader API](/api/reader)。

## `renderMarkdown(source, options?)`

同步渲染 Markdown 为可安全插入 DOM 的 HTML（已用 DOMPurify 清洗，但 Mermaid 图表需要在插入后异步渲染）。

```ts
interface RenderMarkdownOptions {
  highlightCode?: boolean; // 默认 true
  frontmatter?: boolean;   // 默认 true，渲染 frontmatter 属性卡
  resolveEmbed?: (target: string) => InkMarkEmbedResult | null | undefined;
  resolveLink?: (target: string) => string | null | undefined;
  resolveFile?: (target: string) => InkMarkFileResult | string | null | undefined; // 解析文件块地址
  locale?: string; // 文件卡片等内置文案语言，默认 'zh-CN'
  __usedSlugs?: Set<string>; // 内部使用：分块渲染时跨块共享标题锚点去重集合
}

interface RenderMarkdownResult {
  html: string;
  headings: InkMarkHeading[]; // { level, text, pos, id }
}

const { html, headings } = renderMarkdown(markdown);
container.innerHTML = html;
await postProcessReading(container, 'default'); // 渲染其中的 Mermaid 图表
```

## `createMarkdownRenderer(plugins?, customBlocks?)`（独立渲染器）

创建一个与全局 `renderMarkdown` 隔离的 Markdown 渲染器实例，可传入 markdown-it 插件函数数组（仅作用于该实例，销毁实例即释放，不会污染其他编辑器/调用方）。编辑器的 `ctx.addMarkdownPlugin()` 即按此机制实现按实例生效与卸载。可选的第二个参数用于传入 `InkMarkCustomBlockDefinition[]`（主要供编辑器自定义块按实例渲染与清洗放行使用；独立调用不会注入编辑器 API，涉及 `editor` / `update` 的逻辑请通过编辑器插件 `ctx.registerCustomBlock()` 使用）。

```ts
import { createMarkdownRenderer } from 'inkmark-editor/renderer';

const renderer = createMarkdownRenderer([(md) => {
  /* 只对这个渲染器生效的 markdown-it 插件 */
}]);
const { html } = renderer.render('# Hello');
```

只使用渲染能力而不想引入/注册自定义元素时，可从子路径导入：

```ts
import { renderMarkdown, createMarkdownRenderer, postProcessReading } from 'inkmark-editor/renderer';
```

> `renderMarkdown` 依赖浏览器 DOM（DOMPurify 清洗），在纯 Node/SSR 服务端调用会抛出明确错误；包主入口 `inkmark-editor` 已在无 `HTMLElement` / `customElements` 的 SSR 环境做了安全导入保护（但挂载元素仍需浏览器）。

## `postProcessReading(container, mermaidTheme?, locale?)`

在已插入 DOM 的阅读容器中把所有图表代码块（`mermaid` / `flow` / `sequence` / 自动识别）替换为渲染后的无边框 SVG 容器并挂载缩放/导出/全屏工具栏（调用 `renderMermaidIn`）。

## `renderKatex(tex, displayMode?)`

使用 KaTeX `output: 'mathml'` 渲染公式为 HTML 字符串，带有界 FIFO 缓存（上限 300，按插入顺序淘汰）。失败时返回错误占位。

## `openMathPopover(view, options)` / `closeMathPopover()` / `MATH_SYMBOLS` / `MATH_SYMBOL_GROUPS` / `MATH_SPACE_COMMANDS`

公式富编辑弹窗与常量（也可直接点击公式卡片右上角的铅笔按钮打开）：

```ts
import { openMathPopover, closeMathPopover, MATH_SYMBOLS, MATH_SYMBOL_GROUPS, MATH_SPACE_COMMANDS } from 'inkmark-editor';

openMathPopover(view, {
  tex: '\\frac{a}{b}',
  inline: false,
  range: { from: 10, to: 22, delim: 2 }, // to 可选，未提供时仅关闭弹窗
  locale: 'zh-CN',
  anchor: document.querySelector('.ink-math-block'), // 块级公式锚点：弹窗定位在其正下方并水平居中
});
closeMathPopover(); // 关闭当前打开的公式弹窗（单例）
```

- `MATH_SYMBOLS`：143 个符号/模板面板项（平铺）`{ label, insert, title }`，`insert` 中 `$` 为光标占位符（支持多占位符与 `Tab` 跳转，如 `a/b` 为 `'\\frac{$}{$}'`）；
- `MATH_SYMBOL_GROUPS`：分类面板 `{ id, label, labelEn, items }[]`（`common` / `structure` / `greek` / `matrix` / `symbols`）；
- `MATH_SPACE_COMMANDS`：空格展开的 35 个 `\命令` 模板（如 `frac: '\\frac{$}{$}'`）。
- 块级公式弹窗始终定位在公式块正下方 8px 并水平居中（视口不足时滚动编辑区/限高内部滚动，不翻面）；行内公式弹窗定位在光标附近。

## `scanInlineMath(text, basePos, isExcluded?)` / `selectionStrictlyInsideCursor(ranges, from, to)`

- `scanInlineMath`：按默认行内公式解析规则扫描文本中的 `$...$`、同行 `$$...$$`、`\(...\)`（含货币数字排除与反斜杠转义处理），返回 `{ from, to, delim, openLen, closeLen, tex }[]`（绝对文档坐标）；可传 `isExcluded` 跳过行内代码等区间。
- `selectionStrictlyInsideCursor`：判断选区集合中是否存在折叠光标严格落在 `(from, to)` 内（公式源码展开的判定条件）。

## `renderMermaid(code, theme?)` / `renderMermaidIn(container, theme?, locale?)`

- `renderMermaid`：异步返回 SVG 字符串（失败返回错误 HTML）；动态加载 `mermaid`，串行队列 + 120 条有界 FIFO 缓存；
- `renderMermaidIn`：查找容器内图表代码块并替换渲染（工具栏按钮文案随 `locale` 切换中英文）。

## `renderDiagram(code, theme?, lang?)` / `detectDiagramLang(fenceLang, code)` / `convertDiagramSource(lang, code)`

- `renderDiagram`：返回 `Promise<{ ok: true; svg } | { ok: false; error }>` 结构化结果，`lang` 为 `'mermaid' | 'flow' | 'sequence'`；
- `detectDiagramLang`：默认情况下，识别 `mermaid`/`flow`/`sequence` 围栏，以及纯文本围栏首行 Mermaid 语法自动识别；
- `convertDiagramSource`：将 `flow`（flowchart.js 风格）或 `sequence` 简写转换为 Mermaid 源码。

## `hasMermaid(source)`

快速判断文本是否包含 mermaid 代码块。

## `useMarkdownPlugin(plugin)`

向**全局默认** markdown-it 单例注册插件（`md.use(plugin)`），影响所有使用默认 `renderMarkdown` 的调用方，且 markdown-it 不支持卸载。插件系统（`ctx.addMarkdownPlugin`）与 `<ink-mark>` 阅读模式已改为**按编辑器实例隔离**并支持卸载，新代码请优先使用 `createMarkdownRenderer()` 或 `ctx.addMarkdownPlugin()`。

## 表格工具

```ts
import {
  parseMarkdownTable,
  serializeMarkdownTable,
  createEmptyTable,
  splitTableRow,
  isTableDelimiter,
  parseAligns,
} from 'inkmark-editor';

parseMarkdownTable('| a | b |\n| --- | :---: |\n| 1 | 2 |');
// { rows: [['a','b'],['1','2']], aligns: ['none','center'] }

serializeMarkdownTable(data); // -> 标准 Markdown 表格字符串
createEmptyTable(3, 2);       // 新建 3 行 2 列空表
```

## Markdown 文本工具

```ts
import { extractHeadings, extractFrontmatter, slugify, stripInlineMarkdown } from 'inkmark-editor';

extractHeadings(markdown);     // 跳过代码块与 frontmatter，返回 { level, text, pos, id }
extractFrontmatter(markdown);  // 返回 { raw, from, to, entries } 或 null
slugify('中文 标题');           // '中文-标题'
stripInlineMarkdown('**粗体**'); // '粗体'
```

## AI 客户端与 Provider

```ts
import {
  streamChatCompletion,
  chatCompletion,
  registerAiProvider,
  listAiProviders,
  DEFAULT_AI_PROVIDER,
  AiRequestError,
  isAiRequestError,
  isAbortLike,
  formatAiError,
} from 'inkmark-editor';

// 兼容旧 API：返回完整文本
const content = await streamChatCompletion(
  {
    baseURL: 'https://api.openai.com/v1',
    apiKey: 'sk-...',
    model: 'gpt-4o-mini',
    temperature: 0.7,
    systemPrompt: '',
    timeoutMs: 60000,
    maxRetries: 1,
  },
  [
    { role: 'system', content: 'You are helpful.' },
    { role: 'user', content: 'Hello' },
  ],
  {
    onDelta(delta, full) { process.stdout.write(delta); },
    signal: abortController.signal,
    // 可选：OpenAI 风格工具定义数组
  },
);

// 结构化结果（含 tool_calls / finishReason）
const result = await chatCompletion(config, messages, { onDelta, tools, signal });
// result: { content: string; toolCalls?: InkMarkAiToolCall[]; finishReason?: string }

// 自定义协议 Provider
const off = registerAiProvider('my-protocol', {
  async chat(request) {
    // request: { config, messages, tools?, signal?, onDelta? }
    return { content: '...' };
  },
});
listAiProviders(); // ['openai', 'my-protocol', ...]
off(); // 取消注册
```

- `chatCompletion(config, messages, callbacks?)`：内置 OpenAI 兼容协议实现，支持 SSE 流式、非流式 JSON、`tool_calls` 增量累积、`reasoning_content / reasoning` 思考过程解析（`callbacks.onReasoning` 流式回调，结果 `reasoning?`）、超时与自动重试；返回 `{ content, reasoning?, toolCalls?, finishReason? }`。
- `streamChatCompletion(config, messages, callbacks?)`：向后兼容封装，仅返回完整文本。
- `AiRequestError`：统一错误类型，字段 `code`（`config | network | timeout | aborted | http | parse | provider | unknown`）、`status?`、`retryable`；`isAbortLike(error)` 判断用户主动中止，`formatAiError(error, locale)` 生成中英文提示。相关类型：`ChatStreamCallbacks`、`AiErrorCode`。
- `registerAiProvider(name, provider)` / `listAiProviders()` / `DEFAULT_AI_PROVIDER`：Provider 注册与查询；详见 [AI 助手 › Provider 扩展](/guide/ai#provider-扩展自定义协议适配器)。
- `DEFAULT_AI_SYSTEM_PROMPT` / `resolveAiSystemPrompt(config)`：内置默认系统提示词与解析函数（用户未自定义或留空时回退）；外部 HTTP MCP 工具通过 `aiConfig.mcpServers` 配置，详见 [AI 助手 › 外接 HTTP MCP 服务中的工具](/guide/ai#外接-http-mcp-服务中的工具)。
- 完整配置与工具调用说明见 [AI 助手](/guide/ai)。

## 文件工具

```ts
import {
  getFileExt,        // 'report.pdf' -> 'pdf'
  getFileKind,       // 'report.pdf' -> 'pdf'（InkMarkFileKind，17 大类）
  fileIconSvg,       // fileIconSvg('pdf') -> 专属 SVG 图标字符串
  fileKindLabel,     // fileKindLabel('pdf', 'zh-CN') -> 'PDF 文档'
  formatFileSize,    // formatFileSize(20480) -> '20 KB'
  parseFileBlockContent, // 解析 `> [!FILE]` 后的内容 -> { name, url }
  buildFileBlockMarkdown, // buildFileBlockMarkdown('a.pdf', 'https://…') -> 文件块 Markdown
  resolveFileBlock,  // 结合 resolveFile 回调解析文件块 -> InkMarkFileInfo
  fileMetaText,      // 生成「PDF 文档 · 20 KB」形式的卡片元信息文案
  FILE_KIND_LABELS,
  FILE_ICON_PATHS,
} from 'inkmark-editor';
```

## 标注工具

```ts
import {
  CALLOUT_TYPES,       // 15 种类型定义 { key, label, zh, color }
  CALLOUT_COLORS,      // 类型 -> 主色
  CALLOUT_ALIASES,     // 别名映射（summary -> abstract 等）
  CALLOUT_ICON_PATHS,  // 类型 -> 图标 SVG path
  DEFAULT_CALLOUT_COLOR, // 未知类型的兜底颜色
  normalizeCalloutType,// 归一化类型名（小写 + 别名）
  calloutColor,        // 取类型主色
  calloutDefaultTitle, // 默认标题（Note / Warning …）
  calloutTypeDef,      // 取类型完整定义
  calloutIconSvg,      // 专属 SVG 图标字符串
  calloutMenuLabel,    // 菜单项文案（按语言返回中/英文）
} from 'inkmark-editor';
```

## 图标

```ts
import { iconSvg, ICON_NAMES } from 'inkmark-editor';
iconSvg('bold'); // 返回 16x16 内联 SVG 字符串
```

内置图标包含 `file`、`download`、`attach`（用于文件卡片与插入文件命令）。

## 代码工具

```ts
import { codeLangLabel, highlightCodeHtml, codeCopyButtonHtml, flashCopied } from 'inkmark-editor';

codeLangLabel('ts');          // 'TypeScript'
highlightCodeHtml(code, 'ts'); // highlight.js 语法高亮 HTML
codeCopyButtonHtml('zh-CN');   // 代码块复制按钮 HTML
flashCopied(buttonEl, 'zh-CN'); // 复制成功后的短暂反馈状态
```

## 默认值

```ts
import {
  DEFAULT_OPTIONS,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_PROMPTS,
  DEFAULT_TOOLBAR,
  DEFAULT_FOOTER_ITEMS,
  BUILTIN_THEMES,
} from 'inkmark-editor';
```

- `DEFAULT_OPTIONS`：编辑器完整默认配置（见 [类型定义](/api/types#inkmarkoptions--inkmarkpartialoptions)）；
- `DEFAULT_TOOLBAR`：默认工具栏命令列表（`'-'` 为分隔符，见 [内置命令参考](/guide/commands#默认工具栏顺序)）；
- `DEFAULT_FOOTER_ITEMS`：默认页脚内置项 `['stats', 'focus', 'position', 'mode']`；
- `DEFAULT_AI_SYSTEM_PROMPT` / `resolveAiSystemPrompt(config)`：内置系统提示词与解析函数；
- `BUILTIN_THEMES`：唯一内置主题 `['ink-theme-default']`。

## 视频元素工具

```ts
import { InkVideoPlayerElement, INK_VIDEO_PLAYER_TAG, defineVideoPlayer } from 'inkmark-editor';

defineVideoPlayer(); // 幂等注册 <ink-video-player>（常量 INK_VIDEO_PLAYER_TAG === 'ink-video-player'）
```

## Reader 入口

仅需纯展示渲染时，从 `inkmark-editor/reader` 导入 `createReader` / `registerReaderElement` / `InkMarkReaderElement` 等，详见 [纯展示阅读器 API](/api/reader)。
