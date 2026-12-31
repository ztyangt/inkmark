import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import {
  applyHighlight,
  clearFormat,
  getBlockLink,
  insertAtSelection,
  insertCallout,
  insertTable,
  setHeading,
  setTaskState,
  shiftHeading,
  toggleLinePrefix,
  toPlainText,
  wrapSelection,
} from '../../src/editor/markdown-commands';
import {
  collapseBlankLines,
  padTables,
  removeBlankLines,
  tidyChineseTypography,
  trimTrailingWhitespace,
} from '../../src/editor/tidy';
import {
  deleteCurrentBlock,
  duplicateBlock,
  moveBlockByDirection,
  moveBlockTo,
  selectCurrentBlock,
} from '../../src/editor/block-ops';
import { computeEditorContext } from '../../src/editor/context-state';
import { buildContextMenuItems } from '../../src/editor/context-menu';

function createView(doc: string, anchor = doc.length, head = anchor) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = EditorState.create({
    doc,
    selection: { anchor, head },
    extensions: [history(), markdown({ base: markdownLanguage })],
  });
  const view = new EditorView({ state, parent: host });
  return {
    view,
    get value() {
      return view.state.doc.toString();
    },
    cleanup() {
      view.destroy();
      host.remove();
    },
  };
}

describe('markdown-commands', () => {
  it('setHeading / shiftHeading 切换标题级别', () => {
    const t = createView('Hello', 2);
    setHeading(t.view, 2);
    expect(t.value).toBe('## Hello');
    shiftHeading(t.view, 'promote');
    expect(t.value).toBe('# Hello');
    shiftHeading(t.view, 'demote');
    expect(t.value).toBe('## Hello');
    setHeading(t.view, 0);
    expect(t.value).toBe('Hello');
    t.cleanup();
  });

  it('wrapSelection 包裹选区并支持空选区占位', () => {
    const t = createView('hello world', 0, 5);
    wrapSelection(t.view, '**', '**', '粗体文本');
    expect(t.value).toBe('**hello** world');
    const t2 = createView('a ', 2);
    wrapSelection(t2.view, '<u>', '</u>', '下划线文本');
    expect(t2.value).toBe('a <u>下划线文本</u>');
    expect(t2.view.state.sliceDoc(t2.view.state.selection.main.from, t2.view.state.selection.main.to)).toBe('下划线文本');
    t.cleanup();
    t2.cleanup();
  });

  it('toggleLinePrefix 切换列表前缀', () => {
    const t = createView('item', 2);
    toggleLinePrefix(t.view, { prefix: '- ' });
    expect(t.value).toBe('- item');
    toggleLinePrefix(t.view, { prefix: '- ' });
    expect(t.value).toBe('item');
    t.cleanup();
  });

  it('applyHighlight 添加/移除彩色高亮', () => {
    const t = createView('重点', 0, 2);
    applyHighlight(t.view, 'red');
    expect(t.value).toBe('==🔴重点==');
    t.cleanup();
  });

  it('clearFormat 移除行首与行内格式', () => {
    const t = createView('## **粗体** 文本', 5);
    clearFormat(t.view);
    expect(t.value).toBe('粗体 文本');
    t.cleanup();
  });

  it('insertCallout / insertTable / insertAtSelection 插入内容', () => {
    const t = createView('', 0);
    insertCallout(t.view, 'tip');
    expect(t.value).toContain('> [!tip]');
    const t2 = createView('', 0);
    insertTable(t2.view, 2, 3, true);
    expect(t2.value).toContain('| --- | --- | --- |');
    const t3 = createView('ab', 1);
    insertAtSelection(t3.view, 'X');
    expect(t3.value).toBe('aXb');
    t.cleanup();
    t2.cleanup();
    t3.cleanup();
  });

  it('setTaskState 切换任务列表状态', () => {
    const t = createView('- [ ] 待办', 5);
    setTaskState(t.view, 'done');
    expect(t.value).toBe('- [x] 待办');
    setTaskState(t.view, 'toggle');
    expect(t.value).toBe('- [ ] 待办');
    t.cleanup();
  });

  it('toPlainText / getBlockLink 输出纯文本与块链接', () => {
    expect(toPlainText('**粗体** [链接](https://a.b) `code`')).toContain('粗体');
    const t = createView('# 我的标题\n\n正文内容', 9);
    expect(getBlockLink(t.view)).toBe('[[#我的标题]]');
    t.cleanup();
  });
});

