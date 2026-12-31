# InkMark 配置参考

配置方式：`element.configure({ ... })` 增量更新，或使用 HTML 属性（kebab-case）。

## 全部选项

| 选项 | 类型 | 默认 | HTML 属性 | 说明 |
|---|---|---|---|---|
| `value` | string | `''` | `value` | Markdown 内容 |
| `placeholder` | string | 中文提示 | `placeholder` | 占位文本 |
| `mode` | `'live' \| 'source' \| 'reading'` | `'live'` | `mode` | 视图模式 |
| `theme` | string | `'ink-theme-default'` | `theme` | 顶层主题 class；仅内置默认主题，其他主题由用户自定义 class + `--ink-*` 变量 |
| `readonly` | boolean | `false` | `readonly` | 只读 |
| `toolbar` | boolean \| string[] | `true` | `toolbar` | 工具栏显示/隐藏，或通过命令 id 数组配置加载哪些功能（`'-'` 为分隔符） |
| `titleBlock` | boolean | `false` | `title-block` | 是否加载独立的文章标题块（位于内容区最顶部，与正文 Markdown 内容分离） |
| `title` | string | `''` | `title` | 文章标题块内容（纯文本、单行，与 `value` 分离；可用 `getTitle()` / `setTitle()` 读写） |
| `abstractBlock` | boolean | `false` | `abstract-block` | 是否加载独立的文章摘要区（位于标题块下方、正文上方，与正文分离） |
| `abstract` | string | `''` | `abstract` | 文章摘要区内容（纯文本、可多行，与 `value` 分离；可用 `getAbstract()` / `setAbstract()` 读写） |
| `abstractCollapsed` | boolean | `false` | `abstract-collapsed` | 摘要区是否收起（内容超过 `--ink-abstract-collapsed-height` 时显示「展开 / 收起」按钮；可用 `setAbstractCollapsed()` / `toggleAbstractCollapsed()`） |
| `outline` | boolean | `true` | `outline` | 大纲面板 |
| `outlineWidth` | number | `220` | — | 大纲宽度 px |
| `outlineMode` | `'left' \| 'right' \| 'floating'` | `'left'` | `outline-mode` | 大纲布局：靠左 / 靠右 / 悬浮（均可收起展开） |
| `outlineCollapsed` | boolean | `false` | `outline-collapsed` | 大纲收起状态 |
| `outlineRail` | boolean | `true` | `outline-rail` | 章节刻度条（false 隐藏） |
| `outlineRailSide` | `'left' \| 'right'` | `'left'` | `outline-rail-side` | 刻度靠左 / 靠右 |
| `outlineRailLength` | `'uniform' \| 'level'` | `'uniform'` | `outline-rail-length` | 刻度长度 |
| `footer` | boolean | `true` | `footer` | 显示 / 隐藏页脚（底部状态栏） |
| `footerItems` | `('stats'\|'focus'\|'position'\|'mode')[]` | 全部内置项 | `footer-items` | 页脚展示哪些内置内容（不含主题名称与打字机徽标） |
| `contextMenu` | boolean | `true` | `context-menu` | 编辑器内右键菜单（快捷图标组 + 多级子菜单） |
| `lineWidth` | `'narrow' \| 'standard' \| 'wide' \| 'full'` | `'standard'` | `line-width` | 正文行宽（640 / 820 / 1040 / 100%） |
| `aiConfig` | Partial<InkMarkAiConfig> | 见 AI 参考 | `ai-*` | AI 接口配置 |
| `aiOpen` | boolean | `false` | `ai-open` | 是否默认展开 AI 对话弹窗（工具栏 `view.ai` 按钮激活态同步，弹窗可拖拽/左右停靠） |
| `aiTools` | boolean | `true` | `ai-tools` | 是否向模型开放内置编辑器工具（读取文档/选区/标题/摘要、搜索/检查文档、列出/读取内容块、查询表情包列表、替换选区/插入光标/追加文末、整篇替换/清空、批量替换、整理全文、按块/章节替换/删除、设置标题/摘要；共 18 个，只读模式开放 9 个读取工具；高风险操作弹窗确认；详见 ai-config.md） |
| `aiConfig.models` | string[] | — | — | 多模型快速切换列表（面板标题栏切换菜单） |
| `aiPrompts` | InkMarkAiPrompt[] | 内置 4 个 | — | AI 快捷指令（`hidden` 可隐藏；提示词支持 `{{selection}}/{{document}}/{{title}}/{{abstract}}/{{input}}` 变量；代码 API `getAiPrompts/setAiPrompts/addAiPrompt/updateAiPrompt/removeAiPrompt/moveAiPrompt/resetAiPrompts`） |
| `emojiGroups` | InkMarkEmojiGroup[] | `[]` | — | 外部图片表情包分组（`{ id, name, icon?, items: [{ name, url, code?, keywords? }] }`）：显示为表情选择器分组标签，所有条目按图片处理，选中后插入图片表情指令 `@emoji[名称](图片地址)`（内置表情为 `@emoji[shortcode]`）；url 经安全清洗（拒绝危险协议/非图片 data:），非法条目与空分组忽略、重复 id 仅保留首个；`configure({ emojiGroups })` 可动态更新 |
| `focusMode` | boolean | `false` | `focus` | 专注模式（F8，只亮当前块，其余淡化；Esc 不退出） |
| `typewriter` | boolean | `false` | `typewriter` | 打字机模式（F9） |
| `typewriterRatio` | number | `0.5` | `typewriter-ratio` | 光标行比例（0.4-0.7） |
| `highlightActiveLine` | boolean | `false` | `highlight-active-line` | 当前行高亮（F10，默认关） |
| `lineNumbers` | boolean | `false` | `line-numbers` | 显示行号 |
| `lineWrapping` | boolean | `true` | `line-wrapping` | 自动换行 |
| `fontSize` | number | 未设置 | `font-size` | 字号 px（覆盖 `--ink-font-size`） |
| `tabSize` | number | `2` | — | Tab 宽度 |
| `spellcheck` | boolean | `false` | `spellcheck` | 拼写检查 |
| `chineseTypography` | boolean | `true` | `chinese-typography` | 中文排版总开关 |
| `smartPunctuation` | boolean | `true` | `smart-punctuation` | 智能标点 |
| `autoPair` | boolean | `true` | `auto-pair` | 英文配对 |
| `autoPairChinese` | boolean | `true` | `auto-pair-chinese` | 中文全角配对 |
| `justify` | boolean | `false` | `justify` | 两端对齐 |
| `livePreview` | boolean | `true` | `live-preview` | 实时预览 |
| `highlightCode` | boolean | `true` | — | 代码高亮 |
| `mermaidTheme` | string | `'default'` | `mermaid-theme` | Mermaid 主题 |
| `customCss` | string | `''` | `custom-css` | 注入主 Shadow DOM 与全部子组件 Shadow DOM 的 CSS |
| `locale` | `'zh-CN' \| 'en-US'` | `'zh-CN'` | `locale` | 界面语言 |
| `saveShortcut` | boolean | `true` | — | 启用 Mod+S |
| `debounce` | number | `120` | — | 辅助刷新防抖 ms |
| `ariaLabel` | string | `'InkMark Markdown 编辑器'` | — | 编辑区 aria-label |
| `resolveEmbed` | function | — | — | `(target, editor) => { title?, html?, url?, href? }` |
| `resolveLink` | function | — | — | `(target, editor) => string \| null` |
| `resolveFile` | function | — | — | `(target, editor) => { url?, name?, size? } \| string \| null`（解析 `> [!FILE]` 文件块地址） |
| `uploadImage` | function | — | — | `(file, editor, { onProgress }) => Promise<string> \| string`（图片上传方法：接收本地图片 `File`，返回最终图片链接；配置后图片块编辑弹窗与插入图片对话框显示「从本地上传」按钮与进度条，`onProgress(0-100)` 驱动百分比，`fmt.imageLocal` 优先调用；未配置时隐藏上传按钮，仅填远程 URL；也可调用 `editor.uploadImage(file, onProgress?)` 复用） |
| `uploadFile` | function | — | — | `(file, editor, { onProgress }) => Promise<string> \| string`（文件上传方法：返回 `http(s)/data/blob/相对路径`；配置后插入文件对话框显示「从本地上传文件」按钮与进度条，未配置时仅填远程 URL；也可调用 `editor.uploadFile(file, onProgress?)`） |
| `uploadVideo` | function | — | — | `(file, editor, { onProgress }) => Promise<string> \| string`（视频上传方法：返回 `http(s)/data:video/blob/相对路径`；配置后插入视频对话框与视频块编辑弹窗显示「从本地上传视频」按钮与进度条，未配置时仅填远程 URL；也可调用 `editor.uploadVideo(file, onProgress?)`） |
| `onChange` | function | — | — | `(value, editor) => void` |
| `onTitleChange` | function | — | — | `(title, editor) => void` |
| `onAbstractChange` | function | — | — | `(abstract, editor) => void` |
| `onModeChange` | function | — | — | `(mode, editor) => void` |
| `onThemeChange` | function | — | — | `(theme, editor) => void` |
| `onSelectionChange` | function | — | — | `({from,to,text}, editor) => void` |
| `onSave` | function | — | — | `(value, editor) => void` |
| `onLinkClick` | function | — | — | `(target, editor, event) => void` |
| `onFileDownload` | function | — | — | `(file, editor, event) => boolean \| void`（`file` 为 `InkMarkFileInfo`，返回 `false` 阻止默认下载） |
| `onFileClick` | function | — | — | `(file, editor, event) => boolean \| void`（返回 `false` 阻止默认打开/下载） |
| `onCommand` | function | — | — | `(id, editor) => void` |

