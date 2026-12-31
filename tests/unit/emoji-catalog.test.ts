import { describe, expect, it } from 'vitest';
import { queryEmojiCatalog } from '../../src/ai/emoji-catalog';
import { EMOJI_PICKER_DATA } from '../../src/utils/emoji';
import type { InkMarkEmojiGroup } from '../../src/types';

const GROUPS: InkMarkEmojiGroup[] = [
  {
    id: 'douyin',
    name: '抖音表情',
    items: [
      { name: '微笑', code: 'weixiao', url: '/emoji/douyin/weixiao.webp', keywords: '开心 高兴' },
      { name: '开心', code: 'kaixin', url: '/emoji/douyin/kaixin.webp' },
    ],
  },
  {
    id: 'my pack',
    name: '自定义 表情',
    items: [{ name: '带 空格', url: 'https://example.com/a b.png' }],
  },
];

describe('AI 表情包目录查询', () => {
  it('汇总内置表情与外部图片表情包，并返回可直接使用的 Markdown', () => {
    const result = queryEmojiCatalog(GROUPS);
    expect(result.totalPacks).toBe(3);
    expect(result.packs[0]).toMatchObject({ id: 'builtin', kind: 'glyph', count: EMOJI_PICKER_DATA.length });
    expect(result.packs[1]).toMatchObject({ id: 'douyin', name: '抖音表情', kind: 'image', count: 2 });
    expect(result.totalEmojis).toBe(EMOJI_PICKER_DATA.length + 3);
    expect(result.returned).toBe(80);
    expect(result.hasMore).toBe(true);
    expect(result.emojis[0]).toMatchObject({ pack: 'builtin', kind: 'glyph', markdown: '@emoji[smile]' });
    expect(result.hint).toContain('builtin');

    const custom = queryEmojiCatalog(GROUPS, { pack: '抖音表情' });
    expect(custom.matchedPacks).toEqual(['douyin']);
    expect(custom.emojis.map((item) => item.markdown)).toEqual([
      '@emoji[微笑](/emoji/douyin/weixiao.webp)',
      '@emoji[开心](/emoji/douyin/kaixin.webp)',
    ]);
  });

  it('支持按关键词过滤、分页与特殊地址包裹', () => {
    const builtin = queryEmojiCatalog(GROUPS, { pack: 'builtin', query: 'smile' });
    expect(builtin.matchedPacks).toEqual(['builtin']);
    expect(builtin.emojis.some((item) => item.code === 'smile')).toBe(true);

    const byKeyword = queryEmojiCatalog(GROUPS, { query: '开心' });
    expect(byKeyword.emojis.map((item) => item.name)).toEqual(['微笑', '开心']);

    const multiToken = queryEmojiCatalog(GROUPS, { query: '表情 高兴' });
    expect(multiToken.emojis.map((item) => item.name)).toEqual(['微笑']);

    const paged = queryEmojiCatalog(GROUPS, { pack: 'douyin', limit: 1, offset: 1 });
    expect(paged.returned).toBe(1);
    expect(paged.offset).toBe(1);
    expect(paged.hasMore).toBe(false);
    expect(paged.emojis[0].name).toBe('开心');

    const spaced = queryEmojiCatalog(GROUPS, { pack: 'my pack' });
    expect(spaced.emojis[0].markdown).toBe('@emoji[带 空格](<https://example.com/a b.png>)');
  });

  it('无匹配时返回提示与可选表情包列表', () => {
    const unknown = queryEmojiCatalog(GROUPS, { pack: 'not-exist' });
    expect(unknown.matchedPacks).toEqual([]);
    expect(unknown.emojis).toEqual([]);
    expect(unknown.hint).toContain('No emoji pack matched');

    const noResult = queryEmojiCatalog(GROUPS, { query: '不存在的关键词' });
    expect(noResult.emojis).toEqual([]);
    expect(noResult.hint).toContain('No emoji matched');

    const outOfRange = queryEmojiCatalog(GROUPS, { pack: 'douyin', limit: 1, offset: 10 });
    expect(outOfRange.emojis).toEqual([]);
    expect(outOfRange.hint).toContain('No emojis at offset 10');
  });

  it('忽略畸形外部表情包 / 条目，不抛错', () => {
    const malformed = [
      null,
      { id: '', name: '空 id', items: [{ name: 'x', url: '/x.png' }] },
      { id: 'dup', name: '重复一', items: [{ name: 'a', url: '/a.png' }] },
      { id: 'dup', name: '重复二', items: [{ name: 'b', url: '/b.png' }] },
      { id: 'empty', name: '空组', items: [] },
      { id: 'bad-items', name: '坏条目', items: [null, { name: '无地址' }, { name: '非字符串', url: 1 }, { name: '正常', url: '/ok.png' }] },
    ] as unknown as InkMarkEmojiGroup[];
    const result = queryEmojiCatalog(malformed, { pack: 'dup' });
    expect(result.packs.map((p) => p.id)).toEqual(['builtin', 'dup', 'bad-items']);
    expect(result.matchedPacks).toEqual(['dup']);
    expect(result.emojis.map((e) => e.name)).toEqual(['a']);
    const bad = queryEmojiCatalog(malformed, { pack: 'bad-items' });
    expect(bad.emojis.map((e) => e.name)).toEqual(['正常']);
    expect(queryEmojiCatalog(undefined as unknown as InkMarkEmojiGroup[]).packs).toHaveLength(1);
  });
});
