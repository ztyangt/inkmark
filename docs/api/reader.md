---
description: 'inkmark-editor/reader 纯展示阅读器入口的导出清单、InkMarkReaderElement API、事件与 CSS Part。'
---

# 纯展示阅读器（`inkmark-editor/reader`）

独立按需加载的纯展示渲染入口，不包含 CodeMirror 或编辑器控制器。完整使用说明与大纲定制示例见 [纯展示阅读器 Reader](/guide/reader)。

## 导入

```ts
// 动态按需加载（推荐：独立 chunk，不进入主编辑器包）
const { createReader } = await import('inkmark-editor/reader');
```

```ts
// 或静态导入（导入即自动注册 <ink-mark-reader>）
import {
  createReader,
  registerReaderElement,
  InkMarkReaderElement,
  INK_MARK_READER_TAG,
} from 'inkmark-editor/reader';

import type {
  InkMarkReaderOptions,
  InkMarkReaderOutlineOptions,
  InkMarkReaderOutlineRenderContext,
  InkMarkReaderScrollOptions,
  InkMarkCustomBlockDefinition,
  InkMarkCustomBlockMatchContext,
  InkMarkCustomBlockRenderContext,
} from 'inkmark-editor/reader';
```

## 导出

| 导出 | 类型 | 说明 |
|---|---|---|
| `createReader(container, options?)` | 函数 | 创建 `<ink-mark-reader>`、应用配置并挂载到容器（DOM 元素或选择器），返回阅读器元素 |
| `registerReaderElement()` / `defineReaderElement()` | 函数 | 注册 `<ink-mark-reader>` 自定义元素 |
| `InkMarkReaderElement` | 类 | 纯展示阅读器元素，继承 `HTMLElement`（Node/SSR 下为安全基类） |
| `INK_MARK_READER_TAG` | `'ink-mark-reader'` | 自定义元素标签名 |
| `InkMarkReaderOptions` | 类型 | 阅读器配置 |
| `InkMarkReaderOutlineOptions` | 类型 | 实时联动大纲配置 |
| `InkMarkReaderOutlineRenderContext` | 类型 | `outline.render` 回调上下文 |
| `InkMarkReaderScrollOptions` | 类型 | `scrollToHeading` 滚动选项 |
| `InkMarkCustomBlockDefinition` / `InkMarkCustomBlockMatchContext` / `InkMarkCustomBlockRenderContext` | 类型 | 自定义内容块定义与上下文（从主入口 `inkmark-editor` 透传，便于 reader 类型标注） |

## `InkMarkReaderElement`

### 属性与方法

| 成员 | 说明 |
|---|---|
| `content` | 当前 Markdown 内容（getter/setter；写入触发重新渲染） |
| `theme` / `locale` | 当前主题 class / 界面语言（getter/setter） |
| `configure(options: InkMarkReaderOptions)` | 局部更新配置；`customBlocks` 变化会重建渲染器与 DOMPurify 放行列表并重新渲染 |
| `setContent(content): Promise<void>` | 设置内容并等待渲染完成 |
| `getContent(): string` | 读取当前 Markdown 原文 |
| `refresh(): Promise<void>` | 重新渲染 |
| `whenRendered(): Promise<void>` | 等待当前渲染（含大文档分块渐进渲染）完成 |
| `getHeadings(): InkMarkHeading[]` | 全文标题列表（`level / text / pos / id`） |
| `getActiveHeading()` / `getActiveHeadingIndex()` | 当前滚动激活标题 / 索引 |
| `scrollToHeading(target, options?)` | 滚动到标题（索引 / 标题 id / 文本 / `InkMarkHeading`） |
| `selectHeading(target, event?)` | 选择标题：触发回调与 `ink:heading-click` 并跳转 |
| `getOutline()` | 当前生效的大纲配置副本 |
| `addStyle(css): () => void` | 向 Shadow DOM 追加自定义 CSS，返回卸载函数 |
| `destroy()` | 销毁监听、中止渲染并释放资源 |

### 自定义内容块

`createReader(container, { customBlocks })` / `configure({ customBlocks })` 可传入与编辑器 `ctx.registerCustomBlock` 相同的 `InkMarkCustomBlockDefinition[]`：

```js
const cardBlock = {
  name: 'card',
  match: (line) => line.startsWith(':::card '),
  endLine: (start, lines) => {
    for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
    return -1;
  },
  allowedTags: ['my-card'],
  renderReading: (ctx) => `<my-card>${ctx.lines[0].slice(7)}</my-card>`,
};

const reader = createReader('#article', {
  content: markdown,
  customBlocks: [cardBlock],
});
await reader.whenRendered();
```

纯展示场景下渲染上下文 `mode` 为 `'reading'`、`readOnly` 为 `true`、`editor` 为 `undefined`、`update()` 被忽略，`refresh()` 会重新渲染当前内容；`renderReading` 优先，未提供时回退到 `render`（元素会被序列化为 `outerHTML`，事件监听不会保留）。

### HTML 属性

`content`、`theme`、`locale`、`outline`（`false` / `true` / `left` / `right`）、`outline-mode`、`outline-title`、`justify`、`highlight-code`、`custom-css`。

### 事件（`CustomEvent`，`bubbles: true, composed: true`）

| 事件 | `detail` |
|---|---|
| `ink:render` | `{ headings, content }` |
| `ink:outline-change` | `{ heading: InkMarkHeading \| null, index: number, headings: InkMarkHeading[] }` |
| `ink:heading-click` | `{ heading: InkMarkHeading, index: number, event: Event \| null }` |

### CSS Part

`shell`、`outline`、`outline-builtin`、`outline-head`、`outline-title`、`outline-count`、`outline-list`、`outline-item`、`outline-item-active`、`outline-empty`、`content`。
