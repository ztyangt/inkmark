# InkMark AI 配置参考

## 配置项（`aiConfig`）

| 字段 | 类型 | 默认 | HTML 属性 | 说明 |
|---|---|---|---|---|
| `baseURL` | string | `https://api.openai.com/v1` | `ai-base-url` | OpenAI 兼容接口根地址；自动拼接 `/chat/completions`；若已以 `/chat/completions` 结尾则原样使用；生产环境建议指向后端代理 |
| `apiKey` | string | `''` | `ai-api-key` | API Key；本地 Ollama / 自有代理可留空；仅在内存中 |
| `model` | string | `gpt-4o-mini` | `ai-model` | 模型名 |
| `temperature` | number | `0.7` | `ai-temperature` | 0–2 |
| `systemPrompt` | string | 内置 `DEFAULT_AI_SYSTEM_PROMPT` | `ai-system-prompt` | 系统提示词；用户自定义优先，未设置/空字符串/纯空白回退内置默认（`resolveAiSystemPrompt(config)` 可解析生效值） |
| `headers` | Record<string,string> | — | — | 附加请求头（如代理鉴权 `X-Proxy-Token`） |
| `provider` | string | `'openai'` | `ai-provider` | AI Provider 名称；内置 `openai`（OpenAI 兼容协议），可用 `registerAiProvider(name, provider)` 注册自定义协议适配器 |
| `timeoutMs` | number | `60000` | `ai-timeout` | 单次请求超时（ms，1000–600000）；超时归类为可重试 `timeout` 错误 |
| `maxRetries` | number | `1` | `ai-retries` | 未输出内容前的可重试失败次数（0–5）；仅对网络错误、超时、HTTP 408/409/425/429/5xx 指数退避重试 |
| `mcpServers` | InkMarkAiMcpServer[] | — | — | 外接 HTTP MCP 服务列表（`{ name?, url, headers?, timeoutMs? }`，Streamable HTTP / JSON-RPC 2.0）：自动握手发现 `tools/list`，暴露为 `mcp__<server>__<tool>` 并合并到工具循环；单服务失败触发 `ai-mcp-error` 且不影响对话 |

顶层相关选项：

| 选项 | 类型 | 默认 | HTML 属性 | 说明 |
|---|---|---|---|---|
| `aiOpen` | boolean | `false` | `ai-open` | 是否默认展开 AI 对话弹窗（工具栏 `view.ai` 按钮激活态同步，弹窗可拖拽/左右停靠） |
| `aiTools` | boolean | `true` | `ai-tools` | 是否向模型开放内置编辑器工具；只读模式仅开放读取工具；设为 `false` 时请求不携带 `tools` |
| `aiPrompts` | InkMarkAiPrompt[] | 内置 4 个 | — | AI 快捷指令 |

## 设置方式

```js
el.configure({
  aiConfig: {
    baseURL: 'https://api.openai.com/v1',
    apiKey: 'sk-...',
    model: 'gpt-4o-mini',
    temperature: 0.7,
    timeoutMs: 60000,
    maxRetries: 1,
  },
  aiTools: true,
});
el.setAiConfig({ model: 'gpt-4o' }); // 增量
el.toggleAi(true); // 展开 AI 对话弹窗（工具栏 view.ai 按钮；弹窗可用标题栏拖动）
```

```html
<ink-mark
  ai-base-url="http://127.0.0.1:11434/v1"
  ai-api-key=""
  ai-model="qwen2.5:7b"
  ai-temperature="0.5"
  ai-tools="true"
  ai-timeout="60000"
  ai-retries="1"
  ai-open
></ink-mark>
```

## Provider 示例

### 内置 `openai` 兼容协议

- OpenAI：`baseURL: 'https://api.openai.com/v1'`，`model: 'gpt-4o-mini'`
- 本地 Ollama：`baseURL: 'http://127.0.0.1:11434/v1'`，`apiKey: ''`，`model: 'qwen2.5:7b'`
- 自建/第三方兼容网关：`baseURL: 'https://your-gateway/v1'`，需要时加 `headers`
- 只填写到 `/v1` 即可，不要自己拼 `/chat/completions`（也支持已经拼好的完整地址）
- 不支持 `tools` 字段的兼容网关请设置 `aiTools: false`（或 `ai-tools="false"`）

### 自定义协议 Provider（Anthropic / Gemini 等）

