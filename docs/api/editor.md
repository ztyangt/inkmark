---
description: 'InkMarkEditor 控制器类的构造、属性、方法与事件总线。'
---

# InkMarkEditor 控制器

`InkMarkEditor` 是编辑器控制器类，负责管理 CodeMirror 6 实例、视图模式、主题、布局、命令、插件、AI、搜索与状态同步。`<ink-mark>` 元素内部持有一个实例（`element.editor`）。

> 一般应用直接使用 `<ink-mark>` 元素即可；如需在自定义容器/框架中精细控制，可直接实例化（需要提供宿主元素与它的 ShadowRoot）。`<ink-mark>` 已代理大部分常用方法，完整差异见 [InkMarkElement](/api/element)。

## 构造与属性

```ts
import { InkMarkEditor } from 'inkmark-editor';

const host = document.createElement('div');
document.body.appendChild(host);
const shadow = host.attachShadow({ mode: 'open' });
const editor = new InkMarkEditor(host, shadow, { value: '# Hello', theme: 'ink-theme-default' });
```

| 属性 | 类型 | 说明 |
|---|---|---|
| `options` | `Readonly<InkMarkOptions>` | 当前配置（只读 getter；通过 `configure()` 或专用 setter 修改） |
| `host` | `HTMLElement` | 宿主元素 |
| `shadowRoot` | `ShadowRoot` | 渲染所用 ShadowRoot |

## 内容与文章头

| 方法 | 说明 |
|---|---|
| `configure(options: InkMarkPartialOptions): void` | 增量更新配置并只刷新受影响的部分 |
| `getValue(): string` / `setValue(value: string, emitChange = true): void` | 获取 / 设置正文 Markdown（`emitChange=false` 不触发 change；`getValue` 会先提交正在编辑的表格） |
| `getTitle(): string` / `setTitle(title: string, emitChange = true): void` | 读写独立文章标题块（与正文 `value` 分离） |
| `getAbstract(): string` / `setAbstract(abstract: string, emitChange = true): void` | 读写独立文章摘要区（支持多行） |
| `setAbstractCollapsed(collapsed: boolean): void` / `toggleAbstractCollapsed(force?: boolean): void` | 设置 / 切换摘要区收起状态（`abstract-collapse-change`） |
| `getSelection(): { from: number; to: number; text: string }` | 获取主选区 |
| `replaceSelection(text: string): void` | 用文本替换当前选区（原选区非空时替换后重新选中新文本） |
| `insertText(text: string): void` | 在光标处插入文本 |
| `appendText(text: string): void` | 追加到文档末尾 |
| `focus(): void` | 聚焦编辑区 |
| `getView(): EditorView \| null` | 取得底层 CodeMirror `EditorView` |
| `refreshOutline(): void` | 手动刷新大纲 |
| `triggerSave(): void` | 触发 `save` 事件与 `onSave` 回调 |
| `destroy(): void` | 销毁 CodeMirror、监听、控制器与浮层并移除 DOM |

## 模式、主题与布局

| 方法 | 说明 |
|---|---|
| `getTheme(): string` / `setTheme(theme: string): void` | 读写主题 class（同步到宿主、`.ink-root` 与子组件 `data-ink-theme`） |
| `getMode(): InkMarkMode` / `setMode(mode: InkMarkMode): void` | 切换 `live / source / reading` 视图模式 |
| `getLineWidth(): InkMarkLineWidth` / `setLineWidth(width: InkMarkLineWidth): void` | 读写正文行宽（`narrow / standard / wide / full`） |
| `toggleFocusMode(force?: boolean): void` | 专注模式（F8） |
| `toggleTypewriter(force?: boolean): void` | 打字机模式（F9） |
| `toggleActiveLineHighlight(force?: boolean): void` | 当前行高亮（F10） |
| `toggleFullscreen(force?: boolean): Promise<void> \| void` | 全屏（F11） |
| `toggleOutline(force?: boolean): void` | 大纲显示 / 隐藏 |
| `setOutlineMode(mode: InkMarkOutlineMode): void` | 大纲布局：`left / right / floating` |
| `setOutlineCollapsed(collapsed: boolean): void` / `toggleOutlineCollapsed(force?: boolean): void` | 大纲收起 / 展开 |
| `setOutlineRailSide(side: InkMarkRailSide): void` | 章节刻度靠左 / 靠右 |

## 面板、选择器与上传