describe('tidy commands', () => {
  it('trimTrailingWhitespace / collapseBlankLines / removeBlankLines', () => {
    const t = createView('a   \nb\t\n\n\n\nc', 0);
    trimTrailingWhitespace(t.view);
    expect(t.value).toBe('a\nb\n\n\n\nc');
    collapseBlankLines(t.view);
    expect(t.value).toBe('a\nb\n\nc');
    removeBlankLines(t.view);
    expect(t.value).toBe('a\nb\nc');
    t.cleanup();
  });

  it('padTables / tidyChineseTypography', () => {
    const t = createView('段落\n| a | b |\n| - | - |\n| 1 | 2 |\n段落', 0);
    padTables(t.view);
    expect(t.value.startsWith('段落\n\n|')).toBe(true);
    expect(t.value).toContain('| 1 | 2 |\n\n段落');
    const t2 = createView('中文English中文', 0);
    tidyChineseTypography(t2.view);
    expect(t2.value).toBe('中文 English 中文');
    t.cleanup();
    t2.cleanup();
  });
});

describe('block-ops', () => {
  it('duplicate / delete / move / select block', () => {
    const t = createView('第一段\n\n第二段', 2);
    duplicateBlock(t.view);
    expect(t.value).toBe('第一段\n\n第一段\n\n第二段');
    t.cleanup();
    const t2 = createView('第一段\n\n第二段', 2);
    moveBlockByDirection(t2.view, 'down');
    expect(t2.value).toBe('第二段\n\n第一段');
    deleteCurrentBlock(t2.view);
    expect(t2.value).not.toContain('第一段');
    t2.cleanup();
    const t3 = createView('第一段\n\n第二段', 2);
    selectCurrentBlock(t3.view);
    expect(t3.view.state.selection.main.from).toBe(0);
    expect(t3.view.state.selection.main.to).toBe(3);
    t3.cleanup();
  });

  it('移动块后保持光标在块内的相对位置不变', () => {
    // 下移：光标位于第一段内偏移 2
    const down = createView('第一段\n\n第二段', 2);
    moveBlockByDirection(down.view, 'down');
    expect(down.value).toBe('第二段\n\n第一段');
    expect(down.view.state.selection.main.head).toBe(7); // 第二段(3) + \n\n(2) + 偏移 2
    down.cleanup();

    // 上移：光标位于第二段内偏移 2
    const up = createView('第一段\n\n第二段', 7);
    moveBlockByDirection(up.view, 'up');
    expect(up.value).toBe('第二段\n\n第一段');
    expect(up.view.state.selection.main.head).toBe(2);
    up.cleanup();

    // 拖拽移动（moveBlockTo）：块内光标保持相对位置
    const drag = createView('第一段\n\n第二段\n\n第三段', 2);
    moveBlockTo(drag.view, 0, drag.view.state.doc.line(3).from, true);
    expect(drag.value).toBe('第二段\n\n第一段\n\n第三段');
    expect(drag.view.state.selection.main.head).toBe(7);
    drag.cleanup();

    // 拖拽移动时，光标在其他块内：光标跟随其所在块（第三段内偏移 1）
    const outsideAnchor = '第一段\n\n第二段\n\n第三段'.indexOf('第三段') + 1;
    const dragOutside = createView('第一段\n\n第二段\n\n第三段', outsideAnchor);
    moveBlockTo(dragOutside.view, 0, dragOutside.view.state.doc.line(3).from, true);
    expect(dragOutside.value).toBe('第二段\n\n第一段\n\n第三段');
    expect(dragOutside.view.state.doc.lineAt(dragOutside.view.state.selection.main.head).text).toBe('第三段');
    expect(dragOutside.view.state.selection.main.head - dragOutside.view.state.doc.lineAt(dragOutside.view.state.selection.main.head).from).toBe(
      1,
    );
    dragOutside.cleanup();
  });
});

