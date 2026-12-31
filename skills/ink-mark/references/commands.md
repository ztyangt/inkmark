# InkMark 内置命令、斜杠命令与快捷键

## 内置命令 id（可用于 toolbar 数组 / executeCommand / 命令面板）

**文件与编辑**
- `file.save`（Mod-S）
- `edit.undo`（Mod-Z）、`edit.redo`（Mod-Shift-Z）、`edit.selectAll`（Mod-A）
- `edit.find`（Mod-F）、`edit.findReplace`（Mod-Alt-F）
- `edit.addCursorAbove`（Mod-Alt-ArrowUp）、`edit.addCursorBelow`（Mod-Alt-ArrowDown）
- `edit.selectNextOccurrence`（Mod-D）、`edit.insertDate`

**视图**
- `mode.live`、`mode.source`（Mod-/）、`mode.reading`（Mod-E）
- `view.outlineToggle`（展开/收起大纲，位于工具栏最左/最右侧）、`view.outline`（切换显示大纲）、`view.commandPalette`（Mod-P）、`view.focus`（F8 专注，只亮当前块）、`view.typewriter`（F9 打字机）、`view.activeLine`（F10 高亮当前行）、`view.fullscreen`（F11 全屏）、`view.outline`、`view.ai`

**段落**
- `para.h1` ~ `para.h6`（Mod-1~Mod-6）、`para.paragraph`（Mod-0）
- `para.bulletList`（Mod-Shift-]）、`para.orderedList`（Mod-Shift-[）、`para.taskList`（Mod-Alt-X）
- `para.quote`（Mod-Shift-Q，空行插入 `> `）、`para.callout`（在下方插入独立块 `> [!note]\n> `，payload 可指定类型）、`para.file`（文件卡片 `> [!FILE]`，payload `{name, url}` 或字符串直接插入；无 payload 打开插入文件对话框）、`para.code`（Mod-Shift-K）、`para.math`（Mod-Alt-M）、`para.mermaid`
- `para.table`（打开尺寸选择器，payload `{rows, cols}` 可直接插入）、`para.hr`（Mod-Alt--）、`para.footnote`（Mod-Alt-R，输入脚注内容）、`para.toc`（插入 `[TOC]`）、`para.yaml`（在文首插入 YAML 元信息）

**行内格式**
- `fmt.clear`（Mod-\，清除格式）、`fmt.bold`（Mod-B）、`fmt.italic`（Mod-I）、`fmt.strike`（Mod-Shift-X）
- `fmt.highlight`（Mod-Shift-H；payload 为 `red/orange/yellow/green/blue/purple/brown/black/white`、`default` 或 `remove`）、`fmt.code`（Mod-Shift-\`）、`fmt.link`（Mod-K）、`fmt.wikilink`（Mod-Shift-L）、`fmt.image`、`fmt.imageBlock`（打开单张图片插入对话框：标题/描述 + 图片直链/留空占位，配置 `uploadImage` 时显示从本地上传；生成标准 Markdown 图片 `![描述](地址)`，无拼图）
- `fmt.underline`（Mod-U，`<u>text</u>`）、`fmt.superscript`（`^text^`）、`fmt.subscript`（`~text~`）、`fmt.inlineMath`（`$text$`）
- `fmt.imageLocal`（选择本地图片插入；配置了 `uploadImage` 时优先上传，否则回退 data URL）、`fmt.fileLocal`（打开插入文件对话框：文件名 + 文件链接，配置 `uploadFile` 时可从本地上传，留空插入占位文件卡片）、`fmt.videoLocal`（打开插入视频对话框：标题 + 视频链接/预览，配置 `uploadVideo` 时可从本地上传，留空插入占位视频块）
- `edit.emoji`（打开表情选择器：基础表情插入 `@emoji[shortcode]`，`emojiGroups` 外部表情包插入图片表情 `@emoji[名称](图片地址)`）

**块操作**
- `block.moveUp`（Alt-Shift-ArrowUp）、`block.moveDown`（Alt-Shift-ArrowDown）
- `block.duplicate`、`block.delete`、`block.select`、`block.copyLink`（复制 `[[#标题]]` 块链接）

**剪贴板（右键菜单快捷组 / 快捷键）**
- `edit.cut`（Mod-X）、`edit.copy`（Mod-C）、`edit.copyPlain`（复制为纯文本）、`edit.paste`（Mod-V）、`edit.pastePlain`（Mod-Shift-V，粘贴为纯文本）
- `edit.copyMarkdown`（Mod-Shift-C，复制选区源码；无选区复制当前块）

**右键菜单扩展命令**
- 标题：`para.headingUp`（Mod-=，提升标题级别：正文→H6）、`para.headingDown`（Mod--，降低：H6→正文）
- 任务状态：`para.taskToggle`、`para.taskDone`、`para.taskUndone`
- 列表缩进：`para.indentMore`、`para.indentLess`
- 段落插入：`para.insertAbove`、`para.insertBelow`、`para.linkRef`
- `para.callout` 支持 payload 指定类型（`note/abstract/info/todo/tip/success/question/warning/failure/danger/bug/example/quote/important/caution`），写回小写 `[!type]`；`-` / `+` 折叠标记由 `> [!type]-` / `> [!type]+` 控制
- `para.file` 写入 `> [!FILE] [文件名](地址)`（无地址时 `> [!FILE] 文件名`），`resolveFile` 可解析纯文件名
- `fmt.highlight` payload 为 `toggle` 时按当前上下文切换高亮
- 整理：`tidy.typography`（整理中文排版）、`tidy.trimTrailing`（删除行尾空白）、`tidy.collapseBlank`（压缩连续空行）、`tidy.removeBlank`（去除空行）、`tidy.padTables`（表格前后补空行）
- 行宽：`view.widthNarrow`、`view.widthStandard`、`view.widthWide`、`view.widthFull`（等同 `editor.setLineWidth()`）
- AI：`ai.continue`（续写，自动附带当前文档）、`ai.polish`（润色选区）、`ai.translate`（翻译选区）、`ai.explain`（解释选区）、`ai.summarize`（总结：有选区总结选区，无选区总结当前文档）、`ai.title`（读取全文生成标题并写入独立标题块，仅 `titleBlock` 开启时在快捷按钮/右键菜单/命令面板展示与生效）、`ai.abstract`（读取全文总结摘要并写入摘要区，仅 `abstractBlock` 开启时展示与生效）、`ai.ask`（带选区问 AI）

**其他**
- `fmt.h1`（工具栏用，`palette: false`）

执行命令：`await el.executeCommand('fmt.bold')` 或 `el.executeCommand('para.code', 'typescript')`。

只读模式（`readonly: true`）下，内置编辑命令自动阻止；插件注册的命令可通过 `mutating: false` 声明为只读安全命令，否则默认被阻止。

## 默认工具栏顺序

`edit.undo, edit.redo, -, para.h2, para.h3, group.heading, fmt.bold, fmt.italic, fmt.highlight, -, para.bulletList, para.orderedList, para.taskList, para.quote, para.callout, -, para.table, fmt.imageBlock, para.file, para.video, para.toc, edit.emoji, para.code, para.yaml, -, group.format, fmt.clear, -, view.focus, view.fullscreen, -, mode.live, mode.source, mode.reading`

- `group.heading` 子菜单：`para.h1`、`para.h4`、`para.h5`、`para.h6`、`para.paragraph`
- `group.format` 子菜单：`fmt.strike`、`fmt.code`、`fmt.superscript`、`fmt.subscript`、`fmt.inlineMath`、`para.footnote`、`para.hr`、`para.math`、`fmt.underline`、`fmt.link`
- `fmt.highlight` 在工具栏中呈现为颜色菜单（9 色 + 默认高亮 + 移除高亮）

## 默认斜杠命令

`h1` `h2` `h3` `bullet` `ordered` `task` `quote` `callout` `file` `video` `code` `math` `mermaid` `table` `wikilink` `footnote` `image` `hr` `ai`
触发：行首或空白后输入 `/`，继续输入过滤，`↑/↓` 选择，`Enter/Tab` 执行，`Esc` 关闭。模板中 `${cursor}` 表示插入后的光标位置。内置斜杠命令模板均为空结构（如 `# `、`- `、`** **`、`[]()`、空 Mermaid 代码块、空 2×2 表格等），不预填标题/列表项/text/https:// 等占位内容；`/mermaid` 插入空 Mermaid 代码块，`para.mermaid` 命令仍按标题大纲生成流程图模板。

## 快捷键汇总

- Mod = macOS 上为 ⌘，其他平台为 Ctrl
- `Mod-S` 保存事件；`Mod-P` 命令面板；`Mod-F` 查找；`Mod-Alt-F` 查找+替换
- `Mod-/` live ↔ source；`Mod-E` live ↔ reading
- `Mod-B` 加粗；`Mod-I` 斜体；`Mod-U` 下划线；`Mod-K` 链接；`Mod-Shift-K` 代码块；`Mod-Shift-\`` 行内代码；`Mod-Shift-X` 删除线；`Mod-Shift-H` 高亮；`Mod-Shift-L` 双链；`Mod-Shift-C` 复制为 Markdown
- `Mod-1`~`Mod-6` 标题、`Mod-0` 正文；`Mod-=` / `Mod--` 提升/降低标题级别；`Mod-Shift-]`/`[` 无序/有序列表；`Mod-Alt-X` 任务列表；`Mod-Shift-Q` 引用
- `Mod-X` / `Mod-C` / `Mod-V` 剪切/复制/粘贴；`Mod-Shift-V` 粘贴为纯文本
- `Mod-Alt-M` 公式块；`Mod-Alt-R` 脚注；`Mod-Alt--` 分隔线；`Mod-T` 表格；`Mod-\\` 清除格式
- `F8` 专注模式（Esc 不退出，F8 或点击状态栏「专注」徽标退出）；`F9` 打字机；`F10` 高亮当前行；`F11` 全屏
- `Mod-Alt-↑/↓` 上下添加光标；`Mod-D` 选中下一个相同文本；`Alt+点击` 添加光标；`Alt/Option+Shift+拖拽` 框选
- `Alt-Shift-↑/↓` 上移/下移当前块
- 搜索面板内：`Enter` 下一个，`Shift+Enter` 上一个，`Esc` 关闭
- 斜杠菜单内：`↑/↓` `Enter/Tab` `Esc`
- 右键菜单（编辑区右键，`contextMenu: false` 可关闭）：顶部始终为单行快捷图标组（剪切/复制/粘贴/清除格式/加粗/斜体/高亮）；配置 AI（baseURL + API Key 或本地地址）后在快捷栏下方首项显示 AI 助手 ›（润色/翻译/问 AI（无选区禁用）/续写/总结/生成标题/总结摘要），随后依次为 图片 ›、格式 ›、标题 ›、段落 ›、插入 ›（标注 15 种）、整理 ›、源码模式（Mod-/）、行宽 ›（整理/源码模式/行宽同组，前后以分割线分隔；AI 助手与图片下方不设分割线）；菜单内 `↑/↓` `Home/End` `→` `←` `Enter/Space` `Esc/Tab`；只读模式编辑项禁用；表格单元格保留专用菜单

## 指令示例

```js
await editor.executeCommand('para.math');
await editor.executeCommand('mode.reading');
await editor.executeCommand('para.code', 'typescript');
```
