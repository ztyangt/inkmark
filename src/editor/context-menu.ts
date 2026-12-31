/**
 * 右键菜单项构建：编辑器右键菜单逐项对齐。
 * 菜单结构：
 *   单行快捷图标组（剪切/复制/粘贴/清除格式/加粗/斜体/高亮）
 *   AI 助手 ›（仅已配置 AI 时展示，位于子菜单首项）、图片 ›、格式 ›、标题 ›、段落 ›、插入 ›、整理 ›
 *   源码模式、行宽 ›
 * 每项只携带命令 id 与 payload，由编辑器控制器统一执行，便于复用命令面板/快捷键/插件体系。
 */
import type { ContextMenuItem } from '../elements/ink-context-menu';
import type { InkMarkLineWidth, InkMarkLocale, InkMarkMode } from '../types';
import type { EditorContextState } from './context-state';
import { CALLOUT_TYPES, calloutMenuLabel } from '../utils/callout';

export interface ContextMenuBuildInput {
  locale: InkMarkLocale;
  readonly: boolean;
  mode: InkMarkMode;
  lineWidth: InkMarkLineWidth;
  hasSelection: boolean;
  context: EditorContextState | null;
  /** AI 助手是否已配置（未配置时不展示 AI 助手子菜单） */
  aiConfigured?: boolean;
  /** 是否加载独立标题块（未加载时不展示「生成标题」AI 快捷项） */
  titleBlock?: boolean;
  /** 是否加载独立摘要区（未加载时不展示「总结摘要」AI 快捷项） */
  abstractBlock?: boolean;
  /** 查询命令元信息（本地化标签与快捷键） */
  command: (id: string) => { label: string; hotkey?: string; mutating?: boolean } | undefined;
}

interface ItemOptions {
  id?: string;
  label?: string;
  payload?: unknown;
  checked?: boolean;
  disabled?: boolean;
  hotkey?: string;
}

/**
 * 只读模式下是否禁用命令：优先使用命令注册表中的 mutating 元数据，
 * 查不到命令定义时回退到内置前缀/白名单判定。
 */
function isMutating(id: string, input: ContextMenuBuildInput): boolean {
  const meta = input.command(id)?.mutating;
  if (meta !== undefined) return meta;
  return (
    id.startsWith('para.') ||
    id.startsWith('fmt.') ||
    id.startsWith('tidy.') ||
    id === 'edit.cut' ||
    id === 'edit.paste' ||
    id === 'edit.pastePlain' ||
    id === 'block.moveUp' ||
    id === 'block.moveDown' ||
    id === 'block.duplicate' ||
    id === 'block.delete'
  );
}

