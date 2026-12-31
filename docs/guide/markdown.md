---
description: 'InkMark 实时预览与阅读模式支持的 Markdown 语法：基础格式、列表、标注、文件块、视频块、脚注、KaTeX 公式、Mermaid、代码块、表格、双链与 Frontmatter。'
---

# Markdown 语法与实时预览

InkMark 的 `live` 模式会在保持 Markdown 原文不变的前提下，把语法渲染成接近所见即所得的视觉效果；当光标进入某段语法时自动还原源码以便精确编辑。

## 基础语法

### 标题

```markdown
# 一级标题
## 二级标题
### 三级标题
#### 四级标题
##### 五级标题
###### 六级标题
```

默认行为：实时预览中非活动标题行的行首 `#` 标记会被隐藏并作为原子区间跳过，只有光标进入标题行时才显示弱化的小号 `#` 源码标记，标题排版保持干净；只有 `#` 后输入空格才切换为标题样式，刚敲下 `#` 时仍保持普通行。源码模式始终显示原始 `#`。标题左侧可点击折叠/展开整个章节。

### 行内格式

| 语法 | 结果 |
|---|---|
| `**粗体**` / `__粗体__` | **粗体** |
| `*斜体*` / `_斜体_` | *斜体* |
| `~~删除线~~` | ~~删除线~~ |
| `==高亮==` | ==高亮== |
| `` `行内代码` `` | 行内代码胶囊 |

光标进入对应范围时显示原始标记；离开后只保留渲染样式。

### 链接与图片

```markdown
[链接文字](https://example.com)
![图片描述](https://example.com/a.png)
```

图片在光标离开时会直接渲染为 `<img>`（最大宽度自适应）；链接保留文字并添加链接样式（实时预览中隐藏 URL，光标进入显示完整源码）。**实时预览 / 编辑模式不打开图片灯箱**：点击标准 Markdown 图片会进入源码编辑；**阅读模式与纯展示阅读器中**点击图片打开**内置图片灯箱**：显示大图、描述与计数，支持上一张/下一张按钮、`←/→/Home/End` 切换，`Esc` 或点击遮罩关闭；单张图片自动隐藏切换按钮。

## 图片块（标准 Markdown 图片语法）

图片语法与标准 Markdown 完全一致，不再使用自定义 `@image` 指令：

```markdown
![标题](https://example.com/photo.png)
![](https://example.com/photo.png)
![空占位]()
![带括号的地址](<https://example.com/photo(1).png>)
![标题](https://example.com/photo.png "可选 title")
```

- 描述（alt）可为空；地址为空时在实时预览显示「未设置图片地址」占位、阅读模式显示空图片占位；地址含空格/括号/尖括号时用 `<地址>` 包裹；支持可选 Markdown title。
- **独立成行的图片按图片块渲染**：实时预览中整行只有一张图片（顶层，匹配 `IMAGE_LINE_RE`）时渲染为单张照片块 `.ink-image-block`（淡背景卡片 `--ink-image-block-bg`、6px 圆角 `--ink-image-radius`、图片最大高度 `--ink-image-max-height` 默认 560px、无下方标题/说明）；段落中的行内图片（如 `文字 ![图](url) 文字`）仍按行内图片渲染，列表/引用内图片保持 Markdown 行内语境；代码围栏内的图片不会被误判为图片块。
- **编辑形式与视频块一致**：
  - 图片块右上角悬停显示与视频/公式块完全一致的两个 22px 白底小按钮：**编辑**（铅笔，`right:34px`）与**源码**（`<>`，`right:8px`），默认隐藏，悬浮或按钮键盘聚焦才显示；点击「源码」或光标进入该行恢复标准 `![描述](地址)` 源码（活动源码行样式与视频块一致）；**编辑模式不打开图片灯箱**。
  - 点击「编辑」或空占位打开**图片编辑弹窗**（与视频编辑弹窗同款，直接居中覆盖在图片块上）：包含「标题 / 描述」「图片地址」字段（textarea，避免 Chrome 密码管理器误判）与底部「在文中编辑 / 取消 / 应用」；地址经 `safeImageUrl` 校验，仅允许 `http(s)`、`data:image`、`blob:` 与相对路径，`javascript:` 等危险协议即时提示并阻止应用；地址框 Enter 或任意位置 `Ctrl/⌘+Enter` 应用，Esc 取消；应用写回 `![描述](地址)`，空地址写回 `![描述]()` 占位。
  - **自定义上传（配置了上传方法时显示）**：`configure({ uploadImage: async (file, editor, context) => url })` 定义上传方法后，图片编辑弹窗与插入图片对话框显示「从本地上传」按钮与进度条；选择本地图片调用上传方法并通过 `context.onProgress(percent)` 上报上传进度（0–100，未上报时显示不确定动画），校验返回链接后自动填入地址框（文件名为空标题时同步填入描述），再点击应用/插入即可写回。未配置 `uploadImage` 时隐藏上传按钮与进度条，仅支持填入远程 URL 或留空占位；也可调用 `editor.uploadImage(file, onProgress?)` 在插件/命令中复用。
