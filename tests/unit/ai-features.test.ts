import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeDocument,
  replaceDocumentContent,
  searchDocumentContent,
  tidyDocumentText,
} from '../../src/ai/document-tools';
import { buildAiMentionCandidates, formatAiMentionsForPrompt } from '../../src/ai/mentions';
import { expandAiPromptTemplate, hasPromptInputVariable } from '../../src/ai/prompt-template';
import { estimateTextTokens } from '../../src/ai/token-estimate';
import { loadAiPanelLayout, saveAiPanelLayout } from '../../src/ai/panel-layout-store';
import { sanitizeAiPrompts } from '../../src/core/options';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  } as Storage;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AI 文档工具纯函数', () => {
  it('按行搜索：普通文本/正则/大小写/限制与错误处理', () => {
    const doc = '第一行 hello world\n第二行 Hello InkMark\nhello again';
    const plain = searchDocumentContent(doc, 'hello', { limit: 2 });
    expect(plain.error).toBeUndefined();
    expect(plain.result?.total).toBe(3);
    expect(plain.result?.returned).toBe(2);
    expect(plain.result?.truncated).toBe(true);
    expect(plain.result?.matches[0]).toMatchObject({ line: 1, column: 5, match: 'hello' });
    expect(plain.result?.matches[1]).toMatchObject({ line: 2, column: 5 });

    const sensitive = searchDocumentContent(doc, 'Hello', { caseSensitive: true });
    expect(sensitive.result?.total).toBe(1);
    const regex = searchDocumentContent(doc, 'h(e)llo (\\w+)', { regex: true, limit: 1 });
    expect(regex.result?.matches[0]).toMatchObject({ match: 'hello world', line: 1 });
    expect(searchDocumentContent(doc, '', {}).error).toBeTruthy();
    expect(searchDocumentContent(doc, '(', { regex: true }).error).toContain('Invalid regular expression');
  });

  it('全文替换：字面量 / 正则捕获组 / 仅替换首个', () => {
    const doc = 'foo foo bar';
    const plain = replaceDocumentContent(doc, 'foo', '$x');
    expect(plain.replacements).toBe(2);
    expect(plain.content).toBe('$x $x bar');
    const first = replaceDocumentContent(doc, 'foo', 'baz', { all: false });
    expect(first.replacements).toBe(1);
    expect(first.content).toBe('baz foo bar');
    const regex = replaceDocumentContent('a1 b22', '(\\d+)', '[$1]', { regex: true });
    expect(regex.content).toBe('a[1] b[22]');
    expect(replaceDocumentContent(doc, '', 'x').error).toBeTruthy();
  });

  it('文档检查：标题跳跃/重复/空标题/空链接/未闭合围栏/连续空行', () => {
    const doc = [
      '# 标题',
      '',
      '',
      '',
      '### 跳跃',
      '# 标题',
      '# ',
      '[空链接]()',
      '![空图]()',
      '```js',
      'const a = 1;',
    ].join('\n');
    const report = analyzeDocument(doc);
    const kinds = report.issues.map((item) => item.kind);
    expect(kinds).toContain('heading-jump');
    expect(kinds).toContain('duplicate-heading');
    expect(kinds).toContain('empty-heading');
    expect(kinds).toContain('empty-link');
    expect(kinds).toContain('unclosed-fence');
    expect(kinds).toContain('blank-lines');
    expect(report.counts['empty-link']).toBe(2);
    expect(report.issues.find((item) => item.kind === 'unclosed-fence')?.severity).toBe('error');
  });

  it('文档整理：中英文空格/行尾空白/空行/表格补空行，不修改代码块与 frontmatter', () => {
    const doc = [
      '---',
      'title:  a  b  ',
      '---',
      '',
      '中文English测试   ',
      '',
      '',
      '| A | B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '段落',
      '```',
      '代码  保留  ',
      '```',
    ].join('\n');
    const result = tidyDocumentText(doc);
    expect(result.changed).toBe(true);
    expect(result.content).toContain('title:  a  b  ');
    expect(result.content).toContain('中文 English 测试');
    expect(result.content).toContain('\n\n| A | B |');
    expect(result.content).toContain('| 1 | 2 |\n\n段落');
    expect(result.content).toContain('代码  保留  ');
    expect(tidyDocumentText(result.content).changed).toBe(false);
  });
});

