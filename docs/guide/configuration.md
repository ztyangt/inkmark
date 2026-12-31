---
description: 'InkMark 全部配置选项、HTML 属性、事件与文章标题块 / 摘要区用法参考。'
---

# 配置选项与事件

## 配置方式

### 1. JS 配置（推荐）

```js
const editor = document.querySelector('#editor');
editor.configure({ theme: 'ink-theme-default', outline: false, typewriter: true });
```

`configure()` 支持增量更新：只传需要修改的字段即可，内部会自动重新配置 CodeMirror 扩展、工具栏、主题与布局。

### 2. HTML 属性（初始化常用项）

```html
<ink-mark
  id="editor"
  theme="ink-theme-default"
  mode="live"
  placeholder="开始写作…"
  outline
  line-numbers="false"
  ai-base-url="https://api.openai.com/v1"
  ai-api-key="sk-..."
  ai-model="gpt-4o-mini"
  ai-temperature="0.7"
  locale="zh-CN"
></ink-mark>
```

属性名采用 kebab-case，对应 camelCase 配置项。布尔属性可写 `true/false/1/0` 或空属性（表示 `true`）；列表类属性使用逗号分隔，如 `toolbar="edit.undo,fmt.bold,mode.live"`、`footer-items="stats,position,mode"`。

### 3. 初始化时传入完整配置

```js
import 'inkmark-editor';

const el = document.querySelector('ink-mark');
el.configure({
  value: '# Hello InkMark',
  mode: 'live',
  theme: 'ink-theme-default',
  toolbar: ['edit.undo', 'edit.redo', '-', 'fmt.bold', 'mode.live', 'mode.reading'],
  outlineMode: 'left',
  footerItems: ['stats', 'position', 'mode'],
});
```

