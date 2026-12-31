---
description: '使用 inkmark-editor/reader 纯展示阅读器渲染 Markdown（含自定义内容块），并自定义实时联动大纲的样式与渲染方式。'
---

# 纯展示阅读器（Reader）

InkMark 除了可编辑的 `<ink-mark>` 编辑器外，还提供一个独立的**纯展示渲染 API**：传入编辑好的 Markdown 内容，在文章页、详情页、预览弹窗或后台展示界面中纯渲染展示。

- **独立按需加载入口**：`inkmark-editor/reader` 不引入 CodeMirror、编辑器控制器、工具栏等，主入口与 reader 入口分离，支持 `import()` 动态按需加载与 tree shaking。
- **复用阅读模式渲染能力**：代码高亮、KaTeX 公式、Mermaid 图表、标注（Callout）、表格、任务列表、脚注、文件卡片、双链/嵌入全部可用；也可通过 `customBlocks` 识别并渲染插件自定义内容块语法。
- **可选实时联动大纲**：滚动内容时自动高亮当前章节、点击大纲跳转对应标题；大纲样式不写死，支持 CSS 变量、`::part()`、`customCss`/`addStyle`、自定义 `render` 与 light DOM `slot="outline"` 完全接管。
- **大文档友好**：复用阅读模式分块渐进渲染（超过 12 万字符自动分块按帧渲染）。

## 快速开始

### 方式一：动态导入 + `createReader`（推荐用于按需加载）

```js
const { createReader } = await import('inkmark-editor/reader');

const reader = createReader('#article', {
  content: markdownText, // 编辑好的 Markdown 内容
  theme: 'ink-theme-default',
  outline: true,
});

await reader.whenRendered();
```

`createReader(container, options)` 会在容器内创建 `<ink-mark-reader>` 元素并返回该元素；`container` 可以是 DOM 元素或 CSS 选择器。

### 方式二：使用 `<ink-mark-reader>` 标签

```html
<ink-mark-reader id="article" outline="left"></ink-mark-reader>
<script type="module">
  const { registerReaderElement } = await import('inkmark-editor/reader');
  registerReaderElement(); // 导入入口时也会自动注册；显式调用便于明确意图
  const el = document.querySelector('#article');
  el.configure({
    content: markdownText,
    theme: 'ink-theme-default',
    outline: { enabled: true, mode: 'left' },
  });
  await el.whenRendered();
</script>
```

也可以直接用 HTML 属性初始化（`content` 属性支持纯文本 Markdown；较大内容建议用 JS 设置）：

```html
<ink-mark-reader
  theme="ink-theme-default"
  outline="left"
  content="# 标题&#10;&#10;正文内容"
></ink-mark-reader>
```

## 布局与滚动

- **默认自适应高度（页面滚动）**：`ink-mark-reader` 默认 `height: auto`，内容随文章自然撑开，由页面窗口滚动；大纲通过 `position: sticky` 吸顶并随窗口滚动联动激活项。
- **预览容器内部滚动**：为阅读器设置 `--ink-reader-height`（如 `--ink-reader-height: 560px` 或 `100%`）后，内容区内部滚动，大纲仍独立吸顶/跟随。
- **内容宽度/字号等**继续使用 `--ink-content-width`、`--ink-font-size`、`--ink-reading-*` 等主题变量：

```css
ink-mark-reader {
  --ink-reader-height: 560px;
  --ink-content-width: 760px;
  --ink-reader-content-padding: 24px 20px 64px;
}
```

移动端（容器宽度 ≤ 860px）默认把大纲从侧栏切换为内容上方堆叠，可通过 `--ink-reader-outline-mobile-max-height` 调整最大高度。

## 核心 API

### 配置项（`configure(options)` / `createReader(container, options)`）