| 方法 | 说明 |
|---|---|
| `openSearch(withReplace?: boolean): void` / `closeSearch(): void` | 打开 / 关闭查找替换面板 |
| `openCommandPalette(): void` / `closeCommandPalette(): void` | 打开 / 关闭命令面板 |
| `promptText(options?: { title?: string; placeholder?: string; value?: string; confirmLabel?: string }): Promise<string \| null>` | 打开文本输入弹窗 |
| `openTablePicker(): Promise<{ rows: number; cols: number } \| null>` | 打开表格尺寸选择器 |
| `openEmojiPicker(): Promise<string \| null>` | 打开表情选择器（返回 `@emoji[...]` 源码或 `null`） |
| `pickLocalImages(): Promise<File[]>` / `pickLocalFiles(): Promise<File[]>` / `pickLocalVideos(): Promise<File[]>` | 打开系统选择器并返回所选文件 |
| `uploadImage(file: File, onProgress?: (percent: number) => void): Promise<string>` | 调用 `uploadImage(file, editor, { onProgress })` 并校验返回图片链接 |
| `uploadFile(file: File, onProgress?: (percent: number) => void): Promise<string>` | 调用 `uploadFile(...)` 并校验返回文件链接 |
| `uploadVideo(file: File, onProgress?: (percent: number) => void): Promise<string>` | 调用 `uploadVideo(...)` 并校验返回视频链接 |
| `addStyle(css: string, target?: InkMarkStyleTarget \| InkMarkStyleTarget[]): () => void` | 运行时按界面块追加自定义样式，返回取消函数 |

## 命令、插件与扩展

| 方法 | 说明 |
|---|---|
| `executeCommand(id: string, payload?: unknown): Promise<void>` | 执行内置或插件命令（只读模式自动阻止 mutating 命令） |
| `registerCommand(command: InkMarkCommand): () => void` / `unregisterCommand(id: string): void` | 注册 / 移除命令 |
| `getCommands(): InkMarkCommand[]` | 列出全部命令 |
| `registerSlashCommand(command: InkMarkSlashCommand): () => void` | 注册斜杠命令 |
| `registerPlugin(plugin: InkMarkPlugin): () => void` | 注册插件，返回整体卸载函数 |
| `registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void` | 注册自定义内容块（实时预览 + 阅读模式 + 清洗放行） |
| `registerFooterItem(item: InkMarkFooterItem): () => void` | 注册页脚自定义内容项 |
| `registerMarkdownPlugin(plugin: (md: MarkdownIt) => void): () => void` | 为当前编辑器实例注册 / 卸载 markdown-it 插件（隔离且可卸载） |

## AI 助手

| 方法 | 说明 |
|---|---|
| `setAiConfig(config: Partial<InkMarkAiConfig>): void` / `getAiConfig(): InkMarkAiConfig` | 增量更新 / 读取 AI 配置 |
| `getAiPrompts()` / `setAiPrompts(prompts)` | 读取 / 覆盖设置 AI 快捷指令（自动过滤非法项与重复项） |
| `addAiPrompt(prompt, index?)` / `updateAiPrompt(index, patch)` / `removeAiPrompt(index)` / `moveAiPrompt(index, delta)` / `resetAiPrompts()` | 代码层面管理 AI 快捷指令：新增 / 更新 / 删除 / 上移下移 / 恢复默认 |
| `toggleAi(force?: boolean): void` | 展开 / 收起 AI 对话弹窗（对应工具栏工具 `view.ai`，按钮激活态随 `aiOpen` 同步） |
| `runAiPreset(kind: 'continue' \| 'polish' \| 'translate' \| 'summarize' \| 'ask' \| 'title' \| 'abstract'): Promise<void>` | 执行右键菜单 AI 快捷动作（不自动调用写入工具） |
| `aiChat(prompt: string, options?: { includeDocument?: boolean; includeSelection?: boolean; signal?: AbortSignal }): Promise<string>` | 编程式调用 AI（不经过面板，不触发编辑器工具，结果写入对话历史） |

## 事件与订阅

| 方法 | 说明 |
|---|---|
| `on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void` | 监听内部事件，返回取消订阅函数 |
| `emit<K extends keyof InkMarkEventMap>(type: K, detail: InkMarkEventMap[K]): void` | 触发内部监听器并在宿主派发 `ink:<type>` 的 `CustomEvent` |

## CommandRegistry

`CommandRegistry` 管理命令的注册 / 查询 / 执行：

```ts
registry.register(command): () => void;
registry.unregister(id): void;
registry.get(id): InkMarkCommand | undefined;
registry.has(id): boolean;
registry.list(): InkMarkCommand[];
await registry.execute(id, editorApi, payload?);
```

## 事件总线

`on(type, handler)` 返回取消订阅函数；`emit(type, detail)` 会先调用内部监听器，再在宿主上派发 `ink:<type>` 的 `CustomEvent`。完整事件映射见 [类型定义 · InkMarkEventMap](/api/types#inkmarkeventmap)。
