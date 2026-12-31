---
description: 'InkMark 主题系统：内置默认主题、自定义主题 class、CSS 变量、customCss、addStyle 与 ::part() 样式钩子。'
---

# 主题系统与自定义 CSS

InkMark 的主题机制围绕「**顶层主题 class + CSS 变量**」设计，目标是：

1. 用户只需传入一个 class 名即可切换主题；
2. 每个主题 class 下的样式彼此独立，不会相互污染；
3. 切换 class 立即生效（无重建编辑器、无闪烁）；
4. 不暴露内部 DOM 结构也能完成绝大多数视觉定制。

## 工作原理

- `theme` 配置值会同时加到宿主元素 `<ink-mark>` 与内部根容器 `.ink-root` 上；
- 默认主题变量定义在 `src/styles/themes.css`（以 `.ink-theme-default { --ink-*: ... }` 形式），随组件一起内联到 Shadow DOM；
- 调用 `setTheme(next)` 时：移除旧 class、添加新 class，并派发 `theme-change` 事件；
- 自定义主题只需在你自己的全局 CSS 中定义同名 class 的 `--ink-*` 变量：class 加在宿主元素上，CSS 变量会自然继承进 Shadow DOM；
- 也可在 `customCss` 中写 `.my-theme { ... }`，它会被注入到 Shadow DOM 内部，直接命中 `.ink-root.my-theme`。

## 唯一内置主题：默认主题

组件**只内置一套默认主题**，不附带其他浅色、深色或护眼主题：

| class | 风格 |
|---|---|
| `ink-theme-default`（默认） | 清爽浅色、白色画布、蓝色强调（克制的语义色与语法高亮） |

不传 `theme` 时默认即为 `ink-theme-default`。需要其他风格（如深色、护眼、品牌色）时，请按下方方式**自定义主题 class**。

```js
editor.setTheme('my-dark');       // 使用自定义主题
editor.configure({ theme: 'my-dark' });
```

## 自定义主题 class（其他主题全部由用户自定义）

```css
/* 页面全局 CSS */
.brand-theme {
  --ink-color-scheme: dark; /* 让原生表单控件、选区与滚动条同步适配深色 */
  --ink-bg: #101923;
  --ink-bg-elevated: #162230;
  --ink-bg-subtle: rgba(120, 200, 255, 0.08);
  --ink-text: #e6f1fb;
  --ink-text-secondary: #a8c0d6;
  --ink-text-muted: #6f8aa3;
  --ink-border: rgba(120, 200, 255, 0.16);
  --ink-border-strong: rgba(120, 200, 255, 0.32);
  --ink-primary: #4cc9f0;
  --ink-primary-hover: #7ad8f5;
  --ink-primary-soft: rgba(76, 201, 240, 0.16);
  --ink-on-primary: #07131b;
  --ink-code-bg: #172433;
  --ink-code-text: #d5e8f7;
  --ink-inline-code-bg: rgba(120, 200, 255, 0.12);
  --ink-inline-code-text: #ffb3a7;
  --ink-quote-bg: rgba(76, 201, 240, 0.07);
  --ink-quote-border: #4cc9f0;
  --ink-mark-bg: rgba(255, 209, 102, 0.3);
  --ink-table-header-bg: #172433;
  --ink-table-border: rgba(120, 200, 255, 0.18);
  --ink-toolbar-bg: #121c27;
  --ink-panel-bg: #131e2a;
  --ink-shadow: 0 16px 44px rgba(0, 0, 0, 0.45);
  --ink-syn-keyword: #ff7b92;
  --ink-syn-string: #9ece6a;
  --ink-syn-comment: #6b8198;
  --ink-syn-number: #ff9e64;
  --ink-syn-type: #7dcfff;
  --ink-syn-function: #bb9af7;
  --ink-syn-property: #7aa2f7;
  --ink-syn-tag: #f7768e;
  --ink-syn-operator: #89ddff;
  --ink-syn-link: #7dcfff;
}
```

```js
editor.setTheme('brand-theme');
// 或者初始化时：
// <ink-mark theme="brand-theme"></ink-mark>
```

