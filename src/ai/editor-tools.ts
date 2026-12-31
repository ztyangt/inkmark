/**
 * 内置编辑器工具（OpenAI function calling 风格）：
 * 模型可按需读取文档/选区，或在用户开启 aiTools 时替换选区 / 插入光标 / 追加文末。
 * 只读模式下仅开放读取类工具；写入类工具调用在只读模式下返回错误 JSON。
 */
import type { InkMarkAiToolCall, InkMarkAiToolDefinition, InkMarkEmojiGroup } from '../types';
import { queryEmojiCatalog } from './emoji-catalog';
import {
  analyzeDocument,
  replaceDocumentContent,
  searchDocumentContent,
  tidyDocumentText,
} from './document-tools';
import {
  blockEditRange,
  parseBlockTarget,
  resolveDocumentBlock,
  scanDocumentBlocks,
} from './document-blocks';

export interface AiToolHost {
  isReadonly(): boolean;
  getMode(): 'live' | 'source' | 'reading';
  setMode(mode: 'live' | 'source' | 'reading'): void;
  getValue(): string;
  getSelection(): { from: number; to: number; text: string };
  replaceSelection(text: string): void;
  insertText(text: string): void;
  appendText(text: string): void;
  /** 可选：整篇替换文档（由编辑器 host 提供；空字符串表示清空全文） */
  replaceDocument?(content: string): void;
  /** 可选：按字符范围替换文档内容（由编辑器 host 提供） */
  replaceRange?(from: number, to: number, text: string): void;
  /** 可选：读写独立文章标题块 / 摘要区（由编辑器 host 提供） */
  getTitle?(): string;
  setTitle?(title: string): void;
  getAbstract?(): string;
  setAbstract?(abstract: string): void;
  /** 可选：当前配置的外部图片表情包分组（emojiGroups） */
  getEmojiGroups?(): InkMarkEmojiGroup[];
}

export interface AiToolExecutionResult {
  content: string;
  isError: boolean;
}

/** 单次工具返回的文档/选区最大字符数，避免大文档撑爆上下文 */
export const MAX_TOOL_TEXT_CHARS = 60_000;

const READ_TOOL_NAMES = new Set([
  'read_document',
  'read_selection',
  'read_document_title',
  'read_document_abstract',
  'search_document',
  'check_document',
  'list_document_blocks',
  'read_block',
  'list_emojis',
]);
const META_WRITE_TOOL_NAMES = new Set(['set_document_title', 'set_document_abstract']);
const WRITE_TOOL_NAMES = new Set([
  'replace_selection',
  'insert_at_cursor',
  'append_to_document',
  'replace_document',
  'replace_block',
  'replace_in_document',
  'tidy_document',
  ...META_WRITE_TOOL_NAMES,
]);
const MAX_LISTED_BLOCKS = 200;