- **插入入口**：工具栏「插入图片…」(`fmt.imageBlock`)、斜杠 `/imageBlock`、右键菜单「图片 › 插入图片…」打开单张图片插入对话框（标题/描述 + 图片地址 + 可选上传按钮 + 实时预览；留空地址可插入占位 `![图片]()`）。旧命令 `fmt.imageLocal`（多选本地图片并插入标准 Markdown 图片，配置 `uploadImage` 时优先上传）、`fmt.image`（插入 `![alt](url)` 模板）与斜杠 `/image` 均输出/复用标准 Markdown 图片语法。
- **阅读模式 / 纯展示阅读器**：标准 Markdown 图片渲染为 `<img class="ink-image" data-ink-lightbox src="..." alt="...">`（宽度自适应、6px 圆角，无自定义 figure）；空地址渲染 `.ink-image-empty-inline` 占位（文案「未设置图片地址」/ `No image source`）。**编辑模式不打开灯箱**；阅读模式与纯展示阅读器中点击图片打开内置灯箱（支持上一张/下一张按钮、`←/→/Home/End`、`Esc`/遮罩关闭与焦点归还，可在文档内所有可预览图片间切换）。

## 表情（`@emoji[...]`）

表情使用健壮的自定义指令语法，避免 `:shortcode:` 与普通文本中的冒号（如 `12:30:45`、`a:x:b`）冲突；旧 `:smile:` 语法不再解析，会按普通文本原样显示。

```markdown
@emoji[smile]
@emoji[开心](https://example.com/happy.png)
@emoji[贴纸](<https://example.com/a b(1).png>)
```

- **内置表情** `@emoji[shortcode]`：仅当 `shortcode` 属于内置 254 个表情短码（如 `smile`、`star2`、`+1`、`-1`）时渲染为对应 Unicode 字形；未知短码保留原文；
- **图片表情** `@emoji[名称](图片地址)`：用于 `emojiGroups` 注入的外部图片表情包，地址经 `safeImageUrl` 清洗（拒绝 `javascript:` / `vbscript:` / 非 `data:image` 的 data URL），地址含空格/括号/尖括号时使用 `<地址>` 包裹；阅读模式输出 `<img class="ink-emoji-image" data-ink-lightbox>`（可打开图片灯箱），实时预览为行内小图（大小由 `--ink-emoji-image-size` 控制，默认 `1.6em`）；
- **不误伤普通括号**：内置短码后紧跟普通括号文本（如 `@emoji[smile](说明)`）只渲染表情本身，括号文本原样保留；只有图片样式地址（`http(s):` / `data:image/` / `blob:` / `/` / `./` / `../` 或图片扩展名）才按图片表情处理；
- **编辑与转义**：实时预览中光标进入指令范围时显示源码；前加反斜杠 `\@emoji[smile]` 可转义为普通文本；代码块、行内代码、公式内不解析；标签内的 `]` 可写为 `\]`；
- **旧语法**：`:smile:` 等冒号短码已移除解析，任何 `:xxx:` 都按普通文本显示；`emojiGroups` 外部表情包请使用 `configure({ emojiGroups })` 注入后通过选择器插入 `@emoji[名称](图片地址)`。

## 列表与任务列表

```markdown
- 无序列表项
  - 嵌套项
1. 有序列表项

- [ ] 待办任务
- [x] 已完成任务
```

- 无序列表的 `- / * / +` 在实时预览中替换为圆点 `•`；
- 任务列表的 `[ ] / [x]` 替换为可点击的复选框，点击即切换并写入 Markdown（会触发内容变化事件，可撤销）；
- 回车自动续写列表由 `@codemirror/lang-markdown` 的 `markdownKeymap` 提供；
- 工具栏与斜杠命令支持无序、有序、任务列表的插入与切换。

## 引用与标注

普通引用：

```markdown
> 这是一段引用
> 支持多行
```

标注：

```markdown
> [!note] 提示标题
> 这里是提示内容，支持多行。

> [!warning] 注意
> 危险操作前请确认。

> [!tip]- 折叠的提示
> 这一行默认隐藏，点击标题左侧箭头展开。
```

