---
title: InkMark Playground · 全功能演示
author: ztyangt
tags: [markdown, editor, web-components, playground]
version: 0.1.0
---

# 欢迎来到 InkMark Playground 👋

> [!TIP] 这是一份全功能演示文档
> 在右侧「设置」面板切换主题、模式（实时预览 / 源码 / 阅读）、专注、打字机、大纲、AI、中文排版、行号；注入自定义 CSS；注册示例插件。直接点击任意位置即可编辑，光标进入语法范围时会自动还原 Markdown 源码。

**怎么体验全部功能**：悬停任意块（或左侧留白）会出现六点手柄——按住拖动移动整块，单击打开块菜单；在编辑区右键打开默认的右键菜单；行首输入 `/` 唤起斜杠命令；`Ctrl/⌘ + P` 打开命令面板、`Ctrl/⌘ + F` 查找替换、`Ctrl/⌘ + E` 切换阅读模式、`Ctrl/⌘ + /` 切换源码模式。

## 目录

[TOC]

> 实时预览中 `[TOC]` 保持占位文本，切换到「阅读」模式会自动根据下方所有标题生成目录。

## 标题层级与章节折叠

### 三级标题 · H3

#### 四级标题 · H4

##### 五级标题 · H5

###### 六级标题 · H6

标题支持 `#` ~ `######` 六个层级：光标进入标题行时才显示行首 `#`，左侧折叠按钮可折叠 / 展开整节内容；工具栏与右键菜单会随光标所在标题层级实时联动，支持 `Ctrl/⌘ + 1~6` 设置标题、`Ctrl/⌘ + = / -` 提升 / 降低级别。

## 行内格式

