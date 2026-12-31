---
description: '<ink-mark> 元素的属性、方法、HTML 属性、事件、生命周期与样式定制入口。'
---

# InkMarkElement（`<ink-mark>`）

`<ink-mark>` 是 InkMark 的主元素，内部持有一个 `InkMarkEditor` 控制器实例（`element.editor`），对外提供属性反射、命令式方法与原生 DOM 事件。未挂载时调用方法会安全空操作 / 返回空值；挂载后立即生效。

## 属性（Properties）

| 属性 | 类型 | 说明 |
|---|---|---|
| `value` | `string` | 获取 / 设置 Markdown 内容（写入触发 `change` 事件） |
| `theme` | `string` | 当前主题 class |
| `mode` | `'live' \| 'source' \| 'reading'` | 当前视图模式 |
| `readonly` | `boolean` | 是否只读 |
| `options`（只读） | `Readonly<InkMarkOptions> \| null` | 当前完整配置的只读快照副本（修改请用 `configure()` 或专用 setter） |
| `aiConfig` | `InkMarkAiConfig \| null` | AI 配置（可读写，写入等同 `setAiConfig`） |
| `editor` | `InkMarkEditor \| null` | 底层控制器实例（完整控制器 API 见 [InkMarkEditor](/api/editor)） |
| `cmView`（只读） | `EditorView \| null` | 底层 CodeMirror 6 `EditorView` |

## 方法

### 配置与内容

| 方法 | 说明 |
|---|---|
| `configure(options: InkMarkPartialOptions)` | 增量更新配置 |
| `setValue(value, emit = true)` / `getValue(): string` | 设置 / 获取正文内容（`emit=false` 不触发 change；`getValue` 会先提交正在编辑的表格） |
| `getTitle(): string` / `setTitle(title, emit = true)` | 获取 / 设置独立文章标题块（与正文 `value` 分离；`emit=false` 不触发 `title-change` / `onTitleChange`） |
| `getAbstract(): string` / `setAbstract(abstract, emit = true)` | 获取 / 设置独立文章摘要区（支持多行；`emit=false` 不触发 `abstract-change` / `onAbstractChange`） |
| `setAbstractCollapsed(collapsed)` / `toggleAbstractCollapsed(force?)` | 设置 / 切换摘要区展开收起（触发 `abstract-collapse-change`） |
| `setTheme(theme)` / `setMode(mode)` | 切换主题 class / 视图模式 |
| `setLineWidth(width)` | 设置正文行宽（`narrow / standard / wide / full`，触发 `line-width-change`） |
| `getEditorApi(): InkMarkEditorApi \| null` | 取得供插件 / 命令使用的编辑器 API |
| `refreshOutline()` | 手动刷新大纲 |

### 选区与焦点

| 方法 | 说明 |
|---|---|
| `getSelection(): { from, to, text }` | 获取主选区 |
| `replaceSelection(text)` | 用文本替换当前选区（原选区非空时替换后重新选中新文本） |
| `insertText(text)` | 在光标处插入 |
| `appendText(text)` | 追加到文末 |
| `focus()` | 聚焦编辑器 |

### 命令与扩展

| 方法 | 说明 |
|---|---|
| `executeCommand(id, payload?): Promise<void>` | 执行命令（见 [内置命令参考](/guide/commands)） |
| `registerCommand(command): () => void` | 注册命令 |
| `unregisterCommand(id)` | 移除命令 |
| `getCommands(): InkMarkCommand[]` | 列出全部命令 |
| `registerSlashCommand(command): () => void` | 注册斜杠命令 |
| `registerPlugin(plugin): () => void` | 注册插件，返回整体卸载函数 |
| `registerCustomBlock(block): () => void` | 注册自定义内容块（实时预览 + 阅读模式 + 清洗放行） |
| `registerFooterItem(item): () => void` | 注册页脚自定义内容项（返回取消函数） |

### 面板、布局与 AI

