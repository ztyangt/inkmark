---
description: 'InkMark 内置命令 id、默认工具栏顺序与斜杠命令参考，可用于 toolbar 配置、executeCommand 与插件扩展。'
---

# 内置命令参考

InkMark 的所有编辑操作都以「命令」形式注册，命令 id 可用于 `toolbar` 配置数组、`editor.executeCommand(id, payload?)`、命令面板、右键菜单以及插件 `ctx.addToolbarItem()`。命令 id 采用点分命名（如 `fmt.bold`、`para.callout`、`mode.live`）。

```js
await el.executeCommand('fmt.bold');
await el.executeCommand('para.math');
await el.executeCommand('para.code', 'typescript');
await el.executeCommand('para.table', { rows: 3, cols: 4 });

// 自定义工具栏：只加载指定功能（'-' 为分隔符，[] 或 false 隐藏）
el.configure({
  toolbar: ['edit.undo', 'edit.redo', '-', 'fmt.bold', 'fmt.italic', 'para.callout', '-', 'mode.live', 'mode.source', 'mode.reading'],
});
```

## 文件与编辑

| 命令 id | 说明 | 快捷键 |
|---|---|---|
| `file.save` | 触发 `save` 事件与 `onSave` 回调 | `Mod + S` |
| `edit.undo` / `edit.redo` | 撤销 / 重做 | `Mod + Z` / `Mod + Shift + Z` |
| `edit.selectAll` | 全选 | `Mod + A` |
| `edit.find` / `edit.findReplace` | 打开查找 / 查找并展开替换 | `Mod + F` / `Mod + Alt + F` |
| `edit.addCursorAbove` / `edit.addCursorBelow` | 在上方 / 下方添加光标 | `Mod + Alt + ↑/↓` |
| `edit.selectNextOccurrence` | 选中下一个相同文本 | `Mod + D` |
| `edit.insertDate` | 在光标处插入当前日期 | — |
| `edit.emoji` | 打开表情选择器：基础表情插入 `@emoji[shortcode]`，外部表情包（`emojiGroups`）插入图片表情 `@emoji[名称](图片地址)` | — |

## 视图与布局

| 命令 id | 说明 | 快捷键 |
|---|---|---|
| `mode.live` / `mode.source` / `mode.reading` | 切换实时预览 / 源码 / 阅读模式 | `Mod + /`（live/source）、`Mod + E`（live/reading） |
| `view.outlineToggle` | 展开 / 收起大纲（兼容别名 `view.outlineExpand`） | — |
| `view.outline` | 切换大纲显示 | `Mod + Shift + O` |
| `view.commandPalette` | 打开命令面板 | `Mod + P` |
| `view.focus` | 专注模式（只亮当前块） | `F8` |
| `view.typewriter` | 打字机模式 | `F9` |
| `view.activeLine` | 当前行高亮 | `F10` |
| `view.fullscreen` | 全屏 | `F11` |
| `view.ai` | 打开 AI 对话弹窗并聚焦输入框（已打开时聚焦；ESC/关闭按钮收起）；默认作为工具栏工具按钮，可按 `toolbar` 配置增删 | `Mod + Shift + A` |
| `view.widthNarrow` / `view.widthStandard` / `view.widthWide` / `view.widthFull` | 切换正文行宽（等同 `editor.setLineWidth()`） | — |

## 段落与块

