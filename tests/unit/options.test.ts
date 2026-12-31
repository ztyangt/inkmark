import { describe, expect, it } from 'vitest';
import { normalizeOptions } from '../../src/core/options';
import { DEFAULT_OPTIONS } from '../../src/config/defaults';

describe('normalizeOptions', () => {
  it('无参数时返回默认配置的独立副本', () => {
    const a = normalizeOptions();
    const b = normalizeOptions();
    expect(a).toEqual(DEFAULT_OPTIONS);
    expect(a).not.toBe(b);
    expect(a.aiConfig).not.toBe(DEFAULT_OPTIONS.aiConfig);
    expect(a.aiPrompts).not.toBe(DEFAULT_OPTIONS.aiPrompts);
  });

  it('合并部分配置且保留未指定字段', () => {
    const next = normalizeOptions({ mode: 'source', lineWidth: 'wide', aiConfig: { model: 'm1' } });
    expect(next.mode).toBe('source');
    expect(next.lineWidth).toBe('wide');
    expect(next.aiConfig.model).toBe('m1');
    expect(next.aiConfig.baseURL).toBe(DEFAULT_OPTIONS.aiConfig.baseURL);
    expect(next.theme).toBe(DEFAULT_OPTIONS.theme);
  });

  it('非法枚举值回退到基线配置', () => {
    const base = normalizeOptions({ mode: 'source', lineWidth: 'wide', locale: 'en-US' });
    const next = normalizeOptions(
      {
        mode: 'invalid' as any,
        lineWidth: 'huge' as any,
        locale: 'fr-FR' as any,
        theme: '   ',
      },
      base,
    );
    expect(next.mode).toBe('source');
    expect(next.lineWidth).toBe('wide');
    expect(next.locale).toBe('en-US');
    expect(next.theme).toBe(DEFAULT_OPTIONS.theme);
    expect(base.theme).toBe(DEFAULT_OPTIONS.theme);
  });

  it('对数值选项做范围裁剪与类型校验', () => {
    const next = normalizeOptions({
      typewriterRatio: 2,
      outlineWidth: 10,
      tabSize: 99,
      debounce: -5,
      fontSize: -1,
      aiConfig: { temperature: 9 },
    });
    expect(next.typewriterRatio).toBe(0.7);
    expect(next.outlineWidth).toBe(120);
    expect(next.tabSize).toBe(8);
    expect(next.debounce).toBe(0);
    expect(next.fontSize).toBeUndefined();
    expect(next.aiConfig.temperature).toBe(2);
  });

  it('非法布尔/数组类型回退到基线', () => {
    const base = normalizeOptions({ outline: false, toolbar: ['fmt.bold'] });
    const next = normalizeOptions({ outline: 'yes' as any, toolbar: 'bad' as any }, base);
    expect(next.outline).toBe(false);
    expect(next.toolbar).toEqual(['fmt.bold']);
  });


  it('校验大纲布局 / 刻度侧 / 页脚内容等新增选项', () => {
    const base = normalizeOptions({ outlineMode: 'right', outlineRailSide: 'right', footer: false });
    const next = normalizeOptions(
      {
        outlineMode: 'center' as any,
        outlineRailSide: 'top' as any,
        outlineCollapsed: 'yes' as any,
        footer: 'no' as any,
        footerItems: ['stats', 'position', 'stats', 'typewriter' as any, 'invalid' as any],
        toolbar: (() => ['fmt.bold']) as any,
      },
      base,
    );
    expect(next.outlineMode).toBe('right');
    expect(next.outlineRailSide).toBe('right');
    expect(next.outlineCollapsed).toBe(base.outlineCollapsed);
    expect(next.footer).toBe(false);
    expect(next.footerItems).toEqual(['stats', 'position']);
    expect(next.toolbar).toEqual(base.toolbar);
    expect(normalizeOptions({ footerItems: 'stats' as any }, base).footerItems).toEqual(base.footerItems);
  });

  it('校验文章标题块配置：titleBlock 布尔回退、title 规范化为单行字符串', () => {
    const base = normalizeOptions({ titleBlock: true, title: '基线标题' });
    const next = normalizeOptions({ titleBlock: 'yes' as any, title: '第一行\n第二行\r\n第三行' }, base);
    expect(next.titleBlock).toBe(true);
    expect(next.title).toBe('第一行 第二行 第三行');
    const fallback = normalizeOptions({ titleBlock: 'no' as any, title: 123 as any }, base);
    expect(fallback.titleBlock).toBe(true);
    expect(fallback.title).toBe('基线标题');
    const off = normalizeOptions({ titleBlock: false, title: '标题' });
    expect(off.titleBlock).toBe(false);
    expect(off.title).toBe('标题');
  });

  it('校验文章摘要区配置：abstractBlock / abstractCollapsed 布尔回退、abstract 保留多行并规范化换行', () => {
    const base = normalizeOptions({ abstractBlock: true, abstract: '基线摘要', abstractCollapsed: true });
    const next = normalizeOptions(
      { abstractBlock: 'yes' as any, abstract: '第一行\r\n第二行\r第三行', abstractCollapsed: 'no' as any },
      base,
    );
    expect(next.abstractBlock).toBe(true);
    expect(next.abstract).toBe('第一行\n第二行\n第三行');
    expect(next.abstractCollapsed).toBe(true);
    const fallback = normalizeOptions({ abstractBlock: 'no' as any, abstract: 123 as any }, base);
    expect(fallback.abstractBlock).toBe(true);
    expect(fallback.abstract).toBe('基线摘要');
    expect(fallback.abstractCollapsed).toBe(true);
    const off = normalizeOptions({ abstractBlock: false, abstract: '摘要', abstractCollapsed: false });
    expect(off.abstractBlock).toBe(false);
    expect(off.abstract).toBe('摘要');
    expect(off.abstractCollapsed).toBe(false);
  });

  it('校验 AI 工具开关与 Provider/超时/重试配置', () => {
    expect(normalizeOptions().aiTools).toBe(true);
    const next = normalizeOptions({
      aiTools: 'no' as any,
      aiConfig: { provider: ' custom ', timeoutMs: 999_999, maxRetries: 99 },
    });
    expect(next.aiTools).toBe(true);
    expect(next.aiConfig.provider).toBe('custom');
    expect(next.aiConfig.timeoutMs).toBe(600_000);
    expect(next.aiConfig.maxRetries).toBe(5);
    const disabled = normalizeOptions({ aiTools: false, aiConfig: { provider: '  ', timeoutMs: 10, maxRetries: -3 } });
    expect(disabled.aiTools).toBe(false);
    expect(disabled.aiConfig.provider).toBe('openai');
    expect(disabled.aiConfig.timeoutMs).toBe(1000);
    expect(disabled.aiConfig.maxRetries).toBe(0);
  });

  it('校验 MCP 服务配置：过滤空 url、补全/去重名称并裁剪超时', () => {
    const next = normalizeOptions({
      aiConfig: {
        mcpServers: [
          { name: ' docs ', url: ' https://mcp.example.com/mcp ', headers: { Authorization: 'Bearer x' }, timeoutMs: 999_999 },
          { name: 'docs', url: 'https://two.example.com/mcp' },
          { url: '   ' },
        ],
      },
    });
    expect(next.aiConfig.mcpServers).toHaveLength(2);
    expect(next.aiConfig.mcpServers?.[0]).toMatchObject({
      name: 'docs',
      url: 'https://mcp.example.com/mcp',
      headers: { Authorization: 'Bearer x' },
      timeoutMs: 120_000,
    });
    expect(next.aiConfig.mcpServers?.[1].name).toBe('docs-2');
    expect(next.aiConfig.mcpServers?.[1].timeoutMs).toBe(15_000);
    expect(normalizeOptions({ aiConfig: { mcpServers: [] } }).aiConfig.mcpServers).toBeUndefined();
  });

  it('aiPrompts 复制而不是共享引用', () => {
    const prompts = [{ label: 'a', prompt: 'p' }];
    const next = normalizeOptions({ aiPrompts: prompts });
    prompts[0].label = 'changed';
    expect(next.aiPrompts[0].label).toBe('a');
  });
});

describe('normalizeOptions 回调保留与清除', () => {
  it('未传入 upload* 时保留原回调，显式 undefined 可清除', () => {
    const handler = () => 'x';
    const base = normalizeOptions({ uploadImage: handler, uploadFile: handler, uploadVideo: handler });
    const kept = normalizeOptions({ mode: 'source' }, base);
    expect(kept.uploadImage).toBe(handler);
    expect(kept.uploadFile).toBe(handler);
    expect(kept.uploadVideo).toBe(handler);
    const cleared = normalizeOptions({ uploadImage: undefined, uploadVideo: undefined }, base);
    expect(cleared.uploadImage).toBeUndefined();
    expect(cleared.uploadFile).toBe(handler);
    expect(cleared.uploadVideo).toBeUndefined();
  });
});
