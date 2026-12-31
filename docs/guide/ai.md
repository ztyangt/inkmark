---
description: '配置与使用 InkMark 内置 AI 写作助手：OpenAI 兼容接口、流式输出、快捷指令、上下文与编程式调用。'
---

# AI 助手

InkMark 内置一个简洁、无额外依赖的 AI 写作助手，面向「写作/编辑」场景，兼容任何符合 OpenAI `/v1/chat/completions` 协议的服务。

AI 助手作为**工具栏工具按钮**（命令 `view.ai`，默认加入 `DEFAULT_TOOLBAR` 右侧视图组）工作，不再使用悬浮球：点击工具栏 AI 按钮、命令面板、快捷键 `Ctrl/⌘+Shift+A` 或调用 `editor.toggleAi(true)` 打开对话弹窗；按钮激活态随 `aiOpen` 同步。工具栏按钮遵循与其他工具一致的 `toolbar` 配置加载模式（`configure({ toolbar: [...] })` 包含/排除 `view.ai`，`toolbar: false` 隐藏整个工具栏）。弹窗默认显示在编辑器右下角，可按住顶部标题栏自由拖拽位置，始终限制在编辑器可视区域内；也可停靠到左侧或右侧真实占用编辑区布局空间。

## 配置

### JS 配置

```js
const editor = document.querySelector('#editor');

editor.configure({
  aiConfig: {
    baseURL: 'https://api.openai.com/v1',
    apiKey: 'sk-...',
    model: 'gpt-4o-mini',
    temperature: 0.7,
    systemPrompt: '你是 InkMark 的写作助手，请使用 Markdown 回答。', // 可自定义；留空回退内置 DEFAULT_AI_SYSTEM_PROMPT
    provider: 'openai', // 默认 OpenAI 兼容协议；自定义协议见下文 Provider 扩展
    timeoutMs: 60000,   // 单次请求超时（ms）
    maxRetries: 1,      // 未输出内容前的可重试失败次数
  },
});
```

也可以增量设置：

```js
editor.setAiConfig({ model: 'gpt-4o', temperature: 0.3 });
```

## 系统提示词（可自定义）

- `aiConfig.systemPrompt` 支持用户自定义（也可用 HTML 属性 `ai-system-prompt` 或 `editor.setAiConfig({ systemPrompt: '...' })` 更新）。
- **未设置、空字符串或纯空白时自动回退内置默认提示词** `DEFAULT_AI_SYSTEM_PROMPT`；清空自定义可调用 `editor.setAiConfig({ systemPrompt: '' })`。
- 导出常量与解析函数：`DEFAULT_AI_SYSTEM_PROMPT`、`resolveAiSystemPrompt(config)`（返回实际生效的提示词）。内置默认提示词已包含 InkMark 全部扩展语法说明（高亮与彩色高亮、下划线/上下标、标注 Callout、文件块、视频块、`@emoji` 表情、双链/嵌入、KaTeX 公式、Mermaid 图表、脚注、`[TOC]`、YAML frontmatter、图片块等）以及工具使用与修改保留规则。
- 仅当 `aiConfig.baseURL` 非空且提供 `apiKey`（或为 `localhost` / `127.0.0.1` 本地地址）时视为已配置 AI，右键菜单会展示「AI 助手」子菜单（位于顶部快捷栏下方的子菜单首项）；未配置时该子菜单隐藏。
- Playground 设置面板的「系统提示词」文本框留空即使用内置默认，填写后会完全覆盖内置提示词。
- 消息组装顺序：系统提示词（生效后）→ 最近 12 条对话历史 → 当前用户消息（含可选 `<document>` / `<selection>` 上下文）。

### HTML 属性

```html
<ink-mark
  ai-base-url="https://api.openai.com/v1"
  ai-api-key="sk-..."
  ai-model="gpt-4o-mini"
  ai-temperature="0.7"
  ai-tools="true"
  ai-timeout="60000"
  ai-retries="1"
  ai-open
></ink-mark>
```

### 使用本地 Ollama

```js
editor.configure({
  aiConfig: {
    baseURL: 'http://127.0.0.1:11434/v1',
    apiKey: '',          // 本地无需 Key
    model: 'qwen2.5:7b',
  },
});
editor.toggleAi(true);
```

> 浏览器直连本地 Ollama 需要在 Ollama 中允许跨域（设置环境变量 `OLLAMA_ORIGINS=*` 后重启），或通过同源代理转发。