- 普通引用样式默认行为：左侧 3px 灰蓝竖线（`--ink-quote-border`）、`#4a5866` 文字（`--ink-quote-color`）、无斜体、首行 `padding-top: 16px` / 末行 `padding-bottom: 16px`，嵌套引用逐级缩进并绘制竖线；`>` 标记在实时预览中隐藏（光标位于标注首行时除外）。
- 支持的标注类型（不区分大小写，插入时写回小写）：`note`、`abstract`、`info`、`todo`、`tip`、`success`、`question`、`warning`、`failure`、`danger`、`bug`、`example`、`quote`、`important`、`caution`；别名 `summary/tldr → abstract`、`hint → tip`、`check/done → success`、`help/faq → question`、`attention → warning`、`fail/missing → failure`、`error → danger`、`cite → quote`。每种类型拥有默认的专属 SVG 图标与主色（`--ink-callout-*` 可覆盖）。
- 实时预览中标注头部渲染为：折叠箭头（切换 `[!TYPE]` 后的 `-` / `+`）、类型图标（点击弹出 15 种类型菜单）、可编辑标题（未填写时显示类型默认名，如 `Note`、`Warning`）、空正文时的 `+` 按钮、悬停显示的源码按钮；头部底色 12%、正文 7% 类型色，圆角 6px。光标位于头部行时恢复 `> [!type]` 源码。
- 阅读模式输出 `<blockquote class="ink-callout ink-callout-<type>">`，`-` 折叠时仅显示标题头。

## 文件块（文件卡片）

文件块复用引用块语法，以 `[!FILE]` 声明，用于文件分享与下载：

```markdown
> [!FILE] 产品需求文档.pdf | https://example.com/files/prd.pdf
> [!FILE] [设计规范.pdf](https://example.com/files/design.pdf)
> [!FILE] 设计规范.pdf
```

- 内容解析支持 `文件名 | 地址`、`[文件名](地址)`、纯地址（文件名取 URL 末段）与纯文件名（地址由 `resolveFile` 解析）四种写法；
- 实时预览中非活动行整行显示为**文件卡片**：左侧为按扩展名匹配的专属 SVG 图标（17 大类：`pdf / word / excel / ppt / archive / audio / video / image / markdown / text / html / code / font / design / ebook / package / file`），中间为文件名与元信息（类型名 · 扩展名 · 大小），右侧为下载、复制链接、编辑（铅笔）、源码（`<>`）按钮；光标进入该行或点击源码按钮恢复源码编辑；点击编辑按钮打开与图片/视频块一致的居中文件编辑弹窗（文件名 + 文件地址 textarea，配置 `uploadFile` 时显示「从本地上传文件」按钮与上传进度，`safeFileUrl` 校验非法地址并即时提示，支持应用 / 取消 / 在文中编辑、Enter 应用 / Ctrl⌘+Enter 任意位置应用 / Esc 取消）；
- 阅读模式输出 `.ink-file-card`（`role="group"`，带 `data-file-type / data-file-name / data-file-url / data-file-target / data-file-ext`），点击下载按钮触发 `file-download` 事件与 `onFileDownload` 回调（返回 `false` 可自定义下载），点击复制按钮复制地址，点击卡片主体触发 `file-click` 与 `onFileClick`（默认 `http(s)` 链接新窗口打开，其余触发下载）；
- 通过 `resolveFile(target, editor)` 返回 `{ url, name?, size? }` 或字符串地址即可把纯文件名解析为真实下载地址（`size` 会显示在卡片元信息中）；
- 插入方式：工具栏「文件卡片」(`para.file`)、「插入文件…」(`fmt.fileLocal`，打开插入文件对话框：文件名 + 文件链接，配置 `uploadFile` 时显示「从本地上传文件」按钮与进度条（回调第三参 `context.onProgress(percent)` 上报 0–100）；未配置时仅支持远程 URL；留空可插入占位文件卡片)、斜杠 `/file`、右键菜单 插入 › 插入文件…，或调用 `editor.executeCommand('para.file', { name, url })`。

## 视频块

视频块推荐使用简洁的单行指令语法 `@video[标题](视频地址)`，渲染为轻量内置主题播放器 `<ink-video-player>`（基于原生 `<video>`，零第三方依赖）：

```markdown
@video[演示视频](https://example.com/demo.mp4)
@video[带括号的地址](<https://example.com/demo(1).mp4>)
@video[](https://example.com/demo.mp4)
```