| 命令 id | 说明 | 快捷键 |
|---|---|---|
| `para.h1` ~ `para.h6` | 设为 1–6 级标题 | `Mod + 1` ~ `Mod + 6` |
| `para.paragraph` | 切换为正文 | `Mod + 0` |
| `para.headingUp` / `para.headingDown` | 提升 / 降低标题级别（正文 → H6） | `Mod + =` / `Mod + -` |
| `para.bulletList` / `para.orderedList` / `para.taskList` | 无序 / 有序 / 任务列表 | `Mod + Shift + ]` / `[` / `Mod + Alt + X` |
| `para.quote` | 插入 / 切换引用块 | `Mod + Shift + Q` |
| `para.callout` | 插入标注块（payload 可指定类型，写回小写 `[!type]`） | — |
| `para.taskToggle` / `para.taskDone` / `para.taskUndone` | 切换 / 标记完成 / 标记未完成任务 | — |
| `para.indentMore` / `para.indentLess` | 增加 / 减少列表缩进 | — |
| `para.insertAbove` / `para.insertBelow` | 在上方 / 下方插入段落 | — |
| `para.linkRef` | 插入链接引用 | — |
| `para.table` | 打开表格尺寸选择器；payload `{ rows, cols }` 可直接插入 | `Mod + T` |
| `para.code` | 插入围栏代码块（payload 可传语言） | `Mod + Shift + K` |
| `para.math` | 插入块级公式 `$$\n\n$$`（光标居中） | `Mod + Alt + M` |
| `para.mermaid` | 插入 Mermaid 代码块 | — |
| `para.file` | 插入文件卡片；无 payload 时打开插入文件对话框；payload `{ name, url }` 或字符串可直接写入 | — |
| `para.video` | 插入视频块；无 payload 时打开插入视频对话框；payload `{ name, url }` 或字符串可直接写入 | — |
| `para.hr` | 插入分隔线 | `Mod + Alt + -` |
| `para.footnote` | 插入脚注引用与定义 | `Mod + Alt + R` |
| `para.toc` | 插入 `[TOC]` 目录占位 | — |
| `para.yaml` | 在文首插入 YAML frontmatter | — |

## 行内格式