### 自定义兼容网关 / 代理

- `baseURL` 可以是 `https://your-gateway.com/v1`，库会自动拼接 `/chat/completions`；
- 如果 `baseURL` 已经以 `/chat/completions` 结尾，则原样使用；
- 需要额外请求头（如租户标识、代理鉴权）可通过 `aiConfig.headers` 传入：

```js
editor.setAiConfig({
  baseURL: 'https://gateway.example.com/v1',
  headers: { 'X-Tenant': 'my-team' },
});
```

## 工具栏按钮与对话弹窗

1. 点击工具栏中的 AI 按钮（`data-command="view.ai"`，默认位于右侧视图组），或执行命令面板里的「打开 AI 助手」，或调用 `editor.toggleAi(true)`，或按 `Ctrl/⌘ + Shift + A` 唤醒对话弹窗；工具栏 AI 按钮随 `aiOpen` 显示激活态；
2. 按住弹窗顶部标题栏可自由拖动弹窗位置（自动限制在编辑器边界内）；标题栏停靠按钮可切换左侧/右侧停靠（真实占用布局列挤压编辑区），布局状态持久化；
3. 在弹窗中输入需求；发送时若编辑器存在选区会自动附带 `<selection>` 上下文，无选区则不附带；完整文档由模型通过 `read_document` 工具按需读取（未开启 `aiTools` 时可用编程式 `aiChat({ includeDocument: true })`）；
4. `Enter` 发送，`Shift + Enter` 换行（同时兼容 `Ctrl/⌘ + Enter`）；生成过程中发送按钮变为「停止」；
5. 回答完成后可点击：
   - **复制**：复制回答文本；
   - **替换选区**：用回答替换当前选区（无选区时禁用），替换完成后自动重新选中新的替换文本块；
   - **插入光标**：在光标处插入；
   - **追加文末**：追加到文档末尾（自动补空行）；
6. 点击弹窗右上角关闭按钮、按 `Esc`、执行 `view.ai` 或调用 `editor.toggleAi(false)` 可收起弹窗并把焦点归还编辑器，同时取消工具栏 AI 按钮激活态；`aiOpen` 配置项控制对话弹窗是否默认展开。
7. 弹窗右上角提供「新建会话」按钮：点击后中止当前生成、清空当前会话消息、上下文历史与本地存储记录，开启全新会话。