- **唯一视频块语法**：`@video[标题](地址)` 占一整行，`@video` 不区分大小写；标题可为空（自动取地址末段，或由 `resolveFile` 回调解析纯标题），地址为空时显示占位；地址含空格/括号/尖括号时用 `[标题](<地址>)` 包裹；工具栏/斜杠/弹窗应用生成与写回统一输出此语法；
- **不再兼容旧引用块语法**：`> [!VIDEO] 标题 | 地址` / `[标题](地址)` / 纯地址 / 纯标题写法已移除，出现时按普通引用块文本渲染，不会生成视频块或播放器（`[!VIDEO]` 也不作为 Callout 处理）；
- 实时预览中非活动行整行显示为**视频块**：`div.ink-video-block` 内为 `<ink-video-player>`（内部包裹原生 `<video class="ink-video-player" preload="metadata" playsinline>`）+ 右上角与公式块完全一致的**两个悬浮小按钮**（**编辑**铅笔图标 / **源码** `<>` 图标，编辑在左 `right:34px`、源码在右 `right:8px`、`top:8px`）：默认 `opacity:0; pointer-events:none`，**只有鼠标悬浮视频块（或按钮键盘 `:focus-visible`）时才展示**；22px 白底小方块、1px 浅边框、5px 圆角、14px / 1.8 描边图标，复用 `--ink-bg` / `--ink-border` / `--ink-radius-xs` / `--ink-text-muted` / `--ink-border-strong` / `--ink-text` 令牌，hover 时图标变 `--ink-text` 且边框变 `--ink-border-strong`；`<ink-video-player>` 是内置轻量 Web Component（独立 Shadow DOM，不引入 Video.js 等第三方库，体积约几 KB），升级后移除原生 `controls` 并接管为统一主题控制条——居中大播放按钮、播放/暂停、`当前时间 / 总时长`、可拖拽进度条、静音/音量、倍速选择列表（按钮显示当前倍速与下拉箭头，点击或聚焦后按方向键打开自定义浮层菜单：`0.5×` / `0.75×` / `1×` / `1.25×` / `1.5×` / `2×`，当前项主色粗体并带勾选标记；支持 `↑/↓/Home/End/Enter/Space/Esc` 键盘操作，点击外部、滚动或 Tab 自动关闭，菜单自动在按钮上方弹出并限制在视口内；无边框、6px 小圆角、主题面板背景与阴影，暴露 `rate-menu` / `rate-option` part）、画中画（浏览器支持时）、全屏；键盘支持 `Space/K` 播放暂停、`←/→` 快退快进 5s、`↑/↓` 音量、`M` 静音、`F` 全屏；控制条为贴底的深色渐变条（压在视频底部、带上方渐变过渡，不再占据大块浅色胶囊；强调色/进度/音量使用 `--ink-video-accent`，默认取主题主色与白色混合；文字/图标为 `--ink-video-control-color`，默认半透明白），随编辑器主题变量自动同步；加载中显示 spinner，超过 12 秒或解码/网络失败时显示明确的「视频加载失败，请检查网络或视频地址」覆盖层与「重试」按钮；`locale` 属性（`zh-CN` / `en-US`）切换无障碍文案；自定义元素未定义/未加载时保留原生 `<video controls>` 渐进降级；
- 点击视频主体使用播放器控件，不会展开源码；点击「源码」按钮、光标进入该行或从编辑弹窗点击「在文中编辑」时恢复 `@video[...](...)` 源码（活动源码行以柔和圆角灰底 + 等宽字体显示并自动断行）；点击「编辑」按钮或空占位时打开**视频编辑弹窗**（与公式编辑弹窗同款现代扁平浮层，**直接居中覆盖在视频块上**（水平/垂直对齐视频块中心，限制在视口内，内容过高时内部滚动），底部操作栏吸附可见）：可修改「标题」与「视频地址」（配置 `uploadVideo` 时显示「从本地上传视频」按钮与上传进度，回调可通过 `context.onProgress(percent)` 上报 0–100），非法协议（如 `javascript:`）即时红字提示并阻止应用，支持「取消」「在文中编辑」「应用」，地址框 `Enter` 或任意位置 `Ctrl/⌘+Enter` 应用、`Esc` 取消；输入框使用 textarea 避免 Chrome 密码管理器误判；空地址显示「未设置视频地址」占位；
- 阅读模式输出 `<figure class="ink-video-block" data-video-name / data-video-url / data-video-target / data-video-ext>` + `<div class="ink-video-frame"><ink-video-player locale="..."><video controls ...></video></ink-video-player></div>`（无 `<figcaption>`）；地址允许 `http(s)` / `data:video` / `blob:` 与相对路径，拒绝 `javascript:` / `vbscript:` 及其他 `data:` 协议；视频块画幅固定为 **16:9**（`.ink-video-frame` / `<ink-video-player>` 的 `aspect-ratio: 16 / 9`），非 16:9 源的视频以 `object-fit: contain` 居中留黑边，空地址占位同样保持 16:9 画幅；`--ink-video-max-height`（默认 560px）按 `560 × 16 / 9` 限制视频块最大宽度，从而同时约束最大高度且不破坏比例；视频与标题块宽度/中心对齐；
- 视频块本身带一层淡淡的主题背景卡片：`.ink-video-block` 使用 `--ink-video-block-bg`（默认 `var(--ink-bg-subtle)`）、圆角 `--ink-video-radius`（6px），无内边距/无间隙（`padding: 0; gap: 0`），播放器与视频块边缘严丝合缝；**不显示播放器下方的视频标题/说明文字**（`@video[...]` 的标题仅保存在 Markdown 源码、`aria-label` / `data-video-name` 与编辑弹窗中），空地址占位同样落在该淡背景卡片内并保持 16:9；`.ink-video-frame` / `<ink-video-player>` 宿主与 `.stage` 背景保持透明，深色底仅由 `<video>` 自身提供（加载态由 `.loading` 覆盖层提供深色底），避免浅色视频在圆角抗锯齿处透出一圈深色细弧线。
- 样式变量：`--ink-video-block-bg`（默认 `var(--ink-bg-subtle)`，视频块外卡片淡背景）/ `--ink-video-radius`（默认 `6px`）/ `--ink-video-bg`（默认 `#0f172a`）/ `--ink-video-max-height`（默认 `560px`）/ `--ink-video-accent`（默认 `color-mix(in srgb, var(--ink-primary) 55%, #ffffff)`，进度条与音量填充色）/ `--ink-video-control-color`（默认 `rgba(255, 255, 255, 0.94)`，底部控制条文字/图标色）；`<ink-video-player>` 暴露 `::part(stage / big-play / loading / error / controls / play / time / seek / mute / volume / rate / rate-menu / rate-option / pip / fullscreen)`，可在 `customCss` 中用 `ink-video-player::part(...)` 深度定制；
- 插入方式：工具栏「视频块」(`para.video`)、「插入视频…」(`fmt.videoLocal`，打开插入视频对话框：标题 + 视频链接/即时预览，配置 `uploadVideo` 时显示「从本地上传视频」按钮与进度条（回调第三参 `context.onProgress(percent)` 上报 0–100）；视频块编辑弹窗同样显示本地上传按钮与进度；未配置时仅支持远程 URL；留空可插入占位视频块)、斜杠 `/video`、右键菜单 插入 › 插入视频…，或调用 `editor.executeCommand('para.video', { name, url })`。

