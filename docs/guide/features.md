---
description: '了解 InkMark 的完整能力：三种视图模式、Markdown 语法扩展、工具栏、大纲与刻度、搜索、AI 助手、表格、块操作与主题系统。'
---

# 功能总览

InkMark 聚焦编辑器核心能力，围绕所见即所得的 Markdown 写作体验提供完整功能。下面按模块说明「提供了什么」与「如何使用」。

## 1. 所见即所得 Markdown / 源码 / 阅读

| 模式 | 说明 |
|---|---|
| `live` | CodeMirror 6 + 装饰/Widget 实时排版：标题、粗斜体、高亮、上下标、下划线、行内代码、链接、任务复选框、标注、文件卡片、视频块、公式、Mermaid、表格、双链胶囊、嵌入卡片 |
| `source` | 纯 Markdown 源码 + 语法高亮；支持 Vim 键位所需的扩展接口（可自行挂载 `@replit/codemirror-vim` 或通过插件扩展） |
| `reading` | 渲染为 HTML：标注、文件卡片、视频块、脚注、KaTeX MathML、Mermaid SVG、highlight.js 代码高亮、任务列表、目录、彩色高亮、上下标、下划线、双链/嵌入，内置 DOMPurify XSS 清洗 |

切换方式：

```js
editor.setMode('reading');
editor.configure({ mode: 'live' });
```

也可以在工具栏点击模式按钮，或按快捷键 `Ctrl/⌘ + /` 在 live/source 间切换、`Ctrl/⌘ + E` 在 live/reading 间切换。

## 2. 基础 Markdown 扩展

