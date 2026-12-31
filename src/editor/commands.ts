/**
 * 内置命令与斜杠命令注册
 * 命令只依赖 InkMarkEditorApi 与当前 CodeMirror EditorView，不直接操作 DOM。
 * 具体命令按领域拆分在 ./commands/* 模块中，本文件负责汇总注册与斜杠命令表。
 */
import { indentLess, indentMore } from '@codemirror/commands';
import type { InkMarkCommand, InkMarkSlashCommand } from '../types';
import type { InkMarkEditor } from '../core/editor';
import type { CommandRegistry } from '../core/command-registry';
import { registerFileEditCommands } from './commands/file-edit';
import { registerViewCommands } from './commands/view';
import { registerParagraphCommands } from './commands/paragraph';
import { registerFormatCommands } from './commands/format';
import { registerClipboardCommands } from './commands/clipboard';
import { registerBlockCommands } from './commands/block';
import { registerTidyCommands } from './commands/tidy';
import { registerAiCommands } from './commands/ai';

/** 会修改文档内容的内置命令 id 判定（供只读模式与命令元数据使用） */
const READONLY_BLOCKED_COMMANDS = new Set([
  'edit.undo',
  'edit.redo',
  'edit.cut',
  'edit.paste',
  'edit.pastePlain',
  'edit.insertDate',
  'edit.emoji',
  'block.moveUp',
  'block.moveDown',
  'block.duplicate',
  'block.delete',
]);

export function isMutatingCommandId(id: string): boolean {
  return (
    id.startsWith('para.') ||
    id.startsWith('fmt.') ||
    id.startsWith('tidy.') ||
    READONLY_BLOCKED_COMMANDS.has(id)
  );
}

/** 注册默认命令集（按领域模块汇总） */
export function registerDefaultCommands(editor: InkMarkEditor, registry: CommandRegistry): void {
  const register = (cmd: InkMarkCommand) =>
    registry.register({ ...cmd, mutating: cmd.mutating ?? isMutatingCommandId(cmd.id) });
  const registrar = register;

  registerFileEditCommands(registrar, editor);
  registerViewCommands(registrar, editor);
  registerParagraphCommands(registrar, editor);
  registerFormatCommands(registrar, editor);
  registerClipboardCommands(registrar, editor);
  registerBlockCommands(registrar, editor);
  registerTidyCommands(registrar, editor);
  registerAiCommands(registrar, editor);
}

