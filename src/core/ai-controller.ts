/**
 * AI 助手子系统：会话历史、消息组装、流式请求、Provider 适配、编辑器工具调用、结果应用与快捷指令。
 * 通过 host 适配器访问编辑器能力，避免与主控制器状态耦合。
 */
import type { InkAiPanelElement } from '../elements/ink-ai-panel';
import type {
  InkMarkAiAttachment,
  InkMarkAiConfig,
  InkMarkAiContentPart,
  InkMarkAiMention,
  InkMarkAiMessage,
  InkMarkAiToolCall,
  InkMarkAiToolDefinition,
  InkMarkEventMap,
} from '../types';
import { resolveAiSystemPrompt, t } from '../config/defaults';
import { AiRequestError, formatAiError, isAbortLike } from '../ai/errors';
import { resolveAiProvider } from '../ai/provider';
import { executeEditorTool, getEditorToolDefinitions, getToolConfirmation, type AiToolHost } from '../ai/editor-tools';
import { formatAiMentionsForPrompt } from '../ai/mentions';
import { expandAiPromptTemplate } from '../ai/prompt-template';
import { splitMarkdownChunks } from '../utils/markdown-chunks';
import { callMcpTool, discoverMcpTools, type McpDiscoveredTool } from '../ai/mcp';
import { clearAiConversation, loadAiConversation, saveAiConversation } from '../ai/conversation-store';

export interface AiControllerHost extends AiToolHost {
  getAiConfig(): InkMarkAiConfig;
  getLocale(): 'zh-CN' | 'en-US';
  areAiToolsEnabled(): boolean;
  toggleAi(force?: boolean): void;
  emit<K extends keyof InkMarkEventMap>(type: K, detail: InkMarkEventMap[K]): void;
  /** 可选：@ 引用候选查询 */
  queryMentions?(query: string): InkMarkAiMention[];
  /** 可选：切换当前模型 */
  setAiModel?(model: string): void;
}

export interface AiSendOptions {
  includeDocument?: boolean;
  includeSelection?: boolean;
  mentions?: InkMarkAiMention[];
  attachments?: InkMarkAiAttachment[];
}

/** 单次对话最多自动执行多少轮工具调用；超过后发起一次不带 tools 的最终请求 */
const MAX_TOOL_ROUNDS = 4;
/** 每次请求带入的最近对话历史条数（控制上下文长度） */
const HISTORY_WINDOW = 12;
/** 本地持久化保留的历史消息上限 */
const PERSISTED_HISTORY_LIMIT = 100;
const MISSING_BASE_URL = 'AI baseURL is not configured';
const MAX_ATTACHMENT_TEXT_CHARS = 60_000;

export type AiPresetKind = 'continue' | 'polish' | 'translate' | 'explain' | 'summarize' | 'ask' | 'title' | 'abstract';
export type AiDocumentMetaKind = 'title' | 'abstract';

const PRESET_PROMPTS: Record<
  'continue' | 'polish' | 'translate' | 'explain' | 'summarizeSelection' | 'summarizeDocument' | 'title' | 'abstract',
  Record<'zh-CN' | 'en-US', string>