| 方法 | 说明 |
|---|---|
| `openSearch(withReplace?)` / `closeSearch()` | 打开 / 关闭查找替换面板 |
| `openCommandPalette()` / `closeCommandPalette()` | 打开 / 关闭命令面板 |
| `toggleFocusMode(force?)` | 切换专注模式（F8） |
| `toggleTypewriter(force?)` | 切换打字机模式（F9） |
| `toggleActiveLineHighlight(force?)` | 切换当前行高亮（F10） |
| `toggleFullscreen(force?)` | 切换全屏（F11） |
| `toggleOutline(force?)` | 切换大纲显示 |
| `setOutlineMode(mode)` | 切换大纲布局（`left / right / floating`） |
| `setOutlineCollapsed(collapsed)` / `toggleOutlineCollapsed(force?)` | 设置 / 切换大纲收起展开 |
| `setOutlineRailSide(side)` | 设置章节刻度靠左 / 靠右 |
| `toggleAi(force?)` | 展开 / 收起 AI 对话弹窗（工具栏 `view.ai` 工具按钮，弹窗可左右停靠） |
| `setAiConfig(partial)` | 增量更新 AI 配置 |
| `getAiPrompts()` / `setAiPrompts(prompts)` / `addAiPrompt(prompt, index?)` / `updateAiPrompt(index, patch)` / `removeAiPrompt(index)` / `moveAiPrompt(index, delta)` / `resetAiPrompts()` | 代码层面管理 AI 快捷指令 |
| `aiChat(prompt, options?): Promise<string>` | 编程式调用 AI（`includeDocument` / `includeSelection` / `signal`） |

### 选择器、上传、样式与事件

| 方法 | 说明 |
|---|---|
| `pickLocalImages()` / `pickLocalFiles()` / `pickLocalVideos()` | 打开文件 / 图片 / 视频选择器并返回 `Promise<File[]>` |
| `uploadImage(file, onProgress?)` | 调用 `uploadImage(file, editor, { onProgress })` 上传回调，校验并返回最终图片链接（未配置 / 非法时 reject） |
| `uploadFile(file, onProgress?)` / `uploadVideo(file, onProgress?)` | 调用 `uploadFile` / `uploadVideo` 回调，校验并返回最终文件 / 视频链接（未配置 / 非法时 reject） |
| `openTablePicker(): Promise<{ rows, cols } \| null>` | 打开表格尺寸选择器 |
| `openEmojiPicker(): Promise<string \| null>` | 打开表情选择器：基础表情返回 `@emoji[code]`，外部图片表情返回 `@emoji[名称](图片地址)`，取消返回 `null` |
| `promptText(options?): Promise<string \| null>` | 打开文本输入弹窗（`title / placeholder / value / confirmLabel`） |
| `addStyle(css, target?): () => void` | 运行时按界面块追加自定义样式（默认注入主 Shadow DOM 与全部子组件），返回取消函数 |
| `on(type, handler): () => void` | 监听内部事件（不冒泡版本） |

> 仅控制器提供的方法：`getTheme()`、`getMode()`、`getLineWidth()`、`triggerSave()`、`getView()`（元素侧对应 `cmView`）、`getAiConfig()`、`runAiPreset()`、`registerMarkdownPlugin()`、`emit()`、`destroy()`；需要通过 `element.editor` 或 `getEditorApi()` 调用。

## HTML 属性