| 选项 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `content` | `string` | `''` | 要展示的 Markdown 内容 |
| `theme` | `string` | `'ink-theme-default'` | 主题 class；自定义主题在全局 CSS 定义同名 `--ink-*` 变量即可，也会继承到 Shadow DOM |
| `locale` | `'zh-CN' \| 'en-US'` | `'zh-CN'` | 界面语言（大纲标题、代码块复制按钮等） |
| `outline` | `boolean \| 'left' \| 'right' \| InkMarkReaderOutlineOptions` | `false` | 实时联动大纲；`true` / `'left'` 左侧内置大纲，`'right'` 右侧，也可传对象精细配置 |
| `highlightCode` | `boolean` | `true` | 代码块语法高亮 |
| `justify` | `boolean` | `false` | 内容两端对齐 |
| `mermaidTheme` | `string` | `'default'` | Mermaid 图表主题 |
| `customCss` | `string` | `''` | 注入阅读器 Shadow DOM 的自定义 CSS（追加在基础样式之后） |
| `customBlocks` | `readonly InkMarkCustomBlockDefinition[]` | `[]` | 自定义内容块定义列表（与编辑器 `ctx.registerCustomBlock` 相同定义）；变化时重建渲染器、DOMPurify 放行列表并重新渲染 |
| `resolveEmbed` / `resolveLink` / `resolveFile` | 函数 | — | 嵌入 / 链接 / 文件块解析，签名 `(target, reader) => ...` |
| `scrollOffset` | `number` | `24` | 跳转到标题时的顶部留白（px） |
| `activeOffset` | `number` | `80` | 滚动激活判定参考线距离容器/视口顶部的偏移（px） |
| `onRender` | 函数 | — | 渲染完成回调 `({ headings, content }, reader) => void` |
| `onOutlineChange` | 函数 | — | 当前激活标题变化 `(heading \| null, index, reader) => void` |
| `onHeadingClick` | 函数 | — | 点击大纲 / 调用选择标题 `(heading, index, event \| null, reader) => void` |
| `onLinkClick` | 函数 | — | 点击双链/嵌入 `(target, event, reader) => void` |
| `onFileDownload` / `onFileClick` | 函数 | — | 文件卡片下载/打开 `(file, event, reader) => false \| void`，返回 `false` 阻止默认行为 |

### 属性与方法

| 成员 | 说明 |
|---|---|
| `content`（属性） | 获取 / 设置 Markdown 内容（写入触发重新渲染） |
| `setContent(content): Promise<void>` | 设置内容并等待渲染完成 |
| `getContent(): string` | 获取当前 Markdown 原文 |
| `whenRendered(): Promise<void>` | 等待当前（含大文档分块）渲染完成 |
| `refresh(): Promise<void>` | 强制重新渲染当前内容 |
| `getHeadings(): InkMarkHeading[]` | 获取全文标题列表（`level`、`text`、`pos`、`id`） |
| `getActiveHeading()` / `getActiveHeadingIndex()` | 获取当前滚动激活标题 / 索引 |
| `scrollToHeading(target, options?)` | 滚动到指定标题（索引 / 标题 id / 文本 / `InkMarkHeading`）；不触发点击回调 |
| `selectHeading(target, event?)` | 选择标题：触发 `onSelect` / `onHeadingClick` / `ink:heading-click` 并滚动跳转 |
| `getOutline()` | 获取当前生效的大纲配置副本 |
| `addStyle(css): () => void` | 追加自定义 CSS 到 Shadow DOM（在 `customCss` 之后），返回卸载函数 |
| `configure(options)` | 局部更新配置 |
| `destroy()` | 销毁事件监听、中止进行中的渲染并释放自定义样式 |

### HTML 属性

支持：`content`、`theme`、`locale`、`outline`（`"false" \| "true" \| "left" \| "right"`）、`outline-mode`（`left` / `right`）、`outline-title`、`justify`、`highlight-code`、`custom-css`。

### 事件

在宿主元素上派发 `CustomEvent`（`bubbles: true, composed: true`）：

- `ink:render`：`{ headings, content }` 渲染完成
- `ink:outline-change`：`{ heading, index, headings }` 当前激活章节变化
- `ink:heading-click`：`{ heading, index, event }` 点击/选择标题

```js
reader.addEventListener('ink:outline-change', (event) => {
  const { heading, index } = event.detail;
  console.log('当前章节：', heading?.text, index);
});
```

## 自定义内容块

