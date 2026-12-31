# InkMark 自定义样式：API、CSS 变量与 ::part()

InkMark 的**每一个界面块**（布局外壳、工具栏、大纲、章节刻度、页脚、搜索、命令面板、AI 助手、斜杠菜单、选择器弹窗、右键菜单、块手柄、内容块）都提供三层自定义方式，可单独使用或组合使用：

| 方式 | 适合场景 | 写法 |
|---|---|---|
| **主题 class + `--ink-*` 变量** | 换肤 / 调整颜色、圆角、间距、尺寸 | 全局 CSS 或 `customCss` 中写 `.my-theme { --ink-toolbar-bg: ...; }` |
| **`addStyle(css, target?)`** | 运行时动态注入、按界面块精确覆盖内部结构样式 | `const off = editor.addStyle('.toolbar-btn { ... }', 'toolbar')` |
| **`configure({ customCss })`** | 随配置一起持久化的静态覆盖样式 | `editor.configure({ customCss: '.outline-item.active { ... }' })` |
| **`::part()`** | 从页面全局 CSS 直接命中指定块（仅调整该元素本身） | `ink-mark::part(palette) { ... }` |

> 插件内使用 `ctx.addStyle(css, target?)`，与 `editor.addStyle` 完全一致。

## 0. 主题级样式与布局（不同主题不同外观/布局）

主题不只是换颜色：**每个主题可以拥有完全不同的样式和布局**。InkMark 会把当前主题名同步到：

- `<ink-mark>` 宿主与内部 `.ink-root`：主题 class（`theme` 传入的名字）与 `data-ink-theme` 属性；
- **全部子组件宿主**（`ink-toolbar`、`ink-outline`、`ink-outline-rail`、`ink-status-bar`、`ink-search-panel`、`ink-command-palette`、`ink-ai-panel`、`ink-slash-menu`、表情/表格/输入弹窗、`ink-context-menu`）：同步 `data-ink-theme` 属性（主题 class 只加在主宿主与 `.ink-root`，不会加到子组件宿主，避免主题变量规则重置子组件上的局部覆盖）。

切换主题（`setTheme()` / `configure({ theme })`）只切换 class（主宿主/`.ink-root`）与 `data-ink-theme`，不重建编辑器。`customCss` 和 `addStyle` 的 CSS 会注入主 Shadow DOM 与所有子组件 Shadow DOM，因此用**统一的主题作用域选择器**即可让规则只对当前主题生效：

```css
/* 主 Shadow DOM（编辑区/阅读区/布局外壳）：.主题名 或 :host([data-ink-theme="主题名"]) 均可 */
.magazine .ink-main { flex-direction: row-reverse; }
:host([data-ink-theme="magazine"]) .ink-reading-host { padding: 64px 0 120px; }

/* 子组件内部（工具栏/大纲/刻度/页脚/弹层……）：统一用 :host([data-ink-theme="主题名"]) */
:host([data-ink-theme="magazine"]) .toolbar { flex-wrap: wrap; justify-content: center; }
:host([data-ink-theme="magazine"]) .outline { background: transparent; }
:host([data-ink-theme="magazine"]) .statusbar { display: none; }
```

**页面全局 CSS** 也可以用宿主上的主题 class / `data-ink-theme` 选择导出的 `::part()`：

```css
ink-mark.magazine::part(outline-item) { border-radius: 999px !important; }
ink-mark[data-ink-theme="compact"]::part(toolbar-root) { border-bottom: 0 !important; }
```

### 不同主题不同布局示例

