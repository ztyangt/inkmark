/**
 * Markdown 阅读模式渲染器
 * - markdown-it + 脚注 + 自定义插件（数学公式 / 双链 / 嵌入 / Callout / 任务列表 / 高亮）
 * - KaTeX MathML 输出（零额外字体/CSS 依赖，适合 Shadow DOM 与库分发）
 * - highlight.js 代码高亮（仅在包含代码块时使用）
 * - DOMPurify 清洗，防止 XSS
 */
import MarkdownIt from 'markdown-it';
import type { MarkdownIt as MarkdownItType } from 'markdown-it';
import type {
  Env,
  MarkdownItOptions,
  Renderer,
  StateBlock,
  StateCore,
  StateInline,
  Token,
} from 'markdown-it';

type MarkdownItInstance = InstanceType<typeof MarkdownIt>;

/** markdown-it 渲染 env 的内部扩展字段 */
type RenderEnv = Env & {
  options?: RenderMarkdownOptions;
  __usedSlugs?: Set<string>;
};
import footnote from 'markdown-it-footnote';
import katex from 'katex';
import DOMPurify from 'dompurify';
import type {
  InkMarkCustomBlockDefinition,
  InkMarkCustomBlockRenderContext,
  InkMarkEditorApi,
  InkMarkEmbedResult,
  InkMarkFileResult,
  InkMarkHeading,
  InkMarkLocale,
} from '../types';
import { escapeHtml } from '../utils/dom';
import { codeCopyButtonHtml, codeLangLabel, highlightCodeHtml } from '../utils/code';
import { extractFrontmatter, extractHeadings, slugify, stripInlineMarkdown } from '../utils/markdown-text';
import { renderMermaidIn, detectDiagramLang } from './mermaid';
import { parseHighlightContent } from '../utils/highlight';
import { parseEmojiDirectiveAt, type ParsedEmojiDirective } from '../utils/emoji';
import { reportError } from '../utils/errors';
import { collectCustomBlockSanitizeAllowlist, matchCustomBlockAt } from '../utils/custom-block';
import { imageEmptyLabel } from '../utils/image-block';
import {
  calloutDefaultTitle,
  calloutIconSvg,
  normalizeCalloutType,
} from '../utils/callout';
import {
  FILE_BLOCK_LINE_RE,
  fileIconSvg,
  fileKindLabel,
  fileMetaText,
  parseFileBlockContent,
  resolveFileBlock,
} from '../utils/file';
import {
  parseVideoDirectiveLine,
  resolveVideoBlock,
  VIDEO_DIRECTIVE_LINE_RE,
  videoEmptyLabel,
} from '../utils/video';

/* ------------------------------------------------------------------ */
/* KaTeX 缓存与渲染                                                     */
/* ------------------------------------------------------------------ */

const katexCache = new Map<string, string>();
const KATEX_CACHE_LIMIT = 300;

/** 渲染 KaTeX 公式为 HTML（MathML 模式，无外部字体依赖） */
export function renderKatex(tex: string, displayMode = false): string {
  const key = `${displayMode ? 'D' : 'I'}::${tex}`;
  const cached = katexCache.get(key);
  if (cached) return cached;
  let html: string;
  try {
    html = katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'mathml',
      trust: false,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    html = `<span class="ink-math-error" title="${escapeHtml(msg)}">${escapeHtml(tex)}</span>`;
  }
  if (katexCache.size >= KATEX_CACHE_LIMIT) {
    const first = katexCache.keys().next().value;
    if (first !== undefined) katexCache.delete(first);
  }
  katexCache.set(key, html);
  return html;
}

/* ------------------------------------------------------------------ */
/* Markdown 渲染选项                                                    */
/* ------------------------------------------------------------------ */

export interface RenderMarkdownOptions {
  highlightCode?: boolean;
  resolveEmbed?: (target: string) => InkMarkEmbedResult | null | undefined;
  resolveLink?: (target: string) => string | null | undefined;
  /** 文件块 / 视频块解析回调（用于 `> [!FILE]` 或 `@video` 无地址/纯标题时解析地址 / 名称 / 大小） */
  resolveFile?: (target: string) => InkMarkFileResult | string | null | undefined;
  /** 界面语言（影响文件卡片类型名称） */
  locale?: string;
  /** 是否把 frontmatter 渲染为属性卡片（默认 true） */
  frontmatter?: boolean;
  /** 分块渲染时跨块共享的标题锚点去重集合（内部使用） */
  __usedSlugs?: Set<string>;
  /** @internal 当前渲染对应的编辑器 API（供自定义块渲染上下文使用） */
  __editor?: InkMarkEditorApi;
  /** @internal 当前文档是否只读 */
  __readOnly?: boolean;
  /** @internal 按文档偏移替换一段源码（自定义块 context.update） */
  __updateSource?: (from: number, to: number, text: string) => void;
  /** @internal 请求重新渲染自定义块 */
  __refreshCustomBlocks?: () => void;
  /** @internal 大文档分块渲染时当前分块在全文中的字符偏移 */
  __sourceOffset?: number;
  /** @internal 大文档分块渲染时当前分块在全文中的行偏移 */
  __sourceLineOffset?: number;
  /** @internal 已注册的自定义块定义（大文档分块时避免从块中间切开） */
  __customBlocks?: readonly InkMarkCustomBlockDefinition[];
}

interface CustomBlockTokenMeta {
  name: string;
  source: string;
  from: number;
  to: number;
  line: number;
  endLine: number;
}