纯展示阅读器没有插件 `install(ctx)` 流程，但可以直接在配置中传入与编辑器插件相同的 `InkMarkCustomBlockDefinition`（可把定义抽到共享模块，同时在编辑器插件与 reader 中使用）：

```js
// blocks/card-block.js —— 编辑器与阅读器共用同一份定义
export const cardBlock = {
  name: 'card',
  match: (line) => line.startsWith(':::card '),
  endLine: (start, lines) => {
    for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
    return -1;
  },
  allowedTags: ['my-card'],
  allowedAttributes: ['variant'],
  renderReading(ctx) {
    const title = ctx.lines[0].replace(/^:::card\s*/, '');
    return `<my-card variant="info"><h4>${title}</h4><p>${ctx.body}</p></my-card>`;
  },
};
```

```js
import { cardBlock } from './blocks/card-block.js';

const { createReader } = await import('inkmark-editor/reader');
const reader = createReader('#article', {
  content: markdownText, // 含 :::card 标题 ... ::: 的 Markdown
  customBlocks: [cardBlock],
  customCss: '.ink-custom-block[data-custom-block="card"] my-card { display:block; padding:12px; }',
  outline: true,
});
await reader.whenRendered();

// 动态切换 / 移除自定义块（会重建 markdown-it 规则、DOMPurify 放行与分块规则并重新渲染）
reader.configure({ customBlocks: [] });
```

- 渲染模式：优先调用 `renderReading(ctx)`；未提供时回退到 `render(ctx)`（返回的 `HTMLElement` 会被序列化为 `outerHTML`，事件监听不会保留，纯展示建议使用 `renderReading` 返回 HTML）。
- 上下文差异：纯展示阅读器中 `ctx.mode` 恒为 `'reading'`、`ctx.readOnly` 恒为 `true`、`ctx.editor` 为 `undefined`、`ctx.update()` 被忽略；`ctx.refresh()` 会重新渲染当前内容（可在阅读模式 DOM 事件里调用）。`from/to/line/endLine` 仍为全文偏移；超过 12 万字符的分块渐进渲染同样不会拆散自定义块。
- 清洗与样式：`allowedTags` / `allowedAttributes` 会追加到 DOMPurify 白名单，`onclick` / `script` 等仍被剥离；外层包裹 `.ink-custom-block[data-custom-block="<name>"]` 可用 `customCss` / `addStyle()` 定制样式。
- 交互：阅读器返回静态 HTML，如需按钮交互可在渲染后监听 `reader.shadowRoot` 上的事件委托；只读内容不会被 `ctx.update()` 修改。

## 实时联动大纲与样式定制

`outline: true` 会启用内置大纲；大纲的**样式不写死**，可以从浅到深选择以下任意方式定制：

### 1. CSS 变量

所有默认值都声明在 `.ink-theme-default` 中（也可在任何自定义主题 class 中覆盖），常用变量：

| 变量 | 默认 | 说明 |
|---|---|---|
| `--ink-reader-outline-width` | `240px` | 大纲列宽 |
| `--ink-reader-outline-gap` | `32px` | 大纲与内容间距 |
| `--ink-reader-outline-bg` / `-border` / `-border-width` / `-radius` | `transparent` / `transparent` / `0px` / `var(--ink-radius)` | 大纲容器背景 / 边框 / 圆角 |
| `--ink-reader-outline-padding` | `0` | 大纲容器内边距 |
| `--ink-reader-outline-sticky-top` | `0px` | 吸顶偏移 |
| `--ink-reader-outline-max-height` | `calc(100vh - 24px)` | 大纲最大高度（超出内部滚动） |
| `--ink-reader-outline-title-color` / `-size` / `-weight` / `-letter-spacing` / `-transform` | 主题弱化文字 / `12px` / `600` / `0.06em` / `uppercase` | 标题样式 |
| `--ink-reader-outline-count-color` / `-opacity` | 弱化文字 / `0.75` | 标题数量 |
| `--ink-reader-outline-list-gap` | `1px` | 列表项间距 |
| `--ink-reader-outline-item-bg` / `-color` | `transparent` / 次级文字 | 列表项默认 |
| `--ink-reader-outline-item-hover-bg` / `-hover-color` | `--ink-bg-subtle` / 主文字 | hover |
| `--ink-reader-outline-item-active-bg` / `-active-color` / `-active-weight` | `--ink-primary-soft` / `--ink-primary` / `600` | 当前章节激活态 |
| `--ink-reader-outline-item-padding` / `-radius` / `-size` / `-weight` / `-line-height` | `5px 10px` / `4px` / `13px` / `400` / `1.5` | 列表项排版 |
| `--ink-reader-outline-indent-base` / `--ink-reader-outline-indent` | `10px` / `14px` | 首层左缩进 / 每级递进缩进 |
| `--ink-reader-outline-level-1` ~ `-level-6` | `calc(...)` | 各层级左缩进（可逐级覆盖） |
| `--ink-reader-outline-empty-color` | 弱化文字 | 无标题提示色 |
| `--ink-reader-outline-focus-ring` | `--ink-primary` | 键盘焦点轮廓色 |
| `--ink-reader-content-padding` | `36px 24px 88px` | 内容区留白 |
| `--ink-reader-heading-offset` | `20px` | 跳转标题时的滚动留白（`scroll-margin-top`） |