```js
editor.configure({
  customCss: `
    /* 主题一：经典纸面（默认布局，仅换色） */
    .paper { --ink-bg: #fbf7ef; --ink-toolbar-bg: #f6f1e6; --ink-primary: #8a5a2b; }

    /* 主题二：紧凑写作——工具栏移到内容下方并竖排，隐藏页脚与刻度 */
    .compact { --ink-toolbar-bg: rgb(20, 30, 40); --ink-text: #e8edf5; --ink-bg: #121820; }
    :host([data-ink-theme="compact"]) .ink-main { flex-direction: column-reverse; }
    :host([data-ink-theme="compact"]) .toolbar {
      flex-direction: column;
      align-items: stretch;
      border-bottom: 0;
      border-top: 1px solid var(--ink-border);
    }
    :host([data-ink-theme="compact"]) .statusbar { display: none; }
    :host([data-ink-theme="compact"]) .outline-rail { display: none; }

    /* 主题三：杂志排版——大纲靠右加宽、阅读区大留白、内容宽度收窄 */
    :host([data-ink-theme="magazine"]) .ink-root { --ink-outline-width: 280px; --ink-content-width: 680px; }
    :host([data-ink-theme="magazine"]) .ink-reading-host { padding: 72px 0 128px; }
    :host([data-ink-theme="magazine"]) .outline-item { letter-spacing: 0.02em; }
  `,
});
```

可随主题改变的布局/结构样式包括：主区域方向与子块顺序（`.ink-body` / `.ink-main` 的 `flex-direction`、`order`）、大纲/刻度显示位置与宽度、工具栏内部排列（`.toolbar` 的 `flex-direction`、`flex-wrap`）、页脚的显示与定位（`.statusbar`）、阅读区留白与内容宽度、各类弹层与面板尺寸等。需要同时改变功能性布局选项（如 `outlineMode`、`toolbar`、`footer` 列表）时，在应用层切换主题时一并调用 `configure()` 即可。

> 注意：`customCss` / `addStyle` 中的普通 `.主题名 .toolbar` 选择器在子组件 Shadow DOM 内不会匹配宿主 class，请使用上面的 `:host([data-ink-theme="主题名"]) ...`（主 `.ink-root` 内也支持 `.主题名 ...`）。

## 1. 运行时样式 API：`editor.addStyle(css, target?)`

```js
// 默认 target = 'all'：注入主 Shadow DOM + 全部子组件 Shadow DOM
const off = editor.addStyle(`
  .toolbar { background: linear-gradient(180deg, #fff, #f7f9fc); }
  .outline-item.active { font-weight: 700; }
  .statusbar { letter-spacing: 0.02em; }
`);

// 限定只作用于某个界面块（字符串或数组）
const offToolbar = editor.addStyle('.toolbar-btn { width: 34px; height: 34px; }', 'toolbar');
const offPopup = editor.addStyle(
  '.picker-panel { border-radius: 18px; } .ctx-item { padding: 8px 12px; }',
  ['pickers', 'context-menu'],
);

// 取消注入，恢复默认样式
off();
offToolbar();
offPopup();
```

- 返回值是取消函数；可随时调用，卸载后对应样式表会从所有受影响的 ShadowRoot 中精确移除。
- 注入的样式优先级高于内置样式（追加在基础样式之后），同样高于 `customCss`。
- 宿主元素 `<ink-mark>` 上也有同名方法：`el.addStyle(css, target?)`。
- 选择器直接写目标块内部的类名即可，**不需要** `:host` 或 `!important`。例如 `'toolbar'` 作用域下写 `.toolbar-btn {}`。

### `target` 作用域一览

| `target` | 作用范围 | 常用选择器 / part |
|---|---|---|
| `'all'`（默认） | 下列全部 | — |
| `'root'` | 主 Shadow DOM：编辑区、阅读区、块手柄、块菜单、Markdown 渲染内容 | `.ink-root`、`.cm-editor`、`.cm-line`、`.ink-reading-host`、`.ink-block-handle`、`.ink-block-menu`、`.ink-callout-line`、`.ink-table-card`、`.ink-custom-block[data-custom-block="…"]`… |
| `'toolbar'` | 顶部工具栏 `<ink-toolbar>` | `.toolbar`、`.toolbar-btn`、`.toolbar-sep`、`.toolbar-menu`、`.toolbar-menu-item` |
| `'outline'` | 大纲侧栏 `<ink-outline>` | `.outline`、`.outline-item`、`.outline-item.active`、`.outline-head`、`.outline-empty` |
| `'outline-rail'` | 章节刻度条 `<ink-outline-rail>` | `.outline-rail`、`.outline-rail-item`、`.outline-rail-tick`、`.outline-rail-tip`、`.outline-rail-menu` |
| `'statusbar'` | 底部页脚 `<ink-status-bar>` | `.statusbar`、`.status-badge`、`.status-item`、`.status-custom-item` |
| `'search'` | 搜索 / 替换面板 `<ink-search-panel>` | `.search-panel`、`.search-input`、`.replace-input`、`.icon-btn`、`.text-btn`、`.search-count` |
| `'command-palette'` | 命令面板 `<ink-command-palette>` | `.palette-backdrop`、`.palette`、`.palette-search`、`.palette-input`、`.palette-item`、`.palette-foot` |
| `'ai'` | AI 助手对话弹窗 `<ink-ai-panel>` | `.ai-dialog`（`.ai-panel`）、`.ai-head`、`.ai-empty`、`.ai-prompts`、`.ai-msg`、`.ai-msg-content`、`.ai-msg-actions`、`.ai-input-wrap`、`.ai-input`、`.ai-input-toolbar`、`.ai-send`、`.ai-prompt-chip` |
| `'slash'` | 斜杠命令菜单 `<ink-slash-menu>` | `.slash-menu`、`.slash-item`、`.slash-label`、`.slash-desc` |
| `'pickers'` | 表情 / 表格 / 文本输入弹窗 | `.picker-backdrop`、`.picker-panel`、`.emoji-panel`、`.emoji-tabs-wrap`、`.emoji-tabs`、`.emoji-tab`、`.emoji-tabs-arrow`、`.emoji-item`、`.emoji-footer`、`.table-cell`、`.picker-input`、`.picker-btn` |
| `'context-menu'` | 右键菜单 `<ink-context-menu>` | `.ctx-menu`、`.ctx-item`、`.ctx-quick-item`、`.ctx-sep` |

### `customCss` 同样覆盖全部界面块

`editor.configure({ customCss: '...' })` 会同时注入主 Shadow DOM 与所有子组件 Shadow DOM，因此可以直接写：

```js
editor.configure({
  customCss: `
    .ink-root { --ink-content-width: 760px; }
    .toolbar { border-bottom-style: dashed; }
    .outline-item { letter-spacing: 0.01em; }
    .statusbar { background: #f6f3ea; }
    .palette { border-radius: 18px; }
  `,
});
```

> 修改主题色仍建议写在顶层主题 class（CSS 变量会自然继承进所有 Shadow DOM）；`customCss` / `addStyle` 适合覆盖结构样式。

## 2. 按界面块自定义 CSS 变量

所有变量都可以在顶层主题 class、组件宿主或 `customCss` 的 `.ink-root` 上声明。下面按界面块列出；未列出的通用变量见末尾「通用变量」。

### 布局外壳与留白

| 变量 | 说明 | 默认 |
|---|---|---|
| `--ink-root-bg` / `--ink-root-color` | 根容器背景 / 文字 | `var(--ink-bg)` / `var(--ink-text)` |
| `--ink-root-border` / `--ink-root-border-width` / `--ink-root-radius` | 根容器边框 / 边框宽度 / 圆角 | `var(--ink-border)` / `1px` / `var(--ink-radius-lg)` |
| `--ink-main-bg` | 主编辑列背景 | `var(--ink-bg)` |
| `--ink-reading-bg` / `--ink-reading-color` / `--ink-reading-padding` | 阅读区背景 / 文字 / 内边距 | `var(--ink-main-bg)` / `var(--ink-text)` / `36px 0 88px` |
| `--ink-handle-gutter`、`--ink-rail-gutter` | 块手柄槽位（44px）与刻度槽位（44px）宽度 | `44px` |
| `--ink-outline-bg` / `--ink-outline-border` / `--ink-outline-head-border` | 大纲侧栏背景 / 边框 / 头部下边框 | `#fafbfc` / `var(--ink-border)` |
| `--ink-outline-float-bg` / `--ink-outline-float-border` / `--ink-outline-radius` / `--ink-outline-shadow` | 悬浮大纲与大纲浮层的背景 / 边框 / 圆角 / 阴影 | 见 `themes.css` |
| `--ink-outline-drawer-bg` / `--ink-outline-backdrop-bg` / `--ink-outline-backdrop-blur` | 小屏抽屉背景 / 遮罩颜色 / 遮罩模糊 | 见 `themes.css` |
| `--ink-outline-reveal-color` / `-hover-bg` / `-hover-color` | 工具栏隐藏时的大纲展开按钮 | 见 `themes.css` |

### 工具栏（toolbar）

| 变量 | 说明 |
|---|---|
| `--ink-toolbar-bg` / `--ink-toolbar-border` / `--ink-toolbar-border-width` | 悬浮条背景 / 边框 / 边框宽度（默认无边框） |
| `--ink-toolbar-radius` / `--ink-toolbar-shadow` | 悬浮条圆角（8px）/ 柔和淡阴影（默认最大透明度 0.04） |
| `--ink-toolbar-inset` / `--ink-toolbar-padding` / `--ink-toolbar-gap` | 工具栏区域四周留白（6px 10px）/ 条内边距（0 10px，窄屏 8/6/4px）/ 按钮间距（默认 5px，容器查询 4px / 2px / 0px） |
| `--ink-toolbar-height` | 工具栏区域高度（52px，含上下留白） |
| `--ink-toolbar-color` | 工具栏默认文字/图标色 |
| `--ink-toolbar-separator` | 分组细分隔线颜色（20px 高） |
| `--ink-toolbar-btn-size` / `--ink-toolbar-btn-radius` | 按钮尺寸（默认 30px，容器查询压缩到 28/26/22px）/ 圆角（4px） |
| `--ink-toolbar-btn-color` / `-hover-bg` / `-hover-color` | 按钮默认色 / hover 背景 / hover 文字 |
| `--ink-toolbar-focus-ring` | 键盘焦点轮廓色 |
| `--ink-toolbar-btn-active-bg` / `--ink-toolbar-btn-active-color` | 激活态背景 / 文字（含大纲展开/收起按钮） |
| `--ink-toolbar-menu-bg` / `-border` / `-radius` / `-shadow` / `-color` | 下拉子菜单（标题/格式/高亮颜色） |
| `--ink-toolbar-menu-hover-bg` / `--ink-toolbar-menu-active-color` | 子菜单 hover / 选中项文字 |

### 大纲（outline）

| 变量 | 说明 |
|---|---|
| `--ink-outline-width` | 大纲宽度（默认 `224px`，也由 `outlineWidth` 配置驱动） |
| `--ink-outline-title-color` | 大纲标题「大纲 / 数量」颜色 |
| `--ink-outline-list-padding` / `--ink-outline-item-padding` | 列表内边距 / 条目内边距 |
| `--ink-outline-item-color` / `--ink-outline-item-radius` | 条目文字色 / 圆角 |
| `--ink-outline-item-hover-bg` / `-hover-color` | 条目 hover |
| `--ink-outline-item-active-bg` / `-active-color` / `-active-weight` | 当前章节高亮（背景 / 文字 / 字重） |
| `--ink-outline-level1-color` / `--ink-outline-level1-weight` | 一级标题条目样式 |
| `--ink-outline-empty-color` | 「暂无标题」占位色 |

### 章节刻度（outline-rail）

| 变量 | 说明 |
|---|---|
| `--ink-rail-width` / `--ink-rail-offset` / `--ink-rail-max-height-margin` | 刻度容器宽度 / 距边偏移 / 上下最大高度留白 |
| `--ink-rail-tick-color` / `--ink-rail-tick-active-color` / `--ink-rail-hover-color` | 刻度线颜色 / 当前章节颜色 / hover 颜色 |
| `--ink-rail-tick-base` / `--ink-rail-tick-grow` | 刻度基础长度（12px）/ 波峰增长（8px） |
| `--ink-rail-border` / `--ink-rail-popover-bg` / `--ink-rail-popover-radius` / `--ink-rail-popover-shadow` | 提示浮层、展开面板与刻度菜单 |
| `--ink-rail-hover-bg` / `--ink-rail-panel-radius` | hover 背景 / 面板圆角 |
| `--ink-rail-popover-width` | 展开面板宽度（默认 272px） |

### 页脚 / 状态栏（statusbar）

| 变量 | 说明 |
|---|---|
| `--ink-statusbar-height` / `--ink-statusbar-padding` / `--ink-statusbar-gap` | 高度 / 左右内边距 / 元素间距 |
| `--ink-statusbar-bg` / `--ink-statusbar-border` / `--ink-statusbar-color` | 背景 / 上边框 / 文字色（内置纯文本项与自定义项继承） |
| `--ink-statusbar-font-size` | 字号（11px） |
| `--ink-statusbar-dot-color` | 左侧状态圆点颜色 |
| `--ink-statusbar-badge-radius` / `--ink-statusbar-badge-active-bg` / `--ink-statusbar-badge-active-color` | 专注徽标按钮 |

### 搜索面板（search）

| 变量 | 说明 |
|---|---|
| `--ink-search-bg` / `--ink-search-border` / `--ink-search-radius` / `--ink-search-shadow` | 面板背景 / 边框 / 圆角 / 阴影 |
| `--ink-search-padding` / `--ink-search-gap` / `--ink-search-min-width` | 内边距 / 行间距 / 最小宽度 |
| `--ink-search-color` | 面板文字色 |
| `--ink-search-input-bg` / `-border` / `-color` / `-radius` | 查找 / 替换输入框 |
| `--ink-search-focus-color` / `--ink-search-focus-ring` | 输入框聚焦边框 / 外圈 |
| `--ink-search-btn-color` / `-radius` / `-hover-bg` / `-hover-color` / `-active-bg` / `-active-color` | 图标/文字按钮 |

### 遮罩、浮层与命令面板（command-palette）

| 变量 | 说明 |
|---|---|
| `--ink-backdrop` / `--ink-backdrop-blur` | 命令面板与弹窗共用的遮罩背景 / 模糊半径 |
| `--ink-overlay-bg` / `--ink-overlay-border` / `--ink-overlay-radius` / `--ink-overlay-shadow` | 弹窗共用底层变量（默认无边框、圆角 `6px`、现代分层阴影；选择器默认继承） |
| `--ink-palette-width` / `--ink-palette-max-height` | 命令面板宽 / 最大高 |
| `--ink-palette-bg` / `-border` / `-radius` / `-shadow` | 命令面板外观 |
| `--ink-palette-item-hover-bg` / `-active-bg` / `-active-color` | 列表项 hover / 选中 |
| `--ink-palette-key-bg` / `--ink-palette-key-color` | 快捷键胶囊 |
| `--ink-palette-foot-color` | 底部提示文字 |

### AI 助手（对话弹窗，ai）

| 变量 | 说明 |
|---|---|
| `--ink-ai-dialog-width` / `-height` | 对话弹窗宽（默认 `404px`）/ 高（默认 `580px`），始终不超过编辑器可视区域 |
| `--ink-ai-dialog-min-width` / `--ink-ai-dialog-min-height` | 悬浮弹窗最小宽（默认 `320px`）/ 最小高（默认 `360px`） |
| `--ink-ai-dock-min-width` / `--ink-ai-dock-max-width` | 左右停靠侧栏最小/最大宽度（默认 `320px` / `640px`，且编辑区至少保留 `240px`） |
| `--ink-ai-dialog-bg` / `-radius` / `-shadow` | 对话弹窗背景 / 小圆角（默认 `6px`，无边框）/ 阴影（含顶部上向阴影，避免与背景融在一起） |
| `--ink-ai-head-bg` / `--ink-ai-head-border` | 弹窗头部背景 / 底部淡分隔线 |
| `--ink-ai-title-color` | 头部标题文字色 |
| `--ink-ai-messages-gap` / `--ink-ai-messages-bg` | 消息间距（默认 `12px`；消息气泡下方固定展示时间行，悬浮操作按钮/复制反馈不改变布局高度）/ 消息区域背景 |
| `--ink-ai-empty-icon-color` / `-empty-icon-bg` | 空状态图标色 / 底色 |
| `--ink-ai-assistant-avatar-bg` / `-color` | 助手消息头像底色 / 图标色 |
| `--ink-ai-user-bubble-bg` / `-color` / `-radius` | 用户消息气泡背景 / 文字色 / 小圆角 |
| `--ink-ai-assistant-bubble-bg` / `-radius` | 助手消息气泡背景 / 小圆角（无边框） |
| `--ink-ai-caret` | 流式输出光标颜色 |
| `--ink-ai-action-bg` / `-color` / `-radius` | 消息气泡下方操作按钮背景（默认 `transparent`，hover 主色浅底）/ 文字色（默认弱化文字色）/ 小圆角；消息气泡下方操作栏默认隐藏，悬浮消息气泡或聚焦时显示 |
| `--ink-ai-chip-bg` / `-color` / `-hover-color` / `-hover-bg` / `-radius` | 快捷指令按钮背景（默认 `var(--ink-bg-subtle)` 浅色底，hover 主色浅底）/ 文字色（默认次级文字色）/ hover / 小圆角 |
| `--ink-ai-input-bg` / `-radius` / `-focus-bg` / `-shadow` / `-focus-shadow` | 输入卡片背景 / 圆角（默认 `10px`，默认无边框）/ 聚焦背景 / 默认悬浮投影（无边框，上重下轻：上方 `0 -8px 22px -8px .05` + 下方 `0 4px 10px -6px .1` + 四周 `0 0 18px 0 .08`（左右环境阴影））/ 聚焦时的 1px 主色边框（inset）+ 柔和外光晕 + 与默认态相同的上下悬浮阴影（内部为上方输入区 + 下方工具栏布局） |
| `--ink-ai-send-bg` / `-hover-bg` / `-color` / `-radius` / `-shadow` / `-hover-shadow` | 发送按钮（30px 方形图标按钮）背景 / hover 背景 / 图标色 / 小圆角（默认 `6px`）/ 阴影 / hover 阴影 |

### 斜杠菜单（slash）

| 变量 | 说明 |
|---|---|
| `--ink-slash-bg` / `-border` / `-radius` / `-shadow` | 菜单容器（默认回退到 `--ink-menu-*`） |
| `--ink-slash-item-radius` / `-hover-bg` / `-active-bg` / `-active-color` | 菜单项 hover / 选中 |
| `--ink-slash-desc-color` | 描述文字色 |

### 选择器 / 输入弹窗（pickers）

| 变量 | 说明 |
|---|---|
| `--ink-picker-bg` / `-border` / `-radius` / `-shadow` | 弹窗容器（默认回退到 `--ink-overlay-*`，无边框、圆角 `6px`） |
| `--ink-picker-input-bg` / `-border` / `-color` / `-radius` | 搜索 / 输入框（默认无边框、浅灰填充背景、圆角 `4px`） |
| `--ink-picker-cell-border` / `-radius` / `-active-bg` / `-active-border` | 表格尺寸选择格子（默认无边框、圆角 `3px`、选中项为主色实心） |
| `--ink-picker-btn-bg` / `-border` / `-color` / `-radius` / `-hover-bg` | 普通按钮（默认无边框、浅灰填充、圆角 `4px`） |
| `--ink-picker-primary-bg` / `-color` / `-hover-bg` | 主按钮（确定 / 插入） |
| `--ink-emoji-panel-width` / `--ink-emoji-panel-max-height` | 表情选择器面板宽度（默认 `500px`）/ 最大高度（默认 `560px`，超出内部网格滚动） |
| `--ink-emoji-cell-size` | 表情网格单元高度（默认 `44px`，500px 面板下自适应 9 列） |
| `--ink-emoji-image-size` | 行内图片表情（`@emoji[名称](图片地址)`）最大高度（默认 `1.6em`，实时预览与阅读模式共用） |

### 右键菜单与块菜单（context-menu / menu）

| 变量 | 说明 |
|---|---|
| `--ink-menu-bg` / `-border` / `-radius` / `-shadow` / `-padding` / `-min-width` / `-color` | 右键菜单/下拉菜单容器（默认无边框、圆角 `6px`、仅保留淡阴影） |
| `--ink-menu-item-color` / `-padding` / `-radius` | 菜单项 |
| `--ink-menu-item-hover-bg` / `-hover-color` | 菜单项 hover / 聚焦 |
| `--ink-menu-item-active-bg` / `-active-color` | 快捷按钮激活态 |
| `--ink-menu-quick-size` / `--ink-menu-shortcut-color` / `--ink-menu-separator` | 快捷按钮尺寸 / 快捷键文字 / 分隔线 |

### 块手柄 / 拖拽 / 块菜单

| 变量 | 说明 |
|---|---|
| `--ink-block-handle-size` / `--ink-block-handle-height` / `--ink-block-handle-radius` | 手柄宽（18px）/ 高（20px）/ 圆角 |
| `--ink-block-handle-color` / `--ink-block-handle-opacity` | 手柄默认颜色 / 可见时透明度（0.65） |
| `--ink-block-handle-hover-bg` / `--ink-block-handle-hover-color` | 手柄 hover / 拖拽中 |
| `--ink-block-drop-color` / `--ink-block-drop-height` | 拖拽落点指示线 |
| `--ink-marquee-border` / `--ink-marquee-bg` / `--ink-marquee-radius` | 框选矩形 |
| `--ink-block-menu-bg` / `-border` / `-radius` / `-shadow` / `-min-width` / `-padding` | 块操作菜单容器 |
| `--ink-block-menu-hover-bg` / `--ink-block-menu-hover-color` | 块菜单项 hover |

### 内容块

| 变量 | 说明 |
|---|---|
| `--ink-block-radius` | 通用内容块圆角（默认 6px：文件卡片 / 目录 / Frontmatter / 嵌入 / 图片 / 图表预览等；所有内容块统一小圆角） |
| `--ink-code-bg` / `--ink-code-text` / `--ink-code-radius` | 代码块背景 / 文字 / 圆角（默认 6px） |
| `--ink-code-header-bg` / `--ink-code-border` / `--ink-code-lang` / `--ink-code-header-height` | 代码块顶部语言条背景 / 卡片边框 / 语言标签色 / 高度 |
| `--ink-code-max-height` | 代码区最大高度（默认 `420px`，超出滚动） |
| `--ink-code-max-width` | 代码块最大宽度（默认 `100%`，超出后横向滚动） |
| `--ink-inline-code-bg` / `--ink-inline-code-text` | 行内代码背景 / 文字 |
| `--ink-quote-bg` / `--ink-quote-border` / `--ink-quote-color` | 引用块背景 / 左边框 / 文字 |
| `--ink-quote-padding` / `--ink-quote-border-width` / `--ink-quote-radius` | 引用块内边距 / 左边框宽度 / 圆角（默认 6px） |
| `--ink-callout-note` / `-abstract` / `-info` / `-todo` / `-tip` / `-success` / `-question` / `-warning` / `-failure` / `-danger` / `-bug` / `-example` / `-quote` / `-important` / `-caution` | 标注 15 种类型主色 |
| `--ink-callout-bg` / `--ink-callout-bg-strong` / `--ink-callout-color` / `--ink-callout-radius` | 标注背景 / 首行标题背景 / 文字 / 圆角（默认 6px） |
| `--ink-mark-bg` | `==高亮==` 背景 |
| `--ink-video-block-bg` / `--ink-video-radius` / `--ink-video-bg` / `--ink-video-max-height`  / `--ink-video-accent` / `--ink-video-control-color` | 视频块外卡片淡背景（默认 `var(--ink-bg-subtle)`）/ 圆角（默认 6px）/ 播放器背景（#0f172a）/ 16:9 画幅下的最大高度上限（560px，宽度上限 = 560px × 16/9）/ 进度条强调色（默认主色与白色混合 `color-mix(in srgb, var(--ink-primary) 55%, #ffffff)`）/ 底部控制条文字与图标色（默认半透明白） |
| `--ink-table-bg` / `--ink-table-header-bg` / `--ink-table-border` | 表格背景 / 表头背景 / 边框 |
| `--ink-table-radius` / `--ink-table-cell-padding` / `--ink-table-cell-min-width` | 表格圆角（默认 6px）/ 单元格内边距 / 最小宽度 |
| `--ink-block-space` / `--ink-block-space-sm` | 各类内容块上下间距基准（默认 `0.75em` / `0.5em`；实时预览通过 padding、阅读模式通过 margin 应用，块级 Widget 根节点不要用纵向 margin） |
| `--ink-paragraph-gap` | 正文段落上下间距（默认 `1.2em`）：阅读模式 `p` 上下 margin；编辑模式顶层段落首行/末行 padding（各 `1/3`，叠加 Markdown 空行） |
| `--ink-image-radius` / `--ink-image-block-bg` / `--ink-image-max-height` | 图片块圆角（默认 6px）/ 图片块淡背景（默认 `var(--ink-bg-subtle)`）/ 图片最大高度（默认 560px） |
| `--ink-title-color` / `--ink-title-placeholder` / `--ink-title-font-size` / `--ink-title-weight` | 文章标题块文字颜色 / 占位色 / 字号（默认 `1.75 × --ink-font-size`）/ 字重（默认 `700`） |
| `--ink-article-divider` | 标题区 / 摘要区 / 正文之间的 1px 分隔线颜色（默认 `rgba(15, 23, 42, 0.06)`，极淡） |
| `--ink-abstract-color` / `--ink-abstract-placeholder` / `--ink-abstract-font-size` / `--ink-abstract-weight` / `--ink-abstract-max-height` | 文章摘要区文字颜色 / 占位色 / 字号（默认 `14px`）/ 字重 / 最大高度（默认 `220px`，超出内部滚动） |
| `--ink-abstract-collapsed-height` / `--ink-abstract-toggle-color` | 摘要区收起态高度（默认 `3.5em`，约两行）/ 悬浮在右下角的「展开 / 收起」按钮文字色（默认 `--ink-text-muted`，hover 走 `--ink-primary`） |

### 语法高亮

`--ink-syn-keyword`、`--ink-syn-string`、`--ink-syn-comment`、`--ink-syn-number`、`--ink-syn-type`、`--ink-syn-function`、`--ink-syn-property`、`--ink-syn-tag`、`--ink-syn-operator`、`--ink-syn-meta`、`--ink-syn-heading`、`--ink-syn-link`。

### 通用变量（基础令牌）

**布局与字体**：`--ink-height`、`--ink-font-sans`、`--ink-font-mono`、`--ink-font-size`、`--ink-line-height`、`--ink-content-width`、`--ink-outline-width`、`--ink-toolbar-height`、`--ink-statusbar-height`、`--ink-radius-sm`、`--ink-radius`、`--ink-radius-lg`、`--ink-shadow`。

**颜色**：`--ink-color-scheme`、`--ink-bg`、`--ink-bg-elevated`、`--ink-bg-subtle`、`--ink-text`、`--ink-text-secondary`、`--ink-text-muted`、`--ink-border`、`--ink-border-strong`、`--ink-primary`、`--ink-primary-hover`、`--ink-primary-soft`、`--ink-on-primary`、`--ink-success`、`--ink-warning`、`--ink-danger`、`--ink-selection`、`--ink-active-line`、`--ink-search-match`、`--ink-search-match-active`。

> 完整默认值见 `src/styles/themes.css`（内置主题 `.ink-theme-default`），或直接读取 `getComputedStyle(root).getPropertyValue('--ink-xxx')`。

## 3. `::part()` 外部样式钩子

使用 `ink-mark::part(名称)`。嵌套在子组件 Shadow DOM 内的部件已通过 `exportparts` 导出，可直接从页面全局 CSS 命中。

**独立元素**：`<ink-video-player>` 的 `::part(stage / big-play / loading / error / controls / play / time / seek / mute / volume / rate / pip / fullscreen)`（可在 `customCss` 中用 `ink-video-player::part(...)` 定制）。

**主结构**：`root`、`body`、`outline-pane`、`outline-backdrop`、`outline`、`outline-reveal`、`main`、`toolbar`、`outline-rail`、`title-block`、`title-input`、`abstract-block`、`abstract-input`、`abstract-toggle-row`、`abstract-toggle`、`editor`、`reading`、`ai`、`statusbar`、`search`、`command-palette`、`slash`、`emoji-picker`、`table-picker`、`prompt-dialog`、`context-menu`、`code-lang-menu`。

**子部件（按界面块）**：

| 界面块 | 导出的 part |
|---|---|
| 大纲 | `outline-root`、`outline-head`、`outline-count`、`outline-list`、`outline-item`、`outline-empty` |
| 工具栏 | `toolbar-root`、`toolbar-accessory-left`、`toolbar-accessory-right`、`toolbar-scroll`、`toolbar-inner`、`toolbar-btn`、`toolbar-sep`、`toolbar-menu`、`toolbar-menu-item` |
| 章节刻度 | `rail-root`、`rail-toolbar`、`rail-panel`、`rail-item`、`rail-tick`、`rail-tip`、`rail-launcher`、`rail-menu`、`rail-menu-item` |
| 页脚 | `statusbar-root`、`statusbar-left`、`statusbar-right`、`statusbar-dot`、`statusbar-text`、`statusbar-badge`、`statusbar-item`、`statusbar-custom` |
| 搜索 | `search-panel`、`search-row`、`search-input`、`replace-row`、`replace-input`、`search-btn`、`search-count` |
| 命令面板 | `command-palette-backdrop`、`palette`、`palette-search`、`palette-input`、`palette-list`、`palette-item`、`palette-empty`、`palette-foot` |
| AI 助手 | `ai-panel`、`ai-dialog`、`ai-head`、`ai-messages`、`ai-prompts`、`ai-composer`、`ai-input`、`ai-send`、`ai-msg`、`ai-msg-content`、`ai-msg-action`、`ai-prompt-chip`、`ai-new`、`ai-close` |
| 斜杠菜单 | `slash-menu`、`slash-item` |
| 选择器弹窗 | `picker-backdrop`、`picker-panel`、`picker-title`、`picker-close`、`picker-input`、`picker-btn`、`emoji-tabs-wrap`、`emoji-tabs`、`emoji-tab`、`emoji-tabs-arrow`、`emoji-grid`、`emoji-item`、`emoji-footer`、`table-grid`、`table-cell`、`prompt-actions` |
| 右键菜单 | `context-menu-root`、`context-item`、`context-quick-item`、`context-sep` |

```css
ink-mark::part(root) { border-radius: 0; border: none; }
ink-mark::part(palette) { border-radius: 18px; box-shadow: 0 24px 80px rgba(0, 0, 0, 0.3); }
ink-mark::part(toolbar-btn) { border-radius: 8px; }
ink-mark::part(outline-item) { border-radius: 999px; }
ink-mark::part(ai-send) { background: #7c3aed !important; }
```

> **层叠优先级提示**：Shadow DOM 内组件自身规则的优先级高于外部普通 `::part()` 声明。修改颜色/背景/边框等被组件规则直接设置的属性时，请使用 `!important`，或改用对应的 `--ink-*` 变量 / `editor.addStyle(css, target)`（后者无此限制）。

## 4. 推荐做法速查

- **换主题/配色**：只覆盖 `--ink-*` 变量（主题 class 或 `customCss`），无需 `!important`。
- **微调某块内部结构**（如工具栏按钮尺寸、大纲条目间距）：`editor.addStyle(css, 'toolbar' | 'outline' | ...)`。
- **随配置下发样式**：`configure({ customCss })`，支持全部界面块选择器。
- **页面级少量元素覆盖**：`ink-mark::part(...)`，必要时加 `!important`。
- **自定义页脚内容样式**：`ctx.registerFooterItem(...)` + `ctx.addStyle('.my-footer { ... }', 'statusbar')`（或默认 `'all'`）。
- **动态卸载**：`const off = editor.addStyle(...)`，需要时调用 `off()` 即恢复默认。
