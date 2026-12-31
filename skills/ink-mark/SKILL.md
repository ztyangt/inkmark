---
name: ink-mark
description: >-
  使用 inkmark-editor（InkMark）Web Components Markdown 编辑器时使用本技能：
  定制多主题（顶层 theme class + --ink-* CSS 变量）、编写/修改编辑器配置（configure 选项与 HTML 属性）、
  组合命令/快捷键/斜杠命令、编写插件（registerPlugin、ctx.registerCustomBlock 自定义内容块、registerFooterItem 页脚项）、
  媒体上传（图片 uploadImage / 文件 uploadFile / 视频 uploadVideo，返回 URL 并通过 context.onProgress 上报进度）、
  接入自定义 AI 接口（OpenAI 兼容 baseURL/apiKey、Provider、MCP 工具）与纯展示阅读器（inkmark-editor/reader）。
  当用户提到 InkMark、<ink-mark>、inkmark-editor、自定义编辑器主题/样式、编辑器配置、媒体上传、AI 助手接入、
  工具栏/主题/插件定制、Markdown 展示阅读器时触发。
---

# InkMark（inkmark-editor）AI 定制技能

InkMark 是一个基于 **TypeScript + Vite + CodeMirror 6 + Web Components** 的 Markdown 编辑器。
你的任务是帮助用户 **只使用真实存在的 API / CSS 变量 / 命令 id** 生成可直接运行的定制代码（主题、配置、插件、AI 接入）。

## 工作流程

1. **先判断需求类型**（可多选）：
   - **主题 / 样式**：用户要配色、字体、圆角、代码配色、多主题切换（**不同主题可以有不同布局**）、自定义某一块界面样式（工具栏/大纲/刻度/页脚/搜索/命令面板/AI/弹层/右键菜单/块手柄等）→ 读取 `references/css-variables.md` 与 `references/themes.md`。
     注意：InkMark **仅内置一套默认主题 `ink-theme-default`（清爽浅色 · 蓝色强调）**，没有内置深色/护眼等其他主题；其他主题一律由用户在全局 CSS 中自定义主题类名与 `--ink-*` 变量。
     每一块都提供三层样式 API：① 按块分组的 `--ink-*` CSS 变量；② `editor.addStyle(css, target?)`（`target` 可为 `'all' | 'root' | 'toolbar' | 'outline' | 'outline-rail' | 'statusbar' | 'search' | 'command-palette' | 'ai' | 'slash' | 'pickers' | 'context-menu'`，返回取消函数）或 `configure({ customCss })` 注入到主 Shadow DOM 与全部子组件 Shadow DOM；③ `ink-mark::part(...)`（含 `exportparts` 导出的子部件）。**主题级样式/布局**：当前主题 class 同步到宿主与 `.ink-root`，`data-ink-theme` 同步到宿主、`.ink-root` 与全部子组件宿主，因此在 `customCss`/`addStyle` 中用 `:host([data-ink-theme="主题名"]) ...` 即可编写只对该主题生效的样式与布局（工具栏位置/方向、页脚隐藏、大纲/刻度、内容宽度等），切换主题自动切换且无需重建；外部全局 CSS 用 `ink-mark.主题名::part(...)` 或 `ink-mark[data-ink-theme="主题名"]::part(...)`。
   - **配置 / 布局 / 行为**：用户要默认模式、隐藏大纲/工具栏、可选文章标题块/摘要区（`titleBlock`/`abstractBlock` 与 `getTitle/setTitle/getAbstract/setAbstract`）、外部图片表情包分组 `emojiGroups`（表情语法 `@emoji[code]` / `@emoji[名称](图片地址)`）、专注/打字机、中文排版、AI 配置 → 读取 `references/configuration.md` 与 `references/ai-config.md`。
   - **媒体上传 / 进度**：用户要给图片、文件或视频增加本地上传（返回 URL）或进度显示 → 读取 `references/configuration.md` 的「媒体上传与进度」示例；三个回调 `uploadImage` / `uploadFile` / `uploadVideo` 签名为 `(file, editor, { onProgress }) => Promise<string> | string`，配置后各自插入对话框与图片/视频/文件卡片编辑弹窗显示本地上传按钮与进度条；未配置时只支持填入远程 URL。
   - **命令 / 快捷键 / 斜杠命令**：用户要新增操作入口或调整工具栏 → 读取 `references/commands.md`、`references/plugins.md`。
   - **插件 / 功能扩展**：用户要注册命令、斜杠命令、工具栏按钮、CSS、markdown-it 插件、自定义内容块（`ctx.registerCustomBlock`）、事件监听 → 读取 `references/plugins.md`。
   - **纯展示 / 阅读器**：用户要把编辑好的 Markdown 在前台/预览页纯展示、按需加载、需要实时联动大纲、自定义大纲样式或渲染自定义内容块 → 读取 `references/reader.md`（入口 `inkmark-editor/reader`，`createReader` / `<ink-mark-reader>`，自定义块通过 `customBlocks` 选项传入）。
