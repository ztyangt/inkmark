import { describe, expect, it } from 'vitest';
import {
  buildEmojiImageMarkdown,
  buildEmojiMarkdown,
  normalizeEmojiGroups,
  parseEmojiDirectiveAt,
} from '../../src/utils/emoji';

describe('外部表情包工具', () => {
  it('规范化分组：清洗 URL（拒绝危险协议）、补齐名称、保留关键词、忽略空分组与重复 id', () => {
    const groups = normalizeEmojiGroups([
      {
        id: 'cats',
        name: ' 猫咪 ',
        icon: '🐱',
        items: [
          { name: ' 开心 ', code: ':happy:', url: 'https://cdn.example/happy.png', keywords: 'smile 猫猫' },
          { name: '', code: 'speechless', url: 'https://cdn.example/speechless.png' },
          { name: '无地址', url: '' },
          { name: '坏协议', url: 'javascript:alert(1)' },
          { name: '危险 data', url: 'data:text/html,<script>' },
        ],
      },
      { id: 'cats', name: '重复', items: [{ name: 'dup', url: 'https://cdn.example/dup.png' }] },
      { id: 'empty', name: '空分组', items: [] },
      { id: 'icon-url', name: '图片图标', icon: 'https://cdn.example/icon.png', items: [{ name: 'A', url: 'data:image/png;base64,AAAA' }] },
      { id: 'bad-icon', name: '坏图标', icon: 'javascript:alert(1)', items: [{ name: 'B', url: '/rel/b.png' }] },
    ]);
    expect(groups.map((g) => g.id)).toEqual(['cats', 'icon-url', 'bad-icon']);
    expect(groups[0].name).toBe('猫咪');
    expect(groups[0].icon).toBe('🐱');
    expect(groups[0].items).toEqual([
      { name: '开心', url: 'https://cdn.example/happy.png', code: 'happy', keywords: 'smile 猫猫' },
      { name: 'speechless', url: 'https://cdn.example/speechless.png', code: 'speechless' },
    ]);
    expect(groups[1]).toEqual({
      id: 'icon-url',
      name: '图片图标',
      icon: 'https://cdn.example/icon.png',
      items: [{ name: 'A', url: 'data:image/png;base64,AAAA' }],
    });
    expect(groups[2].icon).toBeUndefined();
    expect(groups[2].items[0]).toEqual({ name: 'B', url: '/rel/b.png' });
  });

  it('缺失 id / 非法输入安全处理', () => {
    expect(normalizeEmojiGroups(null)).toEqual([]);
    expect(normalizeEmojiGroups('bad')).toEqual([]);
    const groups = normalizeEmojiGroups([
      { name: '', items: [{ url: 'https://cdn.example/file-name.png' }] },
      null,
      { id: 'x', items: 'bad' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe('emoji-group-1');
    expect(groups[0].name).toBe('emoji-group-1');
    expect(groups[0].items[0]).toEqual({ name: 'file-name', url: 'https://cdn.example/file-name.png' });
  });

  it('内置 / 图片表情源码生成：@emoji[code] 与 @emoji[名称](图片地址)，转义与尖括号包裹', () => {
    expect(buildEmojiMarkdown('smile')).toBe('@emoji[smile]');
    expect(buildEmojiMarkdown('+1')).toBe('@emoji[+1]');
    expect(buildEmojiImageMarkdown({ name: '开心', code: 'happy', url: 'https://cdn.example/happy.png' })).toBe(
      '@emoji[开心](https://cdn.example/happy.png)',
    );
    expect(buildEmojiImageMarkdown({ name: 'a]b\\c', code: '', url: 'https://cdn.example/a b(1).png' })).toBe(
      '@emoji[a\\]b\\\\c](<https://cdn.example/a b(1).png>)',
    );
    expect(buildEmojiImageMarkdown({ name: '', code: 'doge', url: '/emoji/doge.png' })).toBe(
      '@emoji[doge](/emoji/doge.png)',
    );
    expect(buildEmojiImageMarkdown({ name: '', code: '', url: '/emoji/x.png' })).toBe('@emoji[表情](/emoji/x.png)');
  });

  it('解析表情指令：内置短码、图片表情、尖括号地址、转义标签、内置后普通括号与危险地址', () => {
    const glyph = parseEmojiDirectiveAt('@emoji[smile]', 0);
    expect(glyph).toMatchObject({ kind: 'glyph', code: 'smile', glyph: '😄', name: '微笑', end: 13 });

    const image = parseEmojiDirectiveAt('前文 @emoji[开心](https://cdn.example/happy.png) 后文', 3);
    expect(image).toMatchObject({
      kind: 'image',
      label: '开心',
      name: '开心',
      url: 'https://cdn.example/happy.png',
      end: 44,
    });
    expect('前文 @emoji[开心](https://cdn.example/happy.png)'.slice(3, 3 + (image?.end || 0))).toBe(
      '@emoji[开心](https://cdn.example/happy.png)',
    );

    const angle = parseEmojiDirectiveAt('@emoji[贴纸](<https://cdn.example/a b(1).png>)', 0);
    expect(angle).toMatchObject({ kind: 'image', url: 'https://cdn.example/a b(1).png' });

    const escapedLabel = parseEmojiDirectiveAt('@emoji[a\\]b](/emoji/x.png)', 0);
    expect(escapedLabel).toMatchObject({ kind: 'image', label: 'a]b', url: '/emoji/x.png' });

    // 内置短码后紧跟普通括号文本：只渲染表情，不吞掉括号
    const proseParen = parseEmojiDirectiveAt('@emoji[smile](说明)', 0);
    expect(proseParen).toMatchObject({ kind: 'glyph', code: 'smile', end: 13 });
    expect(proseParen?.raw).toBe('@emoji[smile]');

    // 图片样式地址优先按图片处理
    expect(parseEmojiDirectiveAt('@emoji[smile](happy.png)', 0)).toMatchObject({
      kind: 'image',
      url: 'happy.png',
    });

    // 转义、未知短码、非法地址
    expect(parseEmojiDirectiveAt('\\@emoji[smile]', 1)).toBeNull();
    expect(parseEmojiDirectiveAt('@emoji[unknown]', 0)).toBeNull();
    expect(parseEmojiDirectiveAt('@emoji[开心](javascript:alert(1))', 0)).toBeNull();
    expect(parseEmojiDirectiveAt('@emoji[smile](javascript:alert(1))', 0)).toMatchObject({
      kind: 'glyph',
      code: 'smile',
      end: 13,
    });
  });
});