interface CustomBlockLineInfo {
  lines: string[];
  /** offsets[i] 为第 i 行起始偏移；offsets[lines.length] 为全文长度 + 1（超出末尾） */
  offsets: number[];
}

/** 为独立渲染器注册自定义块的 markdown-it block rule 与渲染规则 */
function registerCustomBlockRules(md: MarkdownItInstance, defs: readonly InkMarkCustomBlockDefinition[]): void {
  if (!defs.length) return;
  const byName = new Map(defs.map((def) => [def.name, def] as const));
  const lineCache = new WeakMap<object, CustomBlockLineInfo>();
  const getLines = (state: StateBlock): CustomBlockLineInfo => {
    let info = lineCache.get(state);
    if (!info) {
      const lines = state.src.split('\n');
      const offsets = new Array<number>(lines.length + 1);
      let offset = 0;
      for (let i = 0; i < lines.length; i++) {
        offsets[i] = offset;
        offset += lines[i].length + 1;
      }
      offsets[lines.length] = offset;
      info = { lines, offsets };
      lineCache.set(state, info);
    }
    return info;
  };

  defs.forEach((def, index) => {
    md.block.ruler.before(
      'blockquote',
      `ink_custom_block_${index}`,
      (state: StateBlock, startLine: number, endLine: number, silent: boolean) => {
        // 自定义块只在顶层匹配，避免与列表/引用等嵌套容器内的原始行文本不一致
        if (state.level > 0) return false;
        const info = getLines(state);
        const match = matchCustomBlockAt([def], info.lines, startLine);
        if (!match) return false;
        const lastLine = match.endLine;
        if (lastLine >= endLine) return false;
        if (silent) return true;
        const renderOptions = ((state.env as RenderEnv | undefined)?.options ?? {}) as RenderMarkdownOptions;
        const charBase = renderOptions.__sourceOffset ?? 0;
        const lineBase = renderOptions.__sourceLineOffset ?? 0;
        const localFrom = info.offsets[startLine];
        const localTo = info.offsets[lastLine] + info.lines[lastLine].length;
        const token = state.push('ink_custom_block', '', 0);
        token.block = true;
        token.map = [startLine, lastLine + 1];
        const meta: CustomBlockTokenMeta = {
          name: def.name,
          source: state.src.slice(localFrom, localTo),
          from: charBase + localFrom,
          to: charBase + localTo,
          line: lineBase + startLine,
          endLine: lineBase + lastLine,
        };
        token.meta = { ...meta };
        state.line = lastLine + 1;
        return true;
      },
      { alt: ['paragraph', 'reference', 'blockquote', 'list'] },
    );
  });

  md.renderer.rules.ink_custom_block = (
    tokens: Token[],
    idx: number,
    _options: MarkdownItOptions,
    env: RenderEnv = {},
  ) => {
    const meta = tokens[idx].meta as CustomBlockTokenMeta | null;
    const def = meta ? byName.get(meta.name) : undefined;
    if (!meta || !def) return '';
    const renderOptions: RenderMarkdownOptions = env.options || {};
    const locale = (renderOptions.locale || 'zh-CN') as InkMarkLocale;
    const lines = meta.source.split('\n');
    let html = '';
    try {
      const renderer = def.renderReading || def.render;
      if (!renderer) return '';
      const context: InkMarkCustomBlockRenderContext = {
        name: def.name,
        source: meta.source,
        lines,
        body: lines.slice(1).join('\n'),
        from: meta.from,
        to: meta.to,
        line: meta.line,
        endLine: meta.endLine,
        mode: 'reading',
        locale,
        readOnly: Boolean(renderOptions.__readOnly),
        editor: renderOptions.__editor,
        update: (nextSource) => {
          if (typeof nextSource === 'string') renderOptions.__updateSource?.(meta.from, meta.to, nextSource);
        },
        refresh: () => renderOptions.__refreshCustomBlocks?.(),
      };
      const out = renderer(context);
      if (typeof out === 'string') html = out;
      else if (out && typeof out === 'object' && 'outerHTML' in out) html = String(out.outerHTML);
    } catch (error) {
      reportError(`custom block "${def.name}" reading render`, error);
      const message = error instanceof Error ? error.message : String(error);
      html = `<span class="ink-custom-block-error">${escapeHtml(message)}</span>`;
    }
    return `<div class="ink-custom-block" data-custom-block="${escapeAttr(def.name)}">${html}</div>`;
  };
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/\n/g, ' ');
}

/** 仅允许安全 URL 协议 */
function safeUrl(value: string): string {
  const url = value.trim();
  if (/^\s*javascript:/i.test(url) || /^\s*vbscript:/i.test(url)) return '#';
  if (/^\s*data:(?!image\/|video\/|audio\/)/i.test(url)) return '#';
  return url;
}

function resolveImageSrc(src: string, options: RenderMarkdownOptions): string {
  if (/^(https?:|data:|blob:|\/\/)/i.test(src)) return safeUrl(src);
  const resolved = options.resolveLink?.(src);
  return safeUrl(resolved || src);
}

const IMAGE_EMPTY_ICON =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="9" cy="10" r="1.8"></circle><path d="m21 16-5-5L5 20"></path></svg>';

/* ------------------------------------------------------------------ */
/* markdown-it 实例与自定义插件                                          */
/* ------------------------------------------------------------------ */