这一段支持 **加粗**、*斜体*、***粗斜体***、~~删除线~~、`行内代码`、==默认高亮==，以及 [外部链接](https://github.com/ztyangt/inkmark)、自动链接 https://github.com/ztyangt/inkmark 与 <u>下划线</u>。

彩色高亮共 9 种：==🔴红色==、==🟠橙色==、==🟡黄色==、==🟢绿色==、==🔵蓝色==、==🟣紫色==、==🟤棕色==、==⚫黑色==、==⚪白色==。

上下标与公式：勾股定理 a^2^ + b^2^ = c^2^，水分子 H~2~O，行内公式 $E = mc^2$。

表情指令：@emoji[smile] @emoji[rocket] @emoji[sparkles] @emoji[fire] @emoji[bulb] @emoji[tada] @emoji[heart]，图片表情示例：@emoji[微笑](/emoji/douyin/weixiao.webp)、@emoji[摇骰子](/emoji/douyin-large/yaoshaizi.webp)、@emoji[白眼](/emoji/bilibili-tv/baiyan.webp)（工具栏「插入表情」提供 254 项内置表情与 Playground 注入的「抖音表情」「抖音大表情」「B站小电视」图片分组；光标进入时显示 `@emoji[...]` 源码，旧 `:shortcode:` 不再解析）。

> 所有行内格式都支持工具栏、右键菜单与快捷键（`Ctrl/⌘ + B / I / U / K` 等）设置，再次点击已激活的按钮或菜单项即可取消。

## 中文排版与智能输入

输入英文双引号会自动变成弯引号“像这样”，输入 `--` 变成破折号——就像这样；输入 `...` 变成省略号……。中文括号自动配对（输入左括号（即可看到右括号），英文括号 ()、方括号 []、花括号 {} 与反引号同样自动补全；选中文本后输入左括号可包裹选区；输入法组合期间不会被打断。可在右侧面板关闭「中文排版」。

## 列表与任务

- 无序列表项
  - 嵌套列表项
    - 三级嵌套列表项
- 另一项支持 **加粗** 与 `行内代码`

1. 有序列表第一步
2. 有序列表第二步
   1. 嵌套有序项
3. 有序列表第三步

- [ ] 待办任务：点击复选框即可完成
- [x] 已完成任务：点击左侧块手柄可以拖动整块
- [ ] 支持 `Tab` 缩进、`Shift+Tab` 反缩进（右键菜单「列表缩进」）

## 引用与标注

> 这是一段普通引用块，支持多行内容。
> 好的工具应该隐入写作本身，让作者专注于表达。

标注共 15 种类型：首行写 `[!TYPE] 标题`，光标进入头部可编辑源码，点击图标可更换类型，悬停头部右侧可展开源码 / 折叠正文。下面逐一展示：

> [!note] 笔记 Note
> 记录一条普通笔记。

> [!abstract] 摘要 Abstract
> 折叠的概要信息。

> [!info] 信息 Info
> 补充说明与背景信息。

> [!todo] 待办 Todo
> 尚未完成的待办事项。

> [!tip] 提示 Tip
> 一条实用的写作技巧。

> [!success] 成功 Success
> 操作已成功完成。

> [!question] 问题 Question
> 一个需要回答的问题。

> [!warning] 警告 Warning
> 需要留意的风险。

> [!failure] 失败 Failure
> 操作失败时的说明。

> [!danger] 危险 Danger
> 高风险操作，请谨慎。

> [!bug] Bug
> 已知问题与缺陷记录。

> [!example] 示例 Example
> 可直接参考的使用示例。

> [!quote] 引用 Quote
> 引用一段他人的话。

> [!important] 重要 Important
> 必须重点关注的内容。

> [!caution] 谨慎 Caution
> 请仔细确认后再继续。

折叠示例（`[!tip]-` 初始折叠，点击头部左侧箭头可展开 / 折叠）：

> [!tip]- 点击箭头展开
> 这段正文初始处于折叠状态。

## 文件块（文件卡片）

文件块沿用引用块语法：`> [!FILE] [文件名](下载地址)`，也支持 `> [!FILE] 文件名 | 下载地址` 与纯文件名（由 `resolveFile` 回调解析）。光标进入行内时显示源码，移出后渲染为文件卡片；卡片按扩展名显示专属 SVG 图标，点击卡片或下载按钮即可分享下载，并触发 `file-click` / `file-download` 事件。

> [!FILE] [InkMark 产品白皮书.pdf](https://example.com/files/ink-mark-whitepaper.pdf)

> [!FILE] [季度销售报表.xlsx](https://example.com/files/quarterly-report.xlsx)

> [!FILE] [产品需求文档.docx](https://example.com/files/product-requirements.docx)

> [!FILE] [项目汇报演示.pptx](https://example.com/files/project-review.pptx)

> [!FILE] [设计资源打包.zip](https://example.com/files/design-assets.zip)

> [!FILE] [品牌主题曲.mp3](https://example.com/files/brand-theme.mp3)

> [!FILE] [产品演示视频.mp4](https://example.com/files/product-demo.mp4)

> [!FILE] [界面预览图.png](https://example.com/files/ui-preview.png)

> [!FILE] [使用说明.md](https://example.com/files/guide.md)

> [!FILE] [更新日志.txt](https://example.com/files/changelog.txt)

> [!FILE] [演示页面.html](https://example.com/files/demo.html)

> [!FILE] [示例脚本.js](https://example.com/files/example.js)

> [!FILE] 设计规范.pdf

- 最后一张卡片没有直接写地址，由右侧 Playground 配置的 `resolveFile` 回调解析为可下载文件（含大小信息）
- 工具栏 / 斜杠命令 `/file` / 右键「插入 › 插入文件…」打开插入文件对话框（文件名 + 文件链接，配置 `uploadFile` 时可从本地上传）并生成文件块

## 视频块

视频块使用唯一的单行指令 `@video[标题](视频地址)`（不支持 `> [!VIDEO]` 引用块写法），由内置轻量主题播放器 `<ink-video-player>` 渲染，点击播放即可观看真实公网视频（公开 CDN 360p 演示视频）：

@video[示例视频 · 在线播放演示](https://sf1-cdn-tos.huoshanstatic.com/obj/media-fe/xgplayer_doc_video/mp4/xgplayer-demo-360p.mp4)

- 视频块固定为 16:9 画幅；点击播放 / 暂停、拖拽进度条、调节音量、切换倍速（打开倍速选择列表）、画中画与全屏均由统一主题播放器提供
- 右上角与公式块完全一致：「编辑」「源码」两个小按钮默认隐藏，鼠标悬浮视频块时才显示；编辑打开弹窗修改标题与视频地址，源码直接进入 `@video[...](...)` 行内源码

## 双链、嵌入与图片

双链胶囊：[[知识管理]]、[[项目计划|项目计划书]]。

嵌入图片卡片：![[设计稿.png]]

嵌入笔记卡片：![[另一篇笔记]]

Markdown 图片（由 `resolveLink` 解析为内置预览图）：

![InkMark 预览图](ink-mark-preview.svg)

- 点击双链或嵌入会触发 `link-click` 事件（右侧「实时事件」面板可见）
- 阅读模式下双链渲染为可点击链接，嵌入按 `resolveEmbed` 渲染为图片或卡片
- 图片与嵌入在光标离开后渲染，光标进入范围时还原为 Markdown 源码

## 数学公式

行内公式：$E = mc^2$、欧拉恒等式 $e^{i\pi} + 1 = 0$、二次求根公式 $x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$。

块级公式（积分）：

$$
\int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}
$$

块级公式（矩阵与求和）：

$$
A = \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}, \quad \sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$

`\(...\)` 行内语法：\(\alpha + \beta = \gamma\)；同行双美元行内公式：$$a+b=c$$。

`\[ ... \]` 块级语法（开闭定界符独占一行）：

\[
\lim_{n \to \infty} \left(1 + \frac{1}{n}\right)^n = e
\]

math 代码围栏公式：

```math
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
```

> 公式交互：点击公式卡选中整块（可按 Delete 删除 / ⌘C 复制），点右上角铅笔在公式块正下方打开富编辑弹窗（分类符号/模板面板、多占位符 Tab 切换、选中包裹、\命令 后按空格展开、实时预览与语法错误提示、复制/重置/在文中编辑、Enter 换行、Ctrl/⌘+Enter 应用、Esc 取消），点「源码」钉住展开源码与下方实时预览卡（光标移出自动收起）；光标移入行内或块公式内部会直接展开源码边改边看。快捷键 `Ctrl/⌘ + Alt + M` 或斜杠 `/math` 插入块公式。

## Mermaid 图表

```mermaid
graph TD
  A[开始写作] --> B{选择模式}
  B -->|实时预览| C[所见即所得]
  B -->|源码模式| D[精确控制 Markdown]
  B -->|阅读模式| E[沉浸阅读]
  C --> F[导出 / 分享]
  D --> F
  E --> F
```

> 图表交互：点击卡片选中整块（可按 Delete 删除 / ⌘C 复制），点右上角「源码」展开实时预览编辑；支持 Ctrl/⌘+滚轮与双击缩放、拖拽平移、下载 SVG、全屏查看器，以及右键复制图片 / 下载 SVG / 下载 PNG。也可使用 `/mermaid` 按标题大纲插入图表。

## 代码块与语法高亮

```typescript
interface InkMarkOptions {
  theme: string;
  mode: 'live' | 'source' | 'reading';
  aiConfig: { baseURL: string; apiKey: string; model: string };
}

export function createEditor(options: Partial<InkMarkOptions>) {
  return `Hello, ${options.theme ?? 'ink-theme-default'}!`;
}
```

```bash
# 安装并启动文档站
npm install inkmark-editor
npm run docs:dev
```

```python
def fibonacci(n: int) -> list[int]:
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]
```

```json
{
  "mode": "live",
  "outline": true,
  "lineNumbers": false
}
```

## 所见即所得表格

点击单元格直接编辑：`Tab` 切换单元格、悬停末行末列出现圆形 `+` 插入行列、右键单元格打开表格菜单、列顶 / 行左手柄拖动重排行列，离开表格后自动写回 Markdown。

| 功能 | 状态 | 说明 |
| --- | :---: | --- |
| 实时预览 | ✅ | Decoration + Widget |
| 数学公式 | ✅ | KaTeX MathML |
| Mermaid | ✅ | 动态懒加载渲染 |
| 表格编辑 | ✅ | contenteditable 网格 |
| 块拖拽 | ✅ | 左侧块手柄拖动 |
| 右键菜单 | ✅ | 逐项对齐 |
| 斜杠命令 | ✅ | 输入 / 触发 |
| 查找替换 | ✅ | 支持正则与全词 |

## 链接引用与脚注

链接引用：见 [InkMark 文档站][docs] 与 [项目仓库][repo]（实时预览保留源码，阅读模式渲染为链接）。

InkMark 的架构参考了现代编辑器的最佳实践[^1]，并遵循现代 Web 标准[^2]。

[^1]: 基于 CodeMirror 6、Lezer 增量语法树与 Web Components。
[^2]: 数学公式使用 KaTeX MathML，图表使用 Mermaid，渲染使用 markdown-it + DOMPurify。

[docs]: https://github.com/ztyangt/inkmark
[repo]: https://github.com/ztyangt/inkmark

## 编辑器交互与快捷键

- **块手柄**：悬停任意块（或左侧留白）显示六点手柄，点击打开块菜单（上移 / 下移 / 复制 / 选中 / 删除），按住拖动可移动整块
- **右键菜单**：编辑区右键打开单行快捷图标（剪切 / 复制 / 粘贴 / 清除格式 / 加粗 / 斜体 / 高亮）与格式 / 标题 / 段落 / 插入 / 图片 / 整理 / 行宽多级子菜单；配置 AI 后首项额外显示 AI 助手 ›
- **斜杠命令**：行首或空白后输入 `/`，如 `/h2`、`/table`、`/mermaid`、`/callout`、`/math`、`/toc`、`/ai`
- **命令面板**：`Ctrl/⌘ + P` 模糊搜索全部命令
- **查找与替换**：`Ctrl/⌘ + F` 查找，`Ctrl/⌘ + Alt + F` 展开替换，支持 Aa / 全词 / 正则
- **多光标与框选**：`Alt/Option + 点击` 添加光标，`Ctrl/⌘ + Alt + ↑/↓` 上下添加光标，`Ctrl/⌘ + D` 选中下一个相同文本，`Alt/Option + Shift + 拖拽` 框选整行
- **块级快捷键**：`Alt + Shift + ↑/↓` 上移 / 下移当前块
- **视图切换**：`Ctrl/⌘ + /` 实时预览 ↔ 源码，`Ctrl/⌘ + E` 实时预览 ↔ 阅读，`F8` 专注模式（只亮当前块，其余淡化），`F9` 打字机模式，`F10` 高亮当前行，`F11` 全屏，`Ctrl/⌘ + Shift + O` 大纲，`Ctrl/⌘ + Shift + A` AI 助手
- **AI 助手**（右键菜单 › AI 助手，需先配置 AI 才显示）：润色、翻译、问 AI（无选区禁用）、续写、总结、生成标题、总结摘要；在右下角「设置」中配置 `baseURL / apiKey / model / temperature`（兼容 OpenAI 与本地 Ollama），点击工具栏 AI 按钮（`view.ai`）唤醒对话弹窗，支持续写、润色、总结、翻译与自动附带选区上下文

## 整理、行宽与保存

- **整理**（右键菜单 › 整理）：整理中文排版、删除行尾空白、压缩连续空行、去除空行、表格前后补空行，均为单事务可撤销
- **行宽**（右键菜单 › 行宽）：窄 / 标准 / 宽 / 满宽，对应 `lineWidth` 配置项
- **保存**：`Ctrl/⌘ + S` 触发 `save` 事件与 `onSave` 回调
- **复制为 Markdown**：`Ctrl/⌘ + Shift + C` 或命令面板（复制块链接可用命令面板 `block.copyLink`）

## 目录、大纲与章节刻度

- 左侧大纲实时提取所有标题，随光标高亮当前章节，点击标题即可跳转
- 编辑区章节刻度条随滚动高亮当前章节，悬停显示标题，右键可切换刻度 / 图标 / 面板形态与左右位置
- 阅读模式顶部渲染可折叠属性面板，`[TOC]` 自动生成完整目录

## 主题与自定义 CSS

- 默认主题 `ink-theme-default`，其余主题由用户自定义：在右侧设置 › 主题与语言中切换「极光」「樱粉」「森绿」「暖阳」「紫夜」示例主题，即可看到 `--ink-*` 变量独立生效
- 右侧「自定义 CSS」通过 `customCss` 注入 Shadow DOM，例如调整 `--ink-content-width`
- 暴露 `::part()` 与大量 `--ink-*` 变量，覆盖颜色、字体、字号、行高、内容宽度、圆角、阴影、代码配色、标注色与语法高亮色

## 插件扩展

点击右侧「注册示例插件」后，命令面板会新增「插入署名（示例插件）」，斜杠命令新增 `/signature`，并通过 `ctx.addStyle()` 注入自定义样式。

---

*现在试着切换到「源码」「阅读」模式，或在右下角设置里配置 AI 接口后点击工具栏 AI 按钮开始对话；也可以点击「复制 Markdown」把这份全功能演示文档带走。*