## 事件（`el.on(type, handler)` 或 `ink:*` DOM 事件）

`change` `{value}`、`title-change` `{title}`、`abstract-change` `{abstract}`、`abstract-collapse-change` `{collapsed}`、`mode-change` `{mode}`、`theme-change` `{theme, previous}`、`focus-change` `{focusMode}`、`typewriter-change` `{typewriter}`、`active-line-change` `{highlightActiveLine}`、`outline-change` `{outline}`、`outline-mode-change` `{mode}`、`outline-collapse-change` `{collapsed}`、`outline-rail-side-change` `{side, visible}`、`footer-change` `{footer, items}`、`line-width-change` `{width}`、`ai-toggle` `{open}`、`selection-change` `{from, to, text}`、`save` `{value}`、`link-click` `{target}`、`file-click` `InkMarkFileInfo`、`file-download` `InkMarkFileInfo`、`command` `{id, payload}`、`ai-message` `{role, content}`、`ai-stream` `{content, delta}`、`ai-tool-call` `{id, name, arguments}`、`ai-tool-result` `{id, name, result, error}`、`ai-mcp-error` `{server, message}`、`ai-error` `{message}`、`ai-applied` `{mode}`、`table-commit` `{source}`。

完整事件映射见 `docs/api/types.md` 的 `InkMarkEventMap`。