function createMarkdownIt(): MarkdownItInstance {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    breaks: false,
    typographer: false,
  });

  md.use(footnote as (md: MarkdownItInstance) => void);

  /* ---------- 数学块 $$...$$ / \[...\]（开定界符必须独占一行；未闭合不渲染为公式块） ---------- */
  md.block.ruler.before(
    'fence',
    'ink_math_block',
    (state: StateBlock, startLine: number, endLine: number, silent: boolean) => {
      const start = state.bMarks[startLine] + state.tShift[startLine];
      const max = state.eMarks[startLine];
      const firstLine = state.src.slice(start, max);
      const openMatch = firstLine.match(/^(\s{0,3}(?:(?:>[ \t]?)+[ \t]*)?)(\$\$|\\\[)[ \t]*$/);
      if (!openMatch) return false;
      const closeToken = openMatch[2] === '$$' ? '$$' : '\\]';
      if (silent) return true;
      let content = '';
      let nextLine = startLine + 1;
      let closed = false;
      while (nextLine < endLine) {
        const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
        const lineEnd = state.eMarks[nextLine];
        const rawLine = state.src.slice(lineStart, lineEnd);
        const quoteMatch = rawLine.match(/^(\s{0,3}(?:>[ \t]?)+)(.*)$/);
        const line = quoteMatch ? quoteMatch[2] : rawLine;
        const trimmedEnd = line.replace(/[ \t]+$/, '');
        if (trimmedEnd.endsWith(closeToken)) {
          const closeIndex = trimmedEnd.length - closeToken.length;
          content += '\n' + trimmedEnd.slice(0, closeIndex);
          closed = true;
          break;
        }
        content += '\n' + line;
        nextLine++;
      }
      if (!closed) return false;
      const token = state.push('math_block', 'math', 0);
      token.block = true;
      token.content = content.trim();
      token.map = [startLine, Math.min(nextLine + 1, endLine)];
      state.line = Math.min(nextLine + 1, endLine);
      return true;
    },
  );

  /* ---------- 行内数学 $...$ / $$...$$ 与 \(...\)（注册在 escape 之前以识别反斜杠定界符） ---------- */
  md.inline.ruler.before('escape', 'ink_math_inline', (state: StateInline, silent: boolean) => {
    const src: string = state.src;
    const pos: number = state.pos;
    if (src[pos] === '\\' && src[pos + 1] === '(') {
      if (/\s/.test(src[pos + 2] || '') || pos + 2 >= state.posMax) return false;
      let end = pos + 2;
      while (end < state.posMax) {
        if (src[end] === '\\') {
          if (src[end + 1] === ')' && end !== pos + 2) {
            if (!silent) {
              const token = state.push('math_inline', 'math', 0);
              token.content = src.slice(pos + 2, end);
              token.markup = '\\(';
            }
            state.pos = end + 2;
            return true;
          }
          end++;
        }
        if (src[end] === '\n') break;
        end++;
      }
      return false;
    }
    if (src.charCodeAt(pos) !== 0x24 /* $ */) return false;
    const double = src.charCodeAt(pos + 1) === 0x24;
    const markLen = double ? 2 : 1;
    if (/\s/.test(src[pos + markLen] || '')) return false;
    let end = pos + markLen;
    while (end < state.posMax) {
      const ch = src[end];
      if (ch === '\\') {
        end += 2;
        continue;
      }
      if (ch === '$') {
        if (double) {
          if (src[end + 1] === '$' && end > pos + markLen) {
            if (!silent) {
              const token = state.push('math_inline', 'math', 0);
              token.content = src.slice(pos + 2, end);
              token.markup = '$$';
            }
            state.pos = end + 2;
            return true;
          }
        } else {
          const prev = src[end - 1];
          const next = src[end + 1] || '';
          if (prev !== ' ' && prev !== '\t' && prev !== '\n' && next !== '$' && /\S/.test(prev)) {
            if (!silent) {
              const token = state.push('math_inline', 'math', 0);
              token.content = src.slice(pos + 1, end);
              token.markup = '$';
            }
            state.pos = end + 1;
            return true;
          }
        }
      }
      if (ch === '\n') break;
      end++;
    }
    return false;
  });

  /* ---------- 双链 / 嵌入 [[...]] ![[...]] ---------- */
  md.inline.ruler.before('link', 'ink_wikilink', (state: StateInline, silent: boolean) => {
    const src: string = state.src;
    const pos: number = state.pos;
    const isEmbed = src.startsWith('![[', pos);
    if (!isEmbed && !src.startsWith('[[', pos)) return false;
    const start = pos + (isEmbed ? 3 : 2);
    const close = src.indexOf(']]', start);
    if (close < 0 || close > state.posMax) return false;
    const rawInner = src.slice(start, close);
    if (!rawInner.trim() || rawInner.includes('\n')) return false;
    const pipe = rawInner.indexOf('|');
    const targetPart = (pipe >= 0 ? rawInner.slice(0, pipe) : rawInner).trim();
    const alias = (pipe >= 0 ? rawInner.slice(pipe + 1) : rawInner).trim();
    if (!targetPart) return false;
    if (!silent) {
      const token = state.push(isEmbed ? 'wikiembed' : 'wikilink', '', 0);
      token.meta = { target: targetPart, alias, embed: isEmbed };
      token.markup = isEmbed ? '![[' : '[[';
    }
    state.pos = close + 2;
    return true;
  });

  /* ---------- 表情指令 @emoji[code] / @emoji[名称](图片地址) ---------- */
  md.inline.ruler.before('link', 'ink_emoji', (state: StateInline, silent: boolean) => {
    if (state.src.charCodeAt(state.pos) !== 0x40 /* @ */) return false;
    const parsed = parseEmojiDirectiveAt(state.src, state.pos, state.posMax);
    if (!parsed) return false;
    if (!silent) {
      const token = state.push('ink_emoji', '', 0);
      token.markup = '@emoji';
      token.content = parsed.kind === 'glyph' ? parsed.glyph || '' : parsed.name;
      token.meta = { ...parsed };
    }
    state.pos = parsed.end;
    return true;
  });

  /* ---------- 高亮 ==text== ---------- */
  md.inline.ruler.before('emphasis', 'ink_highlight', (state: StateInline, silent: boolean) => {
    const src: string = state.src;
    const pos: number = state.pos;
    if (!src.startsWith('==', pos)) return false;
    const close = src.indexOf('==', pos + 2);
    if (close < 0 || close > state.posMax) return false;
    const content = src.slice(pos + 2, close);
    if (!content.trim() || content.includes('\n')) return false;
    if (!silent) {
      const parsed = parseHighlightContent(content);
      const token = state.push('mark', 'mark', 0);
      token.content = parsed.text;
      token.meta = { highlightColor: parsed.color };
      token.markup = '==';
    }
    state.pos = close + 2;
    return true;
  });

  /* ---------- 上标 ^text^ / 下标 ~text~ ---------- */
  md.inline.ruler.before('emphasis', 'ink_superscript', (state: StateInline, silent: boolean) => {
    const src: string = state.src;
    const pos: number = state.pos;
    if (src[pos] !== '^') return false;
    const close = src.indexOf('^', pos + 1);
    if (close < 0 || close > state.posMax) return false;
    const content = src.slice(pos + 1, close);
    if (!content.trim() || content.includes('\n')) return false;
    if (!silent) {
      const token = state.push('ink_sup', 'sup', 0);
      token.content = content;
      token.markup = '^';
    }
    state.pos = close + 1;
    return true;
  });

  md.inline.ruler.before('emphasis', 'ink_subscript', (state: StateInline, silent: boolean) => {
    const src: string = state.src;
    const pos: number = state.pos;
    if (src[pos] !== '~' || src[pos + 1] === '~') return false;
    const close = src.indexOf('~', pos + 1);
    if (close < 0 || close > state.posMax) return false;
    if (src[close + 1] === '~') return false;
    const content = src.slice(pos + 1, close);
    if (!content.trim() || content.includes('\n')) return false;
    if (!silent) {
      const token = state.push('ink_sub', 'sub', 0);
      token.content = content;
      token.markup = '~';
    }
    state.pos = close + 1;
    return true;
  });

  /* ---------- 目录 [TOC] / [[toc]] ---------- */
  md.block.ruler.before('paragraph', 'ink_toc', (state: StateBlock, startLine: number, _endLine: number, silent: boolean) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const max = state.eMarks[startLine];
    const line = state.src.slice(start, max).trim();
    if (!/^(?:\[TOC\]|\[\[toc\]\])$/i.test(line)) return false;
    if (silent) return true;
    const token = state.push('ink_toc', 'div', 0);
    token.block = true;
    token.content = line;
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  });

  /* ---------- 文件块：> [!FILE] [文件名](下载地址) / 文件名 | 地址 / 纯文件名 ---------- */
  md.block.ruler.before('blockquote', 'ink_file', (state: StateBlock, startLine: number, _endLine: number, silent: boolean) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const max = state.eMarks[startLine];
    const line = state.src.slice(start, max);
    const match = line.match(FILE_BLOCK_LINE_RE);
    if (!match) return false;
    if (silent) return true;
    const token = state.push('ink_file', 'div', 0);
    token.block = true;
    token.content = match[1].trim();
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  });

  /* ---------- 视频块：@video[标题](视频地址)（推荐指令语法） ---------- */
  md.block.ruler.before('paragraph', 'ink_video_directive', (state: StateBlock, startLine: number, _endLine: number, silent: boolean) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const max = state.eMarks[startLine];
    const line = state.src.slice(start, max);
    if (!VIDEO_DIRECTIVE_LINE_RE.test(line)) return false;
    const parsed = parseVideoDirectiveLine(line);
    if (!parsed) return false;
    if (silent) return true;
    const token = state.push('ink_video', 'div', 0);
    token.block = true;
    token.content = '';
    token.meta = { videoDirective: parsed };
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  });

  /* ---------- Callout：> [!NOTE] 标题 ---------- */
  md.core.ruler.before('inline', 'ink_callouts', (state: StateCore) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'blockquote_open') continue;
      const paraOpen = tokens[i + 1];
      const inline = tokens[i + 2];
      if (!paraOpen || !inline) continue;
      if (paraOpen.type !== 'paragraph_open' || inline.type !== 'inline') continue;
      // 注意：inline.content 可能包含多行（标题行 + 正文行），不能用 $ 匹配整段
      const match = inline.content.match(/^\[!([A-Za-z0-9_-]+)\]([+-]?)[ \t]*([^\n]*)([\s\S]*)$/);
      if (!match) continue;
      const rawType = match[1].toLowerCase();
      // 已移除旧视频块语法 `> [!VIDEO] ...` 兼容：按普通引用块显示；
      // 文件块由 ink_file block rule 处理，不再落入 Callout
      if (rawType === 'video' || rawType === 'file') continue;
      const type = normalizeCalloutType(rawType);
      const rawTitle = match[3].trim();
      tokens[i].meta = {
        callout: true,
        calloutType: type,
        calloutRawType: rawType,
        calloutTitle: rawTitle,
        calloutFold: match[2],
      };
      // 标题已进入 Callout 头部，正文只保留后续行
      inline.content = (match[4] || '').replace(/^\n/, '');
    }
    return true;
  });

  /* ---------- 任务列表 - [ ] / - [x] ---------- */
  md.core.ruler.before('inline', 'ink_task_strip', (state: StateCore) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type !== 'inline') continue;
      let listItem: Token | null = null;
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
        if (tokens[j].type === 'list_item_open') {
          listItem = tokens[j];
          break;
        }
      }
      if (!listItem) continue;
      const m = tok.content.match(/^\[([ xX])\]\s+/);
      if (!m) continue;
      const checked = m[1].toLowerCase() === 'x';
      tok.meta = { ...(tok.meta || {}), task: true, checked };
      tok.content = tok.content.slice(m[0].length);
      listItem.attrJoin('class', checked ? 'ink-task-item ink-task-done' : 'ink-task-item');
    }
    return true;
  });

  md.core.ruler.after('inline', 'ink_task_render', (state: StateCore) => {
    for (const tok of state.tokens) {
      if (tok.type !== 'inline' || !tok.meta?.task) continue;
      const checkbox = new state.Token('html_inline', '', 0);
      checkbox.content = `<input class="ink-task-checkbox" type="checkbox" disabled aria-label="task"${
        tok.meta.checked ? ' checked' : ''
      }> `;
      tok.children = [checkbox, ...(tok.children || [])];
    }
    return true;
  });

  /* ---------- 渲染规则 ---------- */

  md.renderer.rules.heading_open = (tokens: Token[], idx: number, options: MarkdownItOptions, env: RenderEnv = {}, self: Renderer) => {
    const inline = tokens[idx + 1];
    const text = stripInlineMarkdown(inline?.content || '');
    const used: Set<string> = env.__usedSlugs || (env.__usedSlugs = new Set());
    const id = slugify(text, used);
    tokens[idx].attrSet('id', id);
    return self.renderToken(tokens, idx, options as Required<MarkdownItOptions>);
  };

  md.renderer.rules.link_open = (tokens: Token[], idx: number, options: MarkdownItOptions) => {
    const href = String(tokens[idx].attrGet('href') ?? '');
    if (/^https?:/i.test(href)) {
      tokens[idx].attrSet('target', '_blank');
      tokens[idx].attrSet('rel', 'noopener noreferrer');
    }
    return md.renderer.renderToken(tokens, idx, options as Required<MarkdownItOptions>);
  };

  md.renderer.rules.image = (tokens: Token[], idx: number, _options: MarkdownItOptions, env: RenderEnv = {}) => {
    const token = tokens[idx];
    const src = String(token.attrGet('src') ?? '');
    const alt = token.content || '';
    const title = String(token.attrGet('title') ?? '');
    const options: RenderMarkdownOptions = env.options || {};
    if (!src.trim()) {
      const label = imageEmptyLabel(options.locale || 'zh-CN');
      return `<span class="ink-image-empty-inline" role="img" aria-label="${escapeAttr(alt || label)}"><span class="ink-image-empty-inline-icon">${IMAGE_EMPTY_ICON}</span><span>${escapeHtml(
        label,
      )}</span></span>`;
    }
    const resolved = resolveImageSrc(src, options);
    return `<img class="ink-image" data-ink-lightbox src="${escapeAttr(resolved)}" alt="${escapeAttr(alt)}"${
      title ? ` title="${escapeAttr(title)}"` : ''
    } loading="lazy" decoding="async">`;
  };

  md.renderer.rules.blockquote_open = (tokens: Token[], idx: number) => {
    const meta = tokens[idx].meta as {
      callout?: boolean;
      calloutType?: string;
      calloutTitle?: string;
      calloutFold?: string;
    } | null;
    if (meta?.callout) {
      const type = meta.calloutType || 'note';
      const icon = calloutIconSvg(type);
      const title = meta.calloutTitle || calloutDefaultTitle(type);
      const folded = meta.calloutFold === '-';
      return `<blockquote class="ink-callout ink-callout-${escapeAttr(type)}${
        folded ? ' ink-callout-folded' : ''
      }" data-callout="${escapeAttr(type)}" data-callout-fold="${escapeAttr(meta.calloutFold || '')}"><div class="ink-callout-title"><span class="ink-callout-icon">${icon}</span><span class="ink-callout-title-text">${escapeHtml(
        title,
      )}</span></div>`;
    }
    return '<blockquote>';
  };

  md.renderer.rules.ink_file = (tokens: Token[], idx: number, _options: MarkdownItOptions, env: RenderEnv = {}) => {
    const options: RenderMarkdownOptions = env.options || {};
    const parsed = parseFileBlockContent(tokens[idx].content || '');
    const info = resolveFileBlock(parsed, options.resolveFile);
    const locale = options.locale || 'zh-CN';
    const isEn = locale.toLowerCase().startsWith('en');
    const downloadTitle = isEn ? 'Download file' : '下载文件';
    const copyTitle = isEn ? 'Copy link' : '复制下载链接';
    const downloadIcon =
      '<svg class="ink-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"></path><path d="m7 10 5 5 5-5"></path><path d="M5 21h14"></path></svg>';
    const copyIcon =
      '<svg class="ink-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="8" height="9" rx="1"></rect><path d="M3 11V2h8"></path></svg>';
    const actions = info.url
      ? `<button type="button" class="ink-file-btn ink-file-download" data-file-action="download" title="${downloadTitle}" aria-label="${downloadTitle}">${downloadIcon}</button>` +
        `<button type="button" class="ink-file-btn ink-file-copy" data-file-action="copy" title="${copyTitle}" aria-label="${copyTitle}">${copyIcon}</button>`
      : '';
    const label = `${info.name} · ${fileKindLabel(info.kind, locale)}`;
    return (
      `<div class="ink-file-card" role="group" data-file-type="${escapeAttr(info.kind)}" data-file-name="${escapeAttr(
        info.name,
      )}" data-file-url="${escapeAttr(info.url)}" data-file-target="${escapeAttr(
        info.target,
      )}" data-file-ext="${escapeAttr(info.ext)}" aria-label="${escapeAttr(label)}">` +
      `<span class="ink-file-icon" data-file-type="${escapeAttr(info.kind)}">${fileIconSvg(info.kind)}</span>` +
      `<span class="ink-file-info"><span class="ink-file-name" title="${escapeAttr(info.name)}">${escapeHtml(
        info.name,
      )}</span><span class="ink-file-meta">${escapeHtml(fileMetaText(info, locale))}</span></span>` +
      `<span class="ink-file-actions">${actions}</span></div>`
    );
  };

  md.renderer.rules.ink_video = (tokens: Token[], idx: number, _options: MarkdownItOptions, env: RenderEnv = {}) => {
    const options: RenderMarkdownOptions = env.options || {};
    const directive = (tokens[idx].meta as { videoDirective?: { name: string; url: string } } | null)?.videoDirective;
    const info = resolveVideoBlock(directive || { name: '', url: '' }, options.resolveFile);
    const locale = options.locale || 'zh-CN';
    const isEn = locale.toLowerCase().startsWith('en');
    const label = `${info.name} · ${isEn ? 'Video block' : '视频块'}`;
    const attrs = `data-video-name="${escapeAttr(info.name)}" data-video-url="${escapeAttr(
      info.url,
    )}" data-video-target="${escapeAttr(info.target)}" data-video-ext="${escapeAttr(info.ext)}"`;
    if (!info.url) {
      const emptyIcon =
        '<svg class="ink-icon" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="2"></rect><path d="m16 9.5 5-3v11l-5-3z"></path></svg>';
      return (
        `<figure class="ink-video-block is-empty" role="group" aria-label="${escapeAttr(label)}" ${attrs}>` +
        `<div class="ink-video-frame"><div class="ink-video-empty"><span class="ink-video-empty-icon">${emptyIcon}</span><span>${escapeHtml(
          videoEmptyLabel(locale),
        )}</span></div></div></figure>`
      );
    }
    return (
      `<figure class="ink-video-block" role="group" aria-label="${escapeAttr(label)}" ${attrs}>` +
      `<div class="ink-video-frame"><ink-video-player locale="${escapeAttr(locale)}"><video class="ink-video-player" controls preload="metadata" playsinline src="${escapeAttr(
        info.url,
      )}" title="${escapeAttr(info.name)}"></video></ink-video-player></div></figure>`
    );
  };

  md.renderer.rules.ink_emoji = (tokens: Token[], idx: number, _o: MarkdownItOptions, env: RenderEnv = {}) => {
    const meta = (tokens[idx].meta || {}) as unknown as ParsedEmojiDirective;
    if (meta.kind === 'glyph') {
      const code = meta.code || '';
      return `<span class="ink-emoji-glyph" role="img" aria-label="${escapeAttr(meta.name || code)}" data-emoji-code="${escapeAttr(
        code,
      )}" title="@emoji[${escapeAttr(code)}]">${escapeHtml(meta.glyph || '')}</span>`;
    }
    const options: RenderMarkdownOptions = env.options || {};
    const resolved = resolveImageSrc(meta.url || '', options);
    return `<img class="ink-emoji-image" data-ink-lightbox src="${escapeAttr(resolved)}" alt="${escapeAttr(
      meta.name || meta.label,
    )}" title="@emoji[${escapeAttr(meta.label)}]" loading="lazy" decoding="async">`;
  };

  md.renderer.rules.wikilink = (tokens: Token[], idx: number, _o: MarkdownItOptions, env: RenderEnv = {}) => {
    const { target, alias } = (tokens[idx].meta || {}) as { target: string; alias?: string };
    const options: RenderMarkdownOptions = env.options || {};
    const href = options.resolveLink?.(target) || `#${encodeURIComponent(target)}`;
    return `<a class="ink-wikilink" href="${escapeAttr(safeUrl(href))}" data-target="${escapeAttr(target)}">${escapeHtml(
      alias || target,
    )}</a>`;
  };

  md.renderer.rules.wikiembed = (tokens: Token[], idx: number, _o: MarkdownItOptions, env: RenderEnv = {}) => {
    const { target, alias } = (tokens[idx].meta || {}) as { target: string; alias?: string };
    const options: RenderMarkdownOptions = env.options || {};
    const resolved = options.resolveEmbed?.(target);
    if (resolved) {
      if (resolved.url) {
        return `<figure class="ink-embed ink-embed-image"><img data-ink-lightbox src="${escapeAttr(safeUrl(resolved.url))}" alt="${escapeAttr(
          alias || resolved.title || target,
        )}" loading="lazy" decoding="async">${
          resolved.title || alias ? `<figcaption>${escapeHtml(alias || resolved.title || '')}</figcaption>` : ''
        }</figure>`;
      }
      if (resolved.html) {
        return `<div class="ink-embed ink-embed-html">${resolved.html}</div>`;
      }
      return `<div class="ink-embed ink-embed-note" data-target="${escapeAttr(target)}"><span class="ink-embed-icon">▣</span><span class="ink-embed-title">${escapeHtml(
        alias || resolved.title || target,
      )}</span></div>`;
    }
    if (/\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?.*)?$/i.test(target)) {
      const src = resolveImageSrc(target, options);
      return `<figure class="ink-embed ink-embed-image"><img data-ink-lightbox src="${escapeAttr(src)}" alt="${escapeAttr(
        alias || target,
      )}" loading="lazy" decoding="async"><figcaption>${escapeHtml(alias || target)}</figcaption></figure>`;
    }
    const href = options.resolveLink?.(target);
    return `<div class="ink-embed ink-embed-note" data-target="${escapeAttr(target)}"><span class="ink-embed-icon">▣</span><span class="ink-embed-title">${escapeHtml(
      alias || target,
    )}</span>${href ? `<a class="ink-embed-link" href="${escapeAttr(safeUrl(href))}" target="_blank" rel="noopener noreferrer">打开</a>` : ''}</div>`;
  };

  md.renderer.rules.math_inline = (tokens: Token[], idx: number) => {
    return `<span class="ink-math ink-math-inline">${renderKatex(tokens[idx].content, false)}</span>`;
  };
  md.renderer.rules.math_block = (tokens: Token[], idx: number) => {
    return `<div class="ink-math ink-math-block">${renderKatex(tokens[idx].content, true)}</div>`;
  };
  md.renderer.rules.mark = (tokens: Token[], idx: number) => {
    const color = (tokens[idx].meta as { highlightColor?: string | null } | null)?.highlightColor;
    const cls = color ? `ink-mark ink-mark-${escapeAttr(color)}` : 'ink-mark';
    return `<mark class="${cls}">${escapeHtml(tokens[idx].content)}</mark>`;
  };
  md.renderer.rules.ink_sup = (tokens: Token[], idx: number) => `<sup>${escapeHtml(tokens[idx].content)}</sup>`;
  md.renderer.rules.ink_sub = (tokens: Token[], idx: number) => `<sub>${escapeHtml(tokens[idx].content)}</sub>`;
  md.renderer.rules.ink_toc = () => '<div class="ink-toc-placeholder"></div>';

  /* ---------- 代码块 fence ---------- */
  md.renderer.rules.fence = (tokens: Token[], idx: number, _options: MarkdownItOptions, env: RenderEnv = {}) => {
    const token = tokens[idx];
    const info = (token.info || '').trim();
    const lang = (info.split(/\s+/)[0] || '').toLowerCase();
    const code = token.content || '';
    const highlightEnabled = (env.options as RenderMarkdownOptions | undefined)?.highlightCode !== false;
    const diagramLang = detectDiagramLang(lang, code);
    if (diagramLang) {
      return `<pre class="ink-code-block ink-code-mermaid" data-lang="mermaid" data-diagram-lang="${diagramLang}"><code>${escapeHtml(code)}</code></pre>`;
    }
    if (lang === 'math' && code.trim()) {
      return `<div class="ink-math ink-math-block">${renderKatex(code.trim(), true)}</div>`;
    }
    const highlighted = highlightCodeHtml(code, lang, highlightEnabled);
    const locale = (env.options as RenderMarkdownOptions | undefined)?.locale || 'zh-CN';
    const displayLang = codeLangLabel(lang);
    return (
      `<pre class="ink-code-block" data-lang="${escapeAttr(displayLang)}">` +
      `<div class="ink-code-head"><span class="ink-code-lang">${escapeHtml(displayLang)}</span>${codeCopyButtonHtml(locale)}</div>` +
      `<code class="hljs${lang ? ` language-${escapeAttr(lang)}` : ''}">${highlighted}</code></pre>`
    );
  };

  return md;
}