- 标题 `#` ~ `######`、段落、粗体、斜体、删除线、`==高亮==`（彩色高亮 `==🔴高亮==`）
- 无序/有序/任务列表（`- [ ]`、`- [x]`）
- 引用块 `>` 与 **标注**：`> [!NOTE] 标题`（类型不区分大小写，插入时默认小写 `[!note]`），支持 `NOTE / ABSTRACT / INFO / TODO / TIP / SUCCESS / QUESTION / WARNING / FAILURE / DANGER / BUG / EXAMPLE / QUOTE / IMPORTANT / CAUTION` 15 种类型及别名；支持 `[!TYPE]-` / `[!TYPE]+` 折叠标记；样式与交互（15 色、12%/7% 着色、圆角、图标、默认标题、折叠、类型切换、源码按钮）均保持一致。
- **文件块（文件卡片）**：`> [!FILE] 文件名 | 下载地址` 或 `> [!FILE] [文件名](下载地址)`，实时预览显示为文件卡片（按扩展名生成 17 类专属 SVG 图标与配色），支持一键下载 / 复制链接 / 编辑源码，阅读模式渲染为可交互卡片
- **视频块**：使用唯一的自定义视频块指令 `@video[标题](视频地址)`（不再兼容 `> [!VIDEO]` 引用块写法；纯标题可由 `resolveFile` 解析），实时预览与阅读模式使用内置轻量主题播放器 `<ink-video-player>`（基于原生 `<video>`，零第三方依赖，约几 KB；固定 16:9 画幅，非 16:9 视频居中 contain；整个视频块带淡淡主题背景卡片 `--ink-video-block-bg` 且播放器与块无间隙、无下方标题）：贴底深色渐变的统一主题控制条（播放/暂停、进度、时间、静音/音量、倍速选择列表、画中画、全屏、键盘快捷键、zh/en aria），居中播放按钮、右上角与公式块完全一致的「编辑 / 源码」两个悬浮小按钮（默认隐藏，鼠标悬浮视频块才显示；22px 白底 / 1px 浅边框 / 5px 圆角 / 14px 图标）、不显示播放器下方标题（标题保留在 Markdown 源码、aria-label/data 属性与编辑弹窗中），点击编辑按钮打开编辑弹窗（标题 + 地址校验、取消/应用/在文中编辑）；加载失败显示明确提示与重试按钮，继承 `--ink-video-*` 与通用 `--ink-*` 主题变量；元素未定义时渐进降级为原生 `<video controls>`；空地址显示占位、点击视频不展开源码、阅读模式居中 `<figure class="ink-video-block">`；拒绝 `javascript:` 等危险地址，允许 `http(s)` / `data:video` / `blob:` / 相对路径；支持 `para.video` / `fmt.videoLocal` / 斜杠 `/video` / 工具栏/右键菜单插入
- 上标 `^text^`、下标 `~text~`、下划线 `<u>text</u>`
- 行内代码、围栏代码块（卡片式圆角外观、语言标签可点击修改、语法高亮、一键复制、最大高度限制与内部滚动）
- 链接、图片、分割线、表格（见下）
- 脚注：`[^1]` 与 `[^1]: 内容`
- 目录占位 `[TOC]` / `[[toc]]`：阅读模式自动生成标题目录
- YAML frontmatter：实时预览折叠为属性卡片，阅读模式渲染为属性面板
- 数学公式：支持行内 `$...$` / 同行 `$$...$$` / `\(...\)`、独占行开闭的块级 `$$...$$` 与 `\[\n...\n\]`，以及 ` ```math ` 围栏；点击选中整块（复制/剪切/删除）、光标严格进入内部展开源码 + 实时预览、源码钉住、铅笔打开富公式编辑弹窗（公式块正下方居中定位、5 类 143 项分类符号/模板面板、多占位符 Tab 切换、选中包裹、35 个 `\命令` 空格展开、实时预览与语法错误提示、复制/重置/在文中编辑；Enter 换行、Ctrl/⌘+Enter 应用）（详见 [Markdown 语法 › 数学公式](/guide/markdown#数学公式katex)）
- Mermaid 图表：支持 `mermaid` / `flow` / `sequence` 及纯文本自动识别；实时预览渲染无边框图表卡（工具栏：源码钉住展开 + 实时预览卡、viewBox 缩放/拖拽/Ctrl+滚轮、下载 SVG、全屏查看器、专用右键菜单复制/剪切/复制图片/下载 SVG/PNG），阅读模式同样带缩放与导出工具栏
- 双链 `[[目标|别名]]` 与嵌入 `![[目标]]`：实时预览显示为胶囊/卡片，点击触发 `link-click` 事件或 `onLinkClick` 回调
- 表情：工具栏提供默认的 254 项表情选择器（现代宽浮层：500px 宽面板、图标标题、动态分组搜索框与清除按钮、自适应多列网格（默认 9 列）、分组数量徽标、分组过多时标签栏自动横向滚动并提供左右切换箭头、底部仅显示当前表情名称与计数），选中基础表情插入 `@emoji[smile]`（健壮指令语法，不再使用易冲突的 `:shortcode:`），实时预览渲染为对应字形；可通过 `configure({ emojiGroups })` 注入外部图片表情包分组，注入的表情全部按图片处理，选中后插入 `@emoji[名称](图片地址)`（图片表情，阅读模式可打开灯箱）；本地图片可多选插入为 Markdown 图片

## 3. 文章标题块与摘要区（可选）

默认不加载；通过 `configure({ titleBlock: true, title: '...' })` 与 `configure({ abstractBlock: true, abstract: '...' })`，或 HTML 属性 `title-block` / `title` 与 `abstract-block` / `abstract` 按需加载：

- 位于内容区最顶部（工具栏下方、依次为标题块、摘要区、正文编辑/阅读区），是独立 DOM 块，与正文 Markdown 内容 `value` 完全分离；
- 单独的读写 API：`getTitle()` / `setTitle(title, emit = true)` 与 `getAbstract()` / `setAbstract(abstract, emit = true)`（`<ink-mark>`、`InkMarkEditor`、`InkMarkEditorApi` 均有，插件中也可调用 `ctx.editor.getTitle()` 等）；`configure({ title / abstract })` 与 HTML 属性同样可读写；
- 输入实时更新对应 API 并触发 `title-change` / `abstract-change` 事件与 `onTitleChange` / `onAbstractChange` 回调；`setTitle(..., false)` / `setAbstract(..., false)` 静默不触发事件；
- 标题为单行输入；摘要为自适应高度多行 textarea（`Shift+Enter` 换行，超过 `--ink-abstract-max-height` 内部滚动）；标题区按 `Enter` 时若摘要区已启用则聚焦摘要区末尾、否则聚焦正文开头；摘要区按 `Enter` 聚焦正文开头；`readonly` 与 `reading` 模式下只读但仍显示；关闭块会隐藏但保留内容，重新开启继续显示；
- 摘要区展开 / 收起：内容超过 `--ink-abstract-collapsed-height`（默认约两行）时，克制的「展开 / 收起」按钮（`aria-expanded`）悬浮于摘要右下角并与末行同高（不单独占一行）；收起态隐藏溢出、展开态自适应；支持 `abstractCollapsed` / HTML `abstract-collapsed`、`setAbstractCollapsed()` / `toggleAbstractCollapsed()` API 与 `abstract-collapse-change` 事件；内容较短时自动隐藏按钮；摘要区默认字号 14px；
- 滚动自动隐藏：内容区（实时预览 / 源码 / 阅读模式）向下滚动超过 32px 时自动隐藏摘要区，回到顶部自动恢复显示；标题区保持显示，且不改变手动收起状态与配置值；
- 标题块与摘要区左右与正文内容宽度对齐（实时预览/源码对齐编辑区、阅读模式对齐阅读区）；标题内块、摘要内块底部各有一条极淡的 1px 分隔线（`--ink-article-divider`，默认 `rgba(15, 23, 42, 0.06)`）分隔标题、摘要与正文；
- 样式变量：`--ink-title-color` / `--ink-title-placeholder` / `--ink-title-font-size` / `--ink-title-weight`、`--ink-abstract-color` / `--ink-abstract-placeholder` / `--ink-abstract-font-size` / `--ink-abstract-weight` / `--ink-abstract-max-height` / `--ink-abstract-collapsed-height` / `--ink-abstract-toggle-color`、`--ink-article-divider`；`::part(title-block)`、`::part(title-input)`、`::part(abstract-block)`、`::part(abstract-input)`、`::part(abstract-toggle-row)`、`::part(abstract-toggle)`。

```js
el.configure({
  titleBlock: true,
  title: '项目周报',
  abstractBlock: true,
  abstract: '本周进展摘要，支持多行。',
});
el.on('title-change', ({ title }) => saveTitle(title));
el.on('abstract-change', ({ abstract }) => saveAbstract(abstract));
el.getTitle();    // '项目周报'
el.getAbstract(); // '本周进展摘要，支持多行。'
```

## 4. 工具栏

工具栏是一条约 40px 高的**全宽悬浮圆角条**（编辑器顶部四周留白内嵌、宽度 100% 占满宿主内容区、无边框、8px 小圆角、非常柔和的分层淡阴影），内部按功能分为**三组**并以 2 条细分隔线区分：① 编辑（历史 / 标题与行内格式 / 列表与引用标注，13 项）、② 插入（块与媒体 / 更多格式，11 项）、③ 视图与模式（5 项）。全部工具作为整体**相对工具栏几何居中**（大屏两侧留白对称，不再向两侧拉通；存在大纲开关等边缘 accessory 时通过对称留白补偿保持居中），只是按分类分组，每组之间用 1px×20px 的**小竖线**（左右各 10px 留白）分隔；组内按钮间距 5px、组内紧凑而互不拥挤，按钮 30px、4px 小圆角，hover 使用浅灰底，激活项使用主题主色柔和底色与图标色；窄容器下由容器查询逐级压缩按钮与间距（28px / 4px、26px / 2px、22px / 0px，分隔线同步收紧），必要时内部横向滚动。工具栏图标统一为 18px、24×24 viewBox、1.8 描边（工具栏专用 `toolbarIconSvg` 会对 16×16 回退图标做线宽归一化），并对 H2/H3、引用、YAML、目录、Emoji、全屏、清除、格式等图标重绘到统一的 14–18px 光学尺寸；实时预览为眼睛图标、源码为 `</>`、阅读模式为书本图标，语义清晰且视觉尺寸一致。

默认工具栏（`-` 为分隔符）：

| 编辑操作 | InkMark 命令 | 说明 |
|---|---|---|
| 撤销 / 重做 | `edit.undo` / `edit.redo` | 历史记录 |
| 标题 2 / 标题 3 | `para.h2` / `para.h3` | 直接设为二级 / 三级标题 |
| 标题 ▾ | `group.heading` | 标题 1 / 4 / 5 / 6 与正文 |
| 加粗 / 斜体 | `fmt.bold` / `fmt.italic` | 行内格式 |
| 高亮 ▾ | `fmt.highlight` | 默认高亮、9 种颜色、移除高亮 |
| 无序 / 有序 / 任务列表 | `para.bulletList` / `para.orderedList` / `para.taskList` | 列表切换 |
| 引用 | `para.quote` | 插入引用块 |
| 插入标注 | `para.callout` | 把当前行包进 `> [!note]\n> …`（空行则插入空标注） |
| 表格… | `para.table` | 8×8 网格或自定义行列选择器 |
| 插入图片… | `fmt.imageBlock` | 打开单张图片插入对话框：标题 + 图片直链/实时预览，配置 `uploadImage` 时显示从本地上传与进度条（回调 `onProgress` 实时百分比）；未配置时仅填远程 URL；留空地址可插入占位图片 `![图片]()`（标准 Markdown 图片语法） |
| 插入本地图片… | `fmt.imageLocal` | 多选本地图片并插入（配置了 `uploadImage` 时优先上传并写回返回链接；否则回退 data URL） |
| 文件卡片 | `para.file` | 插入 `> [!FILE] 文件名 | 地址` 文件块（带 payload 时直接写入；无 payload 时打开插入文件对话框） |
| 插入文件… | `fmt.fileLocal` | 打开文件插入对话框：文件名 + 文件链接（留空可插入占位文件卡片），配置 `uploadFile` 时显示从本地上传文件与进度条；未配置时仅填远程 URL；输出文件卡片（可下载 / 分享，默认工具栏未固定显示，可自定义加入） |
| 视频块 | `para.video` | 插入 `@video[标题](地址)` 视频块（带 payload 时直接写入；无 payload 时打开插入视频对话框） |
| 插入视频… | `fmt.videoLocal` | 打开视频插入对话框：标题 + 视频链接/即时预览（留空可插入占位视频块），配置 `uploadVideo` 时显示从本地上传视频与进度条；视频块编辑弹窗同样支持；未配置时仅填远程 URL |
| 目录 | `para.toc` | 插入 `[TOC]`，阅读模式生成目录 |
| 插入表情… | `edit.emoji` | 打开表情选择器：支持搜索与分组切换；基础表情插入 `@emoji[shortcode]`，外部表情包分组（`emojiGroups`）中的条目插入图片表情 `@emoji[名称](图片地址)` |
| 代码块 | `para.code` | 插入围栏代码块 |
| YAML 元信息 | `para.yaml` | 在文首插入 frontmatter |
| 格式 ▾ | `group.format` | 删除线 / 行内代码 / 上标 / 下标 / 行内公式 / 脚注 / 分隔线 / 公式块 / 下划线 / 链接 |
| 清除格式 | `fmt.clear` | 移除行级标记与行内格式 |
| 专注模式 / 全屏 | `view.focus` / `view.fullscreen` | 只亮当前块（F8）与全屏（F11） |
| 实时预览 / 源码 / 阅读模式 | `mode.live` / `mode.source` / `mode.reading` | 切换视图模式（阅读模式快捷键 `⌘/Ctrl+E`） |

工具栏的图标（24×24 SVG、18px、1.8 描边）、按钮顺序、悬浮提示、快捷键与「标题 / 高亮 / 格式」下拉菜单均保持统一交互（删除线快捷键对齐为 `⌃⇧\``，保留 `⌘⇧X` 别名）；逐项实测对齐了各按钮与下拉子项的内容区效果，包括块插入的空行分隔规则、空公式块 `$$\n\n$$`、空表格列宽与表情（`@emoji[...]` 字形 / 图片表情包）。