所有可用的 HTML 属性与配置选项的对应关系见 [配置选项总表](/guide/configuration#选项总表)；属性名采用 kebab-case，布尔属性支持 `true/false/1/0` 或空属性（表示 `true`）。所有 HTML 属性变更会同步到 `configure()`。

## 原生 DOM 事件

所有内部事件同时以 `ink:<事件名>` 的 `CustomEvent` 在宿主元素上派发（`bubbles: true, composed: true`），完整事件列表见 [配置选项与事件](/guide/configuration#事件) 与 [类型定义 · InkMarkEventMap](/api/types#inkmarkeventmap)：

```js
el.addEventListener('ink:change', (e) => console.log(e.detail.value));
el.addEventListener('ink:mode-change', (e) => console.log(e.detail.mode));
el.addEventListener('ink:theme-change', (e) => console.log(e.detail.theme, e.detail.previous));
el.addEventListener('ink:save', (e) => save(e.detail.value));
```

## 生命周期

- 插入 DOM 时自动挂载并初始化 `InkMarkEditor`。
- 从 DOM 移出时延迟到下一宏任务再判断 `isConnected`：若只是节点移动（React/Vue 或原生 DOM 移动导致同步 `disconnect → connect`），实例与撤销栈保持不动。
- 真正移除后会保存**完整生效配置快照**（全部 `configure()` 选项、`value`、`aiConfig` 与 `aiPrompts` 深拷贝）并销毁 CodeMirror 与事件监听。
- 再次插入时以该快照为基线重新初始化，并叠加断开期间的 HTML 属性（若未显式设置 `value` 属性，则保留断开前的内容）。如需彻底清空，重新赋值或移除属性即可。

## CSS 定制入口

- `--ink-height`：组件高度；
- `--ink-outline-width`：大纲面板宽度（默认 `224px`，对应配置项 `outlineWidth` 默认 `220px`）；
- `::part(...)`：主结构 `root | body | outline-pane | outline-backdrop | outline | outline-reveal | main | toolbar | outline-rail | title-block | title-input | abstract-block | abstract-input | abstract-toggle-row | abstract-toggle | editor | reading | ai | statusbar | search | command-palette | slash | emoji-picker | table-picker | prompt-dialog | context-menu | code-lang-menu`，以及通过 `exportparts` 导出的各界面块子部件（如 `toolbar-root`、`toolbar-btn`、`outline-item`、`rail-tick`、`statusbar-root`、`search-panel`、`palette`、`ai-panel`、`ai-dialog`、`slash-menu`、`picker-panel`、`context-menu-root` 等，完整列表见 [主题系统](/guide/themes#part-样式钩子)）；
- 布局结构默认左右分栏：`body` 内是 `outline-pane`、`main`（含 `toolbar` 与 `editor`）；AI 助手不再占用侧栏且无悬浮球，由工具栏 `view.ai` 工具按钮打开 `.ink-root` 顶层的 `ink-ai-panel` 对话弹窗（`part`：`ai`、`ai-panel`、`ai-dialog` 等；停靠时真实占用左右布局列）；`outlineMode: 'right'` 时大纲在编辑列右侧，`outlineMode: 'floating'` 时大纲浮层不占布局宽度；`outlineCollapsed` 时不展示侧栏；展开/收起按钮始终位于工具栏最左侧（left/floating）或最右侧（right），工具栏隐藏时为独立按钮；`footer: false` 隐藏底部页脚；
- 页脚部分 `statusbar`，支持 `footerItems` 选择内置项与 `registerFooterItem` 自定义内容；
- 顶层 `theme` class 与 `--ink-*` 变量；
- `customCss` 配置（同时注入主 Shadow DOM 与全部子组件 Shadow DOM）；
- `addStyle(css, target?)`：运行时按界面块追加样式并返回取消函数（`target`: `all | root | toolbar | outline | outline-rail | statusbar | search | command-palette | ai | slash | pickers | context-menu`）；
- 文章标题块与摘要区：`titleBlock: true` / HTML `title-block` 与 `abstractBlock: true` / HTML `abstract-block` 开启，`title` / `abstract` 属性或 `getTitle()` / `setTitle()`、`getAbstract()` / `setAbstract()` 读写，`abstractCollapsed` / `abstract-collapsed` 与 `setAbstractCollapsed()` / `toggleAbstractCollapsed()` 控制摘要展开收起，`--ink-title-*` / `--ink-abstract-*` 变量与 `::part(title-block / title-input / abstract-block / abstract-input / abstract-toggle-row / abstract-toggle)` 定制样式；
- 按界面块分组的 CSS 变量（`--ink-toolbar-*`、`--ink-outline-*`、`--ink-rail-*`、`--ink-statusbar-*`、`--ink-search-*`、`--ink-palette-*`、`--ink-ai-*`、`--ink-slash-*`、`--ink-picker-*`、`--ink-menu-*`、`--ink-block-*`、`--ink-title-*`、`--ink-abstract-*` 等，见 [主题系统](/guide/themes#完整-css-变量列表)）；
- 主题级样式与布局：当前主题 class 同步到 `<ink-mark>` 与 `.ink-root`，`data-ink-theme` 同步到 `<ink-mark>`、`.ink-root` 与全部子组件宿主；在 `customCss` / `addStyle` 中用 `:host([data-ink-theme="主题名"]) ...` 编写主题专属样式与布局，切换主题自动生效（见 [主题级样式与布局](/guide/themes#主题级样式与布局不同主题不同布局)）。