describe('AI @ 引用 / 模板变量 / Token 估算 / 布局存储', () => {
  it('@ 引用候选包含选区、标题、摘要、全文、标题与块，并支持查询过滤', () => {
    const doc = '# 第一章\n\n第一段内容。\n\n- 列表项一\n- 列表项二\n\n## 小节\n\n结尾';
    const all = buildAiMentionCandidates(doc, {
      selection: '选中的文字',
      title: '文章标题',
      abstract: '文章摘要',
      limit: 20,
    });
    expect(all.map((item) => item.kind)).toContain('selection');
    expect(all.map((item) => item.kind)).toContain('title');
    expect(all.map((item) => item.kind)).toContain('abstract');
    expect(all.map((item) => item.kind)).toContain('document');
    expect(all.some((item) => item.kind === 'heading' && item.label.includes('第一章'))).toBe(true);
    expect(all.some((item) => item.label.includes('列表'))).toBe(true);
    const filtered = buildAiMentionCandidates(doc, { query: '小节' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].label).toContain('小节');
    const limited = buildAiMentionCandidates(doc, { limit: 2 });
    expect(limited).toHaveLength(2);
    const prompt = formatAiMentionsForPrompt(filtered);
    expect(prompt).toContain('<mention kind="heading"');
    expect(prompt).toContain('## 小节');
    expect(formatAiMentionsForPrompt([])).toBe('');
  });

  it('快捷指令模板变量展开与 {{input}} 检测', () => {
    const expanded = expandAiPromptTemplate('润色：{{selection}} / 标题：{{ title }} / 输入：{{input}} / 未知：{{other}}', {
      selection: '选区内容',
      title: '文章标题',
      input: '用户输入',
    });
    expect(expanded).toBe('润色：选区内容 / 标题：文章标题 / 输入：用户输入 / 未知：{{other}}');
    expect(hasPromptInputVariable('请处理 {{ input }}')).toBe(true);
    expect(hasPromptInputVariable('请润色 {{selection}}')).toBe(false);
  });

  it('AI 快捷指令配置规范化：过滤非法项、保留 apply/hidden、去重', () => {
    const prompts = sanitizeAiPrompts([
      null,
      { label: '  润色 ', prompt: '请润色：{{selection}}', apply: 'replace', hidden: true },
      { label: '', prompt: '无名称' },
      { label: '润色', prompt: '请润色：{{selection}}', apply: 'replace', hidden: true },
      { label: '翻译', prompt: '请翻译', apply: 'bad' },
      { label: '续写', prompt: 123, apply: 'insert' },
    ]);
    expect(prompts).toEqual([
      { label: '润色', prompt: '请润色：{{selection}}', apply: 'replace', hidden: true },
      { label: '翻译', prompt: '请翻译' },
      { label: '续写', prompt: '', apply: 'insert' },
    ]);
    expect(sanitizeAiPrompts('bad', [{ label: '默认', prompt: 'p' }])).toEqual([{ label: '默认', prompt: 'p' }]);
  });

  it('粗略 Token 估算与面板布局存储校验', () => {
    expect(estimateTextTokens('')).toBe(0);
    expect(estimateTextTokens('中文四个字')).toBe(5);
    expect(estimateTextTokens('hello world!')).toBe(3);
    const storage = memoryStorage();
    expect(loadAiPanelLayout(storage)).toBeNull();
    expect(saveAiPanelLayout({ width: 520, height: 640, dockSide: 'left' }, storage)).toBe(true);
    expect(loadAiPanelLayout(storage)).toEqual({ width: 520, height: 640, dockSide: 'left' });
    storage.setItem('ink-mark:ai-panel-layout', JSON.stringify({ width: 420, docked: true }));
    expect(loadAiPanelLayout(storage)).toEqual({ width: 420, dockSide: 'right' });
    storage.setItem('ink-mark:ai-panel-layout', JSON.stringify({ width: 10, height: 99999, dockSide: 'up' }));
    expect(loadAiPanelLayout(storage)).toBeNull();
    storage.setItem('ink-mark:ai-panel-layout', JSON.stringify({ width: 300, height: 340 }));
    expect(loadAiPanelLayout(storage)).toBeNull();
  });
});
