# 纯展示阅读器（`inkmark-editor/reader`）

纯展示场景按需动态加载，不引入 CodeMirror 编辑器：

```js
const { createReader } = await import('inkmark-editor/reader');
const reader = createReader('#article', {
  content: markdown,
  theme: 'ink-theme-default',
  outline: true, // 或 'left' / 'right' / { enabled, mode, minLevel, maxLevel, render, ... }
});
await reader.whenRendered();
```

也可直接使用标签：先 `await import('inkmark-editor/reader')`（导入即自动注册，或调用 `registerReaderElement()`），然后 `document.querySelector('ink-mark-reader').configure({ content, outline })`。

## 关键 API

- `configure(options)` / `createReader(container, options)`：`content`、`theme`、`locale`、`outline`、`highlightCode`、`justify`、`mermaidTheme`、`customCss`、`customBlocks`、`resolveEmbed/resolveLink/resolveFile`、`scrollOffset`、`activeOffset`、`onRender`、`onOutlineChange`、`onHeadingClick`、`onLinkClick`、`onFileDownload/onFileClick`。
- 方法：`setContent(content): Promise<void>`、`getContent()`、`whenRendered()`、`refresh()`、`getHeadings()`、`getActiveHeading()`、`getActiveHeadingIndex()`、`scrollToHeading(target, { behavior, offset }?)`、`selectHeading(target, event?)`、`getOutline()`、`addStyle(css): disposer`、`destroy()`。
- 属性：`content`、`theme`、`locale`；HTML 属性：`content`、`theme`、`locale`、`outline`、`outline-mode`、`outline-title`、`justify`、`highlight-code`、`custom-css`。
- 事件：`ink:render` `{ headings, content }`、`ink:outline-change` `{ heading, index, headings }`、`ink:heading-click` `{ heading, index, event }`。
- 布局：默认 `height:auto` 页面滚动；给 `ink-mark-reader` 设置 `--ink-reader-height: 560px`（或 `100%`）即变为内容区内部滚动。

## 自定义内容块

纯展示阅读器没有插件 `install(ctx)` 流程，但可通过 `customBlocks` 传入与编辑器插件相同的 `InkMarkCustomBlockDefinition` 列表（可共用同一份定义模块）：

```js
const { createReader } = await import('inkmark-editor/reader');
const reader = createReader('#article', {
  content: markdown, // 含 :::card 标题 ... ::: 等内容
  customBlocks: [cardBlock], // { name, match, endLine?, cursorSensitive?, render?, renderReading?, allowedTags?, allowedAttributes?, destroy? }
  customCss: '.ink-custom-block[data-custom-block="card"] .my-card { padding: 12px; }',
});
await reader.whenRendered();

reader.configure({ customBlocks: [] }); // 动态移除，重建 markdown-it 规则 / DOMPurify 放行 / 分块规则并重新渲染
```

- 优先调用 `renderReading(ctx)`；未提供时回退 `render(ctx)`（返回元素序列化为 `outerHTML`，事件监听不保留；静态展示建议用 `renderReading` 返回 HTML）。
- 上下文中 `mode='reading'`、`readOnly=true`、`editor=undefined`、`update()` 忽略、`refresh()` 重新渲染当前内容；`from/to/line/endLine` 为全文偏移，大文档分块不会拆散自定义块。
- `allowedTags` / `allowedAttributes` 追加到 DOMPurify 白名单（`onclick` / `script` 仍被剥离）；外层包裹 `.ink-custom-block[data-custom-block="<name>"]`。
- 只读展示如需交互，可在渲染完成后监听 `reader.shadowRoot` 上的事件委托。

## 实时联动大纲与样式定制（不要写死样式假设）

默认大纲支持四层定制，可任选或组合：

1. **CSS 变量**（主题变量 `themes.css` / 自定义主题 class 均可覆盖）：
   `--ink-reader-outline-width`、`--ink-reader-outline-gap`、`--ink-reader-outline-bg`、`--ink-reader-outline-border`、`--ink-reader-outline-border-width`、`--ink-reader-outline-radius`、`--ink-reader-outline-padding`、`--ink-reader-outline-sticky-top`、`--ink-reader-outline-max-height`、`--ink-reader-outline-title-color`、`--ink-reader-outline-title-size`、`--ink-reader-outline-title-weight`、`--ink-reader-outline-title-letter-spacing`、`--ink-reader-outline-title-transform`、`--ink-reader-outline-count-color`、`--ink-reader-outline-count-opacity`、`--ink-reader-outline-list-gap`、`--ink-reader-outline-item-bg`、`--ink-reader-outline-item-color`、`--ink-reader-outline-item-hover-bg`、`--ink-reader-outline-item-hover-color`、`--ink-reader-outline-item-active-bg`、`--ink-reader-outline-item-active-color`、`--ink-reader-outline-item-active-weight`、`--ink-reader-outline-item-padding`、`--ink-reader-outline-item-radius`、`--ink-reader-outline-item-size`、`--ink-reader-outline-item-weight`、`--ink-reader-outline-item-line-height`、`--ink-reader-outline-indent-base`、`--ink-reader-outline-indent`、`--ink-reader-outline-level-1` ~ `--ink-reader-outline-level-6`、`--ink-reader-outline-empty-color`、`--ink-reader-outline-focus-ring`；内容区 `--ink-reader-content-padding`、`--ink-reader-heading-offset`。
2. **`::part()`**（页面全局 CSS）：`ink-mark-reader::part(outline | outline-head | outline-title | outline-count | outline-list | outline-item | outline-item-active | outline-empty | content | shell)`；注意 `::part()` 只能用于页面全局 CSS，不能在 `customCss`/`addStyle` 内使用。
3. **`customCss` / `addStyle(css)` + 类名**：内部类名为 `.ink-reader-outline-*`（激活项 `.is-active`），并可在 `outline` 中配置 `className`、`itemClassName`、`activeItemClassName`。
4. **完全自定义大纲**：
   - `outline: { enabled: true, mode, render(ctx) { ... return element/fragment/html } }`：`ctx` 含 `headings`、`activeHeading`、`activeIndex`、`content`、`reader`、`select(target)`；返回内容挂在阅读器 light DOM `slot="outline"` 容器中可用页面 CSS 样式化，激活变化时会重新 render。
   - 手动 `<ink-mark-reader><nav slot="outline">...</nav></ink-mark-reader>`：内置大纲自动隐藏；监听 `ink:outline-change` 同步高亮，点击调用 `reader.selectHeading(id)` / `scrollToHeading(id)`。

## 主题与大文档

- 自定义主题在页面全局 CSS 定义主题 class 的 `--ink-*` 变量后 `reader.configure({ theme: 'my-reader-theme' })` 即可；reader 的默认主题变量声明在 `:host(.ink-theme-default)`，因此宿主内联 `--ink-reader-outline-width` 等变量可直接覆盖默认值。
- 超过 12 万字符且无脚注/`[TOC]` 的内容复用阅读模式分块渐进渲染；`whenRendered()` 在全部渲染完成后 resolve。
- 纯 HTML 字符串场景继续使用 `inkmark-editor/renderer`；不要在纯展示页面引入 `inkmark-editor` 主入口。