> = {
  continue: {
    'zh-CN': '请根据当前文档的内容与风格，自然地继续写下去，直接输出续写内容。',
    'en-US':
      'Continue writing naturally based on the current document content and style. Output only the continuation.',
  },
  polish: {
    'zh-CN': '请润色选区内容，使表达更清晰、自然，同时保持原意，直接输出润色后的文本。',
    'en-US':
      'Polish the selected text: make it clearer and more natural while keeping the original meaning. Output only the revised text.',
  },
  translate: {
    'zh-CN': '请将选区内容翻译为英文；如果原文主要是英文，则翻译为中文。直接输出译文。',
    'en-US':
      'Translate the selected text: translate Chinese to English, or English to Chinese. Output only the translation.',
  },
  explain: {
    'zh-CN': '请解释选区内容，简洁明了地说明其含义、背景或要点。',
    'en-US': 'Explain the selected text concisely, covering its meaning, context or key points.',
  },
  summarizeSelection: {
    'zh-CN': '请用要点总结选区内容，直接输出总结结果。',
    'en-US': 'Summarize the selected text in bullet points. Output only the summary.',
  },
  summarizeDocument: {
    'zh-CN': '请用要点总结当前文档内容，直接输出总结结果。',
    'en-US': 'Summarize the current document in bullet points. Output only the summary.',
  },
  title: {
    'zh-CN': '请阅读当前文档，生成一个简洁、准确、有吸引力的标题（不超过 20 个字），只输出标题本身，不要引号、Markdown 标题符号或解释。',
    'en-US':
      'Read the current document and generate a concise, accurate, engaging title (at most 8 words). Output only the title, without quotes, markdown heading markers, or explanation.',
  },
  abstract: {
    'zh-CN': '请阅读当前文档，用一段话（约 80–150 字）总结其核心内容作为摘要，只输出摘要正文，不要“摘要：”前缀或解释。',
    'en-US':
      'Summarize the current document in one paragraph (about 50–80 words) suitable as an abstract. Output only the abstract text, without a prefix or explanation.',
  },
};