```css
/* 示例：悬浮卡片式、自定义缩进与激活色的大纲 */
ink-mark-reader {
  --ink-reader-outline-width: 220px;
  --ink-reader-outline-gap: 28px;
  --ink-reader-outline-bg: #ffffff;
  --ink-reader-outline-border: rgba(15, 23, 42, 0.08);
  --ink-reader-outline-border-width: 1px;
  --ink-reader-outline-radius: 12px;
  --ink-reader-outline-padding: 12px;
  --ink-reader-outline-sticky-top: 16px;
  --ink-reader-outline-item-radius: 8px;
  --ink-reader-outline-indent-base: 12px;
  --ink-reader-outline-indent: 18px;
  --ink-reader-outline-item-active-bg: #eef4ff;
  --ink-reader-outline-item-active-color: #0066ff;
}
```

### 2. `::part()`（页面全局 CSS）

阅读器对外暴露的 part：

- 布局：`shell`、`outline`、`outline-builtin`、`outline-head`、`outline-title`、`outline-count`、`outline-list`、`outline-item`、`outline-item-active`、`outline-empty`、`content`

```css
ink-mark-reader::part(outline) {
  background: #f8fafc;
  padding: 12px;
  border-radius: 12px;
}
ink-mark-reader::part(outline-item) {
  border-radius: 6px;
  letter-spacing: 0.01em;
}
ink-mark-reader::part(outline-item-active) {
  font-weight: 700;
}
```

> 注意：`::part()` 必须写在**页面全局 CSS / `<style>`** 中；Shadow DOM 内部的 `customCss` / `addStyle` 请使用内部类选择器（见下）。

### 3. `customCss` / `addStyle` + 自定义类名

内置大纲内部类名：`.ink-reader-outline`、`.ink-reader-outline-builtin`、`.ink-reader-outline-head`、`.ink-reader-outline-title`、`.ink-reader-outline-count`、`.ink-reader-outline-list`、`.ink-reader-outline-item`（激活时 `.is-active`）、`.ink-reader-outline-empty`，内容区为 `.ink-reader-content.ink-reading-host`。

