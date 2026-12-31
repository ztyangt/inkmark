/**
 * AI 表情包目录查询（供内置 list_emojis 工具使用）：
 * - 汇总内置字形表情（基础表情）与通过 configure({ emojiGroups }) 注入的外部图片表情包；
 * - 支持按表情包（id / 名称）与关键词过滤、分页；
 * - 每个结果附带可直接写入文档的 InkMark 表情指令 markdown（@emoji[短码] 或 @emoji[名称](图片地址)）。
 */
import type { InkMarkEmojiGroup } from '../types';
import { EMOJI_PICKER_DATA, buildEmojiImageMarkdown, buildEmojiMarkdown } from '../utils/emoji';

export const BUILTIN_EMOJI_PACK_ID = 'builtin';
export const BUILTIN_EMOJI_PACK_NAME = '基础表情';
export const DEFAULT_EMOJI_LIMIT = 80;
export const MAX_EMOJI_LIMIT = 200;

export interface AiEmojiPackSummary {
  id: string;
  name: string;
  kind: 'glyph' | 'image';
  count: number;
  syntax: string;
}

export interface AiEmojiEntry {
  pack: string;
  packName: string;
  kind: 'glyph' | 'image';
  name: string;
  code?: string;
  keywords?: string;
  glyph?: string;
  markdown: string;
}

export interface EmojiCatalogQuery {
  pack?: unknown;
  query?: unknown;
  limit?: unknown;
  offset?: unknown;
}

export interface EmojiCatalogResult {
  totalPacks: number;
  packs: AiEmojiPackSummary[];
  matchedPacks?: string[];
  totalEmojis: number;
  returned: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  emojis: AiEmojiEntry[];
  hint?: string;
}

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function sanitizeGroups(groups: unknown): InkMarkEmojiGroup[] {
  if (!Array.isArray(groups)) return [];
  const out: InkMarkEmojiGroup[] = [];
  const seen = new Set<string>();
  for (const raw of groups) {
    if (!raw || typeof raw !== 'object') continue;
    const group = raw as Partial<InkMarkEmojiGroup>;
    const id = typeof group.id === 'string' ? group.id.trim() : '';
    if (!id || seen.has(id) || !Array.isArray(group.items)) continue;
    const items = group.items.filter(
      (item) => item && typeof item === 'object' && typeof item.url === 'string' && item.url.trim().length > 0,
    );
    if (!items.length) continue;
    seen.add(id);
    out.push({
      id,
      name: typeof group.name === 'string' && group.name.trim() ? group.name.trim() : id,
      items,
    });
  }
  return out;
}

function buildPackSummaries(groups: InkMarkEmojiGroup[]): AiEmojiPackSummary[] {
  return [
    {
      id: BUILTIN_EMOJI_PACK_ID,
      name: BUILTIN_EMOJI_PACK_NAME,
      kind: 'glyph',
      count: EMOJI_PICKER_DATA.length,
      syntax: '@emoji[shortcode]',
    },
    ...groups.map((group) => ({
      id: group.id,
      name: group.name,
      kind: 'image' as const,
      count: group.items.length,
      syntax: '@emoji[名称](图片地址)',
    })),
  ];
}

function resolvePacks(packs: AiEmojiPackSummary[], rawPack: unknown): AiEmojiPackSummary[] {
  const pack = typeof rawPack === 'string' ? rawPack.trim().toLowerCase() : '';
  if (!pack) return packs;
  const exact = packs.filter((item) => item.id.toLowerCase() === pack || item.name.toLowerCase() === pack);
  if (exact.length) return exact;
  return packs.filter((item) => item.id.toLowerCase().includes(pack) || item.name.toLowerCase().includes(pack));
}

function buildEntries(selected: AiEmojiPackSummary[], groups: InkMarkEmojiGroup[]): AiEmojiEntry[] {
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const entries: AiEmojiEntry[] = [];
  for (const pack of selected) {
    if (pack.id === BUILTIN_EMOJI_PACK_ID) {
      for (const item of EMOJI_PICKER_DATA) {
        entries.push({
          pack: pack.id,
          packName: pack.name,
          kind: 'glyph',
          name: item.name,
          code: item.code,
          glyph: item.glyph,
          markdown: buildEmojiMarkdown(item.code),
        });
      }
      continue;
    }
    const group = groupById.get(pack.id);
    if (!group) continue;
    for (const item of group.items) {
      entries.push({
        pack: group.id,
        packName: group.name,
        kind: 'image',
        name: item.name,
        ...(item.code ? { code: item.code } : {}),
        ...(item.keywords ? { keywords: item.keywords } : {}),
        markdown: buildEmojiImageMarkdown(item),
      });
    }
  }
  return entries;
}

function entryHaystack(entry: AiEmojiEntry): string {
  return [entry.name, entry.code, entry.keywords, entry.glyph, entry.pack, entry.packName].filter(Boolean).join(' ').toLowerCase();
}

function matchesQuery(entry: AiEmojiEntry, tokens: string[]): boolean {
  if (!tokens.length) return true;
  const haystack = entryHaystack(entry);
  return tokens.every((token) => haystack.includes(token));
}

/** 查询表情包目录：返回表情包摘要与匹配的表情条目（带可直接使用的 Markdown 语法） */
export function queryEmojiCatalog(groups: InkMarkEmojiGroup[], query: EmojiCatalogQuery = {}): EmojiCatalogResult {
  const safeGroups = sanitizeGroups(groups);
  const packs = buildPackSummaries(safeGroups);
  const selected = resolvePacks(packs, query.pack);
  const packFilter = typeof query.pack === 'string' ? query.pack.trim() : '';
  const queryText = typeof query.query === 'string' ? query.query.trim().toLowerCase() : '';
  const tokens = queryText ? queryText.split(/\s+/).filter(Boolean) : [];
  const limit = clampInteger(query.limit, DEFAULT_EMOJI_LIMIT, 1, MAX_EMOJI_LIMIT);
  const offset = clampInteger(query.offset, 0, 0, Number.MAX_SAFE_INTEGER);

  const allEntries = buildEntries(selected, safeGroups);
  const matched = tokens.length ? allEntries.filter((entry) => matchesQuery(entry, tokens)) : allEntries;
  const page = matched.slice(offset, offset + limit);
  const result: EmojiCatalogResult = {
    totalPacks: packs.length,
    packs,
    ...(packFilter ? { matchedPacks: selected.map((pack) => pack.id) } : {}),
    totalEmojis: matched.length,
    returned: page.length,
    offset,
    limit,
    hasMore: offset + page.length < matched.length,
    emojis: page,
  };
  if (packFilter && !selected.length) {
    result.hint = `No emoji pack matched "${packFilter}". Use "packs" for valid pack ids/names.`;
  } else if (!page.length) {
    result.hint = queryText
      ? `No emoji matched "${queryText}"${packFilter ? ` in pack "${packFilter}"` : ''}. Try a shorter keyword or check "packs".`
      : matched.length
        ? `No emojis at offset ${offset} (matched ${matched.length} emojis). Use a smaller offset.`
        : 'No emojis available in the matched packs.';
  } else if (!packFilter && !queryText) {
    result.hint = `Showing first ${page.length} of ${matched.length} emojis from built-in pack "${BUILTIN_EMOJI_PACK_ID}" and configured custom packs. Pass "pack" and/or "query" to narrow results, and use "offset"/"limit" to paginate.`;
  }
  return result;
}