```ts
import { registerAiProvider, type InkMarkAiProvider } from 'inkmark-editor';

const off = registerAiProvider('my-protocol', {
  async chat(request) {
    // request: { config, messages, tools?, signal?, onDelta? }
    // messages / tools 为 OpenAI 风格，需要自行转换为目标协议
    return { content: '...', toolCalls: undefined, finishReason: 'stop' };
  },
});

el.setAiConfig({ provider: 'my-protocol' });
// off() 取消注册
```

- `request.onDelta(delta, full)` 用于流式更新；
- 返回 `Promise<{ content, toolCalls?, finishReason? }>`；
- 其它导出：`chatCompletion(config, messages, callbacks?)`（结构化结果）、`streamChatCompletion()`（兼容旧 API 返回文本）、`listAiProviders()`、`DEFAULT_AI_PROVIDER`、`AiRequestError`、`isAiRequestError`、`isAbortLike`、`formatAiError`。

## 编辑器工具调用（`aiTools`）

默认开启；模型通过 OpenAI 风格 `tool_calls` 调用以下白名单工具：

| 工具 | 权限 | 说明 |
|---|---|---|
| `read_document` | 读取 | 返回当前文档 Markdown（最大 60000 字符，超出返回 `truncated: true`） |
| `read_selection` | 读取 | 返回当前选区文本 |
| `read_document_title` | 读取 | 读取独立文章标题块（纯文本，`title` / `length` / `truncated`） |
| `search_document` | 读取 | 按普通文本/正则搜索全文（`regex` / `caseSensitive` / `limit`），返回行列、偏移与行预览 |
| `check_document` | 读取 | 文档检查：标题层级跳跃/重复/空标题、空链接/图片、未闭合围栏、连续空行 |
| `read_document_abstract` | 读取 | 读取独立文章摘要区（纯文本、可多行，`abstract` / `length` / `truncated`） |
| `list_document_blocks` | 读取 | 列出顶层内容块索引/类型/标题/行号/预览（最多 200 块） |
| `read_block` | 读取 | 按 `index` 或 `heading`（整个章节）读取完整内容 |
| `list_emojis` | 读取 | 查询表情包与表情条目（内置 `builtin` 字形表情 + `emojiGroups` 图片表情包）；支持 `pack` / `query` / `offset` / `limit`，每条含可直接使用的 `markdown` |
| `replace_selection` | 写入 | 用给定文本替换选区（无选区时返回错误 JSON） |
| `insert_at_cursor` | 写入 | 在光标处插入文本 |
| `append_to_document` | 写入 | 追加到文末 |
| `replace_document` | 写入 | 整篇替换正文（`content` 为空字符串时清空全文） |
| `replace_block` | 写入 | 按 `index` 或 `heading`（章节）替换指定内容块（`content` 为空字符串时删除） |
| `replace_in_document` | 写入 | 全文查找替换（普通/正则、大小写、`all`；正则支持 `$1`；需确认） |
| `tidy_document` | 写入 | 整理全文（中英文排版、去行尾空白、压缩空行、表格补空行；需确认） |
| `set_document_title` | 写入 | 写入独立文章标题块（`title`，自动清理 Markdown 标题符号） |
| `set_document_abstract` | 写入 | 写入独立文章摘要区（`abstract`，支持多行） |

