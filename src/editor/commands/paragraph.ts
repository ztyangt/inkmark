/**
 * 内置命令模块：paragraph
 */
import { indentLess, indentMore } from '@codemirror/commands';
import type { InkMarkEditor } from '../../core/editor';
import { viewOf } from './context';
import { parseVideoPayload } from '../../utils/video';
import type { CommandRegistrar } from './context';
import {
  insertCallout,
  insertCodeBlock,
  insertFileBlock,
  insertFootnote,
  insertHr,
  insertLinkRef,
  insertMathBlock,
  insertMermaid,
  insertParagraphNear,
  insertTable,
  insertToc,
  insertVideoBlock,
  insertYaml,
  setHeading,
  setTaskState,
  shiftHeading,
  toggleLinePrefix,
} from '../markdown-commands';

export function registerParagraphCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  ([1, 2, 3, 4, 5, 6] as const).forEach((level) => {
    register({
      id: `para.h${level}`,
      label: `标题 ${level}`,
      labelEn: `Heading ${level}`,
      icon: level <= 3 ? (`h${level}` as string) : 'heading',
      hotkey: `Mod-${level}`,
      keywords: `h${level} heading 标题 ${level}`,
      run: (e) => setHeading(viewOf(e as InkMarkEditor), level),
    });
  });
  register({
    id: 'para.paragraph',
    label: '正文',
    labelEn: 'Paragraph',
    icon: 'paragraph',
    hotkey: 'Mod-0',
    keywords: 'paragraph 正文 清除标题',
    run: (e) => setHeading(viewOf(e as InkMarkEditor), 0),
  });
  register({
    id: 'para.bulletList',
    label: '无序列表',
    labelEn: 'Bullet list',
    icon: 'bulletList',
    hotkey: 'Mod-Shift-]',
    keywords: 'bullet list 无序 列表',
    run: (e) =>
      toggleLinePrefix(viewOf(e as InkMarkEditor), {
        prefix: '- ',
        activeMatcher: /^\s*[-*+]\s+(?!\[[ xX]\]\s)/,
        placeholder: '列表项',
      }),
  });
  register({
    id: 'para.orderedList',
    label: '有序列表',
    labelEn: 'Ordered list',
    icon: 'orderedList',
    hotkey: 'Mod-Shift-[',
    keywords: 'ordered list 有序 编号 列表',
      run: (e) =>
        toggleLinePrefix(viewOf(e as InkMarkEditor), {
          prefix: '1. ',
          prefixFor: (i) => `${i + 1}. `,
          activeMatcher: /^\s*\d+[.)]\s+/,
          placeholder: '列表项',
        }),
  });
  register({
    id: 'para.taskList',
    label: '任务列表',
    labelEn: 'Task list',
    icon: 'task',
    hotkey: 'Mod-Alt-X',
    keywords: 'task todo 任务 待办 列表',
      run: (e) =>
        toggleLinePrefix(viewOf(e as InkMarkEditor), {
          prefix: '- [ ] ',
          activeMatcher: /^\s*[-*+]\s+\[[ xX]\]\s+/,
          placeholder: '任务',
        }),
  });
  register({
    id: 'para.quote',
    label: '引用',
    labelEn: 'Quote',
    icon: 'quote',
    hotkey: 'Mod-Shift-Q',
    keywords: 'quote blockquote 引用',
    run: (e) =>
      toggleLinePrefix(viewOf(e as InkMarkEditor), {
        prefix: '> ',
        activeMatcher: /^\s*>\s?/,
        // 默认行为：空行插入 `> `，不填充占位文字
        placeholder: '',
      }),
  });
  register({
    id: 'para.callout',
    label: '插入标注',
    labelEn: 'Callout',
    icon: 'callout',
    keywords: 'callout note 提示块 标注',
    run: (e, payload) => insertCallout(viewOf(e as InkMarkEditor), typeof payload === 'string' ? payload : 'note'),
  });
  register({
    id: 'para.file',
    label: '文件卡片',
    labelEn: 'File card',
    icon: 'file',
    keywords: 'file card attachment 文件 附件 卡片 分享 下载',
    run: async (e, payload) => {
      const editor = e as InkMarkEditor;
      if (payload && typeof payload === 'object') {
        const p = payload as { name?: string; url?: string };
        if (p.name) {
          insertFileBlock(viewOf(editor), p.name, p.url || '');
          return;
        }
      }
      if (typeof payload === 'string' && payload.trim()) {
        insertFileBlock(viewOf(editor), payload.trim());
        return;
      }
      await editor.executeCommand('fmt.fileLocal');
    },
  });
  register({
    id: 'para.video',
    label: '视频块',
    labelEn: 'Video block',
    icon: 'video',
    keywords: 'video movie media 视频 视频块 插入视频',
    run: async (e, payload) => {
      const editor = e as InkMarkEditor;
      if (payload && typeof payload === 'object') {
        const p = payload as { name?: string; url?: string };
        if (p.url || p.name) {
          const parsed = parseVideoPayload(p.url ? (p.name ? `${p.name} | ${p.url}` : p.url) : p.name || '');
          insertVideoBlock(viewOf(editor), p.name || parsed.name, p.url || parsed.url);
          return;
        }
      }
      if (typeof payload === 'string' && payload.trim()) {
        const parsed = parseVideoPayload(payload.trim());
        insertVideoBlock(viewOf(editor), parsed.name, parsed.url);
        return;
      }
      await editor.executeCommand('fmt.videoLocal');
    },
  });
  register({
    id: 'para.code',
    label: '代码块',
    labelEn: 'Code block',
    icon: 'code',
    hotkey: 'Mod-Shift-K',
    keywords: 'code block 代码块',
    run: (e, payload) => {
      const view = viewOf(e as InkMarkEditor);
      insertCodeBlock(view, typeof payload === 'string' ? payload : '');
    },
  });
  register({
    id: 'para.math',
    label: '公式块',
    labelEn: 'Math block',
    icon: 'math',
    hotkey: 'Mod-Alt-M',
    keywords: 'math formula latex katex 公式 数学',
    run: (e) => insertMathBlock(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'para.mermaid',
    label: 'Mermaid 图表',
    labelEn: 'Mermaid diagram',
    icon: 'mermaid',
    keywords: 'mermaid diagram 图表 流程图',
    run: (e) => {
      const editor = e as InkMarkEditor;
      insertMermaid(viewOf(editor), editor.options.locale);
    },
  });
  register({
    id: 'para.table',
    label: '表格…',
    labelEn: 'Insert table',
    icon: 'table',
    hotkey: 'Mod-T',
    keywords: 'table 表格',
    run: async (e, payload) => {
      const editor = e as InkMarkEditor;
      if (payload && typeof payload === 'object') {
        const p = payload as { rows?: number; cols?: number };
        if (p.rows && p.cols) {
          insertTable(viewOf(editor), Math.max(1, p.rows), Math.max(1, p.cols), true);
          return;
        }
      }
      const dims = await editor.openTablePicker();
      if (!dims) return;
      insertTable(viewOf(editor), dims.rows, dims.cols, true);
    },
  });
  register({
    id: 'para.hr',
    label: '分隔线',
    labelEn: 'Horizontal rule',
    icon: 'hr',
    hotkey: 'Mod-Alt--',
    keywords: 'hr divider 分隔线',
    run: (e) => insertHr(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'para.footnote',
    label: '脚注',
    labelEn: 'Footnote',
    icon: 'quote',
    hotkey: 'Mod-Alt-R',
    keywords: 'footnote 脚注',
    run: async (e) => {
      const editor = e as InkMarkEditor;
      const content = await editor.promptText({ title: '脚注', placeholder: '脚注内容', confirmLabel: '插入' });
      if (content == null) return;
      insertFootnote(viewOf(editor), content);
    },
  });
  register({
    id: 'para.toc',
    label: '目录',
    labelEn: 'Table of contents',
    icon: 'toc',
    keywords: 'toc 目录',
    run: (e) => insertToc(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'para.yaml',
    label: 'YAML 元信息',
    labelEn: 'YAML frontmatter',
    icon: 'yaml',
    keywords: 'yaml frontmatter 元信息 属性',
    run: (e) => insertYaml(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'para.headingUp',
    label: '提升标题级别',
    labelEn: 'Promote heading',
    hotkey: 'Mod-=',
    keywords: 'heading promote up 提升标题',
    run: (e) => shiftHeading(viewOf(e as InkMarkEditor), 'promote'),
  });
  register({
    id: 'para.headingDown',
    label: '降低标题级别',
    labelEn: 'Demote heading',
    hotkey: 'Mod--',
    keywords: 'heading demote down 降低标题',
    run: (e) => shiftHeading(viewOf(e as InkMarkEditor), 'demote'),
  });
  register({
    id: 'para.taskToggle',
    label: '切换任务状态',
    labelEn: 'Toggle task state',
    keywords: 'task toggle 任务 状态 切换',
    run: (e) => setTaskState(viewOf(e as InkMarkEditor), 'toggle'),
  });
  register({
    id: 'para.taskDone',
    label: '标记为完成',
    labelEn: 'Mark as done',
    keywords: 'task done complete 任务 完成',
    run: (e) => setTaskState(viewOf(e as InkMarkEditor), 'done'),
  });
  register({
    id: 'para.taskUndone',
    label: '标记为未完成',
    labelEn: 'Mark as undone',
    keywords: 'task undone 任务 未完成',
    run: (e) => setTaskState(viewOf(e as InkMarkEditor), 'undone'),
  });
  register({
    id: 'para.indentMore',
    label: '增加缩进',
    labelEn: 'Increase indent',
    keywords: 'indent list 缩进 增加缩进',
    run: (e) => {
      indentMore(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'para.indentLess',
    label: '减少缩进',
    labelEn: 'Decrease indent',
    keywords: 'outdent list 缩进 减少缩进',
    run: (e) => {
      indentLess(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'para.insertAbove',
    label: '在上方插入段落',
    labelEn: 'Insert paragraph above',
    keywords: 'paragraph above insert 上方 插入段落',
    run: (e) => insertParagraphNear(viewOf(e as InkMarkEditor), 'above'),
  });
  register({
    id: 'para.insertBelow',
    label: '在下方插入段落',
    labelEn: 'Insert paragraph below',
    keywords: 'paragraph below insert 下方 插入段落',
    run: (e) => insertParagraphNear(viewOf(e as InkMarkEditor), 'below'),
  });
  register({
    id: 'para.linkRef',
    label: '链接引用',
    labelEn: 'Link reference',
    keywords: 'link reference 链接引用',
    run: (e) => insertLinkRef(viewOf(e as InkMarkEditor)),
  });
}