工具栏会随光标所在内容块与行内格式实时联动：

- **块级联动**：光标位于 H1 / H4–H6 时高亮「标题」下拉（菜单内勾选对应层级），位于 H2 / H3 时高亮对应标题按钮；无序列表、有序列表、任务列表、引用 / 标注、代码块、公式块、表格、frontmatter 分别高亮对应按钮；
- **行内联动**：光标或选区位于加粗、斜体、高亮（含颜色）、删除线、行内代码、链接 / 双链、下划线、上下标、行内公式内时，对应按钮或「格式 / 高亮」下拉自动激活，下拉按钮标题同步显示当前格式（如「格式 · 删除线」），菜单项以勾选标记当前状态；
- **即时且无闪烁**：光标移动或输入时仅原地更新激活态，不重建工具栏 DOM、不关闭已展开的菜单；阅读模式下清空光标上下文激活态。
- **再次点击切换 / 取消**：联动激活后再次点击已激活的按钮或菜单项可取消对应格式——同级标题取消回正文；加粗、斜体、删除线、行内代码、下划线、上下标、行内公式在光标/选区位于格式内时取消（支持嵌套，如 `***文本***` 内取消加粗得到 `*文本*`）；无序 / 有序 / 任务列表、引用取消为正文；链接 / 双链取消为文字（普通词点「链接」自动以整词作文字并选中 URL 占位）；高亮同色取消、异色换色、可移除；代码块内再点「代码块」插入新的空代码块。

### 4.1 内容区交互对齐