```js
el.on('change', ({ value }) => { /* ... */ });
el.addEventListener('ink:save', (e) => console.log(e.detail.value));
```

## 媒体上传与进度（图片 / 文件 / 视频）

```js
el.configure({
  // 三个回调独立配置；签名均为 (file, editor, { onProgress }) => Promise<string> | string
  uploadImage: async (file, editor, { onProgress }) => {
    // 使用 XMLHttpRequest / 分片上传时可实时上报 0–100
    onProgress?.(30);
    const url = await uploadToOss(file, { onProgress });
    onProgress?.(100);
    return url; // 返回 http(s) / data:image / blob / 相对路径
  },
  uploadFile: async (file, editor, { onProgress }) => uploadFileToServer(file, { onProgress }),
  uploadVideo: async (file, editor, { onProgress }) => uploadVideoToServer(file, { onProgress }),
});

// 编程式复用同一套校验与进度回调
const imageUrl = await el.uploadImage(file, (percent) => console.log(percent));
const fileUrl = await el.uploadFile(file);
const videoUrl = await el.uploadVideo(file);
```

- 配置了对应回调时：插入图片/文件/视频对话框显示本地上传按钮与进度条，图片块/视频块编辑弹窗也显示本地上传与进度；`onProgress` 未调用时进度条显示不确定动画，调用后显示百分比与状态文案。
- 未配置时：隐藏上传按钮与进度条，只支持填入远程 URL（允许留空插入占位块）。
- 上传返回链接校验：图片 `http(s)/data:image/blob/相对路径`、文件 `http(s)/data/blob/相对路径`、视频 `http(s)/data:video/blob/相对路径`；非法链接或抛错在界面提示。