- 只读模式只暴露 9 个读取工具（`read_document` / `read_selection` / `read_document_title` / `read_document_abstract` / `search_document` / `check_document` / `list_document_blocks` / `read_block` / `list_emojis`）；写作类工具在阅读模式下会先切回 `live`；
- 高风险工具（`replace_document`、`replace_in_document`、`tidy_document`、`replace_block` 删除/整章替换）执行前在弹窗内确认，取消返回错误 JSON；每次工具调用在助手消息内展示可展开工具轨迹（参数/结果 JSON，随会话持久化）；
- 需要插入表情时先调用 `list_emojis`（可用 `pack` 按表情包 id/名称筛选、`query` 按名称/短码/关键词搜索），直接使用返回的 `markdown`（内置 `@emoji[shortcode]`，外部图片 `@emoji[名称](图片地址)`），不要臆造图片地址；
- 最多自动执行 4 轮工具调用，之后发一次不带 `tools` 的最终请求；
- 右键菜单「润色 / 翻译 / 解释 / 问 AI / 续写 / 总结」快捷指令不会自动调用写入工具（前四个无选区时禁用）；「生成标题 / 总结摘要」会读取全文并直接写入独立标题块 / 摘要区；
- AI 对话弹窗输入卡片上方（卡片外）常驻单行不换行快捷指令（续写 / 润色 / 总结 / 翻译，超出时显示左右滚动箭头，支持 `hidden` 与模板变量 `{{selection}}/{{document}}/{{title}}/{{abstract}}/{{input}}`）与「生成标题」「总结摘要」「翻译全文」「总结全文」按钮；快捷指令点击后直接发送执行（不填充输入框、不覆盖输入草稿；忙碌中禁用），含 `{{input}}` 时先弹出输入框；无选区时依赖选区的提示词（润色 / 总结 / 翻译）禁用；「生成标题 / 总结摘要」读取完整文档并写入独立标题块/摘要区；「翻译全文 / 总结全文」按约 6000 字符分块执行并显示分段进度，结果输出为 AI 消息且不覆盖原文（全文摘要会再合并各段摘要）。
- 快捷指令配置 API（不占用对话界面）：`config/options.ts` 的 `sanitizeAiPrompts` 校验 `aiPrompts`；编辑器/元素提供 `getAiPrompts()`、`setAiPrompts(prompts)`、`addAiPrompt(prompt, index?)`、`updateAiPrompt(index, patch)`、`removeAiPrompt(index)`、`moveAiPrompt(index, delta)`、`resetAiPrompts()`，或直接 `configure({ aiPrompts })`；`/ai <指令>` 斜杠命令（如 `/ai 润色`、`/ai translate` 或自定义快捷指令名）可直接执行。Playground 设置弹窗「AI 助手配置」提供结构化快捷指令管理 UI（新增/编辑/显示隐藏/排序/删除/恢复默认），点击「应用配置」调用 `setAiPrompts()` 生效。
- 上下文与附件：输入 `@` 或点击 `@` 按钮引用选区/标题/摘要/文档/标题与内容块（chip 可移除，发送时以 `<mention>` 附加）；回形针可添加最多 5 个文本（≤300KB，`<attachment>` 上下文）或图片（≤2MB，data URL 以 OpenAI 多模态 `content` 数组发送）附件；弹窗顶栏显示紧凑的 Token 估算标签（输入/选区/引用/附件与文档大致 Token，格式如 `~9 tokens · ~32k tokens`，悬停查看详情，长文档高亮提示），不占用输入框。
- 选区快捷工具条：编辑区选中文本后浮出润色/翻译/解释/续写/总结按钮，点击打开 AI 面板并直接携带选区发送；打开面板或选区清空自动隐藏。
- 模型与布局：`aiConfig.models` 配置多模型后标题栏显示切换菜单；弹窗右下角拖拽调整尺寸（最小 `320×360`，可通过 `--ink-ai-dialog-min-width/height` 配置）；标题栏提供停靠左侧（`ai-dock-left`）与停靠右侧（`ai-dock`）按钮，支持左/右/取消停靠并持久化到 `localStorage`（`ink-mark:ai-panel-layout` 的 `dockSide`，兼容旧 `docked`），停靠打开时以真实左/右侧栏列挤压编辑区（不悬浮覆盖，右侧停靠拖左分隔线、左侧停靠拖右分隔线调宽，宽度限制 320~640px 且至少保留 240px 编辑区，关闭后恢复）；应用结果后显示带「撤销」的 toast；`Ctrl/⌘+Shift+A` 打开面板并聚焦输入框（已打开时仅聚焦）。
- `aiChat()` 编程式调用不触发工具；
- 事件：`ai-tool-call` `{ id, name, arguments }`、`ai-tool-result` `{ id, name, result, error }`（DOM：`ink:ai-tool-call` / `ink:ai-tool-result`）。

## 超时、重试与错误

- `timeoutMs` 默认 60000ms；`maxRetries` 默认 1；
- 仅在尚未输出任何内容前重试可恢复错误（网络错误、超时、HTTP 408/409/425/429/5xx），指数退避；
- 已输出部分内容后失败不重试；用户主动停止保持 `AbortError` 语义；
- 错误类型 `AiRequestError`：`code` 为 `config | network | timeout | aborted | http | parse | provider | unknown`，带 `status?` / `retryable`；`formatAiError(error, locale)` 返回中英文提示，`isAbortLike(error)` 判断主动中止。

## 生产环境：后端代理

浏览器直连模型会暴露 API Key 且受 CORS 限制。推荐由后端代理转发 SSE，前端 `baseURL` 指向代理并留空 `apiKey`（代理鉴权可用 `aiConfig.headers` 传自定义头）。代理地址以 `/chat/completions` 结尾则原样请求，否则自动追加该路径。示例见文档站 `docs/guide/ai.md` 的「生产环境：使用后端代理」。

## 系统提示词与外接 MCP 服务

```js
el.setAiConfig({
  systemPrompt: '你是我的写作助手……', // 留空 '' 则回退内置 DEFAULT_AI_SYSTEM_PROMPT
  mcpServers: [
    { name: 'docs', url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer ...' }, timeoutMs: 15000 },
  ],
});
```