export function buildContextMenuItems(input: ContextMenuBuildInput): ContextMenuItem[] {
  const isEn = input.locale === 'en-US';
  const tr = (zh: string, en: string) => (isEn ? en : zh);
  const ctx = input.context;
  const headingLevel = ctx?.headingLevel ?? 0;
  const formats = ctx?.formats ?? new Set<string>();
  const block = ctx?.block ?? 'paragraph';
  const isSource = input.mode === 'source';
  const inTask = block === 'taskList';

  const sep = (): ContextMenuItem => ({ type: 'separator' });

  const cmdItem = (commandId: string, opts: ItemOptions = {}): ContextMenuItem => {
    const meta = input.command(commandId);
    const item: ContextMenuItem = {
      type: 'item',
      id: opts.id || commandId,
      label: opts.label || meta?.label || commandId,
      command: commandId,
      hotkey: opts.hotkey ?? meta?.hotkey,
    };
    if (opts.payload !== undefined) item.payload = opts.payload;
    if (opts.checked !== undefined) item.checked = opts.checked;
    const disabled = opts.disabled ?? (input.readonly && isMutating(commandId, input));
    if (disabled) item.disabled = true;
    return item;
  };

  const submenuItem = (id: string, label: string, submenu: ContextMenuItem[]): ContextMenuItem => ({
    type: 'item',
    id,
    label,
    submenu,
  });

  const quickItem = (commandId: string, icon: string, opts: { payload?: unknown; active?: boolean; disabled?: boolean } = {}): ContextMenuItem => {
    const meta = input.command(commandId);
    const item: ContextMenuItem = {
      type: 'quick',
      id: `quick.${commandId}`,
      label: meta?.label || commandId,
      command: commandId,
      hotkey: meta?.hotkey,
      icon,
      active: opts.active,
    };
    if (opts.payload !== undefined) item.payload = opts.payload;
    const disabled = opts.disabled ?? (input.readonly && isMutating(commandId, input));
    if (disabled) item.disabled = true;
    return item;
  };

  /* ------------------------------ 子菜单 ------------------------------ */

  const imageSubmenu = (): ContextMenuItem[] => [
    cmdItem('fmt.imageBlock'),
    cmdItem('fmt.imageLocal'),
    cmdItem('fmt.image', { label: tr('从网络插入图片…', 'Insert image from URL…') }),
  ];

  const formatSubmenu = (): ContextMenuItem[] => [
    cmdItem('fmt.bold', { checked: formats.has('bold') }),
    cmdItem('fmt.italic', { checked: formats.has('italic') }),
    cmdItem('fmt.underline', { checked: formats.has('underline') }),
    cmdItem('fmt.code', { checked: formats.has('code') }),
    sep(),
    cmdItem('fmt.strike', { checked: formats.has('strike') }),
    cmdItem('fmt.highlight', { payload: 'toggle', checked: formats.has('highlight') }),
    cmdItem('fmt.superscript', { checked: formats.has('superscript') }),
    cmdItem('fmt.subscript', { checked: formats.has('subscript') }),
    cmdItem('fmt.inlineMath', { checked: formats.has('inlineMath') }),
    sep(),
    cmdItem('fmt.link', { checked: formats.has('link') || formats.has('wikilink') }),
    sep(),
    cmdItem('fmt.clear'),
  ];

  const headingSubmenu = (): ContextMenuItem[] => [
    cmdItem('para.paragraph', { checked: headingLevel === 0 }),
    ...[1, 2, 3, 4, 5, 6].map((level) => cmdItem(`para.h${level}`, { checked: headingLevel === level })),
    sep(),
    cmdItem('para.headingUp'),
    cmdItem('para.headingDown'),
  ];

  const paragraphSubmenu = (): ContextMenuItem[] => [
    cmdItem('para.table'),
    cmdItem('para.code'),
    cmdItem('para.math'),
    sep(),
    cmdItem('para.quote', { checked: block === 'quote' || block === 'callout' }),
    sep(),
    cmdItem('para.orderedList', { checked: block === 'orderedList' }),
    cmdItem('para.bulletList', { checked: block === 'bulletList' }),
    cmdItem('para.taskList', { checked: inTask }),
    sep(),
    submenuItem('sub.taskState', tr('任务状态', 'Task state'), [
      cmdItem('para.taskToggle', { disabled: !inTask }),
      cmdItem('para.taskDone', { disabled: !inTask }),
      cmdItem('para.taskUndone', { disabled: !inTask }),
    ]),
    submenuItem('sub.indent', tr('列表缩进', 'List indent'), [
      cmdItem('para.indentMore'),
      cmdItem('para.indentLess'),
    ]),
    sep(),
    cmdItem('para.insertAbove'),
    cmdItem('para.insertBelow'),
    sep(),
    cmdItem('para.linkRef'),
    cmdItem('para.footnote'),
    sep(),
    cmdItem('para.hr'),
    cmdItem('para.toc'),
    cmdItem('para.yaml'),
  ];

  const calloutSubmenu = (): ContextMenuItem[] =>
    CALLOUT_TYPES.map((type) =>
      cmdItem('para.callout', {
        id: `callout.${type.key}`,
        label: calloutMenuLabel(type, isEn),
        payload: type.key,
      }),
    );

  const insertSubmenu = (): ContextMenuItem[] => [
    cmdItem('para.yaml', { id: 'insert.props', label: tr('添加属性…', 'Add properties…') }),
    cmdItem('para.table'),
    submenuItem('sub.callout', tr('标注', 'Callout'), calloutSubmenu()),
    cmdItem('para.code'),
    cmdItem('para.math'),
    cmdItem('fmt.imageBlock'),
    cmdItem('fmt.imageLocal'),
    cmdItem('fmt.image', { label: tr('从网络插入图片…', 'Insert image from URL…') }),
    cmdItem('fmt.fileLocal', { label: tr('插入文件…', 'Insert file…') }),
    cmdItem('fmt.videoLocal', { label: tr('插入视频…', 'Insert video…') }),
    sep(),
    cmdItem('para.hr'),
    cmdItem('para.footnote'),
    cmdItem('para.toc'),
  ];

  const tidySubmenu = (): ContextMenuItem[] => [
    cmdItem('tidy.typography'),
    cmdItem('tidy.trimTrailing'),
    cmdItem('tidy.collapseBlank'),
    cmdItem('tidy.removeBlank'),
    cmdItem('tidy.padTables'),
  ];

  const widthSubmenu = (): ContextMenuItem[] => [
    cmdItem('view.widthNarrow', { checked: input.lineWidth === 'narrow' }),
    cmdItem('view.widthStandard', { checked: input.lineWidth === 'standard' }),
    cmdItem('view.widthWide', { checked: input.lineWidth === 'wide' }),
    cmdItem('view.widthFull', { checked: input.lineWidth === 'full' }),
  ];

  const aiSubmenu = (): ContextMenuItem[] => [
    // 润色 / 翻译 / 解释 / 问 AI 需要选区，无选区时禁用
    cmdItem('ai.polish', { label: tr('润色', 'Polish'), disabled: !input.hasSelection }),
    cmdItem('ai.translate', { label: tr('翻译', 'Translate'), disabled: !input.hasSelection }),
    cmdItem('ai.explain', { label: tr('解释', 'Explain'), disabled: !input.hasSelection }),
    cmdItem('ai.ask', { label: tr('问 AI', 'Ask AI'), disabled: !input.hasSelection }),
    cmdItem('ai.continue', { label: tr('续写', 'Continue writing') }),
    cmdItem('ai.summarize', { label: tr('总结', 'Summarize') }),
    ...(input.titleBlock ? [cmdItem('ai.title', { label: tr('生成标题', 'Generate title') })] : []),
    ...(input.abstractBlock ? [cmdItem('ai.abstract', { label: tr('总结摘要', 'Summarize abstract') })] : []),
  ];

  /* ------------------------------ 主菜单 ------------------------------ */

  const items: ContextMenuItem[] = [
    // 顶部快捷图标组固定单行并始终位于最顶部：剪切 / 复制 / 粘贴 / 清除格式 / 加粗 / 斜体 / 高亮
    quickItem('edit.cut', 'cut'),
    quickItem('edit.copy', 'copy'),
    quickItem('edit.paste', 'paste'),
    quickItem('fmt.clear', 'clear'),
    quickItem('fmt.bold', 'bold', { active: formats.has('bold') }),
    quickItem('fmt.italic', 'italic', { active: formats.has('italic') }),
    quickItem('fmt.highlight', 'highlight', { payload: 'toggle', active: formats.has('highlight') }),
    sep(),
    // AI 助手仅在实际配置 AI（baseURL + API Key 或本地地址）时展示，位于快捷栏下方首项
    ...(input.aiConfigured ? [submenuItem('sub.ai', tr('AI 助手', 'AI assistant'), aiSubmenu())] : []),
    submenuItem('sub.image', tr('图片', 'Image'), imageSubmenu()),
    submenuItem('sub.format', tr('格式', 'Format'), formatSubmenu()),
    submenuItem('sub.heading', tr('标题', 'Heading'), headingSubmenu()),
    submenuItem('sub.paragraph', tr('段落', 'Paragraph'), paragraphSubmenu()),
    submenuItem('sub.insert', tr('插入', 'Insert'), insertSubmenu()),
    sep(),
    // 整理 / 源码模式 / 行宽 作为独立分组
    submenuItem('sub.tidy', tr('整理', 'Tidy'), tidySubmenu()),
    {
      type: 'item',
      id: 'mode.source',
      label: tr('源码模式', 'Source mode'),
      command: isSource ? 'mode.live' : 'mode.source',
      hotkey: input.command('mode.source')?.hotkey,
      checked: isSource,
    },
    submenuItem('sub.width', tr('行宽', 'Line width'), widthSubmenu()),
  ];

  return items;
}