| 内容区操作 | InkMark 对应实现 |
|---|---|
| 标注图标「更换类型」 | 15 种类型菜单（带各类型专属 SVG 图标与配色，Note / Abstract / Info / Todo / Tip / Success / Question / Warning / Failure / Danger / Bug / Example / Quote / Important / Caution），点击直接改写 `[!type]`（小写） |
| 标注标题「Edit title」 | 标题可直接编辑并写回源码（无标题时显示类型默认名如 Note / Warning） |
| 标注折叠按钮 | 头部左侧箭头切换 `[!TYPE]` 后的 `-` / `+`；`[!TYPE]-` 折叠时隐藏正文行，仅保留标题头 |
| 「编辑标注源码」 | 悬停标注首行时右侧显示源码按钮，一键将光标定位到首行显示 `> [!TYPE]` 源码 |
| 图片灯箱 | **仅阅读模式与纯展示阅读器**点击图片打开内置灯箱：显示大图、标题与计数，文档全部可预览图片间支持上一张/下一张按钮、`←/→/Home/End` 切换，`Esc` / 点击遮罩关闭并归还焦点；**编辑模式（实时预览）不打开灯箱**（点击标准图片进入源码编辑） |
| 标注添加正文 | 空正文标注头部右侧显示 `+` 按钮，点击新增 `> ` 正文行 |
| 文件卡片 | 非活动行整行渲染为卡片：类型图标 + 文件名 + 元信息（类型/扩展名/大小）+ 下载 / 复制链接 / 编辑源码按钮；点击卡片主体打开或下载，支持 `resolveFile` 解析地址、`onFileDownload` / `onFileClick` 回调与 `file-download` / `file-click` 事件 |
| 表格「预览表格」 | 弹窗预览 +「复制表格」（TSV）+「关闭」 |
| 表格行列增删与重排 | 默认行为：悬停末列/末行显示圆形 `+`（「右侧插入列」「下方插入行」）、右键单元格菜单（上/下方插入行、删除本行、左/右侧插入列、删除本列、移动行列、排序、对齐、删除表格）、悬停显示列顶/行左拖拽手柄（拖动时手柄跟随指针、非相关行列变淡弱化、目标行列让位预览，松手单事务写回 Markdown）；增删后聚焦新增行列 |
| 标题「折叠章节 / 展开章节」 | 标题左侧折叠按钮，折叠显示省略号，光标进入自动展开 |
| 链接「打开」 | 链接右侧打开按钮，触发 `onLinkClick` / `link-click` |
| 斜杠命令 | 默认的标题、正文、列表、缩进、标注、表格、公式、目录、链接、图片、内联格式空模板（仅插入必要 Markdown 结构，不预填占位文字） |

自定义工具栏：

```js
editor.configure({
  toolbar: ['edit.undo', 'edit.redo', '-', 'mode.live', 'mode.source', 'fmt.bold', 'fmt.italic', 'view.ai'],
});
editor.configure({ toolbar: false }); // 隐藏

// 自定义工具栏加载哪些功能（按命令 id 顺序渲染，'-' 为分隔符，[] 或 false 隐藏）
editor.configure({
  toolbar: ['edit.undo', 'edit.redo', 'fmt.bold', 'para.callout', '-', 'mode.live', 'mode.source', 'mode.reading'],
});
```

### 4.2 编辑器右键菜单

在编辑区右键（或触控板双指点击）打开右键菜单（组件 `<ink-context-menu>`，默认 `contextMenu: true`）：

- **快捷图标组**（单行）：剪切、复制、粘贴、清除格式、加粗、斜体、高亮，当前光标/选区所在格式会以高亮态显示，点击即可切换或取消（复制为纯文本、粘贴为纯文本、任务列表保留在快捷键 / 格式 › / 段落 › 中）；
- **主菜单项**：AI 助手 ›（仅配置 AI 后展示，位于快捷栏下方首项）、图片 ›、格式 ›、标题 ›、段落 ›、插入 ›、整理 ›、源码模式（勾选态，切换 live/source）、行宽 ›（AI 助手与图片下方不设分割线，紧邻后续子菜单）；
- **多级子菜单**：
  - 格式 ›：加粗 / 斜体 / 下划线 / 行内代码、删除线 / 高亮 / 上标 / 下标 / 行内公式、链接 / 清除格式，均按当前格式勾选；
  - 标题 ›：正文与标题 1–6（勾选当前层级）+ 提升 / 降低标题级别；
  - 段落 ›：表格、代码块、公式块、引用、有序 / 无序 / 任务列表、任务状态 ›（切换 / 标记完成 / 标记未完成）、列表缩进 ›（增加 / 减少）、在上方 / 下方插入段落、链接引用、脚注、分隔线、目录、YAML 元信息；
  - 插入 ›：添加属性…、表格、标注 › 15 种类型（笔记 Note、摘要 Abstract、信息 Info、待办 Todo、提示 Tip、成功 Success、问题 Question、警告 Warning、失败 Failure、危险 Danger、Bug、示例 Example、引用 Quote、重要 Important、谨慎 Caution）、代码块、公式块、插入图片…、插入本地图片…、从网络插入图片…、插入文件…、插入视频…、分隔线、脚注、目录；
  - 图片 ›：插入本地图片…、从网络插入图片…；
  - 整理 ›（与源码模式、行宽同属一个分组）：整理中文排版、删除行尾空白、压缩连续空行、去除空行、表格前后补空行（跳过 frontmatter、围栏代码块、多行公式，单事务可撤销）；
  - 行宽 ›：窄 / 标准 / 宽 / 满宽（`lineWidth` 配置项，勾选当前值）；
  - AI 助手 ›（仅当 `aiConfig.baseURL` 非空且提供 API Key 或为本地地址时展示）：润色、翻译、解释、问 AI（无选区时禁用）、续写、总结、生成标题、总结摘要（打开 AI 对话弹窗并带入文档 / 选区上下文；续写自动附带当前文档，总结有选区时总结选区、无选区时总结当前文档，生成标题/总结摘要自动写入独立标题块/摘要区；未加载 `titleBlock` / `abstractBlock` 时对应菜单项隐藏）；
