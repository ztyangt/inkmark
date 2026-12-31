import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../src/renderer/markdown';
import {
  buildVideoBlockMarkdown,
  parseVideoDirectiveLine,
  parseVideoPayload,
  resolveVideoBlock,
  safeVideoUrl,
  VIDEO_DIRECTIVE_LINE_RE,
} from '../../src/utils/video';

describe('video block utils', () => {
  it('仅识别单行指令语法 @video[标题](地址)，旧 > [!VIDEO] 引用语法不再匹配', () => {
    expect(VIDEO_DIRECTIVE_LINE_RE.test('@video[演示视频](https://example.com/a.mp4)')).toBe(true);
    expect(parseVideoDirectiveLine('@video[演示视频](https://example.com/a.mp4)')).toEqual({
      name: '演示视频',
      url: 'https://example.com/a.mp4',
    });
    expect(parseVideoDirectiveLine('  @VIDEO[带 \\[括号\\]](<https://example.com/a(1).mp4>)')).toEqual({
      name: '带 [括号]',
      url: 'https://example.com/a(1).mp4',
    });
    expect(parseVideoDirectiveLine('@video[](https://example.com/demo.webm)')).toEqual({
      name: 'demo.webm',
      url: 'https://example.com/demo.webm',
    });
    expect(parseVideoDirectiveLine('普通段落')).toBeNull();
    expect(parseVideoDirectiveLine('> [!VIDEO] 演示 | https://example.com/a.mp4')).toBeNull();
    expect(VIDEO_DIRECTIVE_LINE_RE.test('> [!video] [演示](https://example.com/a.mp4)')).toBe(false);
  });

  it('parseVideoPayload 仅用于编程写入 payload（指令 / 链接 / 竖线 / 纯地址 / 纯标题）', () => {
    expect(parseVideoPayload('@video[指令标题](https://example.com/a.mp4)')).toEqual({
      name: '指令标题',
      url: 'https://example.com/a.mp4',
    });
    expect(parseVideoPayload('演示 | https://example.com/a.mp4')).toEqual({
      name: '演示',
      url: 'https://example.com/a.mp4',
    });
    expect(parseVideoPayload('[演示](https://example.com/a.mp4)')).toEqual({
      name: '演示',
      url: 'https://example.com/a.mp4',
    });
    expect(parseVideoPayload('https://example.com/a.mp4')).toEqual({
      name: 'a.mp4',
      url: 'https://example.com/a.mp4',
    });
    expect(parseVideoPayload('待解析标题')).toEqual({ name: '待解析标题', url: '' });
  });

  it('清洗视频地址并支持 resolveFile 解析', () => {
    expect(safeVideoUrl('javascript:alert(1)')).toBe('');
    expect(safeVideoUrl('data:text/html,<script>')).toBe('');
    expect(safeVideoUrl('data:video/mp4;base64,AAAA')).toBe('data:video/mp4;base64,AAAA');
    const resolved = resolveVideoBlock(
      { name: '演示', url: '' },
      (target) => (target === '演示' ? { url: 'https://cdn.example.com/demo.mp4', name: '演示视频' } : null),
    );
    expect(resolved).toEqual({
      name: '演示视频',
      url: 'https://cdn.example.com/demo.mp4',
      target: '演示',
      ext: 'mp4',
    });
  });

  it('生成视频块 Markdown 并转义标题', () => {
    expect(buildVideoBlockMarkdown('演示 [1]', 'https://example.com/a.mp4')).toBe(
      '@video[演示 \\[1\\]](https://example.com/a.mp4)',
    );
    expect(buildVideoBlockMarkdown('无地址')).toBe('@video[无地址]()');
    expect(buildVideoBlockMarkdown('带括号', 'https://example.com/a(1).mp4')).toBe(
      '@video[带括号](<https://example.com/a(1).mp4>)',
    );
  });
});

describe('renderMarkdown video block', () => {
  it('渲染指令语法视频块（controls / playsinline / 标题 / data 属性）', () => {
    const { html } = renderMarkdown('@video[演示视频](https://example.com/demo.mp4)');
    expect(html).toContain('class="ink-video-block"');
    expect(html).toContain('<ink-video-player locale="zh-CN">');
    expect(html).toContain('<video');
    expect(html).toContain('controls');
    expect(html).toContain('playsinline');
    expect(html).toContain('preload="metadata"');
    expect(html).toContain('src="https://example.com/demo.mp4"');
    expect(html).toContain('演示视频');
    expect(html).toContain('data-video-url="https://example.com/demo.mp4"');
  });

  it('不再兼容 > [!VIDEO] 引用块写法：按普通引用块输出，不生成视频块/播放器', () => {
    const { html } = renderMarkdown('> [!VIDEO] 旧语法标题 | https://example.com/legacy.mp4');
    expect(html).not.toContain('ink-video-block');
    expect(html).not.toContain('<video');
    expect(html).not.toContain('<ink-video-player');
    expect(html).not.toContain('ink-callout');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('[!VIDEO]');
    expect(html).toContain('旧语法标题');
  });

  it('拒绝危险地址并保留 data:video 与空地址占位', () => {
    const bad = renderMarkdown('@video[坏地址](<javascript:alert(1)>)').html;
    expect(bad).toContain('is-empty');
    expect(bad).not.toContain('javascript:');
    expect(bad).not.toContain('<video');

    const data = renderMarkdown('@video[本地视频](data:video/mp4;base64,AAAA)').html;
    expect(data).toContain('src="data:video/mp4;base64,AAAA"');

    const empty = renderMarkdown('@video[待补充]()', { locale: 'en-US' }).html;
    expect(empty).toContain('is-empty');
    expect(empty).toContain('No video source');
  });
});