2. **只使用 references 中列出的名字**：
   - CSS 变量必须带 `--ink-` 前缀且来自 `css-variables.md`；不要编造变量。
   - 配置项必须来自 `configuration.md`；命令 id 必须来自 `commands.md`（或用户自己注册的插件命令）。
   - 插件上下文方法只能是 `registerCommand / registerSlashCommand / addToolbarItem / addStyle / addMarkdownPlugin / registerCustomBlock / registerFooterItem / on / host / editor`；`addStyle(css, target?)` 支持与 `editor.addStyle` 相同的 target 参数。
   - 自定义样式只能使用 `references/css-variables.md` 中列出的 CSS 变量、`target` 值、`::part()` 名称与内部选择器；不要编造未列出的变量或 part 名。
3. **默认主题与自定义主题（重点）**：
   - 组件**只内置一个默认主题**：`ink-theme-default`（清爽浅色 · 蓝色强调，也是不传 `theme` 时的默认值）；不存在其他内置主题。
   - 用户需要其他主题时，由用户自定义：传入任意顶层 class 名（例如 `brand-night`），并在全局 CSS 中定义同名 class 的 `--ink-*` 变量。
   - `theme` 类名会同时加到 `<ink-mark>` 宿主与内部 `.ink-root`；每个主题 class 写一个独立规则块，**不要**把多个主题的变量混在同一选择器里。
   - 切换用 `element.setTheme('brand-night')` 或 `el.configure({ theme: 'brand-night' })`，立即生效。
   - 自定义主题 class 定义在页面全局 CSS 即可（CSS 变量继承进 Shadow DOM）；若使用 `customCss`，请写 `.brand-night { ... }` 即可命中 `.ink-root`；主题专属结构/布局样式统一写在 `customCss`/`addStyle` 中并用 `:host([data-ink-theme="brand-night"]) ...` 作用域。
   - 只覆盖需要的变量，其余会走组件内置 fallback 值。
4. **输出规范**：
   - 给出完整可复制的 CSS + JS/TS/HTML 片段；自定义样式时优先给主题变量写法，需要覆盖某块内部结构时给 `editor.addStyle(css, target)` 示例（并说明返回取消函数），少用 `::part()` + `!important`。
   - 若涉及事件，使用 `el.addEventListener('ink:change', ...)` 或 `el.on('change', ...)`；不要假设有未列出的 `ink:*` 事件。
   - 若用户要框架集成（React/Vue/Svelte/Angular），使用 `<ink-mark>` 自定义元素 + ref/onMounted/useEffect 命令式调用 `configure()`、`setTheme()`、`addEventListener('ink:change')`；不要编造框架专用组件包（如 `inkmark-editor-react` 并不存在）。
5. **安全与边界**：
   - API Key 只放在运行时配置或示例占位符（`sk-...`），提醒用户不要提交到仓库或公开页面。
   - 不声称支持不存在的功能（例如没有内置全库 RAG、没有云同步、没有协作 CRDT）。

## 常用编程 API（均来自真实导出/实例方法）