## 常用配置示例

```js
// 沉浸写作
el.configure({ mode: 'live', focusMode: true, typewriter: true, typewriterRatio: 0.45, outline: false });

// 极简工具栏
el.configure({ toolbar: ['edit.undo', 'edit.redo', '-', 'mode.live', 'mode.source', 'mode.reading', 'view.ai'] });

// 配置工具栏加载哪些功能列表（'-' 为分隔符）
el.configure({ toolbar: ['fmt.bold', 'fmt.italic', '-', 'mode.live', 'mode.reading'] });

// 大纲布局 / 收起 / 刻度位置 / 页脚
el.configure({ outlineMode: 'floating', outlineCollapsed: false, outlineRailSide: 'right', footer: true, footerItems: ['stats', 'position'] });

// 腾讯文档风格：开启独立文章标题块与摘要区，与正文 value 分离
// HTML 写法：<ink-mark title-block abstract-block title="项目周报" abstract="摘要内容"></ink-mark>
el.configure({
  titleBlock: true,
  title: '项目周报',
  abstractBlock: true,
  abstract: '本周进展摘要，支持多行。',
});
el.getTitle();    // '项目周报'
el.setTitle('新标题'); // 触发 title-change / onTitleChange
el.setTitle('静默标题', false); // 不触发事件
el.getAbstract(); // '本周进展摘要，支持多行。'
el.setAbstract('新摘要\n第二行'); // 触发 abstract-change / onAbstractChange
el.setAbstract('静默摘要', false);
el.setAbstractCollapsed(true);  // 收起摘要；内容超出收起高度时显示「展开」按钮
el.toggleAbstractCollapsed();   // 展开 / 收起切换（也可传 true/false）
el.on('title-change', ({ title }) => saveTitle(title));
el.on('abstract-change', ({ abstract }) => saveAbstract(abstract));
el.on('abstract-collapse-change', ({ collapsed }) => console.log(collapsed));
// 标题区按 Enter：摘要区已启用时聚焦摘要区末尾，否则聚焦正文开头；
// 摘要区按 Enter 聚焦正文开头，Shift+Enter 换行；
// 内容区向下滚动超过 32px 时自动隐藏摘要区，滚回顶部自动恢复（不改配置不触发事件）

// 只读阅读
el.configure({ mode: 'reading', readonly: true, toolbar: false, outline: true });

// 中文排版全开
el.configure({ chineseTypography: true, smartPunctuation: true, autoPair: true, autoPairChinese: true, justify: true });

// 外部图片表情包分组（选中后插入图片表情指令 @emoji[名称](图片地址)）
el.configure({
  emojiGroups: [
    {
      id: 'cats',
      name: '猫咪',
      icon: '🐱', // 可为文本/emoji/图片链接，省略时使用首项图片缩略图
      items: [
        { name: '开心', url: '/emoji/cat-happy.png', code: 'happy', keywords: 'smile 猫猫' },
        { name: '无语', url: 'https://cdn.example.com/cat-speechless.png' },
      ],
    },
  ],
});
```