- **复制为 Markdown**（`edit.copyMarkdown`，`Mod+Shift+C`）与**复制块链接**（`block.copyLink`）仍可通过命令面板与快捷键使用，右键菜单不再展示；
- **交互细节**：右键位置不在当前选区内时先把光标移到该处；悬停带 `›` 的项自动展开子菜单；支持 `↑/↓/Home/End/→/←/Enter/Space/Esc/Tab` 全键盘导航；`Esc`、点击外部、窗口失焦/缩放/滚动自动关闭；菜单在视口边缘自动翻转钳制；
- **边界行为**：只读模式下编辑类项（段落/格式/整理/剪切/粘贴/块操作）自动禁用；`contextMenu: false` 可关闭；阅读模式不拦截浏览器默认右键；表格单元格内保留专用表格右键菜单；`locale: 'en-US'` 时菜单项显示英文标签。

自定义右键菜单可在插件中注册命令后，通过 `contextMenu` 选项或直接调用 `<ink-context-menu>` 的 `open(items, x, y)` 使用（`ContextMenuItem` 类型已导出）。

## 5. 大纲与章节刻度

编辑器默认采用**左右分栏布局**：大纲面板与编辑列并列（上方工具栏、下方编辑内容）。工具栏只属于编辑列，不再压在整页顶部。

大纲支持显示开关、布局与收起展开：

```js
editor.configure({
  outline: true,              // 是否展示
  outlineMode: 'left',        // 'left' 靠左 | 'right' 靠右 | 'floating' 悬浮
  outlineCollapsed: false,    // 三种布局均支持收起/展开
  outlineWidth: 220,
});
// 也可调用
editor.setOutlineMode('right');
editor.setOutlineCollapsed(true);
editor.toggleOutlineCollapsed();
```

- 文档变化时防抖刷新；**光标所在章节与大纲实时联动**：编辑模式下光标进入某章节内容区时高亮对应大纲项并自动滚动到大纲可视区（章节刻度同步高亮）；当内容滚动使光标离开可视区域时，大纲自动跟随视口顶部可见章节；阅读模式按阅读区滚动位置高亮；点击标题跳转（阅读模式下滚动到对应渲染标题）；
- 三种布局模式的**展开/收起按钮固定占位在工具栏容器最左侧（靠左 / 悬浮）或最右侧（靠右）的独立槽位**（`.toolbar-accessory-left/right`，独立于中间功能按钮区，不随工具栏横向滚动）：图标采用左侧栏/右侧栏/悬浮面板样式（`outlineLeft` / `outlineRight` / `outlineFloating`），展开时高亮表示当前侧栏已打开，点击收起后**完全不展示侧栏**，按钮仍保留在原位点击即可再次展开；工具栏隐藏时会在编辑区顶部同侧显示独立展开/收起按钮；悬浮模式不占用编辑区宽度，展开时浮在编辑区左上方；
- 可通过 `editor.toggleOutline()` 或配置 `outline: false` 完全隐藏；宽度由 `outlineWidth` / `--ink-outline-width` 控制；专注模式下大纲面板隐藏。

编辑区还带有默认的**章节刻度**（浮动大纲刻度条 `<ink-outline-rail>`）：

- 每个标题对应一条刻度线，H1/H2 加粗显示，长度可按「等长刻度 / 按标题层级」切换；
- 高亮与大纲联动：编辑模式下光标在可视区域内时跟随光标所在章节，光标滚出可视区后跟随视口顶部可见章节；阅读模式按滚动位置高亮；点击刻度直接跳转到该标题；
- 悬停显示标题提示，指针沿刻度移动时附近的刻度产生波峰伸长效果；
- 刻度条右键或展开面板工具栏可切换形态（刻度 / 图标 / 面板）、左右位置、悬停行为（显示标题 / 展开面板）、复制大纲、回到顶部/底部；
- 配置 `outlineRail: false` 隐藏刻度；`outlineRailSide: 'left' | 'right'` 配置靠左或靠右（也可调用 `editor.setOutlineRailSide(side)`）；`outlineRailLength: 'level'` 启用按层级刻度长度；
- 刻度位于内容区专用左右留白槽位中，不会与正文/表格/TOC 重叠（`--ink-rail-gutter`，默认 44px；主区域宽度 ≤480px 时自动隐藏刻度并取消留白）。

## 6. 搜索与替换

按 `Ctrl/⌘ + F` 或执行 `edit.find` 打开悬浮搜索面板：

- 支持 **区分大小写**（Aa）、**全词匹配**（W）、**正则表达式**（`.*`）
- 显示匹配计数（`2/3`）
- 上一个 / 下一个（Enter / Shift+Enter）
- 展开替换行（`⇄` 按钮或 `Ctrl/⌘ + Alt + F`）：替换当前与全部替换
- 基于 CodeMirror `SearchQuery`，支持 5000 条匹配高亮

编程式：

```js
editor.openSearch(true);
editor.closeSearch();
```

## 7. AI 助手

AI 助手采用**工具栏工具按钮（`view.ai`）+ 对话弹窗**形式，不占用编辑器侧栏：