> 只需覆盖想改的变量，其余变量会使用 `var(--ink-xxx, fallback)` 的默认回退值（各组件 fallback 已统一为默认主题色值；阴影、遮罩、按钮前景色分别由 `--ink-shadow`、`--ink-backdrop`、`--ink-on-primary` 控制）。
>
> 除明确指定颜色的内容（标注类型色、彩色高亮、文件类型图标、语法高亮）外，编辑器内其余主题色均跟随 `--ink-*` 变量。完整变量列表见下方。

## 主题级样式与布局（不同主题不同布局）

主题不只是换色，也可以是**完全不同的布局**。当前主题名会同步到：

- `<ink-mark>` 宿主与内部 `.ink-root`：主题 class 与 `data-ink-theme`；
- 全部子组件宿主（工具栏、大纲、章节刻度、页脚、搜索面板、命令面板、AI 助手、斜杠菜单、选择器弹窗、右键菜单）：同步 `data-ink-theme` 属性（主题 class 只加在主宿主与 `.ink-root`，避免主题变量规则重置子组件上的局部变量覆盖）。

`customCss` / `addStyle` 的样式会注入主 Shadow DOM 与所有子组件 Shadow DOM，切换主题时只切换 class 与 `data-ink-theme`，不重建编辑器，因此同一份 CSS 中可以为每个主题写独立样式块：