- 系统提示词已内置默认，用户可自定义覆盖；未设置或留空时回退内置。导出 `DEFAULT_AI_SYSTEM_PROMPT` / `resolveAiSystemPrompt(config)`。
- 外部 MCP 工具需要 `aiTools` 开启；每次发送前并行发现工具；单个服务失败会跳过并发出 `ai-mcp-error` `{ server, message }`；兼容 JSON 与 SSE 响应、`nextCursor` 分页与 `mcp-session-id` 会话。

## 快捷指令

```js
el.configure({
  aiPrompts: [
    { label: '续写', prompt: '请根据当前文档继续写作，保持风格。', apply: 'insert' },
    { label: '润色', prompt: '请润色选区内容，保持原意。', apply: 'replace' },
    { label: '总结', prompt: '请总结选区内容要点。', apply: 'append' },
  ],
});
```

## 编程式调用

```js
const answer = await el.aiChat('请改写这段文字', { includeDocument: false, includeSelection: true });
el.replaceSelection(answer);
```

支持 `AbortSignal` 取消。`aiChat` 的结果会写入内部对话历史（保留最近 12 条）；不经过对话弹窗、不触发编辑器工具。

## 流式 Markdown 渲染

对话弹窗中的 AI 回复会实时渲染为 Markdown（复用编辑器阅读模式渲染链：标题、列表、代码块/复制按钮、表格、KaTeX、标注、Mermaid 等，DOMPurify 清洗）：流式期间 rAF 节流并复用稳定块 DOM，完成后做完整高亮与 Mermaid 后处理；复制/替换/插入/追加操作（用户消息与 AI 消息气泡悬浮时显示带 tooltip 的图标按钮，用户消息仅复制按钮）读取原始 Markdown 源文本；气泡下方展示时间（`HH:mm`，随会话持久化），复制成功后复制图标变为绿色打勾并短暂恢复（约 1.5s），悬浮不改变消息高度。

**思考过程展示**：兼容 `delta.reasoning_content` / `reasoning` / `thinking` 与 `message.reasoning_content`；助手消息上方显示可折叠「思考过程」块（默认展开，流式增量实时追加，随本地会话持久化）；内容区粘性触底自动滚动（向上滚动查看后暂停，滚回底部自动恢复）；思考结束后（输出正文或回复完成时）自动收起，点击可重新展开。自定义 Provider 可通过 `request.onReasoning(delta, full)` 推送或返回 `result.reasoning`。

## 本地会话持久化

当前会话自动保存到 `localStorage` 的 `ink-mark:ai-conversation`（版本 1）：包含用于回显的消息（原始 Markdown 文本）与用于上下文记忆的最近对话历史（历史保留最近 100 条，发送时取最近 12 条作为上下文）。刷新页面后自动恢复消息展示与上下文记忆；点击弹窗顶部「新建会话」按钮会中止生成、清空消息/历史/本地存储并聚焦输入框，开启全新会话。localStorage 不可用、配额不足或 JSON 损坏时静默降级。

## 事件

`ink:ai-message` `{role, content}`、`ink:ai-stream` `{content, delta}`、`ink:ai-tool-call` `{id, name, arguments}`、`ink:ai-tool-result` `{id, name, result, error}`、`ink:ai-mcp-error` `{server, message}`、`ink:ai-error` `{message}`、`ink:ai-applied` `{mode}`、`ink:ai-toggle` `{open}`。

## 注意事项

- 仅当 `aiConfig.baseURL` 非空且提供 `apiKey`（或为 `localhost` / `127.0.0.1` 本地地址）时视为已配置 AI，编辑器右键菜单才会显示「AI 助手」子菜单（位于顶部单行快捷栏下方的首项）；未配置时隐藏。
- 对话弹窗发送时会自动附带当前选区上下文（有选区才附带，无选区忽略）；内置 `read_document` 工具可按需读取完整文档；API Key 仅保存在当前页面内存中。
- 浏览器直连需要服务端 CORS 支持；Ollama 需设置 `OLLAMA_ORIGINS=*` 或用同源代理；
- 请求体为 `{ model, messages, temperature, stream: true, tools?, tool_choice? }`，`Authorization: Bearer <apiKey>`（apiKey 为空时不带 Authorization 头）；
- 兼容 SSE 流式与普通 JSON 响应，支持流式分片 `tool_calls` 累积；
- Key 不写入 localStorage；演示/文档中请使用 `sk-...` 占位符。
