---
description: 'InkMark 的架构分层、实时预览与块级 Widget 窗口化、大纲虚拟化、阅读模式分块渲染等性能策略与实测数据。'
---

# 性能与架构

InkMark 面向长文档与频繁输入场景设计，下面说明关键性能策略与整体架构。

## 架构分层

```
<ink-mark> (Web Component 外壳)
   │  属性 / 事件 / 命令式 API
   ▼
InkMarkEditor (core/editor.ts 控制器)
   ├── CodeMirror 6 状态与扩展（live/source 模式）
   │     ├── ViewPlugin：行内/行级实时预览装饰（视口范围）
   │     ├── StateField：块级 Widget（表格 / Mermaid / 多行公式 / frontmatter）
   │     ├── 中文排版输入扩展（inputHandler + IME 保护）
   │     ├── 块操作控制器（块手柄图层 / 拖拽 / 框选 / 块菜单）
   │     └── SlashController（斜杠菜单）
   ├── 阅读渲染器（markdown-it + KaTeX + highlight.js + DOMPurify + Mermaid 懒加载）
   ├── AI 客户端（OpenAI 兼容 SSE 流式 fetch）
   ├── 命令注册表 + 插件系统
   └── 子组件（ink-toolbar / ink-outline / ink-outline-rail / ink-search-panel / ink-command-palette / ink-ai-panel / ink-status-bar / ink-slash-menu）
```

## 实时预览性能策略

### 1. 视口级装饰

`ViewPlugin` 只在 `view.visibleRanges` 范围内：
- 遍历 Lezer 语法树（增量解析）；
- 构建行级/行内 Decoration 与 Widget；
- 文档或选区变化时按需重建；IME 组合期间跳过重建。

### 2. 块级 Widget 的窗口化 StateField 实现

CodeMirror 6 规定：**跨行替换 / block 装饰不能由 ViewPlugin 提供**，必须来自 StateField。InkMark 因此为块级结构（表格、代码块、Mermaid、多行公式、frontmatter、TOC）单独实现了 StateField：

- 使用一次线性行扫描识别块结构（同时跳过围栏代码块内部，避免误判）；
- 小文档（< 60,000 字符）：输入时同步重扫并构建全部块 Widget，保证即时一致；
- **大文档（≥ 60,000 字符）启用「窗口化块装饰」**：全文块描述符只保存轻量元数据，**只对视口上下各 1,200 字符窗口内的少量块构建 Widget/Decoration**（屏幕外不创建任何 Widget DOM/高度占位），因此百万字文档即使包含数千个代码块/表格，也只渲染当前视口附近的几个块；
  - 首次加载不在状态创建阶段扫描整篇，由插件在首帧后（`setTimeout 0`）按视口扫描并构建窗口；
  - 输入时只做 `DecorationSet.map(changes)` 位置映射与块描述符位置映射，**停止输入 120ms 后**再按视口窗口重扫；
  - 滚动到窗口之外时（40ms 节流）复用已有块描述符，只重建新视口窗口的少量块；
- `BlockWidgetValue` 同时保存全部块描述符与当前 `visibleBlocks`，并写入按 `EditorState` 索引的 WeakMap 缓存供工具栏上下文使用（O(log n) 二分查找，不再每次光标移动都扫描全文）；
- 光标进入 `cursorSensitive` 块（多行公式、frontmatter）时自动切换为源码显示，离开后恢复 Widget；Mermaid 图表卡默认始终渲染，仅在点击「源码」钉住后展开源码并在下方挂载实时预览卡。

### 3. 海量标题的大纲 / 刻度虚拟化

百万字小说/文档可能出现数千个标题，如果一次性创建全部大纲项与刻度节点，仅一次布局就会阻塞数百毫秒：

- 大纲面板（`ink-outline`）：标题数 > 120 时切换窗口化渲染，只挂载视口附近约 40–60 个条目（上下各 12 行缓冲 + 顶部/底部占位器保持滚动高度）；当前项高亮只切换旧/新两项 class（不再遍历全部 DOM）；视口高度缓存 + `ResizeObserver` 更新，避免首次渲染读取 `clientHeight` 触发整页布局；
- 章节刻度（`ink-outline-rail`）：标题数 > 160 且刻度形态时只挂载视口附近的刻度项；当前刻度用二分查找定位（O(log n)）；事件委托替代逐项绑定 5 个监听器；刻度中心点按固定 10px 行高计算，不再逐项读取 `offsetTop` 触发上万次布局读取；
- 小列表（≤ 阈值）仍保持完整 DOM，交互与外观不变；超出阈值时 `.outline-list.is-virtual .outline-item` 使用固定 29px 行高；大纲/刻度整体使用 `content-visibility: auto` 跳过视口外条目的布局与绘制。

### 4. 阅读模式分块渐进渲染

切换阅读模式时若一次性用 markdown-it + DOMPurify 渲染并插入百万字 HTML（约 5 MB DOM），会造成秒级主线程阻塞。当文档 **> 120,000 字符** 且不含需要跨全文环境的语法（脚注、`[TOC]`）时：

