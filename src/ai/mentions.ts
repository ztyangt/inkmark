/**
 * AI 上下文 @ 引用候选（纯函数）：
 * 从当前文档、选区、标题、摘要与顶层内容块生成可引用的上下文条目。
 */
import type { InkMarkAiMention } from '../types';
import { scanDocumentBlocks } from './document-blocks';

export const MAX_MENTION_CONTENT_CHARS = 12_000;
const MAX_MENTION_LABEL_PREVIEW = 36;

function clip(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

function compact(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function blockKindLabel(kind: string): string {
  switch (kind) {
    case 'paragraph':
      return '段落';
    case 'list':
      return '列表';
    case 'quote':
      return '引用';
    case 'callout':
      return '标注';
    case 'file':
      return '文件';
    case 'code':
      return '代码块';
    case 'diagram':
      return '图表';
    case 'math':
      return '公式';
    case 'table':
      return '表格';
    case 'image':
      return '图片';
    case 'video':
      return '视频';
    case 'hr':
      return '分隔线';
    case 'frontmatter':
      return 'Frontmatter';
    default:
      return '内容块';
  }
}

export interface MentionCandidateOptions {
  selection?: string;
  title?: string;
  abstract?: string;
  query?: string;
  limit?: number;
}

/** 根据当前文档与环境生成 @ 引用候选（按 query 不区分大小写过滤） */
export function buildAiMentionCandidates(doc: string, options: MentionCandidateOptions = {}): InkMarkAiMention[] {
  const source = typeof doc === 'string' ? doc : '';
  const candidates: InkMarkAiMention[] = [];
  const selection = (options.selection || '').trim();
  const title = (options.title || '').trim();
  const abstract = (options.abstract || '').trim();
  const fullDoc = source.trim();

  if (selection) {
    candidates.push({
      id: 'selection',
      label: '当前选区',
      kind: 'selection',
      content: selection.slice(0, MAX_MENTION_CONTENT_CHARS),
      detail: clip(compact(selection), MAX_MENTION_LABEL_PREVIEW),
    });
  }
  if (title) {
    candidates.push({
      id: 'title',
      label: '文章标题',
      kind: 'title',
      content: title.slice(0, MAX_MENTION_CONTENT_CHARS),
      detail: clip(title, MAX_MENTION_LABEL_PREVIEW),
    });
  }
  if (abstract) {
    candidates.push({
      id: 'abstract',
      label: '文章摘要',
      kind: 'abstract',
      content: abstract.slice(0, MAX_MENTION_CONTENT_CHARS),
      detail: clip(compact(abstract), MAX_MENTION_LABEL_PREVIEW),
    });
  }
  if (fullDoc) {
    candidates.push({
      id: 'document',
      label: '当前文档',
      kind: 'document',
      content: fullDoc.slice(0, MAX_MENTION_CONTENT_CHARS),
      detail: `全文约 ${fullDoc.length} 字符`,
    });
  }

  const blocks = scanDocumentBlocks(source);
  for (const block of blocks) {
    const a = source.slice(block.from, block.to).trim();
    if (!a) continue;
    if (block.kind === 'heading') {
      const level = block.level || 1;
      const headingTitle = block.title || clip(compact(a.replace(/^#{1,6}\s*/, '')), MAX_MENTION_LABEL_PREVIEW);
      candidates.push({
        id: `block-${block.index}`,
        label: `H${level} ${headingTitle}`,
        kind: 'heading',
        content: a.slice(0, MAX_MENTION_CONTENT_CHARS),
        detail: `第 ${block.startLine} 行 · 标题`,
      });
      continue;
    }
    if (block.kind === 'frontmatter' || block.kind === 'hr') continue;
    const label = `${blockKindLabel(block.kind)}：${clip(compact(block.preview), MAX_MENTION_LABEL_PREVIEW)}`;
    candidates.push({
      id: `block-${block.index}`,
      label,
      kind: 'block',
      content: a.slice(0, MAX_MENTION_CONTENT_CHARS),
      detail: `第 ${block.startLine}${block.endLine > block.startLine ? `-${block.endLine}` : ''} 行`,
    });
  }

  const query = (options.query || '').trim().toLowerCase();
  const filtered = query
    ? candidates.filter((item) => `${item.label} ${item.detail || ''} ${item.kind}`.toLowerCase().includes(query))
    : candidates;
  const limit = Math.max(1, Math.min(50, typeof options.limit === 'number' && Number.isFinite(options.limit) ? Math.trunc(options.limit) : 12));
  return filtered.slice(0, limit);
}

/** 将 @ 引用条目拼接为提示词上下文片段 */
export function formatAiMentionsForPrompt(mentions: InkMarkAiMention[]): string {
  if (!Array.isArray(mentions) || !mentions.length) return '';
  const blocks = mentions
    .filter((item) => item && typeof item.content === 'string' && item.content.trim())
    .map((item) => {
      const label = (item.label || item.id || '引用').replace(/"/g, "'");
      const content = item.content.slice(0, MAX_MENTION_CONTENT_CHARS);
      return `<mention kind="${item.kind}" label="${label}">\n${content}\n</mention>`;
    });
  if (!blocks.length) return '';
  return `\n\n【引用的内容】\n${blocks.join('\n')}`;
}