- AI 作为工具栏右侧视图组的工具按钮（`view.ai`，默认加入 `DEFAULT_TOOLBAR`，可用 `toolbar` 配置数组增删/排序，`toolbar: false` 隐藏；不再提供悬浮球）；按钮带激活态与 `ai-toggle` 事件，点击/命令面板/快捷键 `Ctrl/⌘+Shift+A` 打开并聚焦输入框；`Esc`、关闭按钮或再次执行命令可收起并把焦点归还编辑器
- 对话弹窗默认显示在编辑器右下角，支持按住顶部标题栏自由拖拽位置（自动限制在编辑器可视区域内），支持左右停靠真实挤压编辑区；采用扁平无边框、小圆角设计（头部仅保留标题与新建会话图标/关闭图标按钮；空状态居中展示欢迎语，对话后切换为消息列表；输入区为底部主操作卡片（上方多行输入、下方右侧方形箭头发送按钮；无上下文复选框，有选区时自动附带 `<selection>`；单行起步、最多 120px 自动增高，`Enter` 发送、`Shift + Enter` 换行），聚焦时带 1px 主色边框与柔和光晕阴影），可通过 `--ink-ai-*` 变量与 `::part()` 定制
- 自定义 `baseURL`、`apiKey`、`model`、`temperature`、`systemPrompt` 与附加请求头
- 兼容 OpenAI `/v1/chat/completions` 流式 SSE，也兼容非流式 JSON 响应
- **输入区上方快捷操作**：输入卡片上方（卡片外）常驻单行不换行的带图标快捷指令（续写、润色、总结、翻译，可完全自定义；内容超出时与表情分组一致显示左右箭头并可平滑横向滚动/滚轮横向滚动；支持 `{{selection}}/{{document}}/{{title}}/{{abstract}}/{{input}}` 模板变量；快捷指令在代码层通过 `aiPrompts` / `getAiPrompts` / `setAiPrompts` / `addAiPrompt` / `updateAiPrompt` / `removeAiPrompt` / `moveAiPrompt` / `resetAiPrompts` API 管理，Playground 设置弹窗的 AI 配置中提供可视化管理）、「生成标题」「总结摘要」（分别仅在 `titleBlock` / `abstractBlock` 开启时显示）「翻译全文」「总结全文」按钮；点击快捷指令直接发送执行（不填充输入框、不覆盖输入草稿），无选区时润色 / 总结 / 翻译自动禁用；长文档全文翻译/总结按约 6000 字符分块执行并显示分段进度，结果输出为 AI 消息且不覆盖原文；支持 `/ai <指令>` 斜杠命令直接执行快捷指令；支持 `@` 引用选区/标题/摘要/文档/内容块、最多 5 个文本/图片附件（多模态 content 数组）、选区浮动快捷工具条（润色/翻译/解释/续写/总结）、标题栏多模型切换（`aiConfig.models`）、顶栏 Token 估算（不占输入框空间）、弹窗尺寸拖拽/左右停靠（停靠时真实占用左/右侧布局列挤压编辑区，不覆盖）持久化、应用结果撤销 toast 与高风险工具确认弹窗/可展开工具轨迹
- 上下文自动携带：发送时若有选区则自动附带 `<selection>`，无选区不附带；完整文档由 `read_document` 工具按需读取
- 内置编辑器工具（`aiTools` 默认开启，共 18 个）：读取文档/选区、读取独立文章标题与摘要（`read_document_title` / `read_document_abstract`）、全文搜索（`search_document`）与文档结构检查（`check_document`）、列出顶层内容块与按块/章节读取、查询表情包列表（`list_emojis`）、替换选区、插入光标、追加文末、整篇替换/清空文档（`replace_document`）、批量替换（`replace_in_document`）、整理全文（`tidy_document`）、按索引或标题替换/删除内容块（`replace_block`）、设置标题/摘要；只读模式仅开放 9 个读取工具，高风险工具执行前弹出确认框并展示可展开工具轨迹，右键菜单快捷指令不自动调用写入工具
- 流式输出实时渲染 Markdown（复用现有 `createMarkdownRenderer` + DOMPurify，rAF 节流、稳定块 DOM 复用、流式期间关闭代码高亮/结束后完整高亮与 Mermaid 后处理）、停止生成；本地会话自动持久化到 `localStorage`（消息记录 + 上下文历史），刷新回显并保留记忆，点击「新建会话」清空并开启新会话；超时（`timeoutMs` 默认 60s）与失败自动重试（`maxRetries` 默认 1，仅在未输出内容前重试）
- Provider 适配层：内置 `openai` 兼容协议，可通过 `registerAiProvider()` 接入自定义协议；生产环境可用 `baseURL` 指向后端代理
- 消息气泡下方展示时间（`HH:mm`，悬停显示完整时间；随本地会话持久化）；用户消息悬浮显示复制按钮，AI 消息悬浮显示复制 / 替换选区 / 插入光标 / 追加文末图标按钮（带 tooltip）；复制成功后复制图标变为绿色对勾并短暂显示「已复制」，约 1.5s 后恢复
- 编程式 `editor.aiChat(prompt, options)` 返回完整回答

详见 [AI 助手](/guide/ai)。

## 8. 数学公式、Mermaid 与代码高亮