const TOOL_DEFINITIONS: InkMarkAiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'read_document',
      description:
        'Read the current Markdown document content. Returns plain text (truncated to 60000 characters when longer). Use when the answer depends on document content not already provided.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_selection',
      description: 'Read the text currently selected in the editor. Returns an empty text when nothing is selected.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_document_title',
      description:
        'Read the independent document title block content (plain text, separate from the Markdown body). Use when the answer depends on or should reference the current article title. Returns { title, length, truncated }.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_document_abstract',
      description:
        'Read the independent document abstract block content (plain text, may be multiline, separate from the Markdown body). Use when the answer depends on or should reference the current abstract/summary. Returns { abstract, length, truncated }.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_document',
      description:
        'Search the document text and return matches with 1-based line/column, absolute offsets and line preview. Supports plain text (default) or regular expressions, case sensitivity and result limit. Use before replace_in_document or to locate content.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text or regular expression to search for.' },
          regex: { type: 'boolean', description: 'Treat query as a regular expression (default false).' },
          caseSensitive: { type: 'boolean', description: 'Case-sensitive search (default false).' },
          limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Maximum matches to return (default 50, max 200).' },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_document',
      description:
        'Check the document for structural issues: heading level jumps, duplicate or empty headings, empty link/image URLs, unclosed code fences and consecutive blank lines. Returns { issues: [{ severity, kind, line, message }], counts }.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_document_blocks',
      description:
        'List top-level content blocks of the document (headings, paragraphs, lists, quotes/callouts, file cards, code, tables, math, images, videos) with 0-based block index, kind, heading level/title, line range and a short preview. Use before read_block / replace_block to find the target block.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_block',
      description:
        'Read a specific top-level block by "index" (from list_document_blocks) or read an entire heading section by "heading" (matches a heading text, includes content until the next heading of the same or higher level). Returns the full Markdown content of the block/section.',
      parameters: {
        type: 'object',
        properties: {
          index: { type: 'integer', minimum: 0, description: '0-based block index from list_document_blocks.' },
          heading: { type: 'string', description: 'Heading text to match (exact or partial) for reading the whole section.' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_emojis',
      description:
        'List available emoji packs and their emoji entries: built-in glyph emojis (pack id "builtin", syntax @emoji[shortcode]) and custom image emoji packs configured via emojiGroups (syntax @emoji[name](url)). Returns pack summaries (id, name, kind, count, syntax) and matching emoji entries with a ready-to-use "markdown" field. Use the returned markdown directly when adding emojis to the document; do not guess emoji codes or image URLs. Supports filtering by pack and/or keyword and pagination.',
      parameters: {
        type: 'object',
        properties: {
          pack: {
            type: 'string',
            description: 'Emoji pack id or name filter (e.g. "builtin" or a custom pack id/name). Omit to query all packs.',
          },
          query: {
            type: 'string',
            description: 'Optional case-insensitive keywords matched against emoji name, shortcode/code, keywords, glyph and pack name.',
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 200,
            description: 'Maximum emoji entries to return (default 80, max 200).',
          },
          offset: {
            type: 'integer',
            minimum: 0,
            description: 'Number of matching emoji entries to skip for pagination (default 0).',
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'replace_selection',
      description: 'Replace the currently selected text in the editor with new Markdown text. Requires an active selection.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The replacement Markdown text.' },
        },
        required: ['text'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'insert_at_cursor',
      description: 'Insert Markdown text at the current cursor position in the editor.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The Markdown text to insert.' },
        },
        required: ['text'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'append_to_document',
      description: 'Append Markdown text to the end of the document.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The Markdown text to append.' },
        },
        required: ['text'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'replace_document',
      description:
        'Replace the ENTIRE document body with new Markdown content. Pass content: "" to clear the whole document. Use this to rewrite or clear the whole document directly — do NOT ask the user to press Ctrl+A / select all.',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'New Markdown content for the whole body. Empty string clears the document.' },
        },
        required: ['content'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'replace_block',
      description:
        'Replace a specific top-level block (by "index" from list_document_blocks) or an entire heading section (by "heading" text) with new Markdown content. Pass content: "" to delete the block/section. Heading sections include the heading line through the content before the next same-or-higher-level heading.',
      parameters: {
        type: 'object',
        properties: {
          index: { type: 'integer', minimum: 0, description: '0-based block index from list_document_blocks.' },
          heading: { type: 'string', description: 'Heading text to match (exact or partial) for replacing the whole section.' },
          content: {
            type: 'string',
            description: 'Replacement Markdown content; empty string deletes the block/section.',
          },
        },
        required: ['content'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'replace_in_document',
      description:
        'Find and replace text across the whole document. Plain text replacement is literal by default; set regex=true to use regular expressions (capture groups like $1 are supported in replacement). Requires user confirmation in the AI panel because it modifies the document in bulk.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text or regular expression to find.' },
          replacement: { type: 'string', description: 'Replacement text.' },
          regex: { type: 'boolean', description: 'Treat query as a regular expression (default false).' },
          caseSensitive: { type: 'boolean', description: 'Case-sensitive matching (default false).' },
          all: { type: 'boolean', description: 'Replace all occurrences (default true); set false to replace only the first.' },
        },
        required: ['query', 'replacement'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'tidy_document',
      description:
        'Tidy the whole document: Chinese/Latin typography spacing, trim trailing whitespace, collapse consecutive blank lines, pad tables with blank lines. Skips frontmatter, fenced code blocks and math blocks. Requires user confirmation in the AI panel.',
      parameters: {
        type: 'object',
        properties: {
          trimTrailing: { type: 'boolean', description: 'Remove trailing whitespace (default true).' },
          collapseBlank: { type: 'boolean', description: 'Collapse consecutive blank lines (default true).' },
          removeBlank: { type: 'boolean', description: 'Remove all non-protected blank lines (default false).' },
          chineseTypography: { type: 'boolean', description: 'Normalize Chinese/Latin spacing and punctuation spacing (default true).' },
          padTables: { type: 'boolean', description: 'Insert blank lines around tables (default true).' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_document_title',
      description: 'Set the independent document title block (not the Markdown body). Use when the user asks to generate or rewrite the document title.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'A concise document title in plain text (no markdown heading markers).' },
        },
        required: ['title'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_document_abstract',
      description: 'Set the independent document abstract block (plain text summary, may be multiline). Use when the user asks to summarize the document or write its abstract.',
      parameters: {
        type: 'object',
        properties: {
          abstract: { type: 'string', description: 'The abstract / summary text.' },
        },
        required: ['abstract'],
        additionalProperties: false,
      },
    },
  },
];

/** 当前可用的编辑器工具定义（只读模式过滤掉写入类工具） */
export function getEditorToolDefinitions(readonly: boolean): InkMarkAiToolDefinition[] {
  if (!readonly) return TOOL_DEFINITIONS;
  return TOOL_DEFINITIONS.filter((tool) => READ_TOOL_NAMES.has(tool.function.name));
}

export function isWriteToolName(name: string): boolean {
  return WRITE_TOOL_NAMES.has(name);
}

/** 判断工具调用是否需要用户在 AI 面板中二次确认（高风险/大范围修改） */
export function getToolConfirmation(name: string, args: Record<string, unknown>): { required: boolean; summary: string } {
  const content = typeof args.content === 'string' ? args.content : '';
  if (name === 'replace_document') {
    const preview = content.trim();
    return {
      required: true,
      summary: preview
        ? `重写整篇文档（约 ${preview.length} 字符）`
        : '清空整篇文档',
    };
  }
  if (name === 'replace_in_document') {
    const query = typeof args.query === 'string' ? args.query.slice(0, 60) : '';
    const replacement = typeof args.replacement === 'string' ? args.replacement.slice(0, 60) : '';
    return { required: true, summary: `批量替换文档内容：「${query}」→「${replacement}」` };
  }
  if (name === 'tidy_document') {
    return { required: true, summary: '整理整篇文档（排版 / 空行 / 表格）' };
  }
  if (name === 'replace_block') {
    const heading = typeof args.heading === 'string' ? args.heading.trim() : '';
    const target = heading ? `章节「${heading}」` : `内容块 #${typeof args.index === 'number' ? args.index : '?'}`;
    if (!content.trim()) return { required: true, summary: `删除${target}` };
    if (heading) return { required: true, summary: `替换整个${target}` };
  }
  return { required: false, summary: '' };
}

function errorResult(message: string): AiToolExecutionResult {
  return { content: JSON.stringify({ error: message }), isError: true };
}

function parseArguments(raw: string): { value?: Record<string, unknown>; error?: string } {
  if (!raw || !raw.trim()) return { value: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'Tool arguments must be a JSON object.' };
    }
    return { value: parsed as Record<string, unknown> };
  } catch {
    return { error: 'Invalid JSON in tool arguments.' };
  }
}

function truncateText(text: string): { content: string; truncated: boolean; totalLength: number } {
  if (text.length <= MAX_TOOL_TEXT_CHARS) return { content: text, truncated: false, totalLength: text.length };
  return {
    content: text.slice(0, MAX_TOOL_TEXT_CHARS),
    truncated: true,
    totalLength: text.length,
  };
}

/** 执行一次内置工具调用；结果序列化为 JSON 字符串返回给模型 */
export function executeEditorTool(call: InkMarkAiToolCall, host: AiToolHost): AiToolExecutionResult {
  const name = call.function?.name || '';
  const parsed = parseArguments(call.function?.arguments || '');
  if (parsed.error) return errorResult(parsed.error);
  const args = parsed.value || {};

  if (name === 'read_document') {
    const doc = truncateText(host.getValue());
    return {
      content: JSON.stringify({
        content: doc.content,
        length: doc.totalLength,
        truncated: doc.truncated,
      }),
      isError: false,
    };
  }

  if (name === 'read_selection') {
    const text = host.getSelection().text || '';
    const selected = truncateText(text);
    return {
      content: JSON.stringify({
        text: selected.content,
        selected: text.length > 0,
        truncated: selected.truncated,
      }),
      isError: false,
    };
  }

  if (name === 'read_document_title') {
    if (typeof host.getTitle !== 'function') return errorResult('Document title is not available in this context.');
    const raw = host.getTitle() || '';
    const title = truncateText(raw);
    return {
      content: JSON.stringify({ title: title.content, length: title.totalLength, truncated: title.truncated }),
      isError: false,
    };
  }

  if (name === 'read_document_abstract') {
    if (typeof host.getAbstract !== 'function') return errorResult('Document abstract is not available in this context.');
    const raw = host.getAbstract() || '';
    const abstract = truncateText(raw);
    return {
      content: JSON.stringify({ abstract: abstract.content, length: abstract.totalLength, truncated: abstract.truncated }),
      isError: false,
    };
  }

  if (name === 'search_document') {
    const search = searchDocumentContent(host.getValue(), typeof args.query === 'string' ? args.query : '', {
      regex: args.regex,
      caseSensitive: args.caseSensitive,
      limit: args.limit,
    });
    if (search.error) return errorResult(search.error);
    return { content: JSON.stringify(search.result), isError: false };
  }

  if (name === 'check_document') {
    const report = analyzeDocument(host.getValue());
    return {
      content: JSON.stringify({
        issueCount: report.issues.length,
        counts: report.counts,
        issues: report.issues.slice(0, 200),
        truncated: report.issues.length > 200,
      }),
      isError: false,
    };
  }

  if (name === 'list_document_blocks') {
    const doc = host.getValue();
    const blocks = scanDocumentBlocks(doc);
    const listed = blocks.slice(0, MAX_LISTED_BLOCKS).map((block) => ({
      index: block.index,
      kind: block.kind,
      ...(block.level ? { level: block.level } : {}),
      ...(block.title ? { title: block.title } : {}),
      lines: `${block.startLine}-${block.endLine}`,
      chars: block.to - block.from,
      preview: block.preview,
    }));
    return {
      content: JSON.stringify({
        totalBlocks: blocks.length,
        returned: listed.length,
        truncated: blocks.length > listed.length,
        blocks: listed,
      }),
      isError: false,
    };
  }

  if (name === 'read_block') {
    const target = parseBlockTarget({ index: args.index, heading: args.heading });
    if ('error' in target) return errorResult(target.error);
    const doc = host.getValue();
    const blocks = scanDocumentBlocks(doc);
    const found = resolveDocumentBlock(blocks, target.target);
    if ('error' in found) return errorResult(found.error);
    const { block, from, to, section, blockCount } = found.resolved;
    const content = doc.slice(from, to);
    const truncated = content.length > MAX_TOOL_TEXT_CHARS;
    return {
      content: JSON.stringify({
        index: block.index,
        kind: block.kind,
        ...(block.level ? { level: block.level } : {}),
        ...(block.title ? { title: block.title } : {}),
        section,
        blockCount,
        startLine: block.startLine,
        endLine: section
          ? block.startLine + content.split('\n').length - 1
          : block.endLine,
        length: content.length,
        truncated,
        content: truncated ? content.slice(0, MAX_TOOL_TEXT_CHARS) : content,
      }),
      isError: false,
    };
  }

  if (name === 'list_emojis') {
    const groups = typeof host.getEmojiGroups === 'function' ? host.getEmojiGroups() : [];
    const catalog = queryEmojiCatalog(groups, {
      pack: args.pack,
      query: args.query,
      limit: args.limit,
      offset: args.offset,
    });
    return { content: JSON.stringify(catalog), isError: false };
  }

  if (name === 'replace_document') {
    if (host.isReadonly()) return errorResult('The editor is read-only; write tools are disabled.');
    const rawContent = args.content;
    if (typeof rawContent !== 'string') {
      return errorResult('The "content" argument must be a string (use "" to clear the document).');
    }
    const content = rawContent.replace(/\r\n?/g, '\n').trim();
    if (host.getMode() === 'reading') host.setMode('live');
    if (typeof host.replaceDocument === 'function') {
      host.replaceDocument(content);
    } else if (typeof host.replaceRange === 'function') {
      host.replaceRange(0, host.getValue().length, content);
    } else {
      return errorResult('Whole-document editing is not available in this context.');
    }
    return {
      content: JSON.stringify({
        ok: true,
        action: 'replace_document',
        cleared: !content,
        length: content.length,
      }),
      isError: false,
    };
  }

  if (name === 'replace_in_document') {
    if (host.isReadonly()) return errorResult('The editor is read-only; write tools are disabled.');
    const doc = host.getValue();
    const replaced = replaceDocumentContent(doc, typeof args.query === 'string' ? args.query : '', typeof args.replacement === 'string' ? args.replacement : '', {
      regex: args.regex,
      caseSensitive: args.caseSensitive,
      all: args.all,
    });
    if (replaced.error) return errorResult(replaced.error);
    const replacements = replaced.replacements || 0;
    const changed = replacements > 0 && replaced.content !== undefined && replaced.content !== doc;
    if (changed) {
      if (host.getMode() === 'reading') host.setMode('live');
      if (typeof host.replaceRange === 'function') host.replaceRange(0, doc.length, replaced.content!);
      else if (typeof host.replaceDocument === 'function') host.replaceDocument(replaced.content!);
      else return errorResult('Whole-document editing is not available in this context.');
    }
    return {
      content: JSON.stringify({
        ok: true,
        action: 'replace_in_document',
        replacements,
        changed,
        length: (replaced.content ?? doc).length,
      }),
      isError: false,
    };
  }

  if (name === 'tidy_document') {
    if (host.isReadonly()) return errorResult('The editor is read-only; write tools are disabled.');
    const doc = host.getValue();
    const tidied = tidyDocumentText(doc, {
      trimTrailing: args.trimTrailing,
      collapseBlank: args.collapseBlank,
      removeBlank: args.removeBlank,
      chineseTypography: args.chineseTypography,
      padTables: args.padTables,
    });
    if (tidied.changed) {
      if (host.getMode() === 'reading') host.setMode('live');
      if (typeof host.replaceRange === 'function') host.replaceRange(0, doc.length, tidied.content);
      else if (typeof host.replaceDocument === 'function') host.replaceDocument(tidied.content);
      else return errorResult('Whole-document editing is not available in this context.');
    }
    return {
      content: JSON.stringify({
        ok: true,
        action: 'tidy_document',
        changed: tidied.changed,
        length: tidied.content.length,
      }),
      isError: false,
    };
  }

  if (name === 'replace_block') {
    if (host.isReadonly()) return errorResult('The editor is read-only; write tools are disabled.');
    if (typeof args.content !== 'string') {
      return errorResult('The "content" argument must be a string (use "" to delete the block/section).');
    }
    const target = parseBlockTarget({ index: args.index, heading: args.heading });
    if ('error' in target) return errorResult(target.error);
    if (typeof host.replaceRange !== 'function') {
      return errorResult('Block editing is not available in this context.');
    }
    const doc = host.getValue();
    const blocks = scanDocumentBlocks(doc);
    const found = resolveDocumentBlock(blocks, target.target);
    if ('error' in found) return errorResult(found.error);
    const { block, from, to, section, blockCount } = found.resolved;
    const edit = blockEditRange(doc, from, to, args.content);
    if (host.getMode() === 'reading') host.setMode('live');
    host.replaceRange(edit.from, edit.to, edit.insert);
    return {
      content: JSON.stringify({
        ok: true,
        action: edit.deleted ? 'delete_block' : 'replace_block',
        index: block.index,
        kind: block.kind,
        ...(block.title ? { title: block.title } : {}),
        section,
        blockCount,
        length: edit.insert.length,
      }),
      isError: false,
    };
  }

  if (META_WRITE_TOOL_NAMES.has(name)) {
    if (host.isReadonly()) return errorResult('The editor is read-only; write tools are disabled.');
    if (name === 'set_document_title') {
      const title = args.title;
      if (typeof title !== 'string' || !title.trim()) {
        return errorResult('The "title" argument must be a non-empty string.');
      }
      if (typeof host.setTitle !== 'function') return errorResult('Document title is not available in this context.');
      const clean = title.replace(/^#{1,6}\s+/, '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
      host.setTitle(clean);
      return { content: JSON.stringify({ ok: true, action: 'set_document_title', title: clean }), isError: false };
    }
    const abstract = args.abstract;
    if (typeof abstract !== 'string' || !abstract.trim()) {
      return errorResult('The "abstract" argument must be a non-empty string.');
    }
    if (typeof host.setAbstract !== 'function') return errorResult('Document abstract is not available in this context.');
    const clean = abstract.replace(/\r\n?/g, '\n').trim();
    host.setAbstract(clean);
    return { content: JSON.stringify({ ok: true, action: 'set_document_abstract', length: clean.length }), isError: false };
  }

  if (WRITE_TOOL_NAMES.has(name)) {
    if (host.isReadonly()) return errorResult('The editor is read-only; write tools are disabled.');
    const text = args.text;
    if (typeof text !== 'string' || !text.trim()) {
      return errorResult('The "text" argument must be a non-empty string.');
    }
    if (host.getMode() === 'reading') host.setMode('live');
    if (name === 'replace_selection') {
      const selection = host.getSelection();
      if (!selection.text) {
        return errorResult(
          'No text is selected. Use replace_document for the whole document, replace_block for a specific block/section, or insert_at_cursor / append_to_document instead.',
        );
      }
      host.replaceSelection(text);
      return {
        content: JSON.stringify({ ok: true, action: 'replace_selection', replacedLength: selection.text.length }),
        isError: false,
      };
    }
    if (name === 'insert_at_cursor') {
      host.insertText(text);
      return { content: JSON.stringify({ ok: true, action: 'insert_at_cursor', length: text.length }), isError: false };
    }
    host.appendText(text);
    return { content: JSON.stringify({ ok: true, action: 'append_to_document', length: text.length }), isError: false };
  }

  return errorResult(`Unknown tool: ${name}`);
}
