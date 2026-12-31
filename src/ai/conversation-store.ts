/**
 * AI 对话本地会话持久化（localStorage）：
 * - 保存当前会话的消息记录（面板展示用）与上下文历史（AiController 最近对话记忆）
 * - 读取时严格校验结构，损坏数据 / 非当前版本自动忽略
 * - 无 localStorage（SSR / 隐私模式 / 配额异常）时静默降级，不影响对话
 */
import type { InkMarkAiMessage } from '../types';
import { readStorageJson, removeStorageItem, writeStorageJson } from '../utils/storage';

export const AI_CONVERSATION_STORAGE_KEY = 'ink-mark:ai-conversation';
const STORAGE_VERSION = 1;
/** JS Date 可表示的最大时间戳（±8.64e15 ms） */
const MAX_DATE_TIMESTAMP = 8_640_000_000_000_000;

/** 校验并规范化消息/会话时间戳：仅接受正数、有限、可被 Date 表示的毫秒时间戳 */
export function normalizeMessageTimestamp(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_DATE_TIMESTAMP) return undefined;
  return Number.isNaN(new Date(value).getTime()) ? undefined : value;
}

/** AI 工具调用轨迹（助手消息内可展开查看参数与结果） */
export interface AiToolTrace {
  id: string;
  name: string;
  arguments: string;
  result?: string;
  error?: boolean;
}

export interface AiConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  /** 消息创建时间（毫秒时间戳，用于气泡下方时间展示） */
  createdAt?: number;
  /** 助手消息的思考过程（reasoning_content / reasoning） */
  reasoning?: string;
  /** 助手消息的工具调用轨迹 */
  toolSteps?: AiToolTrace[];
  done?: boolean;
}

export interface StoredAiConversation {
  version: 1;
  updatedAt: number;
  messages: AiConversationMessage[];
  history: InkMarkAiMessage[];
}

function isConversationRole(role: unknown): role is 'user' | 'assistant' {
  return role === 'user' || role === 'assistant';
}

function normalizeMessages(items: unknown): AiConversationMessage[] {
  if (!Array.isArray(items)) return [];
  const out: AiConversationMessage[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const msg = item as Partial<AiConversationMessage>;
    if (!isConversationRole(msg.role) || typeof msg.content !== 'string' || !msg.content.trim()) continue;
    const reasoning = typeof msg.reasoning === 'string' && msg.reasoning.trim() ? msg.reasoning : undefined;
    const createdAt = normalizeMessageTimestamp(msg.createdAt);
    const toolSteps = normalizeToolSteps(msg.toolSteps);
    out.push({
      role: msg.role,
      content: msg.content,
      ...(createdAt ? { createdAt } : {}),
      ...(reasoning ? { reasoning } : {}),
      ...(toolSteps.length ? { toolSteps } : {}),
      done: true,
    });
  }
  return out;
}

function normalizeToolSteps(value: unknown): AiToolTrace[] {
  if (!Array.isArray(value)) return [];
  const out: AiToolTrace[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const step = raw as Partial<AiToolTrace>;
    if (typeof step.name !== 'string' || !step.name.trim()) continue;
    out.push({
      id: typeof step.id === 'string' ? step.id : `tool-${out.length + 1}`,
      name: step.name,
      arguments: typeof step.arguments === 'string' ? step.arguments : '',
      ...(typeof step.result === 'string' ? { result: step.result } : {}),
      ...(step.error === true ? { error: true } : {}),
    });
  }
  return out.slice(0, 50);
}

function normalizeHistory(items: unknown): InkMarkAiMessage[] {
  if (!Array.isArray(items)) return [];
  const out: InkMarkAiMessage[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const msg = item as Partial<InkMarkAiMessage>;
    if (!isConversationRole(msg.role) || typeof msg.content !== 'string' || !msg.content.trim()) continue;
    out.push({ role: msg.role, content: msg.content });
  }
  return out;
}

/** 读取本地保存的会话；无记录 / 解析失败 / 结构非法返回 null */
export function loadAiConversation(storage?: Storage | null): StoredAiConversation | null {
  const parsed = readStorageJson(AI_CONVERSATION_STORAGE_KEY, storage);
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Partial<StoredAiConversation>;
  if (record.version !== STORAGE_VERSION) return null;
  const messages = normalizeMessages(record.messages);
  const history = normalizeHistory(record.history);
  if (!messages.length && !history.length) return null;
  return {
    version: STORAGE_VERSION,
    updatedAt: normalizeMessageTimestamp(record.updatedAt) ?? Date.now(),
    messages,
    history,
  };
}

/** 保存会话到 localStorage；失败（配额/隐私模式）时返回 false */
export function saveAiConversation(conversation: StoredAiConversation, storage?: Storage | null): boolean {
  return writeStorageJson(AI_CONVERSATION_STORAGE_KEY, conversation, storage);
}

/** 清除本地会话记录 */
export function clearAiConversation(storage?: Storage | null): void {
  removeStorageItem(AI_CONVERSATION_STORAGE_KEY, storage);
}