对话弹窗采用扁平无边框、小圆角设计（对话弹窗 6px 圆角、控件 4px 圆角；头部仅保留标题、模型切换/Token 标签、新建会话/左右停靠/关闭图标按钮）；外观可通过 `--ink-ai-dialog-*` 等 CSS 变量（见 [主题系统](/guide/themes#ai-助手对话弹窗)）或 `::part(ai / ai-panel / ai-dialog / ...)` 定制。

快捷指令（默认含续写/润色/总结/翻译）位于输入区上方并保持单行不换行；内容超出时与表情分组一致，显示左右滚动箭头并支持平滑横向滚动/滚轮横向滚动，点击后直接发送执行（不填充输入框、不覆盖已输入草稿；忙碌时禁用，依赖选区的指令无选区时禁用），可自定义：
- 支持模板变量：`{{selection}}`（当前选区）、`{{document}}`（当前文档全文）、`{{title}}`（文章标题）、`{{abstract}}`（文章摘要）；包含 `{{input}}` 时点击后先弹出输入框收集参数再发送。
- 快捷指令在**代码配置层**管理（不占用对话界面）：通过 `configure({ aiPrompts })` 或编辑器 API 设置，支持 `label`、`prompt`、`apply`、`hidden` 字段：
  - `editor.getAiPrompts()`：读取当前快捷指令副本
  - `editor.setAiPrompts(prompts)`：覆盖设置（自动过滤非法项与重复项）
  - `editor.addAiPrompt(prompt, index?)` / `editor.updateAiPrompt(index, patch)` / `editor.removeAiPrompt(index)` / `editor.moveAiPrompt(index, delta)` / `editor.resetAiPrompts()`
  - `<ink-mark>` 元素上同样提供上述方法；Playground 演示页的「设置 → AI 助手配置」提供可视化的快捷指令管理（新增/编辑/显示隐藏/排序/删除/恢复默认），点击「应用配置」生效。
- 支持 `/ai <指令>` 斜杠命令：在编辑区输入 `/ai 润色`、`/ai 翻译`、`/ai 续写`、`/ai 总结`、`/ai 解释`、`/ai 标题` 或匹配自定义快捷指令名称，按 Enter 直接向 AI 面板发送对应提示词（自动附带选区）。

```js
editor.configure({
  aiPrompts: [
    { label: '扩写', prompt: '请把以下内容扩写得更充实，保持原有风格。' },
    { label: '改成正式语气', prompt: '请把以下内容改写为正式、专业的书面语。' },
    { label: '列大纲', prompt: '请为以下主题列出一份结构化大纲。' },
  ],
});
```

## 编程式调用

不打开面板也可以直接请求模型：

```js
const answer = await editor.aiChat('总结一下这篇文章', {
  includeDocument: true,   // 附带当前文档全文
  includeSelection: false, // 附带当前选区
});

console.log(answer);
editor.appendText('\n\n' + answer);
```

支持取消：

```js
const controller = new AbortController();
const p = editor.aiChat('继续写', { includeDocument: true, signal: controller.signal });
controller.abort(); // 抛出 AbortError
```

> `aiChat()` 会自动把本轮问答写入内部对话历史，后续弹窗对话/调用会带上最近 12 条历史消息作为上下文。

## 编辑器工具调用（`aiTools`）

默认启用内置编辑器工具（`aiTools: true`），模型可以通过 OpenAI 风格的 `tool_calls` 自主读取文档/选区并修改内容；只读模式（`readonly: true`）下仅开放读取类工具。可在配置或 HTML 属性中关闭：

```js
editor.configure({ aiTools: false });
// 或 <ink-mark ai-tools="false"></ink-mark>
```

| 工具名 | 权限 | 说明 |
|---|---|---|
| `read_document` | 读取 | 读取当前文档 Markdown 内容（超过 60000 字符时截断并返回 `truncated: true`） |
| `read_selection` | 读取 | 读取当前选区文本（无选区时返回空文本） |
| `read_document_title` | 读取 | 读取独立文章标题块内容（纯文本，不包含在正文 Markdown 中；返回 `title` / `length` / `truncated`） |
| `read_document_abstract` | 读取 | 读取独立文章摘要区内容（纯文本、可多行，不包含在正文 Markdown 中；返回 `abstract` / `length` / `truncated`） |
| `search_document` | 读取 | 按普通文本或正则搜索全文，支持大小写与 `limit`（默认 50、最大 200），返回 1 起始行列号、绝对偏移 `from/to` 与行预览 |
| `check_document` | 读取 | 检查文档结构：标题层级跳跃/重复/空标题、空链接与图片、未闭合代码围栏、连续空行，返回 `issues` 与分类计数 |
| `list_document_blocks` | 读取 | 列出顶层内容块（标题/段落/列表/引用/标注/文件卡片/代码/表格/公式/图片/视频）的索引、类型、行号范围与预览（最多返回 200 块） |
| `read_block` | 读取 | 按 `index`（块索引）或 `heading`（标题文字，返回整个章节范围）读取完整 Markdown |
| `list_emojis` | 读取 | 查询当前可用的表情包列表与表情条目：内置字形表情（`pack: "builtin"`，`@emoji[shortcode]`）与 `emojiGroups` 注入的图片表情包（`@emoji[名称](图片地址)`）；支持 `pack` / `query` 过滤与 `offset` / `limit` 分页（默认 80、最大 200 条），每条返回可直接写入文档的 `markdown` 字段 |
| `replace_selection` | 写入 | 用给定 Markdown 文本替换当前选区（无选区时返回错误提示） |
| `insert_at_cursor` | 写入 | 在光标处插入文本 |
| `append_to_document` | 写入 | 追加到文档末尾 |
| `replace_document` | 写入 | 整篇替换正文（`content` 为空字符串时清空全文）；无需让用户手动全选 |
| `replace_block` | 写入 | 按 `index` 或 `heading`（整个章节）替换指定内容块（`content` 为空字符串时删除） |
| `replace_in_document` | 写入 | 全文查找替换（普通文本或正则、`caseSensitive`、`all`；正则支持 `$1` 捕获组；高风险需确认） |
| `tidy_document` | 写入 | 整理全文：中英文排版空格、删除行尾空白、压缩连续空行、表格前后补空行，跳过 frontmatter/代码/公式块（高风险需确认） |
| `set_document_title` | 写入 | 写入独立文章标题块（`title`，自动清理 Markdown 标题符号/引号/换行） |
| `set_document_abstract` | 写入 | 写入独立文章摘要区（`abstract`，支持多行纯文本） |

- 工具结果以 JSON 回填给模型后继续生成最终回答；单次对话最多自动执行 4 轮工具调用，之后会再发起一次不带工具定义的最终请求。
- 只读模式会过滤写入工具（仅开放 9 个读取工具：`read_document` / `read_selection` / `read_document_title` / `read_document_abstract` / `search_document` / `check_document` / `list_document_blocks` / `read_block` / `list_emojis`）；阅读模式下写入工具会先切回 `live` 模式。整篇重写/清空用 `replace_document`，批量查找替换用 `search_document` → `replace_in_document`，文档结构与错漏检查用 `check_document`，全文格式整理用 `tidy_document`；按块或按章节修改/删除用 `list_document_blocks` → `read_block` / `replace_block`；需要插入表情时先调用 `list_emojis` 查询当前表情包（内置与 `emojiGroups` 外部表情包），直接使用返回的 `markdown`。右键菜单的「润色 / 翻译 / 解释 / 问 AI / 续写 / 总结」快捷动作不会自动调用写入工具，结果仍由用户点击应用；其中「润色 / 翻译 / 解释 / 问 AI」无选区时禁用；「生成标题 / 总结摘要」会直接写入独立标题块/摘要区。
- **高风险操作确认**：`replace_document`（重写/清空全文）、`replace_in_document`（批量替换）、`tidy_document`（整理全文）、`replace_block`（删除块或替换整个章节）在执行前会在对话弹窗内弹出确认框，显示操作摘要；取消后以错误 JSON 回填给模型，不改动文档。每次工具调用会在助手消息内生成可展开的「工具调用轨迹」（工具名、状态、参数 JSON 与格式化结果 JSON），随本地会话持久化。
- **生成标题 / 总结摘要**：AI 对话弹窗输入卡片上方（卡片外）提供快捷指令（续写 / 润色 / 总结 / 翻译，可自定义）与「生成标题」「总结摘要」快捷按钮；无选区时润色 / 总结 / 翻译自动禁用，续写、生成标题、总结摘要保持可用，点击后会读取当前完整文档并关闭工具调用直接生成结果，自动清理 Markdown 标题符号、引号或「摘要：」前缀后分别写入独立文章标题块（`titleBlock`）与摘要区（`abstractBlock`）；未加载独立标题块（`titleBlock: false`）时不展示「生成标题」快捷按钮（右键菜单「AI 助手」与命令面板中也隐藏对应项）；未加载摘要区（`abstractBlock: false`）时不展示「总结摘要」快捷按钮并同样隐藏对应菜单/命令项，AI 空状态提示文案也会随可用能力同步调整；开启对应区块时按钮、菜单与命令即恢复显示。也可以直接对话让模型调用 `set_document_title` / `set_document_abstract` 工具（查看当前标题/摘要用 `read_document_title` / `read_document_abstract`），或使用右键菜单「AI 助手 › 生成标题 / 总结摘要」。
- `editor.aiChat()` 编程式调用不触发编辑器工具；需要工具能力请使用对话弹窗或自定义 Provider。
- 可通过事件观察工具调用过程：

```js
editor.on('ai-tool-call', ({ id, name, arguments }) => console.log('调用工具：', name, arguments));
editor.on('ai-tool-result', ({ id, name, result, error }) => console.log('工具结果：', name, result, error));
```

> 需要模型支持工具调用（OpenAI `gpt-4o-mini`、DeepSeek、Qwen 等兼容接口；部分本地 Ollama 模型需选择支持 tools 的模型）。如网关不支持 `tools` 字段，请设置 `aiTools: false`。

## 外接 HTTP MCP 服务中的工具

可通过 `aiConfig.mcpServers` 接入外部 **HTTP MCP 服务**（Streamable HTTP / JSON-RPC 2.0），自动握手 `initialize` → `notifications/initialized` → `tools/list`，发现的工具会合并进内置工具循环（同样需要 `aiTools` 开启）：

```js
editor.configure({
  aiConfig: {
    baseURL: 'https://api.deepseek.com',
    apiKey: 'sk-...',
    model: 'deepseek-flash',
    mcpServers: [
      {
        name: 'docs', // 用于工具命名空间 mcp__docs__<tool>
        url: 'https://mcp.example.com/mcp',
        headers: { Authorization: 'Bearer ...' }, // 可选：附加请求头
        timeoutMs: 15000, // 可选：单次 MCP 请求超时（默认 15000ms）
      },
    ],
  },
});
```

- 工具名会自动命名空间化为 `mcp__<server>__<tool>`（清洗非法字符并保证唯一），模型通过 `tools/call` 调用时由库转发到对应 MCP 服务并回填结果。
- 服务响应兼容普通 `application/json` 与 `text/event-stream`（SSE）；支持 `tools/list` 的 `nextCursor` 分页与 `mcp-session-id` 会话复用（会话失效自动重新握手一次）。
- 单个 MCP 服务不可用时会跳过该服务并继续对话（内置工具不受影响），同时触发 `ai-mcp-error` 事件 `{ server, message }`；工具调用失败会以错误 JSON 回填给模型，由模型决定后续回答。
- MCP 服务需允许浏览器跨域访问（CORS）；生产环境建议通过后端代理转发 MCP 与模型请求。每次对话发送前会并行发现工具，工具结果包含文本内容（图片/音频以 `[image mime]` 占位）。

## Provider 扩展（自定义协议适配器）

默认内置 `openai` Provider，覆盖任何 OpenAI `/chat/completions` 兼容协议（OpenAI、Ollama、DeepSeek、兼容网关等）。如需接入 Anthropic / Gemini 等非 OpenAI 协议，可注册自定义 Provider 适配器，无需修改编辑器内部代码：

```ts
import { registerAiProvider, type InkMarkAiProvider } from 'inkmark-editor';

const myProvider: InkMarkAiProvider = {
  async chat(request) {
    // request.messages / request.tools 为 OpenAI 风格消息与工具定义，
    // 请转换为目标协议请求，并流式调用 request.onDelta(delta, full)
    const response = await fetch('https://my-proxy.example.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: request.config.model, messages: request.messages, stream: true }),
      signal: request.signal,
    });
    // 返回 { content, toolCalls?, finishReason? }
    return { content: await response.text() };
  },
};

const dispose = registerAiProvider('my-protocol', myProvider);
editor.setAiConfig({ provider: 'my-protocol' });
// 取消注册：dispose()
```

- `InkMarkAiProvider.chat(request)` 接收 `{ config, messages, tools?, signal?, onDelta?, onReasoning? }`，需要返回 `Promise<{ content, reasoning?, toolCalls?, finishReason? }>`；流式回复时请调用 `request.onDelta(delta, full)`，如有思考过程可调用 `request.onReasoning(delta, full)` 或返回 `reasoning`。
- 内置导出还包括 `chatCompletion(config, messages, callbacks?)`（返回结构化结果含 `toolCalls/finishReason`）、`streamChatCompletion()`（兼容旧 API，仅返回文本）、`listAiProviders()`、`DEFAULT_AI_PROVIDER`。
- 超时/重试/错误分类由 Provider 自行决定；使用内置 `openai` Provider 时自动享受 `timeoutMs` / `maxRetries` 与统一错误处理。

## 超时、重试与错误分类

- `aiConfig.timeoutMs`：单次请求超时（默认 `60000ms`，范围 1000–600000）；超时抛出可重试的 `timeout` 错误。
- `aiConfig.maxRetries`：失败自动重试次数（默认 `1`，范围 0–5）。仅当**尚未输出任何内容**时对网络错误、超时、HTTP `408/409/425/429/5xx` 做指数退避重试；已输出部分内容后出错不会重试，避免重复内容。
- 用户主动停止（`AbortController` / 面板「停止」/ `aiChat({ signal })`）保留 `AbortError` 语义，不触发重试。
- 错误统一抛出 `AiRequestError`，带 `code`（`config | network | timeout | aborted | http | parse | provider | unknown`）、`status?`、`retryable` 字段；`formatAiError(error, locale)` 可生成中英文提示文案，用户主动中止可用 `isAbortLike(error)` 判断。
- 面板内展示本地化错误气泡并通过 `ai-error` 事件上报（用户主动停止不算错误）。

## 生产环境：使用后端代理（推荐）

浏览器直连模型存在 API Key 暴露、CORS 限制与无法统一限流/审计的问题。生产环境推荐由后端代理转发（流式 SSE 原样透传），前端将 `baseURL` 指向代理并留空 `apiKey`；如代理需要鉴权，可用 `aiConfig.headers` 传入自定义头。

```js
// server.mjs（Node 18+，零依赖示例）
import http from 'node:http';

http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/api/ai/v1/chat/completions') {
    res.writeHead(404).end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: Buffer.concat(chunks),
  });
  res.writeHead(upstream.status, {
    'Content-Type': upstream.headers.get('content-type') || 'text/event-stream',
    'Cache-Control': 'no-cache',
  });
  if (upstream.body) for await (const chunk of upstream.body) res.write(chunk);
  res.end();
}).listen(8787);
```

```js
editor.configure({
  aiConfig: {
    baseURL: 'https://your-app.example.com/api/ai/v1/chat/completions', // 以 /chat/completions 结尾则原样请求
    apiKey: '',
  },
});
```

> 代理地址若不以 `/chat/completions` 结尾，库会自动追加该路径；`aiConfig.timeoutMs` / `maxRetries` 仍在前端生效。

## 事件

```js
editor.on('ai-message', ({ role, content }) => console.log(role, content));
editor.on('ai-stream', ({ content, delta }) => console.log('delta:', delta));
editor.on('ai-tool-call', ({ id, name, arguments }) => console.log('调用工具：', name));
editor.on('ai-tool-result', ({ id, name, result, error }) => console.log('工具结果：', error, result));
editor.on('ai-mcp-error', ({ server, message }) => console.warn('MCP 服务不可用：', server, message));
editor.on('ai-error', ({ message }) => console.error(message));
editor.on('ai-applied', ({ mode }) => console.log('已应用：', mode));
```

或监听 DOM 事件：`ink:ai-message`、`ink:ai-stream`、`ink:ai-tool-call`、`ink:ai-tool-result`、`ink:ai-mcp-error`、`ink:ai-error`、`ink:ai-applied`。

## 实现原理

- 请求：`fetch(baseURL + '/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ...' }, body: JSON.stringify({ model, messages, temperature, stream: true, tools?, tool_choice? }) })`；
- 响应：按 SSE 行解析 `data: {...}`，提取 `choices[0].delta.content`、`delta.reasoning_content` / `reasoning` / `thinking`（思考过程）与增量 `delta.tool_calls`（兼容 `message.content` 字符串/数组）；也兼容忽略 `stream` 参数返回普通 JSON 的服务；
- 上下文组装：`systemPrompt`（可选）+ 最近 12 条历史消息 + 当前用户消息（可选追加以 `<document>...</document>`、`<selection>...</selection>` 包裹的上下文）；
- 工具循环：模型返回 `tool_calls` 后依次执行内置编辑器工具与外部 HTTP MCP 工具，把 `role: 'tool'` 结果回填并继续请求，直到模型给出最终文本回答；
- 传输层：每次请求独立的超时 AbortController（同时联动外部 `signal`），未输出内容前的可重试错误指数退避重试；响应体读取完成后统一返回 `{ content, toolCalls?, finishReason? }`；
- 错误处理：HTTP 非 2xx 时读取响应体并截取错误信息（不会泄露 Key），统一归类为 `AiRequestError`；对话弹窗内展示本地化错误气泡；
- 安全：不记录 Key；工具仅限内置白名单，写入工具受 `readonly` 与 `aiTools` 控制；应用结果仍需用户操作或由模型显式调用工具。

## 限制与提示

- 完全依赖浏览器端 CORS：请确保模型服务或网关返回 `Access-Control-Allow-Origin`；生产环境建议使用上文后端代理；
- 对话回复会实时渲染为 Markdown（复用阅读模式渲染链：标题、列表、代码块与一键复制、表格、KaTeX、标注、Mermaid 等；流式期间按帧节流并关闭代码高亮，结束后完整渲染并与阅读模式一致）；复制/应用按钮始终读取原始 Markdown 源文本。
- **@ 引用上下文**：输入框输入 `@`（或点击工具栏 `@` 按钮）弹出候选菜单，可引用当前选区、文章标题、摘要、当前文档、顶层标题与内容块；选中后生成可移除的上下文 chip，发送时以 `<mention>` 包裹附加给模型，且从输入框移除 `@` 触发文本。
- **附件**：点击工具栏回形针可添加最多 5 个附件——文本类文件（≤300KB）以 `<attachment>` 文本上下文发送，图片（≤2MB）转为 data URL 以 OpenAI 兼容多模态 `content: [text, image_url]` 发送；输入区展示附件 chip（图片带缩略图）可移除。
- **选区快捷工具条**：在编辑区选中文本后，选区附近浮出快捷工具条（润色 / 翻译 / 解释 / 续写 / 总结），点击后打开 AI 面板并直接发送对应提示词（自动携带选区）；打开 AI 面板或取消选区时自动隐藏。
- **全文翻译 / 总结全文**：输入区上方新增「翻译全文」「总结全文」按钮；长文档通过 `splitMarkdownChunks` 按约 6000 字符分块顺序处理，显示分段进度条；全文摘要会把各段摘要再合并为完整摘要；结果作为 AI 消息输出并保留原文，便于对比与复制/应用。
- **多模型切换与 Token 估算**：`aiConfig.models` 配置多个模型后，弹窗标题栏显示模型切换按钮与菜单；弹窗顶栏显示紧凑的 Token 估算标签（当前输入/选区/引用/文本附件与文档大致 Token，格式如 `~9 tokens · ~32k tokens`，悬停查看详细字数/Token；过长时高亮提示，建议分段或引用片段），不占用输入框空间。
- **布局与交互**：弹窗右下角可拖拽调整宽高并保存到 `localStorage`（`ink-mark:ai-panel-layout`），最小宽高限制为 `320px × 360px`（`--ink-ai-dialog-min-width` / `--ink-ai-dialog-min-height`；视口更小时自动不超过可视区域）；标题栏提供「停靠左侧」「停靠右侧」两个按钮并可互相切换/取消停靠并持久化（`dockSide: 'left' | 'right'`，兼容旧 `docked` 字段）：停靠打开时 AI 对话成为编辑器左侧或右侧真实布局列（`.ink-root.ink-ai-docked-left` / `.ink-ai-docked-right` grid 布局），挤压编辑区/大纲而不是悬浮覆盖，右侧停靠拖左侧分隔线、左侧停靠拖右侧分隔线调整栏宽（宽度限制 `320px` ~ `640px`，`--ink-ai-dock-min-width` / `--ink-ai-dock-max-width`，且至少保留 240px 编辑区），关闭弹窗后恢复编辑区完整宽度；应用 AI 结果后显示带「撤销」按钮的 toast 通知；`Ctrl/⌘+Shift+A`（`view.ai`）在弹窗关闭时打开并聚焦输入框，已打开时直接聚焦输入框。
- **消息时间与操作**：用户消息与 AI 消息气泡下方均展示时间（`HH:mm`，`title` 为完整本地时间，`createdAt` 随本地会话持久化）；用户消息悬浮时显示复制图标按钮，AI 消息悬浮时显示复制 / 替换选区 / 插入光标 / 追加文末图标按钮（触屏设备常显）；复制成功后复制图标变为绿色打勾并短暂提示「已复制」，约 1.5s 后恢复，悬浮显示不改变消息高度。
- **思考过程**：兼容 `delta.reasoning_content` / `reasoning` / `thinking` 与 `message.reasoning_content`；在助手消息上方展示可折叠的「思考过程」块（默认展开，可点击折叠；流式增量实时追加，非流式 `reasoning` 结果补显示），并随本地会话持久化（刷新回显）。思考过程内容区具有粘性触底自动滚动：流式输出时自动滚动到最新一行；用户向上滚动查看历史后暂停自动滚动，滚回底部后自动恢复。思考过程结束后（开始输出正文或回复完成时）自动收起为折叠标题，点击即可重新展开查看。
- **本地会话持久化**：当前会话的消息记录（原始 Markdown 文本）与上下文历史（用于后续请求的最近对话记忆）自动保存到 `localStorage` 的 `ink-mark:ai-conversation`（版本化 JSON，仅保留 user/assistant 消息）；刷新页面后自动回显消息与操作栏，并恢复上下文记忆继续追问；只有点击「新建会话」才会清空消息、历史与本地存储并开启新会话。localStorage 不可用 / 配额不足 / 数据损坏时静默降级，不影响正常对话；消息保存在本地浏览器中，公共设备请注意隐私。
- 没有内置 RAG/向量检索，但通过自动附带选区、`read_document` 工具或编程式 `aiChat({ includeDocument: true })` / 把相关笔记内容贴入输入框即可满足常见写作场景；需要检索全库可结合插件系统实现；
- 请不要在公开演示页面填入真实 API Key。