## 脚注

```markdown
正文中的引用[^1]。

[^1]: 这里是脚注内容。
```

- 实时预览：`[^1]` 显示为上标胶囊，定义行样式化；
- 阅读模式：渲染为标准脚注列表（基于 `markdown-it-footnote`）；点击正文脚注引用与脚注回链可相互跳转，并按阅读区实际位置精确定位到视口顶部约 24px 处。

## 数学公式（KaTeX）

行内公式（支持 `$...$`、同行 `$$...$$` 与 `\(...\)`）：

```markdown
质能方程 $E = mc^2$、$a+b$ 与 $\alpha + \beta$。
```

块级公式（开定界符 `$$` 或 `\[` 独占一行，允许不超过 3 个空格缩进）：

````markdown
$$
\int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}
$$

\[
e^{i\pi} + 1 = 0
\]

```math
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
```
````

单行独占一行的 `$$y = kx + b$$` 按默认规则识别为**行内公式**（显示为行内卡）；块级公式闭合行可带公式正文（如 `y = kx + b$$`），未闭合的 `$$` / `\[` 不渲染为公式卡。

### 实时预览交互

- **公式卡片**：行内渲染 `<span class="ink-math-inline">`、块级渲染居中的 `<div class="ink-math-block">`（内层 `.ink-math-wrap > .ink-math-content`，无横向滚动条）；空 TeX 块显示 `Enter a TeX formula` 占位并带 `.ink-math-empty`。
- **点击选中而非直接展开**：点击公式卡片选中其完整 Markdown 源码区间 `[from, to]`（`data-math-from` / `data-math-to`），卡片保持显示并加 `.is-source-selected`（2px 主题色描边）；此时按 `Delete`/`Backspace` 删除公式，按 `Ctrl/⌘+C` / `Ctrl/⌘+X` 复制 / 剪切源码，移动光标或点击别处取消选中。
- **光标进入源码展开**：
  - 行内公式：仅当折叠光标**严格进入**公式内部（`from < pos < to`，恰在首尾边界不展开）时显示行内 TeX 源码（定界符带 `.ink-math-delim-mark` 弱化），并在公式末尾 `side: 1` 位置显示一个虚线内联预览 chip（`.ink-math-inline.ink-math-preview`），边改边看。
  - 块级公式：光标严格进入内部时展开源码行（`.ink-math-source` 等宽背景），开闭 `$$` 定界符替换为 `$$` 定界符组件（`.ink-math-delim`），并在块末尾下方显示虚线实时预览卡（`.ink-math-preview`）。