如需在自定义容器中直接实例化 `InkMarkEditor`，见 [InkMarkEditor 控制器 › 构造](/api/editor#构造)。

## 选项总表

| 选项 | 类型 | 默认值 | HTML 属性 | 说明 |
|---|---|---|---|---|
| `value` | `string` | `''` | `value` | Markdown 内容；大型文本建议通过 JS 设置 `el.value` |
| `placeholder` | `string` | 中文提示 | `placeholder` | 空文档占位文本 |
| `mode` | `'live' \| 'source' \| 'reading'` | `'live'` | `mode` | 视图模式 |
| `theme` | `string` | `'ink-theme-default'` | `theme` | 顶层主题 class 名；仅内置默认主题，其他主题由用户自定义 |
| `readonly` | `boolean` | `false` | `readonly` | 只读 |
| `toolbar` | `boolean \| string[]` | `true` | `toolbar` | 显示/隐藏，或通过命令 id 数组配置工具栏加载哪些功能（`'-'` 为分隔符） |
| `titleBlock` | `boolean` | `false` | `title-block` | 是否加载独立的文章标题块（位于内容区最顶部，与正文 Markdown 内容分离） |
| `title` | `string` | `''` | `title` | 文章标题块内容（纯文本、单行；与 `value` 分离，可用 `getTitle()` / `setTitle()` 读写） |
| `abstractBlock` | `boolean` | `false` | `abstract-block` | 是否加载独立的文章摘要区（位于标题块下方、正文内容区上方，与正文 Markdown 内容分离） |
| `abstract` | `string` | `''` | `abstract` | 文章摘要区内容（纯文本、可多行；与 `value` 分离，可用 `getAbstract()` / `setAbstract()` 读写） |
| `abstractCollapsed` | `boolean` | `false` | `abstract-collapsed` | 摘要区是否收起（内容超过 `--ink-abstract-collapsed-height` 时显示「展开 / 收起」按钮，可点击或 API 切换） |
| `outline` | `boolean` | `true` | `outline` | 大纲面板 |
| `outlineWidth` | `number` | `220` | — | 大纲宽度（px） |
| `outlineMode` | `'left' \| 'right' \| 'floating'` | `'left'` | `outline-mode` | 大纲布局：靠左 / 靠右 / 悬浮（三种模式均支持收起展开） |
| `outlineCollapsed` | `boolean` | `false` | `outline-collapsed` | 大纲是否收起（仅保留展开按钮） |
| `outlineRail` | `boolean` | `true` | `outline-rail` | 章节刻度条（`false` 隐藏） |
| `outlineRailSide` | `'left' \| 'right'` | `'left'` | `outline-rail-side` | 刻度所在侧：靠左 / 靠右 |
| `outlineRailLength` | `'uniform' \| 'level'` | `'uniform'` | `outline-rail-length` | 刻度长度：等长 / 按标题层级 |
| `footer` | `boolean` | `true` | `footer` | 是否显示页脚（底部状态栏） |
| `footerItems` | `InkMarkFooterItemKey[]` | `['stats','focus','position','mode']` | `footer-items`（逗号分隔） | 页脚展示哪些内置内容项：`stats` 字数、`focus` 专注徽标、`position` 行列、`mode` 视图模式 |
| `contextMenu` | `boolean` | `true` | `context-menu` | 编辑器内右键菜单 |
| `lineWidth` | `'narrow' \| 'standard' \| 'wide' \| 'full'` | `'standard'` | `line-width` | 正文行宽（640 / 820 / 1040 / 100%） |
| `aiConfig.baseURL` | `string` | `'https://api.openai.com/v1'` | `ai-base-url` | OpenAI 兼容接口根地址 |
| `aiConfig.apiKey` | `string` | `''` | `ai-api-key` | API Key，本地 Ollama 可留空 |
| `aiConfig.model` | `string` | `'gpt-4o-mini'` | `ai-model` | 模型名 |
| `aiConfig.temperature` | `number` | `0.7` | `ai-temperature` | 温度 0–2 |
| `aiConfig.systemPrompt` | `string` | 内置 `DEFAULT_AI_SYSTEM_PROMPT` | `ai-system-prompt` | 系统提示词；可自定义，留空/纯空白/未设置时回退内置默认 |
| `aiConfig.headers` | `Record<string,string>` | — | — | 附加请求头 |
| `aiConfig.provider` | `string` | `'openai'` | `ai-provider` | AI Provider 名称（内置 `openai` 兼容协议；可用 `registerAiProvider` 注册自定义协议适配器） |
| `aiConfig.timeoutMs` | `number` | `60000` | `ai-timeout` | 单次请求超时（ms，1000–600000），支持自动重试前归类为 `timeout` 错误 |
| `aiConfig.maxRetries` | `number` | `1` | `ai-retries` | 未输出内容前的可重试失败次数（0–5），指数退避重试网络错误 / 超时 / 408 / 409 / 425 / 429 / 5xx |
| `aiConfig.mcpServers` | `InkMarkAiMcpServer[]` | — | — | 外接 HTTP MCP 服务列表（`{ name?, url, headers?, timeoutMs? }`，Streamable HTTP / JSON-RPC 2.0）：自动握手并发现 `tools/list`，工具命名为 `mcp__<server>__<tool>` 并合并进工具循环 |
| `aiOpen` | `boolean` | `false` | `ai-open` | 是否默认展开 AI 对话弹窗（AI 为工具栏 `view.ai` 工具，按钮激活态随 `aiOpen` 变化） |
| `aiTools` | `boolean` | `true` | `ai-tools` | 是否向模型开放内置编辑器工具（读取文档/选区、读取标题/摘要、全文搜索与文档检查、列出/读取内容块、查询表情包列表、替换选区、插入光标、追加文末、整篇替换/清空、批量替换、整理全文、按块/章节替换/删除、设置标题/摘要；共 18 个工具，只读模式开放 9 个读取工具；高风险操作需确认，快捷指令不自动调用写入工具） |
| `aiConfig.models` | `string[]` | — | — | 多模型快速切换列表（同一 Provider 下的模型名；面板标题栏显示切换菜单） |
| `aiPrompts` | `InkMarkAiPrompt[]` | 续写/润色/总结/翻译 | — | AI 快捷指令（支持 `hidden` 隐藏与模板变量 `{{selection}}/{{document}}/{{title}}/{{abstract}}/{{input}}`；也可用 `getAiPrompts/setAiPrompts/addAiPrompt/updateAiPrompt/removeAiPrompt/moveAiPrompt/resetAiPrompts` API 或 Playground 设置弹窗管理） |
| `emojiGroups` | `InkMarkEmojiGroup[]` | `[]` | — | 外部图片表情包分组：注入后显示在表情选择器分组标签中，所有条目按图片处理（选中插入图片表情指令 `@emoji[名称](图片地址)`），支持 `configure({ emojiGroups })` 动态更新 |
| `focusMode` | `boolean` | `false` | `focus` | 专注模式（F8，只亮当前块，其余淡化 0.32；隐藏左右面板，保留工具栏/刻度/状态栏） |
| `typewriter` | `boolean` | `false` | `typewriter` | 打字机模式（F9，键盘输入/移动光标时居中） |
| `typewriterRatio` | `number` | `0.5` | `typewriter-ratio` | 光标行视口比例 0.4–0.7（超出自动钳制） |
| `highlightActiveLine` | `boolean` | `false` | `highlight-active-line` | 当前行高亮（F10，默认关闭） |
| `lineNumbers` | `boolean` | `false` | `line-numbers` | 行号 |
| `lineWrapping` | `boolean` | `true` | `line-wrapping` | 自动换行 |
| `fontSize` | `number` | 跟随变量 | `font-size` | 编辑器字号（px），设置后覆盖 `--ink-font-size` |
| `tabSize` | `number` | `2` | — | Tab 占位宽度 |
| `spellcheck` | `boolean` | `false` | `spellcheck` | 浏览器拼写检查 |
| `chineseTypography` | `boolean` | `true` | `chinese-typography` | 中文排版总开关（只读时自动关闭） |
| `smartPunctuation` | `boolean` | `true` | `smart-punctuation` | 智能标点 |
| `autoPair` | `boolean` | `true` | `auto-pair` | 英文括号/反引号自动配对 |
| `autoPairChinese` | `boolean` | `true` | `auto-pair-chinese` | 中文全角括号/引号自动配对 |
| `justify` | `boolean` | `false` | `justify` | 两端对齐 |
| `livePreview` | `boolean` | `true` | `live-preview` | 实时预览（关闭后 live 等同源码） |
| `highlightCode` | `boolean` | `true` | — | 代码高亮 |
| `mermaidTheme` | `string` | `'default'` | `mermaid-theme` | Mermaid 主题：`default / dark / forest / neutral / base` |
| `customCss` | `string` | `''` | `custom-css` | 注入主 Shadow DOM 与全部子组件 Shadow DOM 的 CSS |
| `locale` | `'zh-CN' \| 'en-US'` | `'zh-CN'` | `locale` | 内置界面语言 |
| `saveShortcut` | `boolean` | `true` | — | 是否启用 `Ctrl/⌘+S` 触发保存事件 |
| `debounce` | `number` | `120` | — | 大纲/状态栏刷新防抖（ms） |
| `ariaLabel` | `string` | `'InkMark Markdown 编辑器'` | — | 编辑区无障碍标签 |
| `resolveEmbed` | `(target, editor) => InkMarkEmbedResult \| null` | — | — | 自定义 `![[...]]` 渲染 |
| `resolveLink` | `(target, editor) => string \| null` | — | — | 自定义双链/图片地址解析 |
| `resolveFile` | `(target, editor) => InkMarkFileResult \| string \| null` | — | — | 解析文件块地址（返回 `{ url, name?, size? }` 或地址字符串） |
| `uploadImage` | `(file, editor, context) => Promise<string> \| string` | — | — | 图片上传回调：接收本地图片 `File`、编辑器 API 与上传上下文（`context.onProgress(0-100)` 驱动进度条），返回最终可访问的图片链接（直链）。配置后图片块编辑弹窗与插入图片对话框显示「从本地上传」按钮与上传进度，`fmt.imageLocal` 也优先调用；未配置时隐藏上传按钮，仅支持填入远程 URL。返回非法链接或抛错会在对应界面提示；可调用 `editor.uploadImage(file, onProgress?)` 复用同一逻辑 |
| `uploadFile` | `(file, editor, context) => Promise<string> \| string` | — | — | 文件上传回调：接收本地文件、编辑器 API 与上传上下文（`context.onProgress(0-100)`），返回最终可访问的文件链接（`http(s) / data / blob / 相对路径`）。配置后插入文件对话框显示「从本地上传文件」按钮与上传进度；未配置时隐藏上传按钮，仅支持填入远程 URL；可调用 `editor.uploadFile(file, onProgress?)` 复用 |
| `uploadVideo` | `(file, editor, context) => Promise<string> \| string` | — | — | 视频上传回调：接收本地视频、编辑器 API 与上传上下文（`context.onProgress(0-100)`），返回最终可访问的视频链接（`http(s) / data:video / blob / 相对路径`）。配置后插入视频对话框与视频块编辑弹窗显示「从本地上传视频」按钮与上传进度；未配置时隐藏上传按钮，仅支持填入远程 URL；可调用 `editor.uploadVideo(file, onProgress?)` 复用 |
| `onChange` | `(value, editor) => void` | — | — | 内容变化回调 |
| `onTitleChange` | `(title, editor) => void` | — | — | 文章标题块内容变化回调 |
| `onAbstractChange` | `(abstract, editor) => void` | — | — | 文章摘要区内容变化回调 |
| `onModeChange` | `(mode, editor) => void` | — | — | 模式变化回调 |
| `onThemeChange` | `(theme, editor) => void` | — | — | 主题变化回调 |
| `onSelectionChange` | `(selection, editor) => void` | — | — | 选区变化回调 |
| `onSave` | `(value, editor) => void` | — | — | 保存快捷键 / 保存命令回调 |
| `onLinkClick` | `(target, editor, event) => void` | — | — | 双链/嵌入点击回调 |
| `onFileDownload` | `(file, editor, event) => boolean \| void` | — | — | 文件卡片下载回调（`file` 为 `InkMarkFileInfo`，返回 `false` 阻止默认下载） |
| `onFileClick` | `(file, editor, event) => boolean \| void` | — | — | 文件卡片点击回调（返回 `false` 阻止默认打开/下载） |
| `onCommand` | `(id, editor) => void` | — | — | 任意命令执行后的回调 |

### 媒体上传示例（图片 / 文件 / 视频）

```js
el.configure({
  // 同理可配置 uploadFile / uploadVideo 供文件 / 视频插入与编辑弹窗使用
  uploadImage: async (file, editor, context) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: form,
      // 若使用 XMLHttpRequest / 分片上传，可实时回调上传进度 0–100：
      // context?.onProgress?.(Math.round((loaded / total) * 100));
    });
    const { url } = await res.json();
    context?.onProgress?.(100);
    return url; // 最终图片链接（会写回 Markdown 图片 ![描述](链接)）
  },
});

// 编程式上传并复用同一套校验/错误提示（可选传入进度回调）
const url = await el.uploadImage(file, (percent) => console.log(`${percent}%`));
```

### 外部表情包示例（`emojiGroups`）

```js
el.configure({
  emojiGroups: [
    {
      id: 'cats',            // 分组唯一 id（缺省自动生成；重复 id 仅保留首个）
      name: '猫咪',
      icon: '🐱',            // 可选：文本 / emoji / 图片链接；省略时使用首项图片，再退回名称首字
      items: [
        { name: '开心', url: '/emoji/cat-happy.png', code: 'happy', keywords: 'smile 猫猫' },
        { name: '无语', url: 'https://cdn.example.com/cat-speechless.png' },
      ],
    },
  ],
});
```

- **全部按图片处理**：外部表情在浮层中以 `<img>` 渲染；选中后插入图片表情指令 `@emoji[名称](图片地址)`（实时预览为行内 `<img>`，阅读模式为 `<img class="ink-emoji-image" data-ink-lightbox>`，可打开图片灯箱；行内大小由 `--ink-emoji-image-size` 控制），不会插入 Unicode 字符或短码文本；
- **健壮语法**：所有表情统一使用 `@emoji[...]` 指令（内置 `@emoji[smile]`、图片 `@emoji[名称](图片地址)`），旧 `:shortcode:` 语法已移除，不再与普通文本中的冒号内容冲突；
- **分组与搜索**：配置了至少一个有效外部组时，表情浮层显示「基础表情 + 各外部组」标签（带数量徽标，支持左右方向键/Home/End 直接切换分组；分组过多、标签溢出时自动出现左右滚动箭头，可点击或滚轮横向滚动，当前激活分组会自动滚入可视区）；**搜索只在当前分组内生效**，占位符会提示当前分组（如 `在「猫咪」中搜索…`），匹配基础表情的 `glyph` / `code` / `name` 或外部条目的 `name` / `code` / `keywords` 及分组名，切换分组会清空搜索；无匹配时显示当前分组的空状态；底部悬浮栏只显示当前项名称与数量；支持 `Enter` 插入首个结果、网格方向键/Home/End 导航、`Esc` 关闭；
- **校验与安全**：`url` 经图片地址清洗（拒绝 `javascript:` / `vbscript:` / 非 `data:image` 的 data URL），非法条目忽略；空分组忽略；分组 `icon` 若为图片链接同样清洗，带危险协议的非图片文本也会丢弃；名称缺省按 `code` → 文件名 → `表情` 回退；
- **动态更新**：`configure({ emojiGroups })` 会重新规范化并立即刷新选择器分组；`openEmojiPicker()` 在外部表情上返回对应的 `@emoji[名称](图片地址)` 字符串。

## 事件

既可以通过 `element.on('change', handler)` 订阅，也可以监听宿主元素上的原生 `CustomEvent`（事件名带 `ink:` 前缀，均 `bubbles: true, composed: true`，可穿透 Shadow DOM）：

```js
editor.addEventListener('ink:change', (e) => {
  console.log(e.detail.value); // string
});
```

| 事件名 | `detail` | 触发时机 |
|---|---|---|
| `change` / `ink:change` | `{ value }` | 文档内容变化（含编辑、命令、`setValue`） |
| `title-change` / `ink:title-change` | `{ title }` | 文章标题块内容变化（输入、`setTitle`、`configure({ title })`；`emit=false` 的 `setTitle` 除外） |
| `abstract-change` / `ink:abstract-change` | `{ abstract }` | 文章摘要区内容变化（输入、`setAbstract`、`configure({ abstract })`；`emit=false` 的 `setAbstract` 除外） |
| `abstract-collapse-change` / `ink:abstract-collapse-change` | `{ collapsed }` | 文章摘要区展开 / 收起状态切换（点击切换按钮、`setAbstractCollapsed` / `toggleAbstractCollapsed`、`configure({ abstractCollapsed })`） |
| `mode-change` | `{ mode }` | 视图模式切换 |
| `theme-change` | `{ theme, previous }` | 主题切换 |
| `focus-change` | `{ focusMode }` | 专注模式切换 |
| `typewriter-change` | `{ typewriter }` | 打字机模式切换 |
| `active-line-change` | `{ highlightActiveLine }` | 当前行高亮切换 |
| `outline-change` | `{ outline }` | 大纲显示切换 |
| `outline-mode-change` | `{ mode }` | 大纲布局切换（left / right / floating） |
| `outline-collapse-change` | `{ collapsed }` | 大纲收起 / 展开 |
| `outline-rail-side-change` | `{ side, visible }` | 章节刻度侧边或显隐切换 |
| `footer-change` | `{ footer, items }` | 页脚显示 / 展示内容变更 |
| `line-width-change` | `{ width }` | 正文行宽切换（`narrow / standard / wide / full`） |
| `ai-toggle` | `{ open }` | AI 对话弹窗展开/收起 |
| `selection-change` | `{ from, to, text }` | 选区变化 |
| `save` | `{ value }` | `Ctrl/⌘+S` 或 `file.save` 命令 |
| `link-click` | `{ target }` | 点击双链胶囊 / 嵌入卡片 / 阅读模式双链 |
| `file-click` | `InkMarkFileInfo` | 点击文件卡片主体（`{ name, url, target, ext, kind, size? }`） |
| `file-download` | `InkMarkFileInfo` | 点击文件卡片下载按钮（或点击非 http 链接卡片触发下载） |
| `command` | `{ id, payload }` | 执行任意命令 |
| `ai-message` | `{ role, content }` | AI 对话消息完成（role: user/assistant） |
| `ai-stream` | `{ content, delta }` | AI 流式输出增量 |
| `ai-error` | `{ message }` | AI 请求失败（用户主动停止不会触发） |
| `ai-tool-call` | `{ id, name, arguments }` | 模型调用内置编辑器工具前触发（`arguments` 为 JSON 字符串） |
| `ai-tool-result` | `{ id, name, result, error }` | 内置编辑器工具或外部 MCP 工具执行完成（`result` 为结果文本/JSON 字符串，`error` 表示执行失败） |
| `ai-mcp-error` | `{ server, message }` | 外部 HTTP MCP 服务发现/连接失败（跳过该服务，不阻塞对话） |
| `ai-applied` | `{ mode }` | AI 结果应用到编辑器（replace/insert/append） |
| `table-commit` | `{ source }` | 预留事件（表格提交内部通过事务完成） |

## 文章标题块与摘要区

开启 `titleBlock` / `abstractBlock` 后，内容区最顶部会依次显示独立的文章标题块与摘要区（位于工具栏下方、正文编辑/阅读区上方，与 Markdown `value` 完全分离），适合实现「标题 + 摘要 + 正文」式的文章布局：

```js
// HTML 属性：<ink-mark title-block abstract-block title="我的文档" abstract="摘要内容"></ink-mark>
el.configure({
  titleBlock: true,
  title: '我的文档',
  abstractBlock: true,
  abstract: '本文摘要内容，支持多行。',
});

el.getTitle();                  // '我的文档'
el.setTitle('新标题');           // 更新标题并触发 title-change / onTitleChange
el.setTitle('静默标题', false);  // 更新标题但不触发事件
el.getAbstract();               // '本文摘要内容，支持多行。'
el.setAbstract('新摘要\n第二行'); // 更新摘要并触发 abstract-change / onAbstractChange
el.setAbstract('静默摘要', false);
el.setAbstractCollapsed(true);    // 收起摘要（内容超出收起高度时可点击「展开」恢复）
el.toggleAbstractCollapsed();     // 展开 / 收起切换；也可传 true/false 指定状态

el.on('title-change', ({ title }) => console.log(title));
el.addEventListener('ink:abstract-change', (e) => console.log(e.detail.abstract));
el.addEventListener('ink:abstract-collapse-change', (e) => console.log(e.detail.collapsed));
```

- 标题为单行输入框：同时启用摘要区时按 `Enter` 聚焦摘要区并把光标放到摘要末尾，未启用摘要区时把焦点移到正文开头；摘要区为自适应高度的多行 textarea（受 `--ink-abstract-max-height` 限制，超出内部滚动），按 `Enter` 把焦点移到正文开头、`Shift+Enter` 换行；`readonly` 配置或 `reading` 模式下两者只读但仍显示；
- 摘要区展开 / 收起：当摘要内容超过 `--ink-abstract-collapsed-height`（默认 `3.5em`，约两行）时，克制的「展开 / 收起」文字按钮悬浮于摘要区右下角并与末行同高（不单独占一行，自动为文字让出右侧空间，带 `aria-expanded`）；收起态限制为收起高度并隐藏溢出，展开态恢复自适应高度；内容较短时自动隐藏按钮；可通过 `abstractCollapsed` / HTML `abstract-collapsed`、`setAbstractCollapsed(collapsed)` / `toggleAbstractCollapsed(force?)` 控制，状态变化触发 `abstract-collapse-change`；只读 / 阅读模式下切换按钮仍可用；
- 滚动自动隐藏摘要区：实时预览 / 源码 / 阅读模式的内容区向下滚动超过 `32px` 时自动隐藏摘要区（标题区保持显示），滚动回到顶部自动恢复显示；这是纯视觉状态（根类 `ink-abstract-auto-hidden`），不修改 `abstractBlock` / `abstractCollapsed` 配置也不触发事件，手动「收起」状态在滚出与回顶后保持不变；
- 标题块与摘要区在实时预览/源码模式与正文内容宽度对齐，在阅读模式与阅读内容宽度对齐；标题内块、摘要内块底部各有极淡的 1px 分隔线（`--ink-article-divider`，默认 `rgba(15, 23, 42, 0.06)`，仅内容宽度），将标题区、摘要区与正文区分隔开；
- 标题样式通过 `--ink-title-color` / `--ink-title-placeholder` / `--ink-title-font-size` / `--ink-title-weight` 自定义，摘要样式通过 `--ink-abstract-color` / `--ink-abstract-placeholder` / `--ink-abstract-font-size` / `--ink-abstract-weight` / `--ink-abstract-max-height` / `--ink-abstract-collapsed-height` / `--ink-abstract-toggle-color` 自定义；也可用 `ink-mark::part(title-block)` / `ink-mark::part(title-input)` / `ink-mark::part(abstract-block)` / `ink-mark::part(abstract-input)` / `ink-mark::part(abstract-toggle-row)` / `ink-mark::part(abstract-toggle)` 调整；`getTitle()` / `setTitle()` / `getAbstract()` / `setAbstract()` / `setAbstractCollapsed()` / `toggleAbstractCollapsed()` 同时存在于 `<ink-mark>`、`InkMarkEditor` 与 `InkMarkEditorApi`。

## 不落盘/只读说明

- InkMark 不访问网络，除非用户主动使用 AI 助手或点击外链；
- AI 请求由浏览器 `fetch` 直接发往你配置的 `baseURL`，请确保目标服务允许跨域（CORS）或在同源代理后使用；
- API Key 仅保存在当前编辑器实例内存中，不会写入 localStorage / 日志。