| 命令 id | 说明 | 快捷键 |
|---|---|---|
| `fmt.bold` / `fmt.italic` | 加粗 / 斜体 | `Mod + B` / `Mod + I` |
| `fmt.strike` | 删除线 `~~text~~` | `Mod + Shift + X` |
| `fmt.highlight` | 高亮 `==text==`；payload 为 `red/orange/yellow/green/blue/purple/brown/black/white`、`default`、`remove` 或 `toggle` | `Mod + Shift + H` |
| `fmt.code` | 行内代码 | `Mod + Shift + \`` |
| `fmt.clear` | 清除格式 | `Mod + \` |
| `fmt.link` | 插入 / 切换链接 | `Mod + K` |
| `fmt.wikilink` | 插入双链 `[[...]]` | `Mod + Shift + L` |
| `fmt.image` | 插入图片占位模板 `![alt](url)` | — |
| `fmt.imageBlock` | 打开单张图片插入对话框（描述/标题 + 图片直链/留空占位；输出标准 Markdown 图片 `![描述](地址)`；配置 `uploadImage` 时显示从本地上传） | — |
| `fmt.imageLocal` | 选择本地图片并插入（已配置 `uploadImage` 时优先走上传回调，否则回退为 data URL） | — |
| `fmt.fileLocal` | 打开插入文件对话框（文件名 + 文件链接/留空占位；配置 `uploadFile` 时可从本地上传），插入文件卡片 | — |
| `fmt.videoLocal` | 打开插入视频对话框（标题 + 视频链接/预览/留空占位；配置 `uploadVideo` 时可从本地上传），插入视频块 | — |
| `fmt.underline` / `fmt.superscript` / `fmt.subscript` | 下划线 / 上标 / 下标 | `Mod + U` / — / — |
| `fmt.inlineMath` | 行内公式 `$...$` | — |
| `fmt.h1` | 工具栏内部使用（`palette: false`） | — |

## 块操作与剪贴板

| 命令 id | 说明 | 快捷键 |
|---|---|---|
| `block.moveUp` / `block.moveDown` | 上移 / 下移当前块 | `Alt + Shift + ↑/↓` |
| `block.duplicate` / `block.delete` / `block.select` | 复制 / 删除 / 选中当前块 | — |
| `block.copyLink` | 复制 `[[#标题]]` 形式的块链接 | — |
| `edit.cut` / `edit.copy` / `edit.paste` | 剪切 / 复制 / 粘贴 | `Mod + X` / `C` / `V` |
| `edit.copyPlain` / `edit.pastePlain` | 复制为纯文本 / 粘贴为纯文本 | — / `Mod + Shift + V` |
| `edit.copyMarkdown` | 复制选区源码（无选区时为当前块） | `Mod + Shift + C` |

## 整理、AI 与右键菜单扩展

| 命令 id | 说明 |
|---|---|
| `tidy.typography` | 整理中文排版 |
| `tidy.trimTrailing` | 删除行尾空白 |
| `tidy.collapseBlank` | 压缩连续空行 |
| `tidy.removeBlank` | 去除空行 |
| `tidy.padTables` | 表格前后补空行 |
| `ai.continue` / `ai.polish` / `ai.translate` / `ai.explain` / `ai.summarize` / `ai.title` / `ai.abstract` / `ai.ask` | 续写 / 润色选区 / 翻译选区 / 解释选区 / 总结 / 生成标题（仅 `titleBlock` 开启时展示/生效）/ 总结摘要（仅 `abstractBlock` 开启时展示/生效）/ 带选区问 AI |

> 整理命令会跳过 frontmatter、围栏代码块与多行公式，并在单个事务中写回，可一次撤销。

## 默认工具栏顺序

默认工具栏共三组（`-` 为分隔符）：

```text
edit.undo, edit.redo, para.h2, para.h3, group.heading, fmt.bold, fmt.italic, fmt.highlight,
para.bulletList, para.orderedList, para.taskList, para.quote, para.callout,
-,
para.table, fmt.imageBlock, para.file, para.video, para.toc, edit.emoji, para.code, para.yaml,
group.format, fmt.clear,
-,
view.focus, view.fullscreen, mode.live, mode.source, mode.reading
```

- `group.heading` 下拉子菜单：`para.h1`、`para.h4`、`para.h5`、`para.h6`、`para.paragraph`；
- `group.format` 下拉子菜单：`fmt.strike`、`fmt.code`、`fmt.superscript`、`fmt.subscript`、`fmt.inlineMath`、`para.footnote`、`para.hr`、`para.math`、`fmt.underline`、`fmt.link`；
- `fmt.highlight` 在工具栏中呈现为颜色菜单（默认高亮 + 9 种颜色 + 移除高亮）。

## 斜杠命令

在行首或空白后输入 `/` 触发斜杠菜单，支持继续输入过滤（匹配 id / label / labelEn / keywords），`↑/↓` 选择、`Enter` / `Tab` 执行、`Esc` 关闭；在代码块、行内代码与 URL 中不会触发。

| 斜杠命令 | 插入内容 |
|---|---|
| `/h1` `/h2` `/h3` | 空标题 `# ` / `## ` / `### `（无预填标题文字） |
| `/bullet` `/ordered` `/task` | 空无序 / 有序 / 任务列表 |
| `/quote` `/callout` | 空引用 / 空标注块 |
| `/indent` `/outdent` | 增加 / 减少缩进 |
| `/file` | 打开插入文件对话框并插入文件卡片 |
| `/video` | 打开插入视频对话框并插入视频块 |
| `/code` `/math` `/mermaid` | 空代码块 / 块级公式 / 空 Mermaid 代码块 |
| `/table` | 2×2 空表格模板 |
| `/toc` `/link` `/wikilink` `/footnote` `/image` `/imageBlock` `/hr` | 目录 / 链接 / 双链 / 脚注 / 图片模板 / 图片插入对话框 / 分隔线 |
| `/bold` `/italic` `/highlightSlash` `/strikeSlash` `/inlineCode` | 空行内格式标记（无预填示例文字） |
| `/ai` | 打开 AI 对话弹窗 |

自定义斜杠命令见 [插件与扩展](/guide/plugins#斜杠命令对象-inkmarkslashcommand)，完整快捷键速查见 [快捷键与斜杠命令](/guide/shortcuts)。

## 只读模式

`readonly: true` 时内置编辑命令会被自动阻止（内置命令已标注 `mutating` 元数据）；插件/自定义命令若未声明 `mutating: false`，默认按「会修改文档」处理并在只读模式下拦截。纯界面或只读操作请显式声明 `mutating: false`，参见 [命令对象](/guide/plugins#命令对象-inkmarkcommand)。