- **源码按钮与钉住展开**：悬停块级公式（含 ` ```math ` 围栏公式卡）右上角显示「源码」按钮（`.ink-math-source-toggle`）与「编辑公式」铅笔按钮（`.ink-math-edit-toggle`，铅笔距右 26px、源码贴右 0）；行内公式同样**仅鼠标悬浮（或选中态）时**才在右上角显示编辑铅笔按钮，平时不占视觉。点击「源码」钉住展开（`pinMathSourceEffect`）并保持视觉滚动位置稳定；把光标移出公式区间会自动取消钉住恢复卡片。` ```math ` 围栏展开后编辑源码同样实时刷新下方预览卡；围栏公式卡只有「源码」按钮、无铅笔按钮。
- **富公式编辑弹窗（铅笔按钮 / 行内公式卡右上角铅笔）**：点击铅笔打开 `.ink-math-popover` 浮动对话框（`role="dialog"`，宽度 `min(520px, 100vw - 24px)`），也可通过导出的 `openMathPopover(view, { tex, inline, range, locale, anchor })` 手动调用：
  - **定位**：块级公式弹窗**始终位于公式块正下方 8px 并相对公式块水平居中**（视口空间不足时先滚动编辑区让出空间，仍不足则限制弹窗高度并内部滚动，不翻到上方）；行内公式弹窗定位在光标下方（空间不足时翻到上方）。窗口调整/滚动时自动重新定位。
  - **头部信息与操作**：标题「编辑公式」+ 模式徽标（`块级公式` / `行内公式`），右侧提供「复制 LaTeX」（复制成功显示「已复制」）与「重置」（恢复原公式）按钮。
  - **输入框**：随内容自动伸缩（单行约 50px，最高 220px 超出内部滚动；inline placeholder `E=mc^2`，块级 placeholder `\frac{a}{b}`），打开后自动聚焦并全选；`Enter` 插入换行、`Ctrl/⌘+Enter` 应用并关闭、`Esc` 取消。底部说明文字保持单行不换行并显示「Enter 换行 · ⌘/Ctrl+Enter 应用 · Esc 取消」（完整快捷键提示见 tooltip）。
  - **分类符号/模板面板（5 类、143 项）**：顶部标签切换 **常用 / 结构 / 希腊 / 矩阵 / 符号**；包含分式、根式、上下标、求和/连乘/积分/环路积分/极限、向量/上划线与各类括号、组合数、矩阵/行列式/分段函数/多行对齐、全部大小写希腊字母与常用运算符/集合/逻辑/箭头符号。
  - **多占位符与选中包裹**：模板中的 `$` 为占位符——点击后所有 `$` 被替换为空位，光标落在第一个占位符；若输入框中有选中文本，会自动填入第一个占位符并把光标移到下一个占位符。`Tab` / `Shift+Tab` 在占位符之间跳转（无下一占位时 `Tab` 插入两个空格），继续输入时占位位置自动跟随。
  - **空格展开 `\命令`**：输入 `\frac` 后按空格展开为 `\frac{}{}`（共支持 35 个命令模板：`frac/dfrac/tfrac/sqrt/sum/prod/int/oint/lim/sin/cos/tan/log/ln/exp/vec/bar/hat/tilde/overline/underline/dot/ddot/text/mathbb/mathcal/mathbf/operatorname/binom/matrix/pmatrix/bmatrix/vmatrix/cases/aligned`）。
  - **实时预览与错误提示**：150ms 防抖渲染；底部状态条实时显示「实时预览」/「语法错误：<原因>」，错误时预览区源码标红并沿用 `--ink-danger` 主题危险色。
  - **「在文中编辑」**：关闭弹窗并进入源码编辑——行内光标落在开始定界符后（`from + delim`），块级光标落在开定界符下一行行首。
- **插入方式**：快捷键 `Mod + Alt + M`（`para.math`，另保留 `Mod + Shift + M` 别名）或斜杠 `/math` 插入 `$$\n\n$$` 空块公式并将光标放在中间行；`fmt.inlineMath`（格式菜单 / 右键「格式 › 行内公式」）在选区或词上包裹 `$...$`（再次执行取消包裹），空光标处插入 `$$` 并将光标居中。
- **阅读模式**：markdown-it 自定义行内/块级规则渲染 `$...$`、`\(...\)`、`$$...$$`、`\[\n...\n\]` 与 ` ```math ` 围栏为 KaTeX，阅读模式下隐藏编辑与源码按钮。
- **输出与兼容**：输出采用 `output: 'mathml'`（`throwOnError: false`），不依赖 KaTeX 字体文件与额外 CSS，跨 Shadow DOM 与 npm 库分发更稳定；可通过插件替换 `renderKatex` 或使用 `useMarkdownPlugin` 扩展。

> 为避免把货币符号误判为公式，行内 `$` 规则遵循默认：`$` 后不能紧跟空格/tab/换行，闭合 `$` 前不能是空白、后面不能紧跟 `$` 或 ASCII 数字（因此 `$20 与 $30` 不会被当作公式），反斜杠转义 `\$` 跳过，行内代码等区域不解析公式。

## Mermaid 图表

````markdown
```mermaid
graph TD
  A[开始] --> B{判断}
  B -->|是| C[完成]
  B -->|否| D[重试]