let mdInstance: MarkdownItInstance | null = null;
function getMarkdownIt(): MarkdownItInstance {
  if (!mdInstance) mdInstance = createMarkdownIt();
  return mdInstance;
}

/**
 * 注册额外的 markdown-it 插件（全局默认渲染器）。
 * 注意：这是包级全局状态，会影响所有使用默认渲染器的调用方，且 markdown-it 不支持卸载；
 * 插件系统请优先使用 `createMarkdownRenderer()`（编辑器实例内部已按实例隔离）。
 */
export function useMarkdownPlugin(plugin: (md: MarkdownItType) => void): void {
  const md = getMarkdownIt();
  md.use(plugin as (md: MarkdownItType) => void);
}

/* ------------------------------------------------------------------ */
/* 对外渲染入口                                                         */
/* ------------------------------------------------------------------ */

export interface RenderMarkdownResult {
  html: string;
  headings: InkMarkHeading[];
}

/** 独立的 Markdown 渲染器（按实例隔离 markdown-it 与插件，可用于多编辑器 / SSR 外的按需渲染） */
export interface MarkdownRenderer {
  render(source: string, options?: RenderMarkdownOptions): RenderMarkdownResult;
}

/** 创建一个独立的渲染器实例；插件仅作用于该渲染器，销毁实例即可释放 */
export function createMarkdownRenderer(
  plugins: Array<(md: MarkdownItType) => void> = [],
  customBlocks: readonly InkMarkCustomBlockDefinition[] = [],
): MarkdownRenderer {
  const md = createMarkdownIt();
  registerCustomBlockRules(md, customBlocks);
  for (const plugin of plugins) md.use(plugin);
  const customAllowlist = collectCustomBlockSanitizeAllowlist(customBlocks);
  return {
    render: (source, options = {}) => renderWithMarkdown(md, source, options, customAllowlist),
  };
}