- **KaTeX**：使用 `output: 'mathml'` 模式，零字体/额外 CSS 依赖，适合 Shadow DOM 与 npm 库分发；带 LRU 缓存。公式卡片、选中态（`.is-source-selected`）、光标内展开源码与实时预览、源码钉住、富公式编辑弹窗（`src/editor/math-widget.ts`、`math-popover.ts`、`math-syntax.ts`）均默认交互对齐。
- **Mermaid**：动态 `import('mermaid')`，未使用不加载；串行队列 + SVG 缓存；`securityLevel: 'strict'`、`flowchart.htmlLabels: false`。图表卡交互全面对齐（详见 [Markdown 语法 › Mermaid 图表](/guide/markdown#mermaid-图表)）。
- **代码高亮**：实时预览与源码模式使用 CodeMirror 语言包/Lezer 高亮；阅读模式使用 highlight.js 常用语言集，均通过 CSS 变量控制配色。

## 9. 阅读模式 / 专注 / 打字机

与经典编辑器交互一致（`F8` / `F9` / `F10` / `F11`）：

- **阅读模式**：只读渲染视图，支持大纲跳转和 AI 对话弹窗；编辑命令会自动切回实时预览后执行。
- **专注模式**（`view.focus`，快捷键 `F8`）：`editor.toggleFocusMode()` 或工具栏「专注模式」按钮切换。
  - **只亮当前块，其余淡化**：光标所在顶层内容块（段落、整个列表、整个引用/标注、代码块、表格等 Lezer 语法树的 `Document` 直接子节点，最小到当前行）的所有行保持 `opacity: 1` 并标记 `ink-focus-line` / 根类 `ink-focus-mode`，其余行与非当前块的卡片组件（表格、代码块、数学块、YAML 等）降至 `0.32`，带 0.15s 过渡。
  - **界面显隐符合默认行为**：隐藏左侧大纲面板（`.ink-outline-pane`）；**工具栏保留显示**且专注按钮高亮（大纲隐藏后工具栏自动铺满整行），**大纲刻度（outline rail）、底部状态栏与工具栏 AI 按钮保留显示**（AI 不再占用侧栏）。
  - **状态栏徽标**：专注开启时状态栏左侧显示「专注」徽标（`title` 为「专注模式已开启，点击关闭 (F8)」），点击徽标即可关闭。
  - **退出方式符合默认行为**：按 `F8`、点击工具栏专注按钮或点击状态栏徽标退出，退出后焦点自动回到编辑器；`Esc` **不会**退出专注模式（只关闭命令面板 / 查找 / 斜杠菜单）。
  - 命令面板关键词支持 `专注` / `zhuanzhumoshi` / `zzms`。
- **打字机模式**（`view.typewriter`，快捷键 `F9`）：`editor.toggleTypewriter()` 让光标所在行在键盘移动光标、输入或删除时保持在编辑区高度的 `typewriterRatio`（默认 `0.5`，限制在 `0.4`–`0.7` 即 40%–70%）位置；鼠标点击移动光标不会触发打字机滚动；页脚不展示打字机标签，可通过 `F9`、命令面板、`configure({ typewriter })` 或 `editor.toggleTypewriter()` 切换。
- **当前行高亮**（`view.activeLine`，快捷键 `F10`）：`highlightActiveLine` 配置项，默认 `false`；开启后当前行背景为主题色 8% 透明叠加，阅读模式与只读模式下自动隐藏；也可调用 `editor.toggleActiveLineHighlight(force?)` 切换。
- **全屏**（`view.fullscreen`，快捷键 `F11`）：切换浏览器全屏（与专注模式相互独立）。

## 10. 中文排版 / 智能标点 / 输入法

- **智能标点**（`smartPunctuation`）：
  - `"` 自动转为 `“` / `”`（按段落中已有弯引号数量配对）
  - `'` 在英文单词间转为撇号 `’`，其余转为 `‘` / `’`
  - `--` → `—`，`...` → `…`
  - 自动跳过代码块、行内代码、URL、HTML 与行内公式区域
- **自动配对**（`autoPair` / `autoPairChinese`）：
  - 英文 `() [] {}` 与反引号；中文 `（）「」『』《》【】〈〉“”‘’［］｛｝`
  - 选中文本后输入左括号可包裹选区
  - 光标在闭合符号前再次输入相同符号自动跳过
  - 空配对中间按 Backspace 同时删除一对
- **输入法保护**：`compositionstart` ~ `compositionend` 以及 `view.composing` 期间，自动配对、智能标点与实时预览装饰重建均被跳过，保证中文输入法候选框不被干扰。

## 11. 表格所见即所得编辑

在 `live` 模式下，Markdown 表格会被渲染为交互式网格：

- 点击任意单元格（含表头）直接编辑，输入实时更新内部模型；
- `Tab` / `Shift+Tab` 切换单元格，最后一格 Tab 自动新增一行；
- `Enter` 跳到下一行同列（末行自动新增行）；`Ctrl/⌘+Enter` 在下方插入行；`Ctrl/⌘+Shift+Backspace` 删除本行；
- **默认的行列增删交互**：悬停最后一行/最后一列（或指针越出单元格右/下边缘）时，在表格右边缘/下边缘显示圆形 `+` 按钮（tooltip「右侧插入列」「下方插入行」），点击后在末尾插入列/行并直接聚焦新增单元格；
- **右键单元格菜单**：预览表格…、复制表格、左/居中/右对齐、在上方/下方插入行、删除本行、在左侧/右侧插入列、删除本列、上/下移本行、左/右移本列、按本列升序/降序、删除表格；
- 列顶/行左侧悬停手柄支持拖动重排行列；右上角「预览表格」按钮打开预览弹窗；
- 离开表格（焦点移出整个表格）或按 `Esc` 时，将整个表格序列化为 Markdown 并作为**一次事务**写回文档，可 `Ctrl/⌘+Z` 撤销；
- 在 `source` 模式中表格仍是普通 Markdown 文本。

## 12. 块手柄 / 块拖拽 / 框选 / 多光标

- **块手柄**：悬停任意块（或左侧留白）时显示六点手柄，按块的真实内容位置对齐——段落 / 列表贴近文本左侧，标题位于折叠按钮左侧并与标题文字垂直居中，标注 / 引用 / 文件块 / 代码块 / 表格 / 公式块 / Mermaid / 分隔线 / Frontmatter / 插件自定义块贴齐块左边缘（表格对齐表头行）；滚动、编辑、切换模式时实时跟随。
  - 点击手柄弹出块菜单：上移块、下移块、复制块、选中块、删除块
  - 按住手柄拖动：显示落点指示线，松手后整块移动（单事务可撤销）
- **框选**：`Alt/Option + Shift + 拖拽` 绘制选框，松手后选中与选框相交的整行范围
- **多光标**：
  - `Alt/Option + 点击` 添加光标（CodeMirror 原生多选区）
  - `Ctrl/⌘ + Alt + ↑/↓` 在上/下方添加光标
  - `Ctrl/⌘ + D` 选中下一个相同文本
- **块级快捷键**：`Alt + Shift + ↑/↓` 上移/下移当前块，命令面板还有复制/删除/选中块。

## 13. 块级扩展

| 语法 | 实时预览 | 阅读模式 |
|---|---|---|
| `> 引用` | 左侧 3px 灰蓝竖线、`#4a5866` 文字、无斜体、首末行 16px 留白；嵌套引用逐级缩进并绘制竖线 | `<blockquote>` 同款竖线与文字配色 |
| `> [!NOTE] 标题` / `> [!NOTE]- 标题` | 首行渲染为标注标题头（专属 SVG 图标 + 标题 + 折叠按钮），整块按类型着色（头部 12% / 正文 7% 底色、6px 小圆角），`-` 折叠隐藏正文 | `<blockquote class="ink-callout ink-callout-note">` + 标题与图标，折叠时仅显示标题 |
| `> [!FILE] 文件名 \| 地址` | 整行替换为文件卡片（专属 SVG 图标、文件名、元信息、下载/复制/编辑/源码按钮）；点击编辑打开居中文件编辑弹窗（文件名 + 地址 + 配置 `uploadFile` 时的本地上传按钮/进度，校验非法地址，应用/取消/在文中编辑）；光标进入该行或点源码显示源码 | `.ink-file-card` 可交互文件卡片 |
| `@video[标题](地址)`（唯一视频块语法） | 整行替换为视频块（`<ink-video-player>` 轻量主题播放器：深色渐变控制条、无下方标题、播放器与淡背景卡片无间隙、右上角源码/编辑按钮，编辑通过弹窗修改标题与地址）；点击视频使用播放器控件，光标进入该行或点源码显示源码 | `<figure class="ink-video-block">` + `<ink-video-frame><ink-video-player><video controls>`（无 figcaption） |
| `[^1]` / `[^1]: 内容` | 引用渲染为上标胶囊，定义行样式化 | markdown-it-footnote 标准脚注 |
| `[[目标\|别名]]` | 双链胶囊（可点击） | `<a class="ink-wikilink" data-target="...">` |
| `![[目标]]` | 嵌入卡片 / 图片（支持 `resolveEmbed` 自定义） | `.ink-embed` 卡片 / 图片 / 自定义 HTML |
| YAML frontmatter | 非活动时折叠为属性卡片，点击进入编辑 | 顶部可折叠属性面板 |
| 表情指令 `@emoji[smile]`（内置）/ `@emoji[名称](图片地址)`（图片表情包） | 实时预览将内置表情渲染为字形、图片表情渲染为行内小图（`--ink-emoji-image-size`）；光标进入范围显示源码；旧 `:smile:` 按普通文本显示；代码/公式/转义不解析 | 阅读模式输出 `<span class="ink-emoji-glyph">` 字形或 `<img class="ink-emoji-image" data-ink-lightbox>` 图片（可打开灯箱）；未知短码/非法地址保留原文 |
| 标准 Markdown 图片 `![描述](图片地址)`（独立成行按图片块编辑，不支持拼图） | 整行渲染为 `.ink-image-block` 单张照片块（淡背景卡片/6px 圆角/最大高度限制，无下方标题）；编辑模式点击图片不打开灯箱；右上角悬停显示与视频/公式块一致的编辑/源码按钮；点击编辑或空占位打开居中覆盖的图片编辑弹窗（标题/描述 + 图片地址 + 配置 `uploadImage` 时的「从本地上传」按钮，校验非法协议；Enter/Ctrl⌘+Enter 应用、Esc 取消、在文中编辑）；空地址显示 16:9 占位并可点击上传；段落内行内图片保持行内渲染，点击进入源码编辑；`@image` 自定义指令不再支持 | 阅读模式/纯展示阅读器按标准 Markdown 渲染 `<img class="ink-image" data-ink-lightbox>`（空地址输出 `.ink-image-empty-inline` 占位），宽度自适应、6px 圆角，点击图片打开内置灯箱并可在文档内图片间切换 |
| 插件自定义块 `ctx.registerCustomBlock()` | 整块替换为插件渲染的块级 Widget（`.ink-custom-block[data-custom-block]`），默认光标进入显示源码、`cursorSensitive:false` 始终渲染；支持块手柄/拖拽/复制/删除、`context.update()` 写回源码 | 由 markdown-it block rule 调用插件 `renderReading()` 渲染，外层包裹 `.ink-custom-block`，可按 `allowedTags` / `allowedAttributes` 放行自定义标签与属性 |

## 14. 主题系统 / 自定义 CSS

- 顶层 `theme` 支持任意 class 名；仅内置一套默认主题 `ink-theme-default`，其他主题由用户自定义；
- 每个主题 class 下的 `--ink-*` 变量彼此独立；`setTheme()` 移除旧 class 并添加新 class，立即生效；
- 自定义主题只需在全局 CSS 中定义同名 class，无需修改组件内部；
- 各类内容块（标题、段落、引用、标注、列表/任务、代码块、表格、公式、图表、目录、frontmatter、分割线、文件卡片、视频块）在实时预览与阅读模式中均有一致的上下间距（`--ink-block-space` / `--ink-block-space-sm` 可调）；
- `customCss` 可向主 Shadow DOM 与全部子组件 Shadow DOM 注入任意样式；
- 每个界面块（工具栏/大纲/刻度/页脚/搜索/命令面板/AI/斜杠/弹窗/右键菜单/块手柄/内容块）都有按块分组的 `--ink-*` 变量；
- **主题级样式与布局**：主题名同步到 `.ink-root` 与全部子组件宿主的 `data-ink-theme`，在 `customCss` 中用 `:host([data-ink-theme="主题名"]) ...` 可为不同主题定义完全不同的样式与布局（工具栏位置/方向、页脚显隐、大纲与刻度、内容宽度等），切换主题自动生效；
- `editor.addStyle(css, target?)` 可在运行时按界面块注入样式并返回取消函数；
- 暴露 `::part()`（含 `exportparts` 导出的子部件）与大量 `--ink-*` 变量，覆盖颜色、字体、字号、行高、内容宽度、圆角、阴影、代码配色、标注色、语法高亮色等。

详见 [主题系统](/guide/themes)。