describe('context-state / context-menu', () => {
  it('computeEditorContext 识别标题与粗体格式', () => {
    const t = createView('# **标题**', 5);
    const ctx = computeEditorContext(t.view.state);
    expect(ctx.block).toBe('h1');
    expect(ctx.headingLevel).toBe(1);
    expect(ctx.formats.has('bold')).toBe(true);
    t.cleanup();
  });

  it('buildContextMenuItems 生成中英文菜单并禁用只读编辑项', () => {
    const t = createView('# 标题\n\n正文', 8);
    const ctx = computeEditorContext(t.view.state);
    const items = buildContextMenuItems({
      locale: 'zh-CN',
      readonly: true,
      mode: 'live',
      lineWidth: 'standard',
      hasSelection: false,
      context: ctx,
      aiConfigured: true,
      titleBlock: true,
      abstractBlock: true,
      command: () => undefined,
    });
    expect(items.length).toBeGreaterThan(0);
    const flat = JSON.stringify(items);
    expect(flat).toContain('fmt.bold');
    // 右键菜单不再展示「复制为 Markdown / 复制块链接」（命令与快捷键仍保留）
    expect(flat).not.toContain('edit.copyMarkdown');
    expect(flat).not.toContain('block.copyLink');
    // 顶部快捷图标组只保留一行：剪切 / 复制 / 粘贴 / 清除格式 / 加粗 / 斜体 / 高亮（连续无分隔线）
    const quickIndexes = items.map((item, index) => (item.type === 'quick' ? index : -1)).filter((index) => index >= 0);
    expect(quickIndexes.map((index) => items[index].command)).toEqual([
      'edit.cut',
      'edit.copy',
      'edit.paste',
      'fmt.clear',
      'fmt.bold',
      'fmt.italic',
      'fmt.highlight',
    ]);
    expect(quickIndexes[quickIndexes.length - 1] - quickIndexes[0] + 1).toBe(quickIndexes.length);
    // 顶部快捷栏保持最顶部；已配置 AI 时「AI 助手」子菜单位于快捷栏后的首个子菜单，不再放在「插件」下
    expect(items[0]?.type).toBe('quick');
    expect(items[0]?.command).toBe('edit.cut');
    const aiIndex = items.findIndex((item) => item.id === 'sub.ai');
    const imageIndex = items.findIndex((item) => item.id === 'sub.image');
    expect(aiIndex).toBeGreaterThan(quickIndexes[quickIndexes.length - 1]);
    expect(aiIndex).toBeLessThan(imageIndex);
    // AI 助手与图片下方不设分割线
    expect(items[aiIndex + 1]?.type).not.toBe('separator');
    expect(items[aiIndex + 1]?.id).toBe('sub.image');
    expect(items[imageIndex + 1]?.type).not.toBe('separator');
    expect(items[imageIndex + 1]?.id).toBe('sub.format');
    // 整理 / 源码模式 / 行宽 同组：整理前有分割线，三者之间无分割线
    const tidyIndex = items.findIndex((item) => item.id === 'sub.tidy');
    const sourceIndex = items.findIndex((item) => item.id === 'mode.source');
    const widthIndex = items.findIndex((item) => item.id === 'sub.width');
    expect(items[tidyIndex - 1]?.type).toBe('separator');
    expect(sourceIndex).toBe(tidyIndex + 1);
    expect(widthIndex).toBe(sourceIndex + 1);
    const aiSubmenu = items.find((item) => item.id === 'sub.ai');
    expect(aiSubmenu?.label).toBe('AI 助手');
    expect(aiSubmenu?.submenu?.map((item) => item.command)).toEqual([
      'ai.polish',
      'ai.translate',
      'ai.explain',
      'ai.ask',
      'ai.continue',
      'ai.summarize',
      'ai.title',
      'ai.abstract',
    ]);
    expect(aiSubmenu?.submenu?.map((item) => item.label)).toEqual([
      '润色',
      '翻译',
      '解释',
      '问 AI',
      '续写',
      '总结',
      '生成标题',
      '总结摘要',
    ]);
    // 无选区时「润色 / 翻译 / 解释 / 问 AI」禁用，「续写 / 总结 / 标题 / 摘要」仍可用
    expect(aiSubmenu?.submenu?.slice(0, 4).map((item) => item.disabled)).toEqual([true, true, true, true]);
    expect(aiSubmenu?.submenu?.slice(4).map((item) => Boolean(item.disabled))).toEqual([false, false, false, false]);
    // 有选区时三项启用
    const selectedMenu = buildContextMenuItems({
      locale: 'zh-CN',
      readonly: false,
      mode: 'live',
      lineWidth: 'standard',
      hasSelection: true,
      context: ctx,
      aiConfigured: true,
      titleBlock: true,
      abstractBlock: true,
      command: () => undefined,
    });
    const selectedAi = selectedMenu.find((item) => item.id === 'sub.ai');
    expect(selectedAi?.submenu?.slice(0, 3).map((item) => Boolean(item.disabled))).toEqual([false, false, false]);
    expect(flat).not.toContain('"label":"插件"');

    // 未配置 AI 时不展示 AI 助手子菜单
    const unconfiguredItems = buildContextMenuItems({
      locale: 'zh-CN',
      readonly: false,
      mode: 'live',
      lineWidth: 'standard',
      hasSelection: false,
      context: ctx,
      aiConfigured: false,
      command: () => undefined,
    });
    expect(unconfiguredItems.some((item) => item.id === 'sub.ai')).toBe(false);
    expect(JSON.stringify(unconfiguredItems)).not.toContain('ai.polish');

    // 未加载标题块 / 摘要区时，右键菜单 AI 子菜单隐藏对应生成标题 / 总结摘要项
    const noMetaMenu = buildContextMenuItems({
      locale: 'zh-CN',
      readonly: false,
      mode: 'live',
      lineWidth: 'standard',
      hasSelection: false,
      context: ctx,
      aiConfigured: true,
      titleBlock: false,
      abstractBlock: false,
      command: () => undefined,
    });
    expect(noMetaMenu.find((item) => item.id === 'sub.ai')?.submenu?.map((item) => item.command)).toEqual([
      'ai.polish',
      'ai.translate',
      'ai.explain',
      'ai.ask',
      'ai.continue',
      'ai.summarize',
    ]);

    const titleOnlyMenu = buildContextMenuItems({
      locale: 'zh-CN',
      readonly: false,
      mode: 'live',
      lineWidth: 'standard',
      hasSelection: false,
      context: ctx,
      aiConfigured: true,
      titleBlock: true,
      abstractBlock: false,
      command: () => undefined,
    });
    expect(titleOnlyMenu.find((item) => item.id === 'sub.ai')?.submenu?.map((item) => item.command)).toEqual([
      'ai.polish',
      'ai.translate',
      'ai.explain',
      'ai.ask',
      'ai.continue',
      'ai.summarize',
      'ai.title',
    ]);

    const abstractOnlyMenu = buildContextMenuItems({
      locale: 'zh-CN',
      readonly: false,
      mode: 'live',
      lineWidth: 'standard',
      hasSelection: false,
      context: ctx,
      aiConfigured: true,
      titleBlock: false,
      abstractBlock: true,
      command: () => undefined,
    });
    expect(abstractOnlyMenu.find((item) => item.id === 'sub.ai')?.submenu?.map((item) => item.command)).toEqual([
      'ai.polish',
      'ai.translate',
      'ai.explain',
      'ai.ask',
      'ai.continue',
      'ai.summarize',
      'ai.abstract',
    ]);

    const bold = items.find((i) => i.command === 'fmt.bold');
    expect(bold?.disabled).toBe(true);
    t.cleanup();
  });
});
