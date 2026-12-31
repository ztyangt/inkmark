<p align="center"><img src="docs/public/logo.svg" width="88" height="88" alt="InkMark logo" /></p>

# InkMark · `inkmark-editor`

> 基于 **TypeScript + Vite 8 + CodeMirror 6 + Web Components** 的 Markdown 编辑器。
> 在**标准 Markdown** 之上扩展标注、文件卡片、视频块、图片块、公式、Mermaid 图表、双链/嵌入、表情指令等语法，一套组件同时支持：所见即所得（实时预览）/ 源码 / 阅读三模式、数学公式、Mermaid、代码高亮、所见即所得表格、块操作、双链胶囊、标注、文件卡片（文件分享下载与弹窗编辑）、视频块、脚注、中文排版、搜索替换、命令面板、斜杠命令、AI 助手、多主题 CSS 变量与插件扩展。

[![npm](https://img.shields.io/badge/npm-inkmark-editor-cb3837)](https://www.npmjs.com/package/inkmark-editor)
[![GitHub](https://img.shields.io/badge/GitHub-ztyangt%2Finkmark-181717?logo=github)](https://github.com/ztyangt/inkmark)
[![license](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

**InkMark** 是一个面向现代浏览器的可嵌入 Markdown 编辑器：以 `<ink-mark>` Web Component 即插即用，内置实时预览 / 源码 / 阅读三模式、完整的 Markdown 扩展语法、AI 助手与纯展示阅读器，并提供主题变量、插件扩展与完整 TypeScript 类型。

> 文档站、在线 Playground 与完整 API 参考位于仓库 `docs/`：本地执行 `npm run dev` 即可打开产品首页、文档与在线体验页。

**目录**：[特性](#-特性) · [安装](#-安装) · [快速开始](#-快速开始) · [主题与 CSS 变量](#-主题与-css-变量) · [配置选项](#️-配置选项节选) · [AI 助手](#-ai-助手) · [插件与扩展](#-插件与扩展) · [性能](#-性能) · [本地开发](#️-本地开发) · [项目结构](#-项目结构) · [贡献与反馈](#-贡献与反馈)

---

## ✨ 特性

- **即插即用**：以 `<ink-mark>` 标签直接使用，可用于 HTML / React / Vue / Svelte / Angular / 原生 JS。
- **三种视图模式**：`live`（所见即所得实时预览）、`source`（Markdown 源码）、`reading`（阅读渲染）。
- **实时预览（WYSIWYG）**：基于 CodeMirror 6 的 Decoration / Widget 与 Lezer 增量语法树；光标进入语法范围时自动还原 Markdown 源码，离开后恢复排版效果。
- **Markdown 扩展**：GFM 表格、任务列表、删除线、高亮（`==高亮==` 与彩色高亮 `==🔴高亮==`）、上标 `^text^`、下标 `~text~`、下划线 `<u>text</u>`、脚注、引用块与标注、文件块/文件卡片（`> [!FILE] 文件名 | 下载地址`，17 类文件专属 SVG 图标，支持下载/复制/自定义解析）、视频块（唯一自定义指令 `@video[标题](地址)`，不支持 `> [!VIDEO]` 引用块写法；内置轻量主题播放器 `<ink-video-player>`（固定 16:9 画幅、淡淡主题背景卡片、无下方标题且与卡片无间隙）：深色渐变统一控制条/键盘/倍速/画中画/全屏、右上角与公式块一致的源码/编辑小按钮（鼠标悬浮才显示）（编辑弹窗修改标题与地址、校验非法协议）、加载失败重试，零第三方依赖，支持本地视频与 `data:video`）、标准 Markdown 图片（`![描述](图片地址)`，独立成行时渲染为单张图片块并可像视频块一样悬停编辑/源码/弹窗修改；无拼图/`@image` 指令；实时预览为单张照片块，悬停显示与视频块一致的编辑/源码按钮，点击编辑打开居中弹窗修改标题/图片地址，配置 `configure({ uploadImage })` 时弹窗与插入对话框显示自定义本地上传并写回返回链接；**编辑模式不打开图片灯箱**，阅读模式与纯展示阅读器使用内置灯箱预览并支持按钮/方向键切换）、表情指令（内置 `@emoji[smile]` / 图片表情 `@emoji[名称](图片地址)`，不再使用 `:shortcode:`）、`[[双链]]`、`![[嵌入]]`、YAML frontmatter、`[TOC]` 目录、行内/块级数学公式（KaTeX MathML）、Mermaid 图表（懒加载）、代码高亮（highlight.js + CodeMirror 语言包）。
- **可配置界面布局**：大纲支持左侧 / 右侧 / 悬浮三种布局与收起展开；章节刻度可配置靠左 / 靠右 / 隐藏；工具栏支持通过命令 id 数组配置加载哪些功能列表；页脚支持显示隐藏、选择内置内容项，并可通过插件 `registerFooterItem()` 自定义内容。
- **所见即所得表格**：实时预览中将 Markdown 表格渲染为可编辑网格，支持 Tab/Enter 导航、增删行列，离开表格自动写回 Markdown（可撤销）。
- **块操作与多光标**：左侧块手柄、块拖拽排序、块菜单（上移/下移/复制/选中/删除）、`Alt/Option + Shift` 框选、`Alt + 点击` 或快捷键多光标。
- **中文排版 / 智能标点 / 输入法**：弯引号、破折号、省略号、中英文括号自动配对、空格退格成对删除；IME 组合期间自动跳过装饰重建与输入改写。
- **搜索替换与命令**：正则/大小写/全词查找替换、模糊搜索命令面板、斜杠命令菜单、可配置工具栏、大纲面板。
- **文章标题块与摘要区（可选）**：`titleBlock: true` / HTML `title-block` 与 `abstractBlock: true` / HTML `abstract-block` 在内容区最顶部依次加载独立标题块与摘要区，与正文 Markdown 内容分离，提供 `getTitle()` / `setTitle()`、`getAbstract()` / `setAbstract()`、摘要区展开/收起（`abstractCollapsed` / `setAbstractCollapsed()` / `toggleAbstractCollapsed()`）API 与 `title-change` / `abstract-change` / `abstract-collapse-change` 事件；内容区向下滚动超过 32px 自动隐藏摘要区、回到顶部自动恢复，适合腾讯文档风格的「标题 + 摘要 + 正文」场景。
- **工具栏**：撤销/重做、清除格式、标题（含下拉）、加粗、斜体、彩色高亮、表格尺寸选择、插入图片对话框、文件卡片/插入文件…、视频块/插入本地视频…、目录、列表/任务/引用、标注、格式下拉（删除线/行内代码/上下标/行内公式/脚注/分隔线/公式块/下划线/链接）、YAML 元信息、表情选择（基础 254 项 `@emoji[code]` + `configure({ emojiGroups })` 外部图片表情包分组 `@emoji[名称](图片地址)`）、代码块、专注模式、全屏与阅读模式。
- **AI 助手**：工具栏 `view.ai` 工具按钮 + 对话弹窗（默认加入工具栏、无悬浮球，可左右停靠挤压编辑区），支持自定义 `baseURL` / `apiKey` / `model` / `temperature`，兼容 OpenAI `/v1/chat/completions` 与本地 Ollama；支持附带文档/选区、快捷指令、结果一键替换/插入/追加。
- **多主题系统**：仅内置一套默认主题 `ink-theme-default`（清爽浅色 · 蓝色强调）；传入任意顶层 `theme` class 名并定义同名 CSS 变量即可自定义主题，切换立即生效，并提供大量 `--ink-*` 变量与 `::part()` 钩子。
- **插件扩展**：注册命令、斜杠命令、工具栏按钮、CSS、markdown-it 插件、自定义内容块（实时预览 + 阅读模式 + 清洗放行 + 块操作）与事件监听。
- **性能**：视口级实时预览装饰、大文档窗口化块 Widget 与大纲/刻度虚拟化、阅读模式分块渐进渲染（**100 万+ 字符实测加载约 40ms、编辑约 8–15ms**）、Mermaid/语言包按需懒加载、KaTeX 缓存、增量 Lezer 解析。
- **零配置内置样式**：Shadow DOM 自带完整样式，同时暴露 CSS 变量与 `part`，方便深度定制。

---

## 📦 安装

```bash
npm install inkmark-editor
```

> 依赖（CodeMirror、KaTeX、Mermaid、markdown-it、highlight.js、DOMPurify 等）会作为普通依赖自动安装；主入口构建产物约 188 KB（gzip，未含按需加载的依赖）。

### 入口与导出

| 入口 | 内容 | 使用场景 |
|---|---|---|
| `inkmark-editor` | 完整编辑器 `<ink-mark>`、控制器、插件系统与全部类型 | 完整 Markdown 编辑器 |
| `inkmark-editor/renderer` | 仅 Markdown → HTML 渲染器与解析工具，不注册自定义元素 | 服务端 / 轻量渲染 |
| `inkmark-editor/reader` | 纯展示阅读器 `createReader` / `<ink-mark-reader>`，不包含 CodeMirror | 展示页、预览页按需加载 |
| `inkmark-editor/themes.css` | 默认主题 `ink-theme-default` 的 CSS 变量 | 独立引入主题样式 |

```ts
import 'inkmark-editor'; // 注册 <ink-mark>
import { renderMarkdown } from 'inkmark-editor/renderer';
import { createReader } from 'inkmark-editor/reader';
import 'inkmark-editor/themes.css';
```

详细入口说明见 [API 总览](docs/api/index.md)，纯展示场景见 [Reader 文档](docs/guide/reader.md)。

## 🚀 快速开始

### 原生 HTML

```html
<ink-mark id="editor" theme="ink-theme-default" style="--ink-height: 600px"></ink-mark>

<script type="module">
  import 'inkmark-editor';

  const editor = document.querySelector('#editor');
  editor.value = '# Hello InkMark\n\n开始写作吧！';
  editor.on('change', ({ value }) => console.log(value));
  editor.configure({ outline: true });
</script>
```

### 在 React / Vue 等项目中

Web Component 可以直接作为自定义标签使用，监听 `ink:*` 原生 DOM 事件或通过 `ref` 调用方法：

```tsx
// React 示例
import 'inkmark-editor';
import { useEffect, useRef } from 'react';

export function Editor() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    el.addEventListener('ink:change', (e: any) => console.log(e.detail.value));
    el.configure({ aiConfig: { baseURL: 'https://api.openai.com/v1', apiKey: 'sk-...' } });
  }, []);
  return <ink-mark ref={ref} theme="ink-theme-default" />;
}
```

Vue / Svelte / Angular 同理：把它当作普通自定义元素，调用 `el.value` / `el.configure()` / `el.executeCommand()` 即可（TypeScript 类型见 `dist/index.d.ts`）。

---

## 🎨 主题与 CSS 变量

顶层 `theme` 是一个 **class 名**：

- 唯一内置主题：`ink-theme-default`（清爽浅色 · 蓝色强调，也是默认值）。
- 其他主题（深浅色、护眼、品牌色等）全部由用户自定义：传入任意 class 名，并在你的全局 CSS 中定义同名 class 的 `--ink-*` 变量即可，**无需侵入组件内部**：

```css
.my-brand-theme {
  --ink-bg: #0f172a;
  --ink-bg-elevated: #1e293b;
  --ink-text: #e2e8f0;
  --ink-text-secondary: #94a3b8;
  --ink-primary: #38bdf8;
  --ink-primary-soft: rgba(56, 189, 248, 0.16);
  --ink-border: rgba(148, 163, 184, 0.22);
  --ink-code-bg: #172033;
  --ink-font-sans: 'Inter', system-ui, sans-serif;
  --ink-font-size: 16px;
  --ink-content-width: 820px;
}
```

```js
editor.setTheme('my-brand-theme'); // 立即生效，旧主题 class 自动移除
editor.configure({ theme: 'ink-theme-default' });
```

默认主题的变量定义见 `src/styles/themes.css`；每个自定义主题 class 下的变量彼此独立，切换 class 即刻更新；也可以直接引入导出的主题变量文件：

```js
import 'inkmark-editor/themes.css';
```

每个界面块（工具栏、大纲、章节刻度、页脚、搜索、命令面板、AI 助手、斜杠菜单、弹窗、右键菜单、块手柄、内容块）都有按块分组的 `--ink-*` 变量。还支持通过 `customCss` 或运行时 `addStyle(css, target?)` 注入样式（同时覆盖主 Shadow DOM 与全部子组件 Shadow DOM）：

```js
// 静态配置：在主 Shadow DOM 与所有子组件 Shadow DOM 生效
editor.configure({
  customCss: `
    .ink-root { --ink-content-width: 760px; --ink-toolbar-btn-radius: 8px; }
    .toolbar { border-bottom-style: dashed; }
    .outline-item.active { font-weight: 700; }
  `,
});

// 运行时按界面块追加样式，返回取消函数
const off = editor.addStyle('.statusbar { letter-spacing: 0.02em; }', 'statusbar');
off(); // 恢复默认
```

`addStyle` 的 `target` 可为 `'all'`（默认）、`'root'`、`'toolbar'`、`'outline'`、`'outline-rail'`、`'statusbar'`、`'search'`、`'command-palette'`、`'ai'`、`'slash'`、`'pickers'`、`'context-menu'`。`::part()` 暴露主结构（`root`、`toolbar`、`body`、`outline-pane`、`outline`、`main`、`title-block`、`title-input`、`abstract-block`、`abstract-input`、`abstract-toggle-row`、`abstract-toggle`、`editor`、`reading`、`ai`、`statusbar`、`command-palette` 等）及通过 `exportparts` 导出的子部件（`toolbar-root`、`toolbar-btn`、`outline-item`、`rail-tick`、`statusbar-root`、`search-panel`、`palette`、`ai-panel`、`ai-dialog`、`picker-panel`、`context-menu-root` 等）。

不同主题也可以拥有完全不同的布局（如工具栏移到下方/竖排、隐藏页脚、大纲与刻度显隐、内容宽度等）：主题名会同步为宿主与子组件的 `data-ink-theme` 属性，在 `customCss` / `addStyle` 中用 `:host([data-ink-theme="主题名"]) ...` 编写主题专属样式即可随 `setTheme()` 自动切换。

完整变量列表、按块自定义示例、主题级布局与 `::part()` 钩子见 [docs/guide/themes.md](docs/guide/themes.md)。

---

## ⚙️ 配置选项（节选）

| 选项 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `value` | `string` | `''` | Markdown 内容 |
| `mode` | `'live' \| 'source' \| 'reading'` | `'live'` | 视图模式 |
| `theme` | `string` | `'ink-theme-default'` | 顶层主题 class（仅内置默认主题，其他需自定义） |
| `readonly` | `boolean` | `false` | 只读 |
| `toolbar` | `boolean \| string[]` | `true` | 工具栏显示与自定义命令列表 |
| `titleBlock` / `title` | `boolean` / `string` | `false` / `''` | 是否加载独立文章标题块及标题内容（与正文 `value` 分离，API：`getTitle()` / `setTitle()`） |
| `abstractBlock` / `abstract` | `boolean` / `string` | `false` / `''` | 是否加载独立文章摘要区及摘要内容（支持多行，API：`getAbstract()` / `setAbstract()`） |
| `abstractCollapsed` | `boolean` | `false` | 摘要区是否收起（内容超出收起高度时显示「展开 / 收起」按钮，API：`setAbstractCollapsed()` / `toggleAbstractCollapsed()`） |
| `outline` | `boolean` | `true` | 大纲面板 |
| `outlineWidth` | `number` | `220` | 大纲宽度（px） |
| `aiConfig` | `Partial<InkMarkAiConfig>` | 见下 | AI 接口配置（`systemPrompt` 可自定义，留空回退内置；支持 `provider` / `timeoutMs` / `maxRetries` / `mcpServers` 外部 HTTP MCP 服务） |
| `aiOpen` | `boolean` | `false` | AI 对话弹窗默认展开（工具栏 `view.ai` 按钮激活态同步） |
| `aiTools` | `boolean` | `true` | 向模型开放内置编辑器工具（读文档/选区、读取标题/摘要、搜索/检查文档、列出/读取内容块、查询表情包列表、替换选区、插入光标、追加文末、整篇替换/清空、批量替换、整理全文、按块/章节替换/删除、设置标题/摘要；共 18 个，只读模式仅开放 9 个读取工具） |
| `aiPrompts` | `InkMarkAiPrompt[]` | 内置 4 个 | AI 快捷指令（`hidden` 可隐藏，支持模板变量；代码 API：`getAiPrompts/setAiPrompts/addAiPrompt/updateAiPrompt/removeAiPrompt/moveAiPrompt/resetAiPrompts`） |
| `emojiGroups` | `InkMarkEmojiGroup[]` | `[]` | 外部图片表情包分组（选择后按图片表情指令 `@emoji[名称](图片地址)` 插入；支持搜索、分组标签与 `configure({ emojiGroups })` 动态更新） |
| `focusMode` | `boolean` | `false` | 专注模式 |
| `typewriter` | `boolean` | `false` | 打字机模式（F9，光标行保持在视口固定比例；页脚不展示打字机标签） |
| `typewriterRatio` | `number` | `0.5` | 光标行视口位置比例 |
| `highlightActiveLine` | `boolean` | `false` | 当前行高亮（F10） |
| `lineNumbers` | `boolean` | `false` | 显示行号 |
| `lineWrapping` | `boolean` | `true` | 自动换行 |
| `chineseTypography` | `boolean` | `true` | 中文排版总开关 |
| `smartPunctuation` | `boolean` | `true` | 智能标点 |
| `autoPair` / `autoPairChinese` | `boolean` | `true` | 英文/中文括号引号自动配对 |
| `justify` | `boolean` | `false` | 两端对齐 |
| `livePreview` | `boolean` | `true` | 实时预览（关闭后 live 等同源码） |
| `highlightCode` | `boolean` | `true` | 代码高亮 |
| `mermaidTheme` | `string` | `'default'` | Mermaid 主题 |
| `customCss` | `string` | `''` | 注入 Shadow DOM 的自定义 CSS |
| `locale` | `'zh-CN' \| 'en-US'` | `'zh-CN'` | 内置界面语言 |
| `resolveEmbed` / `resolveLink` | `(target, editor) => ...` | - | 解析嵌入/链接目标 |

> 说明：`footerItems` 支持 `'stats'`、`'focus'`、`'position'`、`'mode'`；打字机模式通过 `F9` / 命令面板 / `configure({ typewriter })` 切换，不占用页脚徽标。

也支持 HTML 属性：`value`、`theme`、`mode`、`readonly`、`outline`、`focus`、`typewriter`、`toolbar`、`title-block`、`title`、`abstract-block`、`abstract`、`abstract-collapsed`、`placeholder`、`custom-css`、`ai-base-url`、`ai-api-key`、`ai-model`、`ai-temperature`、`ai-system-prompt`、`ai-provider`、`ai-timeout`、`ai-retries`、`ai-tools`、`ai-open`、`mermaid-theme`、`locale`、`live-preview`、`chinese-typography`、`smart-punctuation`、`auto-pair`、`auto-pair-chinese`、`justify`、`line-numbers`、`line-wrapping`、`highlight-active-line`、`font-size`。

完整选项与事件见 [docs/guide/configuration.md](docs/guide/configuration.md)。

---

## 🤖 AI 助手

AI 助手通过工具栏 `view.ai` 工具按钮打开对话弹窗（默认位于右侧视图组，可用 `toolbar` 配置增删；无悬浮球），支持任意兼容 OpenAI `/v1/chat/completions` 的服务（支持 SSE 流式输出）：

```js
const editor = document.querySelector('#editor');

editor.configure({
  aiConfig: {
    baseURL: 'https://api.openai.com/v1', // 或 http://127.0.0.1:11434/v1（Ollama）
    apiKey: 'sk-...',                      // 本地 Ollama 可留空
    model: 'gpt-4o-mini',                  // 本地如 qwen2.5:7b
    temperature: 0.7,
    systemPrompt: '你是 InkMark 的写作助手…',
  },
});

// 展开 AI 对话弹窗（对应工具栏 AI 按钮，可左右停靠）
editor.toggleAi(true);

// 或者编程式调用（不经过对话弹窗）
const answer = await editor.aiChat('帮我把这段话改写得更简洁', {
  includeSelection: true,
  includeDocument: false,
});
```

对话弹窗发送时自动附带选区上下文（有选区才带上，无选区忽略），完整文档由内置 `read_document` 工具按需读取；快捷指令（续写/润色/总结/翻译）可自定义；当前会话、上下文记忆与弹窗布局（尺寸/左右停靠）自动持久化到 `localStorage`，刷新页面自动恢复，点击「新建会话」清空并开启新会话；AI 回答支持一键「替换选区 / 插入光标 / 追加文末 / 复制」，用户消息悬浮也可复制；用户与 AI 消息气泡下方展示时间，复制成功后图标变为绿色打勾并短暂恢复；并可在助手消息上方折叠查看模型思考过程（兼容 `reasoning_content` / `reasoning`，随会话本地持久化）；输入卡片上方（卡片外）常驻快捷指令（续写 / 润色 / 总结 / 翻译，点击直接发送执行且不覆盖输入草稿，无选区时润色 / 总结 / 翻译禁用）与「生成标题」「总结摘要」按钮（自动读取全文并写入独立标题块/摘要区），模型工具也支持 `set_document_title` / `set_document_abstract`。默认开启内置编辑器工具（`aiTools`，共 18 个）：模型可按需读取文档/选区、读取独立文章标题与摘要、搜索（`search_document`）与检查文档（`check_document`）、列出顶层块并按块/章节读取或替换/删除、通过 `list_emojis` 查询内置与 `emojiGroups` 外部表情包、批量替换（`replace_in_document`）、整理全文（`tidy_document`）、整篇替换或清空（`replace_document`）、替换选区/插入光标/追加文末、设置标题与摘要（只读模式仅开放 9 个读取工具；高风险操作弹窗确认并展示可展开工具轨迹）；AI 面板支持 @ 引用上下文、文本/图片附件（多模态）、快捷指令模板变量与 `{{input}}` 参数弹窗、代码层快捷指令配置 API（`getAiPrompts/setAiPrompts/addAiPrompt/updateAiPrompt/removeAiPrompt/moveAiPrompt/resetAiPrompts`，Playground 设置弹窗提供可视化管理）、`/ai <指令>` 斜杠命令、选区快捷工具条、全文分段翻译/总结与进度、多模型切换（`aiConfig.models`）、Token 估算、弹窗尺寸拖拽与左右停靠（停靠侧栏宽度 320–640px，保证编辑区至少 240px）持久化、应用结果撤销 toast 与 `Ctrl/⌘+Shift+A` 聚焦输入；同时提供请求超时（`timeoutMs` 默认 60s）与自动重试（`maxRetries` 默认 1）、可注册自定义协议 Provider（`registerAiProvider`）、指向后端代理的 `baseURL`，以及通过 `aiConfig.mcpServers` 外接 HTTP MCP 服务工具。`aiConfig.systemPrompt` 支持用户自定义，留空时自动回退内置 `DEFAULT_AI_SYSTEM_PROMPT`。API Key 仅保存在当前页面内存中，不会写入日志。详见 [AI 助手文档](docs/guide/ai.md)。

HTML 属性方式：

```html
<ink-mark
  ai-base-url="http://127.0.0.1:11434/v1"
  ai-model="qwen2.5:7b"
  ai-api-key=""
  ai-open
></ink-mark>
```

---

## 🧩 插件与扩展

```js
const dispose = editor.registerPlugin({
  name: 'my-plugin',
  install(ctx) {
    ctx.registerCommand({
      id: 'demo.signature',
      label: '插入署名',
      icon: 'paragraph',
      run: (api) => api.appendText('\n\n---\n\n*由示例插件生成*'),
    });
    ctx.registerSlashCommand({
      id: 'signature',
      label: '插入署名',
      template: '\n\n—— ${cursor}署名',
    });
    ctx.addStyle('.ink-root { --ink-primary: #0f7ba8; }');
    ctx.addMarkdownPlugin((md) => md.inline.ruler.before('link', 'foo', () => false));
    ctx.on('change', ({ value }) => console.log(value.length));
  },
});
```

插件还可以通过 `ctx.registerCustomBlock()` 注册自定义 Markdown 内容块（例如 `:::card 标题 ... :::`）：核心会统一处理实时预览 Widget、光标源码切换、块手柄/移动/复制/删除、阅读模式渲染、DOMPurify 清洗放行与大文档分块渲染。纯展示阅读器可把同一份 `InkMarkCustomBlockDefinition` 通过 `createReader(container, { customBlocks: [def] })` 传入。

```js
editor.registerPlugin({
  name: 'card-block',
  install(ctx) {
    ctx.registerCustomBlock({
      name: 'card',
      match: (line) => line.startsWith(':::card '),
      endLine: (start, lines) => lines.findIndex((l, i) => i > start && l.trim() === ':::'),
      render: (block) => {
        const el = document.createElement('div');
        el.textContent = block.source;
        return el;
      },
      renderReading: (block) => `<div class="my-card">${block.lines[0].slice(7)}</div>`,
    });
  },
});
```

更多 API（含 `allowedTags` / `renderReading` / `context.update()` 示例）见 [docs/guide/plugins.md](docs/guide/plugins.md)。

### 图片上传与图片块

```js
editor.configure({
  // 定义图片上传方法：接收本地图片 File，返回最终图片链接
  uploadImage: async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    return (await res.json()).url;
  },
});

// 工具栏「插入图片…」(fmt.imageBlock) 打开单张图片插入对话框：
// 标题 + 图片直链/本地预览；配置了 uploadImage 时显示「从本地上传」；留空可插入占位图片块
// 文件 / 视频插入（fmt.fileLocal / fmt.videoLocal）使用同一对话框：uploadFile / uploadVideo 控制本地上传
// 插入后写回标准 Markdown 图片语法：
// ![标题](https://cdn.example/a.png)
```

文件 / 视频的插入入口与图片保持一致：`fmt.fileLocal` / `fmt.videoLocal`（工具栏文件卡片 / 视频块无 payload、右键菜单 插入 › 插入文件… / 插入视频…、斜杠 `/file` / `/video`）均打开统一的媒体插入对话框（标题/文件名 + 链接 + 实时预览；配置 `uploadFile` / `uploadVideo` 时显示「从本地上传」与进度条，上传回调第三参 `context.onProgress(percent)` 上报 0–100；未配置时仅支持远程 URL；留空可插入占位块）；图片与视频编辑弹窗同样复用各自上传回调并展示上传进度。

文件卡片（`> [!FILE]`）同样提供与图片/视频一致的编辑方式：卡片右侧包含下载、复制链接、编辑（铅笔）与源码（`<>`）按钮；点击编辑打开居中编辑弹窗（文件名 + 文件地址，配置 `uploadFile` 时显示本地上传与进度，非法地址会被即时校验），支持应用 / 取消 / 在文中编辑与 `Enter` / `Ctrl⌘+Enter` / `Esc` 快捷键。

图片块为单张照片（不支持拼图）：编辑模式（实时预览）不打开图片灯箱，右上角悬停显示「编辑」「源码」两个小按钮（与视频/公式块一致）；点击编辑或空占位打开居中覆盖的图片编辑弹窗，可修改标题与图片地址，配置了 `uploadImage` 时显示「从本地上传」按钮并自动填入上传方法返回的图片链接；点击「源码」或光标进入该行显示标准 `![描述](地址)` 源码；空地址显示占位；段落内行内图片保持行内渲染（点击进入源码编辑）；阅读模式与纯展示阅读器按标准 Markdown 渲染图片并在点击图片时使用内置灯箱切换。

---

## ⚡ 性能

- 实时预览的**行内/行级装饰**通过 `ViewPlugin` 仅针对视口范围计算；语法解析由 Lezer 增量完成。
- **块级 Widget**（表格、代码块、Mermaid、多行公式、frontmatter）通过 `StateField` 提供（CodeMirror 6 规范要求）：
  - 小文档（< 6 万字符）：输入时同步扫描块结构，保证即时一致；
  - 大文档（≥ 6 万字符）：全文只保留块描述符，**仅对视口窗口内少量块构建 Widget**；输入时只做装饰位置映射，停止输入 120ms 后按视口重扫；滚动时按新视口窗口重建（复用块描述符）。
- **海量标题**：大纲（> 120 个标题）与刻度（> 160 个标题）自动切换窗口化渲染，只挂载视口附近节点，当前项定位与高亮为 O(log n) / O(1)。
- **阅读模式**：> 12 万字符且无脚注/TOC 的文档自动按约 14,000 字符分块渐进渲染（content-visibility 隔离屏幕外分块、按帧时间片让出），切换模式立即返回、无秒级长任务。
- **文本扫描**：标题直接遍历 CodeMirror `Text`，字数统计单次线性扫描；大文档 `setValue` 后大纲/统计延后刷新，不阻塞加载。
- KaTeX 结果与 Mermaid SVG 均使用有界 FIFO 缓存；Mermaid 动态 `import()`；代码高亮语言包按需加载。
- 约 **105 万字符**长文档实测（Chrome，Apple Silicon）：`setValue` 约 40ms，连续输入约 8–15ms/次，大纲刷新约 20–40ms，字数统计约 7–10ms；切换阅读模式 < 100ms 返回并在约 1s 内渐进渲染完成。约 50 万字符文档同样受益（`setValue` 约 40ms 量级）。

---

## 🛠️ 本地开发

```bash
npm install
npm run dev            # 启动 VitePress 产品首页 + 文档 + Playground（默认 http://localhost:5173）
npm run dev:docs       # 同上（别名）
npm run typecheck      # TypeScript 类型检查
npm run lint           # oxlint 静态检查（src + tests）
npm run test:unit      # Vitest 单元测试（tests/unit）
npm run test:coverage  # 带 v8 覆盖率与阈值检查的单元测试
npm run build          # 构建 npm 包到 dist/（主入口 + ./renderer + ./reader 子路径）
npm run build:docs     # 构建 VitePress 站点到 docs/.vitepress/dist/
npm run build:all      # 依次构建 npm 包与 VitePress 站点
npm run preview:docs   # 本地预览构建后的 VitePress 站点
npm run test:e2e       # Playwright 走查 + 可访问性审计（需先启动 npm run dev；可用 INK_TEST_URL 指定地址）
npm run test:perf      # 约 50 万字符长文档性能基线（需先启动 npm run dev）
npm run check:docs     # 校验 docs 中的导入符号与源码导出是否一致
npm run check:package  # publint + attw 校验 package.json exports 与类型声明
npm run test:all       # typecheck + lint + 覆盖率单测 + docs 导出校验 + 构建
npm run pack:check     # 检查发布包内容
npm run publish:npm    # 发布到 npm（需先 npm login；prepublishOnly 会自动跑全部检查与包校验）
```

> 仅需 Markdown 渲染能力时可按需引入 `inkmark-editor/renderer`（不注册自定义元素）：`import { renderMarkdown, createMarkdownRenderer } from 'inkmark-editor/renderer'`。
>
> 需要在展示页/预览界面**纯展示已编辑内容**（含实时联动大纲、可完全定制大纲样式、按需加载、自定义内容块 `customBlocks`）时使用独立的 `inkmark-editor/reader` 入口：`const { createReader } = await import('inkmark-editor/reader')`，见 [纯展示阅读器 Reader](docs/guide/reader.md)。
> 项目级开发规范见 `.agents/skills/ink-mark-dev/SKILL.md`（改动源码/架构/文档站后需同步更新）。

> VitePress 首页与 `/playground/` Playground 体验页通过 `inkmark-editor` 别名直接加载 `src/index.ts`（仅客户端动态导入，SSR 安全），修改组件源码后文档站点会热更新。

## 📁 项目结构

```
src/
├── index.ts                 # 公共入口：注册元素 & 导出 API
├── types.ts                 # 全部公共类型
├── core/
│   ├── editor.ts            # 编辑器主控制器（CodeMirror、模式、主题、布局、命令编排）
│   ├── command-registry.ts  # 命令注册表
│   ├── options.ts           # 配置归一化与运行时校验
│   ├── plugin-host.ts       # 插件安装/能力注入/清理生命周期
│   ├── search-controller.ts # 搜索替换子系统
│   ├── ai-controller.ts     # AI 助手子系统
│   ├── reading-view-controller.ts # 阅读模式渲染队列与交互
│   └── outline-controller.ts # 大纲/章节刻度/状态栏统计
├── elements/                # Web Components：ink-mark / toolbar / outline / search / palette / ai / slash / status
├── editor/
│   ├── live-preview.ts      # 实时预览（行内/块级装饰构建 + ViewPlugin）
│   ├── live-preview-blocks.ts / live-preview-toc.ts # 块级扫描 StateField / 目录卡片
│   ├── widgets.ts           # Widget 聚合导出（inline/block/code/table 等拆分模块）
│   ├── typography.ts        # 中文排版/智能标点/输入法安全
│   ├── markdown-syntax.ts   # Lezer 双链内联扩展
│   ├── markdown-commands.ts # 格式化命令实现
│   ├── block-ops.ts         # 块手柄/拖拽/框选/块菜单
│   ├── slash.ts             # 斜杠命令控制器
│   ├── commands.ts          # 内置命令汇总 + 斜杠命令（分领域实现于 commands/*）
│   └── theme.ts             # CodeMirror 主题与语法高亮
├── renderer/
│   ├── markdown.ts          # 阅读模式 markdown-it 渲染器（KaTeX/标注/双链/脚注/代码高亮/清洗）
│   └── mermaid.ts           # Mermaid 懒加载渲染与缓存
├── ai/client.ts             # OpenAI 兼容 SSE 流式客户端
├── config/defaults.ts       # 默认配置与 i18n
├── utils/                   # 表格解析、标题/块扫描、DOM 工具
├── ui/                      # icons.ts 内置图标、focus-trap.ts 浮层焦点管理
└── styles/                  # themes.css / editor.css / components/*.css

docs/                        # VitePress 产品首页 + 中文文档 + Playground 在线体验
├── index.md                 # 炫酷产品首页（暗色光晕 Hero + 实时编辑器预览 + Bento 展示）
├── playground/index.md        # layout: playground 在线体验页入口
├── guide/ api/              # 使用指南与 API 参考
└── .vitepress/theme/
    ├── Layout.vue           # 布局分发：检测 frontmatter.layout === 'playground'
    ├── components/          # HeroEditorPreview / HomeShowcase
    └── layouts/PlaygroundLayout.vue # 自定义 playground 布局（实时编辑器 + 控制面板）
skills/ink-mark/             # 内置 AI Skill（用于让 AI 帮你定制主题/配置/插件）
```

## 📚 文档与在线体验

- VitePress 站点同时是**产品首页**与**完整中文文档**：`docs/`，本地 `npm run dev` 预览，`npm run build:docs` 构建。
- 在线体验页（Playground）：`docs/playground/index.md` 使用自定义 VitePress 布局 `playground`（`docs/.vitepress/theme/layouts/PlaygroundLayout.vue`），无顶栏全屏编辑，右下角悬浮设置按钮，访问 `/playground/` 即可体验主题切换、模式切换、AI 配置、自定义 CSS、示例插件与长文档性能测试；站内所有进入演示页面的链接均以新标签页（`target="_blank"`）打开。
- 内置 Skill：`skills/ink-mark/SKILL.md`（随 npm 包一起分发），可直接复制到 Claude Code / OpenCode / Cursor 等工具的 skills 目录，让 AI 按规范生成主题、配置与插件代码。

## 🤝 贡献与反馈

- 问题反馈与功能建议：[GitHub Issues](https://github.com/ztyangt/inkmark/issues)
- 本地开发规范（架构、编码约定、文档同步与验证命令）：[`.agents/skills/ink-mark-dev/SKILL.md`](.agents/skills/ink-mark-dev/SKILL.md)
- 提交前建议运行 `npm run test:all` 与 `npm run check:package`；修改文档站后运行 `npm run build:docs`。

## 📄 License

[MIT](./LICENSE) © 2026 ztyangt