function renderFrontmatter(frontmatter: ReturnType<typeof extractFrontmatter>): string {
  if (!frontmatter) return '';
  if (frontmatter.entries.length) {
    const rows = frontmatter.entries
      .map((entry) => {
        const valueHtml = entry.items?.length
          ? entry.items.map((item) => `<span class="ink-fm-chip">${escapeHtml(item)}</span>`).join('')
          : entry.value
            ? escapeHtml(entry.value)
            : '<span class="ink-fm-empty">—</span>';
        return `<div class="ink-fm-row"><div class="ink-fm-key">${escapeHtml(entry.key)}</div><div class="ink-fm-value">${valueHtml}</div></div>`;
      })
      .join('');
    return `<details class="ink-frontmatter" open><summary><span class="ink-fm-title">属性</span><span class="ink-fm-count">${frontmatter.entries.length} 项</span></summary><div class="ink-frontmatter-grid">${rows}</div></details>`;
  }
  return `<pre class="ink-frontmatter-raw">${escapeHtml(frontmatter.raw)}</pre>`;
}

/**
 * 渲染 Markdown 为可安全插入 DOM 的 HTML。
 * Mermaid 由调用方在插入 DOM 后调用 postProcessReading 渲染。
 */
export function renderMarkdown(source: string, options: RenderMarkdownOptions = {}): RenderMarkdownResult {
  return renderWithMarkdown(getMarkdownIt(), source, options);
}