/** 清理模型输出为适合写入标题/摘要区的纯文本 */
export function normalizeGeneratedMeta(kind: AiDocumentMetaKind, raw: string): string {
  let text = (raw || '').trim();
  // 去掉整体代码围栏（模型偶尔会用围栏代码块包裹输出）
  text = text.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
  if (kind === 'title') {
    const first = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
    return first
      .replace(/^#{1,6}\s+/, '')
      .replace(/^(?:标题|title)\s*[:：]\s*/i, '')
      .replace(/^\*\*(.*)\*\*$/, '$1')
      .replace(/^["'“”‘’《》「」]+|["'“”‘’《》「」]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return text
    .replace(/^(?:摘要|总结|内容摘要|abstract|summary)\s*[:：]\s*/i, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function createAbortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function assertBaseURL(config: InkMarkAiConfig): void {
  if (!config.baseURL.trim()) {
    throw new AiRequestError('config', MISSING_BASE_URL, { retryable: false });
  }
}

export class AiController {
  private history: InkMarkAiMessage[] = [];
  private abort: AbortController | null = null;

  constructor(
    private readonly panel: InkAiPanelElement,
    private readonly host: AiControllerHost,
  ) {
    panel.onSend = (prompt, opts) => {
      void this.send(prompt, opts);
    };
    panel.onStop = () => this.stop();
    panel.onApply = (mode, text) => this.apply(mode, text);
    panel.onNewSession = () => this.newSession();
    panel.onGenerate = (kind) => {
      void this.generateDocumentMeta(kind);
    };
    panel.onMessagesChange = () => this.persistSession();
    panel.onQueryMentions = (query) => this.host.queryMentions?.(query) || [];
    panel.onResolvePrompt = (template) =>
      expandAiPromptTemplate(template, {
        selection: this.host.getSelection().text,
        document: this.host.getValue(),
        title: this.host.getTitle?.() || '',
        abstract: this.host.getAbstract?.() || '',
      });
    panel.onModelSelect = (model) => {
      this.host.setAiModel?.(model);
    };
    panel.onFullTask = (kind) => {
      void this.runDocumentTask(kind);
    };
    this.restoreSession();
  }

  /** 恢复上次保存在 localStorage 的会话消息与上下文历史 */
  private restoreSession(): void {
    const saved = loadAiConversation();
    if (!saved) return;
    this.history = saved.history.map((msg) => ({ role: msg.role, content: msg.content }));
    if (saved.messages.length) this.panel.restoreConversation(saved.messages);
  }

  /** 持久化当前会话消息与上下文历史（localStorage 不可用时静默忽略） */
  private persistSession(): void {
    const messages = this.panel.getConversationMessages();
    const history = this.history
      .filter((msg) => msg.role === 'user' || msg.role === 'assistant')
      .slice(-PERSISTED_HISTORY_LIMIT)
      .map((msg) => ({ role: msg.role, content: msg.content }));
    if (!messages.length && !history.length) {
      clearAiConversation();
      return;
    }
    saveAiConversation({ version: 1, updatedAt: Date.now(), messages, history });
  }

  private abortActive(): void {
    this.abort?.abort();
    this.abort = null;
  }

  clearHistory(): void {
    this.history = [];
    this.persistSession();
  }

  /** 开启新会话：中止当前生成、清空消息与上下文历史、移除本地存储并聚焦输入框 */
  newSession(): void {
    this.abortActive();
    this.history = [];
    this.panel.clearConversation();
    clearAiConversation();
    this.panel.focusInput();
  }

  stop(): void {
    this.abortActive();
    this.panel.abort();
  }

  destroy(): void {
    this.abortActive();
  }

  private buildMessages(prompt: string, opts: AiSendOptions): InkMarkAiMessage[] {
    const config = this.host.getAiConfig();
    const messages: InkMarkAiMessage[] = [];
    const systemPrompt = resolveAiSystemPrompt(config);
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    let userContent = prompt;
    if (opts.includeDocument) {
      userContent += `\n\n【当前文档内容】\n<document>\n${this.host.getValue()}\n</document>`;
    }
    if (opts.includeSelection) {
      const selection = this.host.getSelection().text;
      if (selection) {
        userContent += `\n\n【当前选中的内容】\n<selection>\n${selection}\n</selection>`;
      }
    }
    if (opts.mentions?.length) {
      userContent += formatAiMentionsForPrompt(opts.mentions);
    }
    const attachments = Array.isArray(opts.attachments) ? opts.attachments : [];
    const textAttachments = attachments.filter((item) => item && item.kind === 'text' && typeof item.content === 'string' && item.content.trim());
    for (const item of textAttachments) {
      const name = (item.name || '附件').replace(/"/g, "'");
      const content = item.content.slice(0, MAX_ATTACHMENT_TEXT_CHARS);
      userContent += `\n\n【附件：${name}】\n<attachment name="${name}">\n${content}\n</attachment>`;
    }
    const imageAttachments = attachments.filter(
      (item) => item && item.kind === 'image' && typeof item.content === 'string' && /^data:image\//i.test(item.content),
    );
    const history = this.history.slice(-HISTORY_WINDOW);
    messages.push(...history);
    if (imageAttachments.length) {
      const parts: InkMarkAiContentPart[] = [{ type: 'text', text: userContent }];
      for (const item of imageAttachments) {
        parts.push({ type: 'image_url', image_url: { url: item.content } });
      }
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: userContent });
    }
    return messages;
  }

  /** 编程式调用 AI（不经过面板，不触发编辑器工具） */
  async chat(
    prompt: string,
    options?: AiSendOptions & { signal?: AbortSignal },
  ): Promise<string> {
    const config = this.host.getAiConfig();
    assertBaseURL(config);
    const provider = resolveAiProvider(config.provider);
    const messages = this.buildMessages(prompt, {
      includeDocument: options?.includeDocument,
      includeSelection: options?.includeSelection,
      mentions: options?.mentions,
      attachments: options?.attachments,
    });
    const result = await provider.chat({ config, messages, signal: options?.signal });
    const content = result.content || '';
    this.history.push({ role: 'user', content: prompt }, { role: 'assistant', content });
    this.persistSession();
    return content;
  }

  /** 解析本次请求可用的工具：内置编辑器工具 + 外接 MCP 工具（去重） */
  private async resolveTools(
    config: InkMarkAiConfig,
    allowTools: boolean,
    signal: AbortSignal,
  ): Promise<{ tools?: InkMarkAiToolDefinition[]; mcpTools: Map<string, McpDiscoveredTool> }> {
    const mcpTools = new Map<string, McpDiscoveredTool>();
    if (!allowTools || !this.host.areAiToolsEnabled()) return { tools: undefined, mcpTools };
    const tools = [...getEditorToolDefinitions(this.host.isReadonly())];
    if (!config.mcpServers?.length) return { tools, mcpTools };

    const discovered = await discoverMcpTools(config.mcpServers, signal);
    if (signal.aborted) throw createAbortError();
    for (const err of discovered.errors) {
      this.host.emit('ai-mcp-error', { server: err.server, message: err.message });
    }
    const existingNames = new Set(tools.map((item) => item.function.name));
    for (const item of discovered.tools) {
      const name = item.definition.function.name;
      if (existingNames.has(name)) continue;
      existingNames.add(name);
      tools.push(item.definition);
      mcpTools.set(name, item);
    }
    return { tools, mcpTools };
  }

  /** 执行单次工具调用（MCP 或内置编辑器工具），失败时转为工具错误 JSON 回填给模型 */
  private async runToolCall(
    call: InkMarkAiToolCall,
    mcpTools: Map<string, McpDiscoveredTool>,
    signal: AbortSignal,
  ): Promise<{ content: string; isError: boolean }> {
    const name = call.function?.name || '';
    const args = call.function?.arguments || '{}';
    try {
      if (signal.aborted) throw createAbortError();
      const mcpTool = mcpTools.get(name);
      if (mcpTool) return await callMcpTool(mcpTool, args, signal);
      let parsedArgs: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(args || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) parsedArgs = parsed as Record<string, unknown>;
      } catch {
        /* executeEditorTool will report invalid JSON */
      }
      const confirmation = getToolConfirmation(name, parsedArgs);
      if (confirmation.required && typeof this.panel.confirmToolAction === 'function') {
        const approved = await this.panel.confirmToolAction(name, confirmation.summary);
        if (signal.aborted) throw createAbortError();
        if (!approved) {
          return { content: JSON.stringify({ error: 'User cancelled this action.', cancelled: true }), isError: true };
        }
      }
      return executeEditorTool(call, this.host);
    } catch (error) {
      if (signal.aborted) throw error;
      return {
        content: JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
        isError: true,
      };
    }
  }

  async send(prompt: string, opts: AiSendOptions, allowTools = true): Promise<string | null> {
    // 发起新请求前中止上一请求，旧请求后续回调通过 isActive 判断自动失效
    this.abortActive();
    const config = this.host.getAiConfig();
    try {
      assertBaseURL(config);
    } catch (error) {
      this.panel.showError(formatAiError(error, this.host.getLocale()));
      return null;
    }
    this.panel.addUserMessage(prompt);
    this.panel.beginAssistantMessage();
    this.host.emit('ai-message', { role: 'user', content: prompt });
    const messages = this.buildMessages(prompt, opts);
    const controller = new AbortController();
    this.abort = controller;
    const isActive = () => this.abort === controller;
    let assistantText = '';

    try {
      const provider = resolveAiProvider(config.provider);
      const { tools, mcpTools } = await this.resolveTools(config, allowTools, controller.signal);
      if (controller.signal.aborted) throw createAbortError();

      for (let round = 0; ; round++) {
        const roundTools = round < MAX_TOOL_ROUNDS ? tools : undefined;
        let gotDelta = false;
        let gotReasoningDelta = false;
        const result = await provider.chat({
          config,
          messages,
          tools: roundTools,
          signal: controller.signal,
          onDelta: (delta, full) => {
            if (!isActive()) return;
            gotDelta = true;
            this.panel.appendAssistantChunk(delta);
            this.host.emit('ai-stream', { content: full, delta });
          },
          onReasoning: (delta) => {
            if (!isActive()) return;
            gotReasoningDelta = true;
            this.panel.appendAssistantReasoning?.(delta);
          },
        });
        if (!isActive()) return null;

        // 非流式 Provider 可能只在结果中返回完整 reasoning
        if (!gotReasoningDelta && result.reasoning) {
          this.panel.appendAssistantReasoning?.(result.reasoning);
        }
        const content = result.content || '';
        if (!gotDelta && content) {
          this.panel.appendAssistantChunk(content);
          this.host.emit('ai-stream', { content, delta: content });
        }
        assistantText += content;
        const toolCalls = result.toolCalls?.length ? result.toolCalls : undefined;
        if (!toolCalls || !roundTools) break;

        messages.push({ role: 'assistant', content, tool_calls: toolCalls });
        for (const call of toolCalls) {
          const name = call.function?.name || '';
          const args = call.function?.arguments || '{}';
          this.host.emit('ai-tool-call', { id: call.id, name, arguments: args });
          this.panel.appendToolTrace?.({ id: call.id || `tool-${round}`, name, arguments: args });
          const { content: toolOutput, isError } = await this.runToolCall(call, mcpTools, controller.signal);
          if (!isActive()) return null;
          this.panel.finishToolTrace?.(call.id || `tool-${round}`, toolOutput, isError);
          this.host.emit('ai-tool-result', { id: call.id, name, result: toolOutput, error: isError });
          messages.push({ role: 'tool', content: toolOutput, tool_call_id: call.id, name });
        }
      }

      if (!isActive()) return null;
      this.panel.endAssistantMessage();
      this.history.push({ role: 'user', content: prompt }, { role: 'assistant', content: assistantText });
      this.host.emit('ai-message', { role: 'assistant', content: assistantText });
      this.persistSession();
      return assistantText;
    } catch (error) {
      // 已被新请求/新会话/停止接管：不覆盖当前面板状态
      if (!isActive()) return null;
      if (isAbortLike(error)) {
        this.panel.abort();
      } else {
        const message = formatAiError(error, this.host.getLocale());
        this.panel.showError(message);
        this.host.emit('ai-error', { message });
      }
      return null;
    } finally {
      if (this.abort === controller) this.abort = null;
    }
  }

  apply(mode: 'replace' | 'insert' | 'append', text: string): void {
    if (this.host.isReadonly()) return;
    if (this.host.getMode() === 'reading') this.host.setMode('live');
    const clean = text.trim();
    if (mode === 'replace') {
      const sel = this.host.getSelection();
      if (sel.text) this.host.replaceSelection(clean);
      else this.host.insertText(clean);
    } else if (mode === 'insert') {
      this.host.insertText(clean);
    } else {
      this.host.appendText(clean);
    }
    this.host.emit('ai-applied', { mode });
  }

  /**
   * 生成文档标题 / 总结摘要：读取全文、关闭工具调用直接输出结果，
   * 清理模型输出后写入独立文章标题块（title）或摘要区（abstract）。
   */
  /** 长文档/全文翻译或总结：按块分批请求，显示进度，结果作为 AI 消息输出（不覆盖原文便于对比） */
  async runDocumentTask(kind: 'translate' | 'summarize'): Promise<void> {
    this.abortActive();
    const config = this.host.getAiConfig();
    try {
      assertBaseURL(config);
    } catch (error) {
      this.host.toggleAi(true);
      this.panel.showError(formatAiError(error, this.host.getLocale()));
      return;
    }
    const locale = this.host.getLocale();
    const doc = this.host.getValue();
    if (!doc.trim()) {
      this.host.toggleAi(true);
      this.panel.showError(
        t(
          kind === 'translate' ? '当前文档为空，无法翻译全文。' : '当前文档为空，无法总结全文。',
          kind === 'translate' ? 'The document is empty; nothing to translate.' : 'The document is empty; nothing to summarize.',
          locale,
        ),
      );
      return;
    }
    const label = t(kind === 'translate' ? '翻译全文' : '总结全文', kind === 'translate' ? 'Translate document' : 'Summarize document', locale);
    const chunks = splitMarkdownChunks(doc, 6000);
    this.host.toggleAi(true);
    this.panel.addUserMessage(label);
    this.panel.beginAssistantMessage();
    this.host.emit('ai-message', { role: 'user', content: label });
    const controller = new AbortController();
    this.abort = controller;
    const isActive = () => this.abort === controller;
    let finalText = '';
    try {
      const provider = resolveAiProvider(config.provider);
      const system = resolveAiSystemPrompt(config);
      const translated: string[] = [];
      const summaries: string[] = [];
      for (let i = 0; i < chunks.length; i++) {
        if (!isActive()) return;
        this.panel.setProgress?.(`${label} ${i + 1}/${chunks.length}`, i, chunks.length);
        const instruction =
          kind === 'translate'
            ? t(
                '翻译以下片段，严格保留原有 Markdown 结构、标题、列表、代码块、公式、链接与扩展语法，只输出译文。',
                'Translate the following fragment. Preserve Markdown structure, headings, lists, code blocks, math, links and custom syntax exactly; output only the translation.',
                locale,
              )
            : t(
                '用简洁要点总结以下片段，保留关键信息与 Markdown 结构，只输出总结内容。',
                'Summarize the following fragment concisely with key points, preserving Markdown structure; output only the summary.',
                locale,
              );
        const result = await provider.chat({
          config,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: `${instruction}\n\n${chunks[i]}` },
          ],
          signal: controller.signal,
        });
        if (!isActive()) return;
        const text = (result?.content || '').trim();
        if (!text) continue;
        if (kind === 'translate') translated.push(text);
        else summaries.push(text);
      }
      if (kind === 'translate') {
        finalText = translated.join('\n\n');
      } else if (summaries.length <= 1) {
        finalText = summaries[0] || '';
      } else {
        this.panel.setProgress?.(`${label} ${chunks.length}/${chunks.length}`, chunks.length - 1, chunks.length);
        const merged = await provider.chat({
          config,
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              content:
                t(
                  '以下是全文各部分的分段摘要，请合并为一份结构清晰、简洁的全文摘要，直接输出摘要正文：',
                  'Here are summaries of each part of the document. Merge them into one concise, well-structured summary. Output only the summary text:',
                  locale,
                ) +
                '\n\n' +
                summaries.join('\n\n'),
            },
          ],
          signal: controller.signal,
        });
        if (!isActive()) return;
        finalText = (merged?.content || '').trim() || summaries.join('\n\n');
      }
      if (!isActive()) return;
      if (finalText) {
        this.panel.appendAssistantChunk(finalText);
        this.host.emit('ai-stream', { content: finalText, delta: finalText });
      }
      this.panel.setProgress?.(null);
      this.panel.endAssistantMessage();
      this.history.push({ role: 'user', content: label }, { role: 'assistant', content: finalText });
      this.host.emit('ai-message', { role: 'assistant', content: finalText });
      this.persistSession();
    } catch (error) {
      if (!isActive()) return;
      if (isAbortLike(error)) this.panel.abort();
      else {
        const message = formatAiError(error, locale);
        this.panel.showError(message);
        this.host.emit('ai-error', { message });
      }
    } finally {
      if (this.abort === controller) this.abort = null;
      this.panel.setProgress?.(null);
    }
  }

  async generateDocumentMeta(kind: AiDocumentMetaKind): Promise<void> {
    const locale = this.host.getLocale();
    const prompt = PRESET_PROMPTS[kind][locale];
    const result = await this.send(prompt, { includeDocument: true, includeSelection: false }, false);
    if (!result) return;
    const clean = normalizeGeneratedMeta(kind, result);
    if (!clean) return;
    if (kind === 'title') this.host.setTitle?.(clean);
    else this.host.setAbstract?.(clean);
  }

  /** 右键菜单「AI 助手」子菜单的快捷动作（关闭自动工具调用，结果由用户点击应用） */
  async runPreset(kind: AiPresetKind): Promise<void> {
    const locale = this.host.getLocale();
    this.host.toggleAi(true);
    if (kind === 'title' || kind === 'abstract') {
      await this.generateDocumentMeta(kind);
      return;
    }
    if (kind === 'ask') {
      this.panel.focusInput(locale === 'en-US' ? 'About the selection: ' : '针对选中内容：');
      return;
    }
    if (kind === 'continue') {
      await this.send(PRESET_PROMPTS.continue[locale], { includeDocument: true, includeSelection: false }, false);
      return;
    }
    if (kind === 'summarize') {
      const hasSelection = Boolean(this.host.getSelection().text);
      await this.send(
        PRESET_PROMPTS[hasSelection ? 'summarizeSelection' : 'summarizeDocument'][locale],
        { includeDocument: !hasSelection, includeSelection: hasSelection },
        false,
      );
      return;
    }
    await this.send(PRESET_PROMPTS[kind][locale], { includeDocument: false, includeSelection: true }, false);
  }
}