- `utils/markdown-chunks.ts` 的 `splitMarkdownChunks` 在顶层标题前（其次空行/行边界）切分约 14,000 字符一块，跳过 frontmatter、围栏代码块与块级公式，保证不拆散块结构，拼接后与原文完全一致；
- 每块独立调用渲染器渲染并包裹在 `.ink-reading-chunk` 容器中（`content-visibility: auto`，屏幕外分块跳过布局/绘制）；首个分块做一次隔离测量校准高度比例，后续分块按 `estimateMarkdownHeight` 估算设置 `contain-intrinsic-size`，滚动条高度准确且不强制布局；
- 按帧时间片（约 10ms 预算）渲染，超预算时 `requestAnimationFrame` 让出一帧（带定时器兜底），页面持续可响应、可滚动、渐进显示；标题锚点通过共享 `__usedSlugs` 集合保持全局唯一；
- 含脚注 / `[TOC]` 或较小文档仍走整篇同步渲染路径；渲染中切回编辑模式或再次修改内容会自动中止并重渲染。

### 5. 输入路径与文本扫描优化

- 文档变化回调直接使用 `update.state.doc`，避免在更新周期内再次读取/提交引发额外事务；
- 大文档（> 60,000 字符）的 `setValue` / 初始加载：先同步完成 CodeMirror 内容替换与首帧渲染，大纲/字数统计延后到 40ms / 90ms 后刷新，不阻塞加载；
- 输入后的大纲刷新（≥ 260ms）与字数统计（≥ 420ms）对百万字文档使用更长防抖，连续输入期间不触发全文扫描；
- 标题提取直接遍历 CodeMirror `Text`（`extractHeadingsFromDoc`），无需 `doc.toString()` 全文复制与 `split('\n')` 分配；字数统计改为单次线性扫描（无正则大数组分配）；实时预览的 frontmatter 解析只切片文首 32KB；`scanInlineMath` 对不含 `$` / `\(` 的行直接返回；工具栏上下文复用块描述符缓存（大文档无缓存时才使用局部行扫描 + 语法树祖先判断）；
- 打字机模式使用 `requestAnimationFrame` 合并滚动调整；
- 块拖拽、框选等指针交互使用原生事件 + 单次事务提交。

### 6. 资源按需加载

| 资源 | 加载策略 |
|---|---|
| `mermaid` | 动态 `import('mermaid')`，仅当渲染 mermaid 图表时加载；SVG 结果带 LRU 缓存（上限 120 条） |
| CodeMirror 语言包 | `@codemirror/language-data` 按代码块语言动态加载 |
| KaTeX | 同步渲染但带 300 条 LRU 缓存；MathML 输出无需字体文件 |
| highlight.js | 仅阅读模式代码块使用常用语言集 |
| AI 请求 | 仅用户点击发送时请求 |

### 7. 构建体积

- 库产物 `dist/ink-mark.js` 约 **424 KB**（minified），gzip 约 **118 KB**（不含外部依赖，依赖由消费方打包器处理）；
- 所有 Shadow DOM 样式通过 `?inline` 内联，无额外 CSS 请求；
- 依赖外部化让消费方使用自己的 CodeMirror / Mermaid / KaTeX 版本并享受 tree-shaking 与按需分包。

### 8. 实测参考

在 Apple Silicon + Chrome 环境下对 Playground 在线体验页的实测（约 **105 万字符**、59,000+ 行、3,285 个标题与数千个表格/代码块的文档）：

| 操作 | 耗时 |
|---|---|
| `editor.setValue(longDocument)`（约 105 万字符） | ≈ 38–40 ms |
| 加载后首帧 | ≈ 4–40 ms，无 > 100 ms 长任务 |
| 文档中部连续输入 | ≈ 8–15 ms / 次（首次约 15–25 ms） |
| 大纲刷新（含 3,285 个标题；虚拟化后） | ≈ 18–40 ms（大文档输入后防抖 ≥ 260 ms 执行） |
| 字数统计更新 | ≈ 7–10 ms（大文档输入后防抖 ≥ 420 ms 执行） |
| 大纲 / 刻度实际挂载 DOM 节点 | ≈ 40–60 / 10–120 个（而非 3,285 个） |
| 切换阅读模式（同步返回） | < 100 ms；约 75 个分块在 ~0.9–1.5 s 内渐进渲染完成，无 > 100 ms 长任务 |

约 50 万字符文档（Playground「长文档性能（约 50 万字符）」按钮）同样受益：`setValue` 约 40 ms 量级，单次输入约 5–10 ms。

> 性能数据受设备、浏览器版本、文档中块结构密度影响，仅作量级参考；`tests/walk-large-doc.mjs` 在 CI 中对 100 万+ 字符文档的加载速度、长任务、输入延迟、窗口化 DOM 规模与阅读模式渐进渲染做回归断言。

## 如何保持高性能

1. **避免频繁调用 `getValue()`**：在输入回调里使用事件提供的 `value` 或 `cmView.state.doc`；
2. **长文档场景使用 `configure({ debounce: 150 })`** 适当增大辅助刷新防抖；
3. **不需要实时预览时**：`configure({ livePreview: false })` 或直接使用 `source` 模式，可减少装饰计算；
4. **只读展示场景**：使用 `mode: 'reading'` + `readonly: true`；
5. **自定义插件** 不要在 `change` 事件里做重同步全量 DOM 操作；使用防抖；
6. **主题切换** 优先使用 CSS 变量 class 切换，而不是注入大量自定义 CSS 反复重建。
7. **大文档的 `change` 回调**：`ink:change` / `onChange` 每次都会携带当前完整文本，百万字文档中避免在回调里做同步全文扫描或频繁拆分；必要时自行防抖，或直接读取 `editor.getView().state.doc` 做增量处理。