```js
editor.configure({
  customCss: `
    .paper { --ink-bg: #fbf7ef; --ink-primary: #8a5a2b; --ink-toolbar-bg: #f6f1e6; }
    .compact { --ink-bg: #121820; --ink-text: #e8edf5; --ink-toolbar-bg: #141e28; }
    .magazine { --ink-bg: #fffdf8; --ink-primary: #7c3aed; }

    /* 紧凑主题：工具栏移到内容区下方并竖排，隐藏页脚与章节刻度 */
    :host([data-ink-theme="compact"]) .ink-main { flex-direction: column-reverse; }
    :host([data-ink-theme="compact"]) .toolbar {
      flex-direction: column;
      align-items: stretch;
      border-bottom: 0;
      border-top: 1px solid var(--ink-border);
    }
    :host([data-ink-theme="compact"]) .statusbar { display: none; }
    :host([data-ink-theme="compact"]) .outline-rail { display: none; }

    /* 杂志主题：大纲加宽、正文收窄、阅读区大留白、工具栏按钮更大 */
    :host([data-ink-theme="magazine"]) .ink-root {
      --ink-outline-width: 280px;
      --ink-content-width: 680px;
    }
    :host([data-ink-theme="magazine"]) .ink-reading-host { padding: 72px 0 128px; }
    :host([data-ink-theme="magazine"]) .toolbar-btn { width: 36px; height: 36px; }
  `,
});
```

- 子组件内部（工具栏/大纲/刻度/页脚/弹层等）请使用统一选择器 `:host([data-ink-theme="主题名"]) .内部类名`；主 Shadow DOM 也支持 `.主题名 .ink-xxx`。
- 页面全局 CSS 可用 `ink-mark.主题名::part(...)` 或 `ink-mark[data-ink-theme="主题名"]::part(...)`。
- 可随主题变化的布局/结构：主区域方向与顺序（`.ink-body` / `.ink-main` 的 `flex-direction` / `order`）、大纲与刻度位置/宽度/显隐、工具栏内部排列、页脚显隐与定位、阅读区留白、内容宽度、面板与弹层尺寸等。
- 需要同时切换功能性布局选项（`outlineMode`、`outlineCollapsed`、`toolbar`、`footer` 等）时，在切换主题时一并 `configure()` 即可；纯 CSS 布局差异会自动随 `setTheme()` 切换。

## 完整 CSS 变量列表

### 布局与字体

| 变量 | 说明 | 默认/回退 |
|---|---|---|
| `--ink-height` | 组件高度（:`host` 上生效） | `560px` |
| `--ink-font-sans` | 正文/界面字体栈 | 系统字体栈 |
| `--ink-font-mono` | 等宽字体栈 | 系统等宽字体栈 |
| `--ink-font-size` | 正文字号 | `16px` |
| `--ink-line-height` | 行高 | `1.8` |
| `--ink-content-width` | 正文最大宽度 | `820px` |
| `--ink-outline-width` | 大纲宽度（配置项 `outlineWidth` 默认 `220px`） | `224px` |
| `--ink-toolbar-height` | 工具栏区域高度（含悬浮留白） | `52px` |
| `--ink-statusbar-height` | 状态栏高度 | `28px` |
| `--ink-radius-sm` / `--ink-radius` / `--ink-radius-lg` | 圆角梯度 | `7px / 10px / 14px` |
| `--ink-shadow` | 弹层阴影 | 柔和投影 |

### 颜色

| 变量 | 说明 |
|---|---|
| `--ink-bg` | 主背景 |
| `--ink-bg-elevated` | 浮层/卡片背景 |
| `--ink-bg-subtle` | 弱化背景（hover、标签、行内块） |
| `--ink-text` | 主文字 |
| `--ink-text-secondary` | 次级文字 |
| `--ink-text-muted` | 弱化/占位文字 |
| `--ink-border` | 常规边框 |
| `--ink-border-strong` | 强调边框 |
| `--ink-primary` / `--ink-primary-hover` / `--ink-primary-soft` / `--ink-on-primary` | 主强调色及状态 |
| `--ink-success` / `--ink-warning` / `--ink-danger` | 语义色 |
| `--ink-toolbar-bg` / `--ink-panel-bg` | 工具栏悬浮条、侧栏背景 |
| `--ink-toolbar-radius` / `--ink-toolbar-shadow` / `--ink-toolbar-inset` | 工具栏悬浮条圆角（`8px`）/ 柔和淡阴影 / 区域四周留白（`6px 10px`） |
| `--ink-toolbar-btn-size` / `--ink-toolbar-btn-radius` / `--ink-toolbar-separator` | 工具栏按钮尺寸（默认 `30px`，容器查询压缩到 `28px` / `26px` / `22px`）/ 圆角（`4px`）/ 分组细分隔线颜色 |
| `--ink-active-line` | 当前行高亮背景 |
| `--ink-selection` | 选区背景 |
| `--ink-search-match` / `--ink-search-match-active` | 搜索命中/当前命中背景 |

### 内容块

| 变量 | 说明 |
|---|---|
| `--ink-block-radius` | 通用内容块圆角（默认 `6px`：文件卡片 / 目录 / Frontmatter / 嵌入 / 图片 / 图表预览等；所有内容块统一小圆角，不使用大圆角） |
| `--ink-code-bg` / `--ink-code-text` / `--ink-code-radius` | 代码块背景 / 文字 / 圆角（默认 `6px`） |
| `--ink-code-header-bg` / `--ink-code-border` / `--ink-code-lang` | 代码块顶部语言条背景 / 卡片边框 / 语言标签文字色 |
| `--ink-code-max-height` | 代码块代码区最大高度（默认 `420px`，超出后内部滚动） |
| `--ink-code-max-width` | 代码块最大宽度（默认 `100%`，超出后横向滚动） |
| `--ink-inline-code-bg` / `--ink-inline-code-text` | 行内代码背景/文字 |
| `--ink-quote-bg` / `--ink-quote-border` / `--ink-quote-color` / `--ink-quote-radius` | 引用块背景 / 左边框（默认 `#b9c8d6`）/ 文字颜色（默认 `#4a5866`）/ 圆角（默认 `6px`） |
| `--ink-mark-bg` | `==高亮==` 背景 |
| `--ink-video-block-bg` / `--ink-video-radius` / `--ink-video-bg` / `--ink-video-max-height`  / `--ink-video-accent` / `--ink-video-control-color` | 视频块外卡片淡背景（默认 `var(--ink-bg-subtle)`）/ 圆角（默认 `6px`）/ 播放器背景（`#0f172a`）/ 经 16:9 比例换算的最大高度上限（`560px`，即最大宽度 `calc(560px * 16 / 9)`）/ 进度条与音量强调色（默认 `color-mix(in srgb, var(--ink-primary) 55%, #ffffff)`）/ 底部控制条文字与图标色（默认 `rgba(255, 255, 255, 0.94)`） |
| `--ink-table-header-bg` / `--ink-table-border` / `--ink-table-radius` | 表格表头 / 边框 / 圆角（默认 `6px`） |
| `--ink-block-space` / `--ink-block-space-sm` | 各类内容块上下间距基准（默认 `0.75em` / `0.5em`；实时预览用 padding 实现，阅读模式用 margin 实现） |
| `--ink-paragraph-gap` | 正文段落上下间距（默认 `1.2em`）：阅读模式为 `p` 上下 margin；编辑模式为顶层段落首行 `padding-top` / 末行 `padding-bottom`（各 `1/3`，叠加 Markdown 空行）；引用/标注内段落保持紧凑 |
| `--ink-image-radius` / `--ink-image-block-bg` / `--ink-image-max-height` | 图片块圆角（默认 `6px`）/ 图片块淡背景（默认 `var(--ink-bg-subtle)`）/ 图片最大高度（默认 `560px`） |
| `--ink-outline-bg` | 默认主题大纲侧栏背景（默认 `#fafbfc`） |
| `--ink-title-color` / `--ink-title-placeholder` / `--ink-title-font-size` / `--ink-title-weight` | 文章标题块文字颜色 / 占位文字颜色 / 标题字号（默认 `1.75 × --ink-font-size`）/ 字重（默认 `700`） |
| `--ink-article-divider` | 标题区 / 摘要区 / 正文之间的 1px 分隔线颜色（默认 `rgba(15, 23, 42, 0.06)`，极淡） |
| `--ink-abstract-color` / `--ink-abstract-placeholder` / `--ink-abstract-font-size` / `--ink-abstract-weight` / `--ink-abstract-max-height` | 文章摘要区文字颜色 / 占位色 / 字号（默认 `14px`）/ 字重 / 最大高度（默认 `220px`，超出内部滚动） |
| `--ink-abstract-collapsed-height` / `--ink-abstract-toggle-color` | 摘要区收起态高度（默认 `3.5em`，约两行）/ 悬浮在右下角的「展开 / 收起」按钮文字色（默认 `--ink-text-muted`，hover 走 `--ink-primary`） |
| `--ink-callout-note` / `-abstract` / `-info` / `-todo` / `-tip` / `-success` / `-question` / `-warning` / `-failure` / `-danger` / `-bug` / `-example` / `-quote` / `-important` / `-caution` | 标注各类型主色 |

### AI 助手（对话弹窗）

| 变量 | 说明 |
|---|---|
| `--ink-ai-dialog-width` / `-height` | 对话弹窗宽（默认 `404px`）/ 高（默认 `580px`），始终不超过编辑器可视区域 |
| `--ink-ai-dialog-min-width` / `--ink-ai-dialog-min-height` | 悬浮弹窗最小宽（默认 `320px`）/ 最小高（默认 `360px`），拖拽缩小与持久化校验均受此限制（视口更小时自动不超过 `100% - 24px`） |
| `--ink-ai-dock-min-width` / `--ink-ai-dock-max-width` | 左右停靠侧栏最小/最大宽度（默认 `320px` / `640px`），拖拽内侧分隔线调整并受此限制，同时保证编辑区至少保留 `240px` |
| `--ink-ai-dialog-bg` / `-radius` / `-shadow` | 对话弹窗背景 / 小圆角（默认 `6px`，无边框）/ 阴影（含顶部上向阴影，避免与背景融在一起） |
| `--ink-ai-head-bg` / `--ink-ai-head-border` | 弹窗头部背景 / 底部淡分隔线 |
| `--ink-ai-title-color` | 头部标题文字色 |
| `--ink-ai-messages-gap` / `--ink-ai-messages-bg` | 消息间距（默认 `12px`；消息气泡下方固定展示时间行，悬浮操作按钮/复制反馈不改变布局高度）/ 消息区域背景 |
| `--ink-ai-empty-icon-color` / `-empty-icon-bg` | 空状态图标色 / 底色 |
| `--ink-ai-assistant-avatar-bg` / `-color` | 助手消息头像底色 / 图标色 |
| `--ink-ai-user-bubble-bg` / `-color` / `-radius` | 用户消息气泡背景 / 文字色 / 小圆角 |
| `--ink-ai-assistant-bubble-bg` / `-radius` | 助手消息气泡背景 / 小圆角（无边框） |
| `--ink-ai-caret` | 流式输出光标颜色 |
| `--ink-ai-action-bg` / `-color` / `-radius` | 消息气泡下方操作按钮背景（默认 `transparent`，hover 主色浅底）/ 文字色（默认弱化文字色）/ 小圆角；用户消息与 AI 消息下方操作栏默认隐藏，悬浮消息气泡或聚焦时显示（用户消息为复制按钮，AI 消息为复制/替换选区/插入光标/追加文末）；复制成功后图标变绿色对勾（`--ink-success`）约 1.5s 后恢复 |
| `--ink-ai-chip-bg` / `-color` / `-hover-color` / `-hover-bg` / `-radius` | 快捷指令按钮背景（默认 `var(--ink-bg-subtle)` 浅色底，hover 主色浅底）/ 文字色（默认次级文字色）/ hover / 小圆角 |
| `--ink-ai-input-bg` / `-radius` / `-focus-bg` / `-shadow` / `-focus-shadow` | 输入卡片背景 / 圆角（默认 `10px`，默认无边框）/ 聚焦背景 / 默认悬浮投影（无边框，上重下轻：上方 `0 -8px 22px -8px .05` + 下方 `0 4px 10px -6px .1` + 四周 `0 0 18px 0 .08`（左右环境阴影））/ 聚焦时的 1px 主色边框（inset）+ 柔和外光晕 + 与默认态相同的上下悬浮阴影（内部为上方输入区 + 下方工具栏布局） |
| `--ink-ai-send-bg` / `-hover-bg` / `-color` / `-radius` / `-shadow` / `-hover-shadow` | 发送按钮（30px 方形图标按钮）背景 / hover 背景 / 图标色 / 小圆角（默认 `6px`）/ 阴影 / hover 阴影 |

### 选择器 / 输入弹窗（pickers）

| 变量 | 说明 |
|---|---|
| `--ink-picker-bg` / `-border` / `-radius` / `-shadow` | 弹窗容器（默认回退到 `--ink-overlay-*`，无边框、圆角 `6px`） |
| `--ink-picker-input-bg` / `-border` / `-color` / `-radius` | 搜索 / 输入框（默认无边框、浅灰填充背景、圆角 `4px`） |
| `--ink-picker-cell-border` / `-radius` / `-active-bg` / `-active-border` | 表格尺寸选择格子（默认无边框、圆角 `3px`、选中项为主色实心） |
| `--ink-picker-btn-bg` / `-border` / `-color` / `-radius` / `-hover-bg` | 普通按钮（默认无边框、浅灰填充、圆角 `4px`） |
| `--ink-picker-primary-bg` / `-color` / `-hover-bg` | 主按钮（确定 / 插入） |
| `--ink-emoji-panel-width` / `--ink-emoji-panel-max-height` | 表情选择器面板宽度（默认 `500px`）/ 最大高度（默认 `560px`，内部网格滚动） |
| `--ink-emoji-cell-size` | 表情网格单元高度（默认 `44px`，500px 面板下自适应 9 列） |
| `--ink-emoji-image-size` | 行内图片表情（`@emoji[名称](图片地址)`）最大高度（默认 `1.6em`，实时预览与阅读模式共用） |

### 纯展示阅读器（`ink-mark-reader`）

| 变量 | 说明 |
|---|---|
| `--ink-reader-bg` / `--ink-reader-content-padding` / `--ink-reader-heading-offset` | 阅读器背景 / 内容区留白（`36px 24px 88px`）/ 标题跳转留白（`20px`） |
| `--ink-reader-outline-width` / `--ink-reader-outline-gap` | 大纲列宽（`240px`）/ 与内容间距（`32px`） |
| `--ink-reader-outline-bg` / `-border` / `-border-width` / `-radius` / `-padding` | 大纲容器背景 / 边框 / 边框宽度 / 圆角 / 内边距 |
| `--ink-reader-outline-sticky-top` / `-max-height` | 吸顶偏移 / 最大高度 |
| `--ink-reader-outline-title-*` / `-count-*` | 大纲标题与数量的颜色、字号、字重、字距、大小写等 |
| `--ink-reader-outline-item-bg` / `-color` / `-hover-bg` / `-hover-color` / `-active-bg` / `-active-color` / `-active-weight` | 大纲项默认 / hover / 激活态 |
| `--ink-reader-outline-item-padding` / `-radius` / `-size` / `-weight` / `-line-height` | 大纲项排版与圆角 |
| `--ink-reader-outline-indent-base` / `--ink-reader-outline-indent` / `--ink-reader-outline-level-1` ~ `-level-6` | 首层缩进 / 每级缩进 / 各层级独立缩进 |
| `--ink-reader-outline-empty-color` / `-focus-ring` | 空状态文字色 / 键盘焦点环色 |
| `--ink-reader-height` / `--ink-reader-min-height` | 阅读器高度（默认 `auto` 页面滚动；设为固定高度或 `100%` 开启内部滚动）/ 最小高度 |

> 大纲样式还可通过 `::part(outline / outline-head / outline-title / outline-count / outline-list / outline-item / outline-item-active / outline-empty)`、`customCss`/`addStyle`、`outline.className/itemClassName/activeItemClassName`、`outline.render` 或手动 `slot="outline"` 完全自定义。详见 [纯展示阅读器 Reader](/guide/reader#实时联动大纲与样式定制)。

### 语法高亮与代码（Reading / Source / Live 共用）

| 变量 | 说明 |
|---|---|
| `--ink-syn-keyword` | 关键字 |
| `--ink-syn-string` | 字符串 |
| `--ink-syn-comment` | 注释 |
| `--ink-syn-number` | 数字/布尔/字面量 |
| `--ink-syn-type` | 类型/类名 |
| `--ink-syn-function` | 函数 |
| `--ink-syn-property` | 属性 |
| `--ink-syn-tag` | HTML 标签 |
| `--ink-syn-operator` | 运算符/标点 |
| `--ink-syn-meta` | 元信息/预处理 |
| `--ink-syn-heading` | Markdown 标题 |
| `--ink-syn-link` | 链接 |

## customCss 注入

```js
editor.configure({
  customCss: `
    .ink-root { --ink-content-width: 760px; }
    .ink-reading-host h1 { letter-spacing: -0.02em; }
    .ink-root .cm-line { padding-left: 32px; padding-right: 32px; }
  `,
});
```

`customCss` 会被注入到主 Shadow DOM 与全部子组件 Shadow DOM 中（独立构造样式表，优先级高于内置样式），因此可以直接写各界面块的选择器：

```js
editor.configure({
  customCss: `
    .ink-root { --ink-content-width: 760px; }
    .toolbar { border-bottom-style: dashed; }
    .toolbar-btn { border-radius: 8px; }
    .outline-item { letter-spacing: 0.01em; }
    .statusbar { background: #f6f3ea; }
    .palette { border-radius: 18px; }
  `,
});
```

## 按界面块运行时注入：`addStyle(css, target?)`

每个界面块都提供按块分组的 `--ink-*` 变量（工具栏 `--ink-toolbar-*`、大纲 `--ink-outline-*`、章节刻度 `--ink-rail-*`、页脚 `--ink-statusbar-*`、搜索 `--ink-search-*`、命令面板 `--ink-palette-*`、AI `--ink-ai-*`、斜杠菜单 `--ink-slash-*`、选择器弹窗 `--ink-picker-*`、右键菜单 `--ink-menu-*`、块手柄 `--ink-block-*` 等），并支持运行时向指定块注入任意 CSS：

```js
// 默认注入主 Shadow DOM + 全部子组件 Shadow DOM
const offAll = editor.addStyle(`
  .toolbar-btn { width: 34px; height: 34px; }
  .outline-item.active { font-weight: 700; }
`);

// 只作用于某个界面块（字符串或数组）
const off = editor.addStyle('.statusbar { letter-spacing: 0.02em; }', 'statusbar');
const offPopups = editor.addStyle('.picker-panel { border-radius: 18px; }', ['pickers', 'context-menu']);

// 取消注入，恢复默认样式
off();
```

`target` 可选值：`'all'`（默认）、`'root'`、`'toolbar'`、`'outline'`、`'outline-rail'`、`'statusbar'`、`'search'`、`'command-palette'`、`'ai'`、`'slash'`、`'pickers'`、`'context-menu'`。返回值为取消函数；宿主元素 `<ink-mark>` 上同样提供 `addStyle(css, target?)`。插件中使用 `ctx.addStyle(css, target?)`。

## ::part() 样式钩子

组件暴露以下 `part`，可以在全局 CSS 中通过 `ink-mark::part(xxx)` 定制（子组件内部部件已通过 `exportparts` 导出）：

- 主结构：`root`、`body`、`outline-pane`、`outline-backdrop`、`outline`、`outline-reveal`、`main`、`toolbar`、`outline-rail`、`title-block`、`title-input`、`abstract-block`、`abstract-input`、`abstract-toggle-row`、`abstract-toggle`、`editor`、`reading`、`ai`、`statusbar`、`search`、`command-palette`、`slash`、`emoji-picker`、`table-picker`、`prompt-dialog`、`context-menu`、`code-lang-menu`
- 子部件：`outline-root`、`outline-head`、`outline-count`、`outline-list`、`outline-item`、`outline-empty`、`toolbar-root`、`toolbar-accessory-left`、`toolbar-accessory-right`、`toolbar-scroll`、`toolbar-inner`、`toolbar-group`、`toolbar-btn`、`toolbar-sep`、`toolbar-menu`、`toolbar-menu-item`、`rail-root`、`rail-toolbar`、`rail-panel`、`rail-item`、`rail-tick`、`rail-tip`、`rail-launcher`、`rail-menu`、`rail-menu-item`、`statusbar-root`、`statusbar-left`、`statusbar-right`、`statusbar-dot`、`statusbar-text`、`statusbar-badge`、`statusbar-item`、`statusbar-custom`、`search-panel`、`search-row`、`search-input`、`replace-row`、`replace-input`、`search-btn`、`search-count`、`command-palette-backdrop`、`palette`、`palette-search`、`palette-input`、`palette-list`、`palette-item`、`palette-empty`、`palette-foot`、`ai-panel`、`ai-dialog`、`ai-head`、`ai-messages`、`ai-prompts`、`ai-composer`、`ai-input`、`ai-send`、`ai-msg`、`ai-msg-content`、`ai-msg-action`、`ai-prompt-chip`、`ai-dock`、`ai-dock-left`、`ai-full-translate`、`ai-full-summarize`、`ai-new`、`ai-close`、`slash-menu`、`slash-item`、`picker-backdrop`、`picker-panel`、`picker-title`、`picker-close`、`picker-input`、`picker-btn`、`emoji-tabs-wrap`、`emoji-tabs`、`emoji-tab`、`emoji-tabs-arrow`、`emoji-grid`、`emoji-item`、`emoji-footer`、`table-grid`、`table-cell`、`prompt-actions`、`context-menu-root`、`context-item`、`context-quick-item`、`context-sep`

```css
ink-mark::part(root) {
  border-radius: 0;
  border: none;
}
ink-mark::part(toolbar) {
  border-bottom-style: dashed;
}
ink-mark::part(palette) {
  border-radius: 18px;
}
ink-mark::part(toolbar-btn) {
  border-radius: 8px;
}
```

> Shadow DOM 内组件自身规则的优先级高于外部普通 `::part()` 声明；覆盖组件已直接设置的属性时请加 `!important`，或优先使用对应的 `--ink-*` 变量 / `editor.addStyle(css, target)`。

## 主题切换的即时性

- 切换主题不重建编辑器、不重载内容；
- 主题 class 切换后 CSS 变量立即生效；阅读模式会在主题切换后重新渲染 Mermaid 以匹配新主题；
- 主题独立：内置的 `.ink-theme-default` 与每个自定义主题 class 只声明自己的变量，互不依赖；自定义 class 也只需声明一次。

## 调试技巧

在浏览器控制台检查 `.ink-root` 上生效的 CSS 变量：

```js
const root = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-root');
getComputedStyle(root).getPropertyValue('--ink-primary');
```

主题切换时监听事件：

```js
editor.on('theme-change', ({ theme, previous }) => console.log(previous, '→', theme));
```