/** 注册内置斜杠命令 */
export function registerDefaultSlashCommands(editor: InkMarkEditor): void {
  const commands: InkMarkSlashCommand[] = [
    {
      id: 'h1',
      label: '一级标题',
      labelEn: 'Heading 1',
      description: '大标题',
      icon: 'h1',
      keywords: 'h1 title 标题 一级',
      template: '# ${cursor}',
    },
    {
      id: 'h2',
      label: '二级标题',
      labelEn: 'Heading 2',
      icon: 'h2',
      keywords: 'h2 标题 二级',
      template: '## ${cursor}',
    },
    {
      id: 'h3',
      label: '三级标题',
      labelEn: 'Heading 3',
      icon: 'h3',
      keywords: 'h3 标题 三级',
      template: '### ${cursor}',
    },
    {
      id: 'paragraph',
      label: '正文',
      labelEn: 'Paragraph',
      icon: 'paragraph',
      keywords: 'p paragraph 正文 段落',
      run: () => editor.executeCommand('para.paragraph'),
    },
    {
      id: 'bullet',
      label: '无序列表',
      labelEn: 'Bullet list',
      icon: 'bulletList',
      keywords: 'list bullet 列表',
      template: '- ${cursor}',
    },
    {
      id: 'ordered',
      label: '有序列表',
      labelEn: 'Ordered list',
      icon: 'orderedList',
      keywords: 'ordered list 列表 编号',
      template: '1. ${cursor}',
    },
    {
      id: 'task',
      label: '任务列表',
      labelEn: 'Task list',
      icon: 'task',
      keywords: 'task todo 任务',
      template: '- [ ] ${cursor}',
    },
    {
      id: 'quote',
      label: '引用',
      labelEn: 'Quote',
      icon: 'quote',
      keywords: 'quote 引用',
      template: '> ${cursor}',
    },
    {
      id: 'indent',
      label: '增加缩进',
      labelEn: 'Indent',
      icon: 'bulletList',
      keywords: 'indent 缩进 增加缩进',
      run: () => {
        const view = editor.getView();
        if (view) indentMore(view);
      },
    },
    {
      id: 'outdent',
      label: '减少缩进',
      labelEn: 'Outdent',
      icon: 'bulletList',
      keywords: 'outdent 缩进 减少缩进',
      run: () => {
        const view = editor.getView();
        if (view) indentLess(view);
      },
    },
    {
      id: 'callout',
      label: '插入标注 [!note]',
      labelEn: 'Callout',
      icon: 'callout',
      keywords: 'callout note tip 提示 标注',
      template: '> [!note]\n> ${cursor}',
    },
    {
      id: 'file',
      label: '文件卡片',
      labelEn: 'File card',
      icon: 'file',
      keywords: 'file attachment 文件 附件 卡片 分享 下载',
      run: () => void editor.executeCommand('fmt.fileLocal'),
    },
    {
      id: 'video',
      label: '视频块',
      labelEn: 'Video block',
      icon: 'video',
      keywords: 'video movie 视频 影片 视频块',
      run: () => void editor.executeCommand('fmt.videoLocal'),
    },
    {
      id: 'code',
      label: '代码块 ```',
      labelEn: 'Code block',
      icon: 'code',
      keywords: 'code 代码',
      template: '```\n${cursor}\n```',
    },
    {
      id: 'math',
      label: '公式块 $$',
      labelEn: 'Math block',
      icon: 'math',
      keywords: 'math latex 公式',
      template: '$$\n${cursor}\n$$',
    },
    {
      id: 'mermaid',
      label: 'Mermaid 图表',
      labelEn: 'Mermaid diagram',
      icon: 'mermaid',
      keywords: 'mermaid diagram 图表 流程图',
      template: '```mermaid\n${cursor}\n```',
    },
    {
      id: 'table',
      label: '插入表格 2×2',
      labelEn: 'Insert table 2×2',
      icon: 'table',
      keywords: 'table 表格',
      template: '|  |  |\n| --- | --- |\n| ${cursor} |  |',
    },
    {
      id: 'toc',
      label: '目录 [TOC]',
      labelEn: 'Table of contents',
      icon: 'toc',
      keywords: 'toc 目录',
      run: () => editor.executeCommand('para.toc'),
    },
    {
      id: 'link',
      label: '链接 [text](url)',
      labelEn: 'Link',
      icon: 'link',
      keywords: 'link 链接',
      template: '[${cursor}]()',
    },
    {
      id: 'wikilink',
      label: '双链',
      labelEn: 'Wiki link',
      icon: 'wikilink',
      keywords: 'wiki link 双链',
      template: '[[${cursor}]]',
    },
    {
      id: 'footnote',
      label: '脚注 [^1]',
      labelEn: 'Footnote',
      icon: 'quote',
      keywords: 'footnote 脚注',
      run: () => editor.executeCommand('para.footnote'),
    },
    {
      id: 'image',
      label: '从网络插入图片… ![alt](url)',
      labelEn: 'Image',
      icon: 'image',
      keywords: 'image 图片',
      template: '![${cursor}]()',
    },
    {
      id: 'imageBlock',
      label: '插入图片…',
      labelEn: 'Insert image…',
      icon: 'image',
      keywords: 'image picture upload 图片 插入图片 上传',
      run: () => editor.executeCommand('fmt.imageBlock'),
    },
    {
      id: 'hr',
      label: '分隔线 ---',
      labelEn: 'Divider',
      icon: 'hr',
      keywords: 'divider hr 分隔线',
      template: '---\n${cursor}',
    },
    {
      id: 'bold',
      label: '加粗 **text**',
      labelEn: 'Bold',
      icon: 'bold',
      keywords: 'bold 加粗 粗体',
      template: '**${cursor}**',
    },
    {
      id: 'italic',
      label: '斜体 *text*',
      labelEn: 'Italic',
      icon: 'italic',
      keywords: 'italic 斜体',
      template: '*${cursor}*',
    },
    {
      id: 'highlightSlash',
      label: '高亮 ==text==',
      labelEn: 'Highlight',
      icon: 'highlight',
      keywords: 'highlight 高亮',
      template: '==${cursor}==',
    },
    {
      id: 'strikeSlash',
      label: '删除线 ~~text~~',
      labelEn: 'Strikethrough',
      icon: 'strike',
      keywords: 'strike 删除线',
      template: '~~${cursor}~~',
    },
    {
      id: 'inlineCode',
      label: '行内代码 `code`',
      labelEn: 'Inline code',
      icon: 'code',
      keywords: 'inline code 行内代码',
      template: '`${cursor}`',
    },
    {
      id: 'ai',
      label: '询问 AI',
      labelEn: 'Ask AI',
      description: '打开 AI 助手',
      icon: 'ai',
      keywords: 'ai assistant 人工智能',
      run: () => editor.toggleAi(true),
    },
  ];
  for (const command of commands) editor.registerSlashCommand(command);
}