```js
const el = document.querySelector('ink-mark');
// 内容与文章头
el.setValue('# 标题\n正文'); el.getValue();
el.setTitle('标题'); el.setAbstract('摘要'); el.setAbstractCollapsed(true);
// 模式 / 主题 / 行宽
el.setMode('live'); el.setTheme('my-theme'); el.setLineWidth('wide');
el.toggleFocusMode(true); el.toggleTypewriter(true); el.toggleFullscreen(true);
// 扩展
const off = el.registerPlugin({ name: 'demo', install(ctx) {} });
el.registerCustomBlock({ name: 'card', match: (line) => line.startsWith(':::card'), render: (ctx) => ctx.source });
el.addStyle('.ink-root { --ink-primary: #0066ff; }', 'all');
// 媒体上传
await el.uploadImage(file, (percent) => console.log(percent));
// AI
el.setAiConfig({ baseURL: 'https://api.example.com/v1', apiKey: 'sk-...', model: 'gpt-4o-mini' });
el.toggleAi(true);
// 事件
const offEvent = el.on('change', ({ value }) => console.log(value.length));
```

> 完整导出与类型以 `docs/api/`（API 总览 / Element / Editor / Renderer / Reader / Types）为准；本技能 references 中的所有名字均来自真实实现，不要编造未列出的 API、配置项、命令 id、CSS 变量或 part 名。

## 最小可运行模板

```html
<ink-mark id="editor" theme="ink-theme-default" style="--ink-height: 600px"></ink-mark>
<script type="module">
  import 'inkmark-editor';
  const editor = document.querySelector('#editor');

  // 自定义主题 class（本页面全局 CSS 中定义同名 class 的 --ink-* 变量）
  editor.setTheme('my-theme');

  // 配置
  editor.configure({
    mode: 'live',
    outline: true,
    chineseTypography: true,
    aiConfig: { baseURL: 'https://api.openai.com/v1', apiKey: 'sk-...', model: 'gpt-4o-mini' },
  });

  // 事件
  editor.addEventListener('ink:change', (e) => console.log(e.detail.value));
</script>
```

## 大文档（百万字）性能与接入建议

- InkMark 已针对 100 万+ 字符文档做优化：块级 Widget 仅渲染视口窗口、大纲/刻度对海量标题虚拟化、阅读模式 > 12 万字符自动分块渐进渲染、大文档 `setValue` 后大纲/字数统计延后刷新。
- 首次加载可直接通过 `value` 属性或 `configure({ value })` / `setValue()` 传入完整内容；百万字文档不需要手动切到 `source` 模式。
- 文档很长且回调不需要全文时，避免在 `ink:change` / `onChange` 中同步做全文正则或反复 `split('\n')`（事件每次携带完整 `value`）；可自行防抖，或直接读取 `editor.getView().state.doc`。需要更宽松的辅助刷新防抖可设置 `configure({ debounce: 150 })`。
- 阅读模式下含脚注或 `[TOC]` 的超大文档会回退整篇渲染；若追求最快切换，可移除这些全局语法或保持实时预览模式。

## 参考资料

- `references/css-variables.md`：自定义样式 API（`addStyle(css, target?)`、`customCss`、`::part()`）、按界面块分组的全部 CSS 变量
- `references/themes.md`：唯一默认主题、自定义主题写法、完整自定义主题示例（深色 / 暖纸等按需定义）
- `references/configuration.md`：全部 configure 选项、HTML 属性、事件
- `references/commands.md`：内置命令 id、斜杠命令、快捷键、工具栏配置
- `references/plugins.md`：插件接口、自定义内容块 `registerCustomBlock`（编辑器）/`customBlocks`（阅读器）与完整示例
- `references/ai-config.md`：AI 配置、OpenAI/Ollama/网关示例、流式与编程式调用
- `references/reader.md`：纯展示阅读器 `inkmark-editor/reader`（`createReader` / `<ink-mark-reader>`、实时联动大纲、CSS 变量 / `::part()` / `customCss` / `outline.render` / `slot="outline"` 样式定制、事件、自定义内容块 `customBlocks` 与按需加载）