```js
reader.configure({
  outline: {
    enabled: true,
    className: 'my-outline',
    itemClassName: 'my-outline-item',
    activeItemClassName: 'my-outline-item-active',
  },
  customCss: `
    .ink-reader-outline { gap: 10px; }
    .my-outline-item { font-size: 14px; }
    .my-outline-item-active { color: #0066ff; }
  `,
});

const off = reader.addStyle('.ink-reader-outline-item { border-radius: 999px; }');
// 卸载：off()
```

### 4. `outline.render(ctx)` 完全自定义 DOM

返回的元素/字符串会挂载在阅读器 light DOM 的 `slot="outline"` 容器中，可直接使用页面 CSS 自由设计布局与交互；每次激活章节变化会重新调用以更新高亮。

```js
reader.configure({
  outline: {
    enabled: true,
    mode: 'right',
    render: (ctx) => {
      const nav = document.createElement('nav');
      nav.className = 'my-outline'; // 页面 CSS 可自由样式化
      ctx.headings.forEach((heading, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = heading.text;
        button.dataset.level = String(heading.level);
        button.setAttribute('aria-current', index === ctx.activeIndex ? 'location' : 'false');
        button.addEventListener('click', () => ctx.select(index));
        nav.appendChild(button);
      });
      return nav;
    },
  },
});
```

`ctx` 包含：`headings`、`activeHeading`、`activeIndex`、`content`、`reader`、`select(target)`。

### 5. 手动 `slot="outline"` 大纲

可以直接把自定义大纲放在 `<ink-mark-reader>` 的 light DOM 中并声明 `slot="outline"`，内置大纲会自动隐藏，样式完全由你的页面 CSS 控制；监听 `ink:outline-change` 同步激活项，调用 `reader.selectHeading(id)` / `scrollToHeading(id)` 跳转：

```html
<ink-mark-reader id="article">
  <nav slot="outline" class="my-outline">
    <button type="button" data-id="intro">简介</button>
    <button type="button" data-id="usage">用法</button>
  </nav>
</ink-mark-reader>
<script type="module">
  const { createReader } = await import('inkmark-editor/reader');
  const reader = document.querySelector('#article');
  reader.configure({
    content: markdownText,
    outline: { enabled: true, sticky: true },
  });
  await reader.whenRendered();

  const nav = reader.querySelector('.my-outline');
  nav.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-id]');
    if (button) reader.selectHeading(button.dataset.id);
  });
  reader.addEventListener('ink:outline-change', (event) => {
    nav.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('active', button.dataset.id === event.detail.heading?.id);
    });
  });
</script>
```

### 大纲对象配置

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `enabled` | `boolean` | `true` | 是否显示 |
| `mode` | `'left' \| 'right'` | `'left'` | 位于内容左侧或右侧 |
| `title` | `string` | 按 locale 取「大纲 / Contents」 | 标题文字 |
| `showCount` | `boolean` | `true` | 是否显示标题数量 |
| `minLevel` / `maxLevel` | `number` | `1` / `6` | 只显示指定层级范围的标题 |
| `sticky` | `boolean` | `true` | 是否随滚动吸顶（false 为静态排布） |
| `scrollBehavior` | `ScrollBehavior` | `'smooth'` | 跳转滚动行为（尊重 `prefers-reduced-motion`） |
| `className` / `itemClassName` / `activeItemClassName` | `string` | — | 供自定义 CSS 使用的额外类名 |
| `render` | `(ctx) => HTMLElement \| DocumentFragment \| string \| null` | — | 完全自定义大纲渲染 |
| `onSelect` | `(heading, index, reader) => void` | — | 点击/选择标题回调 |

## 主题与代码高亮

阅读器同样使用 `ink-theme-default` 与全部 `--ink-*` 主题变量（与编辑器共享主题体系）。自定义主题在页面全局 CSS 定义即可继承进 Shadow DOM：

```css
.my-reader-theme {
  --ink-primary: #2563eb;
  --ink-text: #0f172a;
  --ink-bg: #ffffff;
  --ink-reader-outline-item-active-bg: #e8f1ff;
}
```

```js
reader.configure({ theme: 'my-reader-theme' });
```

## 按需加载与 Tree Shaking

- 纯展示场景不要从主入口 `inkmark-editor` 引入（它包含 CodeMirror 与编辑器控制器），而是按需加载 `inkmark-editor/reader`：

```js
const { createReader } = await import('inkmark-editor/reader');
```

- 构建产物中 `dist/reader.js` 与主编辑器入口分离，且不包含 CodeMirror 相关代码；主入口也不会被自动加载。
- 若使用打包器代码分割，`import('inkmark-editor/reader')` 会生成独立 chunk，只在打开展示页/预览时加载。
- 仅需要 Markdown → HTML 字符串（不挂载 DOM / 无主题样式 / 无大纲）时，可继续使用更轻的 `inkmark-editor/renderer` 入口。