function renderWithMarkdown(
  md: MarkdownItInstance,
  source: string,
  options: RenderMarkdownOptions = {},
  customAllowlist?: { tags: string[]; attrs: string[] },
): RenderMarkdownResult {
  const frontmatter = options.frontmatter === false ? null : extractFrontmatter(source);
  const body = frontmatter ? source.slice(frontmatter.to) : source;
  const env: RenderEnv = {
    options,
    __usedSlugs: options.__usedSlugs ?? new Set<string>(),
  };
  let rawHtml = md.render(body, env);
  if (rawHtml.includes('ink-toc-placeholder')) {
    const tocItems: string[] = [];
    const headingRe = /<h([1-6])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g;
    let m: RegExpExecArray | null;
    while ((m = headingRe.exec(rawHtml))) {
      const level = Number(m[1]);
      const id = m[2];
      const text = m[3].replace(/<[^>]+>/g, '').trim();
      if (!text) continue;
      tocItems.push(
        `<li class="ink-toc-item ink-toc-h${level}"><a href="#${escapeAttr(id)}">${escapeHtml(text)}</a></li>`,
      );
    }
    const tocHtml = tocItems.length
      ? `<nav class="ink-toc" aria-label="目录"><div class="ink-toc-title">目录</div><ul>${tocItems.join('')}</ul></nav>`
      : '';
    rawHtml = rawHtml.replace(/<div class="ink-toc-placeholder"><\/div>/g, tocHtml);
  }
  const dirty = renderFrontmatter(frontmatter) + rawHtml;
  if (typeof DOMPurify.sanitize !== 'function') {
    throw new Error('[ink-mark] renderMarkdown 需要浏览器 DOM 环境（请勿在纯 Node/SSR 服务端调用）');
  }
  const clean = DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    ADD_ATTR: [
      'id',
      'target',
      'rel',
      'data-target',
      'data-lang',
      'data-callout',
      'data-callout-fold',
      'data-file-type',
      'data-file-name',
      'data-file-url',
      'data-file-target',
      'data-file-ext',
      'data-file-action',
      'data-video-name',
      'data-video-url',
      'data-video-target',
      'data-video-ext',
      'data-ink-lightbox',
      'controls',
      'playsinline',
      'preload',
      'locale',
      'checked',
      'disabled',
      'align',
      ...(customAllowlist?.attrs ?? []),
    ],
    // 标题/脚注的锚点 id 需要保留，避免与 document 同名属性冲突时被移除（如 id="title"）
    SANITIZE_DOM: false,
    // 播放器使用自定义元素 <ink-video-player> 渐进增强原生 <video>，需允许该标签；自定义块可通过 allowedTags 追加
    ADD_TAGS: ['ink-video-player', ...(customAllowlist?.tags ?? [])],
    // 进一步收紧可能造成 DOM clobbering / 嵌套导航的原始 HTML 标签
    FORBID_TAGS: ['form', 'iframe', 'object', 'embed', 'meta', 'base', 'link'],
    FORBID_ATTR: ['formaction', 'srcdoc'],
  });
  return { html: clean, headings: extractHeadings(body) };
}

/** 在已插入 DOM 的阅读容器中后处理：渲染 Mermaid */
export async function postProcessReading(
  container: HTMLElement,
  mermaidTheme = 'default',
  locale = 'zh-CN',
): Promise<void> {
  await renderMermaidIn(container, mermaidTheme, locale);
}

/** 简单判断文本是否包含 Mermaid 代码块 */
export function hasMermaid(source: string): boolean {
  return /```\s*mermaid|~~~\s*mermaid/i.test(source);
}