```
````

- **支持语言**：除 `mermaid` 外，还支持 同款的 `flow`（flowchart.js 简写自动转为流程图）与 `sequence`（时序简写自动转为 `sequenceDiagram`）；`text`/`txt`/`plain`/无语言围栏中若首行是 Mermaid 语法关键字也会自动识别为图表。闭合且正文非空才渲染为图表，空 Mermaid 块按普通代码块卡片展示；
- **实时预览卡片（按默认行为）**：无边框居中展示 SVG（`max-height: min(72vh, 640px)`），光标移入或点击卡片**不会**自动闪出源码——点击卡片主体会选中整块 `[from, to]` 源码区间并显示 2px 外框高亮，此时按 `Delete`/`Backspace` 删除整块并收拢多余空行，按 `Ctrl/⌘+C` / `Ctrl/⌘+X` 复制/剪切块源码，按方向键取消选中；
- **右上角悬浮工具栏**：平时 0.75 透明度、悬停卡片变为 1，共 6 个按钮：`源码`、`缩小`、`放大`、`重置缩放`、`下载 SVG`、`全屏`；
  - **缩放与平移**：基于 SVG `viewBox` 缩放（步进 1.25×、最大 8×），卡片外框高度保持不变；支持 `Ctrl/⌘ + 滚轮` 围绕指针缩放（普通滚轮正常滚动页面）、双击在 2× 与复位间切换、放大后拖拽平移，以及聚焦 SVG 后按 `+`/`-`/`0`/`Esc`/方向键；
  - **源码钉住展开**：点击「源码」按钮将光标定位到开围栏行行首并钉住展开原始源码行，闭围栏下方同时显示带虚线边框的**实时预览卡**（无「源码」按钮，工具栏 5 项），输入时实时刷新预览；视图位置保持稳定，光标移出块外后自动收起源码回到图表卡；
  - **错误态**：语法错误显示 `图表错误：<首行>`（悬停查看完整错误），工具栏仍可操作；
- **专用右键菜单**：在图表卡上右键打开专用菜单——`复制块`、`剪切块`、分隔线、`复制图片`、`下载 SVG`、`下载 PNG`（「复制图片」优先写入 PNG，失败回退 SVG 文本并弹出 `图片已复制` / `复制失败` 提示）。源码展开的预览卡与阅读模式下的菜单仅包含后 3 个图片导出/复制项；
- **全屏查看器**：点击「全屏」打开铺满视口的查看器（`role="dialog"`，锁定背景滚动），右上角固定 6 个按钮：缩小、放大、重置缩放、下载 SVG、下载 PNG、关闭；支持滚轮缩放、拖拽平移、双击缩放/复位，按 `Esc` 或点击边缘空白关闭并恢复原焦点；
- **插入入口**：斜杠命令 `/mermaid` 插入空白 Mermaid 代码块（光标在内部，无预填内容，输入后自动渲染）；命令 `para.mermaid`（命令面板/工具栏）会按当前文档标题大纲生成流程图模板（无标题时回退「当前笔记 + 分支 1/2」），插入到当前行后并选中正文钉住展开；
- **阅读模式**：插入 DOM 后异步渲染图表为无边框 `.ink-diagram` 容器并挂载悬浮缩放/导出/全屏工具栏（无源码按钮）；
- Mermaid 动态 `import('mermaid')` 懒加载（`securityLevel: 'strict'`、`flowchart.htmlLabels: false` 便于导出 PNG），结果带 LRU 缓存；主题由 `mermaidTheme`（`default / dark / forest / neutral / base`）控制。

## 代码块与代码高亮

````markdown
```typescript
function hello(name: string) {
  return `Hello, ${name}`;
}
```
````

- 实时预览：整块渲染为圆角卡片——顶部语言条（语言标签为自定义下拉面板，不使用原生 `select`；可从常用编程语言列表中选择 `JavaScript` / `TypeScript` / `Python` / `Java` / `Go` / `Rust` / `SQL` / `YAML` 等并写回围栏语言名；已有未知自定义语言会保留为可选中项）+ 代码区（highlight.js 高亮）；点击代码区进入卡片内嵌编辑态（仍显示语言条与卡片外观，代码区变为限高滚动输入区，支持语法高亮背景、Tab/Shift+Tab 缩进、`Ctrl/⌘+Z` 撤销重做与中文输入法）；卡片态与编辑态使用同一换行/行高规则，长行换行后点击任意行仍按行列精确落点，不产生视觉跳位；
- 光标定位与键盘导航：点击代码区任意行列会进入编辑态并把光标放到点击位置；在代码块外按方向键（上下键、行尾左右键）可进入代码块并把光标同步到内嵌输入区，输入区首/末视觉行继续按上/下键、开头/末尾按左/右键可移出代码块（长行自动换行时仅在首/末视觉行移出），`Esc` 退出编辑态并把编辑器光标移到代码块围栏外；斜杠命令菜单打开时方向键优先用于菜单导航；
- 一键复制：语言条右侧复制按钮（实时预览卡片、编辑态、阅读模式均有），复制纯代码内容并显示对勾反馈；实时预览代码卡片内可直接拖拽选择部分代码并复制，拖拽选择后不会强制进入编辑态（单击代码区才进入编辑）；
- 最大宽度/高度：代码块卡片、实时预览编辑态与阅读模式代码区统一受 `max-width: var(--ink-code-max-width, 100%)` 与 `max-height: var(--ink-code-max-height, 420px)` 约束（阅读模式还会同时受正文内容宽度 `--ink-content-width` 限制，避免默认 `100%` 时比正文段落更宽），超宽横向滚动、超高纵向滚动（滚动条始终可操作）；在编辑态连续回车增加很多行时高度仍保持限制并出现内部纵向滚动条；在代码块内滚动到顶部/底部后继续滚轮会传递给外层编辑器或页面（不阻断滚动链）；可通过主题变量自定义；
- 源码模式：完整的 CodeMirror 语法高亮；
- 阅读模式：使用 highlight.js 常用语言集进行高亮，未知语言则纯文本转义显示；
- 关闭代码高亮：`editor.configure({ highlightCode: false })`。

## 表格（所见即所得编辑）

```markdown
| 功能 | 状态 | 说明 |
| --- | :---: | ---: |
| 实时预览 | ✅ | 支持 |
| 表格编辑 | ✅ | 点击单元格 |
```

实时预览会把表格渲染为可编辑网格：

- 点击单元格直接编辑，支持表头与正文单元格；
- `Tab` / `Shift+Tab` 移动焦点，最后一格 `Tab` 自动新增一行；
- `Enter` 跳到下一行同列，末行自动新增行；`Ctrl/⌘+Enter` 在下方插入行，`Ctrl/⌘+Shift+Backspace` 删除本行；
- `Esc` 提交并回到编辑器；
- 行列增删默认行为：悬停末行/末列出现圆形 `+`（右侧插入列 / 下方插入行），右键单元格可插入/删除本行本列、移动行列、排序、对齐或删除表格；
- 焦点离开整个表格时自动序列化写回 Markdown（单事务，可撤销）；
- 对齐方式（`:---` / `:---:` / `---:`）在解析时保留并体现在单元格对齐上；
- 在源码模式下表格保持普通 Markdown 文本。

> 表格 Widget 提交后，Markdown 的列宽与对齐行会按标准格式重新序列化（多余空格会被规范化）。

## 双链与嵌入

```markdown
双链：[[知识管理]]、[[项目计划|项目计划书]]
嵌入：![[设计稿.png]]、![[另一篇笔记]]
```

- 实时预览：双链渲染为胶囊标签，嵌入渲染为卡片；光标进入范围时显示 `[[...]]` 源码；
- 阅读模式：双链渲染为 `<a class="ink-wikilink" data-target="...">`，点击派发 `link-click`；嵌入渲染为 `.ink-embed`（图片扩展名或 `resolveEmbed` 返回 `url` 时自动作为图片卡片渲染：卡片宽度不超过正文 `--ink-content-width`（默认 820px），小图按原始尺寸居中显示不放大，大图等比缩小并限制 `max-height: min(460px, 60vh)`）；
- 自定义解析：

```js
editor.configure({
  resolveLink: (target) => `/notes/${encodeURIComponent(target)}.html`,
  resolveEmbed: (target) => {
    if (target === '另一篇笔记') return { title: '另一篇笔记', html: '<p>嵌入的自定义 HTML</p>' };
    if (target === '设计稿.png') return { url: '/assets/design.png', title: '设计稿' };
    return { title: target };
  },
});
```

`resolveEmbed` 返回的 HTML 在阅读模式中会经过 DOMPurify 清洗；在实时预览 Widget 中同样会清洗。

## YAML Frontmatter

```markdown
---
title: 我的笔记
author: InkMark
tags: [markdown, editor]
---

正文…
```

- 实时预览：光标不在 frontmatter 区域时折叠为属性卡片（显示键值 chip），点击回到源码编辑；编辑中整块以等宽样式显示；
- 阅读模式：渲染为顶部可折叠的「属性」面板；
- 大纲提取会自动跳过 frontmatter 与代码块。

## 分割线

```markdown
---
```

实时预览中非活动时显示为一条横线，光标进入显示 `---` 源码。

## 目录 / 其他

- 工具栏和斜杠命令提供「目录」：插入 `[TOC]`（兼容 `[[toc]]`），阅读模式自动根据标题生成目录；
- 可通过插件与 `useMarkdownPlugin` 扩展任意 markdown-it 语法与自定义渲染规则。
