/**
 * 内置命令模块：format
 */
import type { InkMarkEditor } from '../../core/editor';
import { viewOf, readFileAsDataURL } from './context';
import { computeEditorContext } from '../context-state';
import type { CommandRegistrar } from './context';
import { reportError } from '../../utils/errors';
import {
  openFileInsertDialog,
  openImageInsertDialog,
  openVideoInsertDialog,
} from '../media-insert-dialog';
import {
  applyHighlight,
  clearFormat,
  insertAtSelection,
  insertBlock,
  insertImage,
  insertImages,
  insertLink,
  setHeading,
  wrapSelection,
} from '../markdown-commands';

export function registerFormatCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  register({
    id: 'fmt.clear',
    label: '清除格式',
    labelEn: 'Clear formatting',
    icon: 'clear',
    hotkey: 'Mod-\\',
    keywords: 'clear format 清除格式 取消格式',
    run: (e) => clearFormat(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'fmt.bold',
    label: '加粗',
    labelEn: 'Bold',
    icon: 'bold',
    hotkey: 'Mod-B',
    keywords: 'bold strong 加粗 粗体',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '**', '**', '粗体文本'),
  });
  register({
    id: 'fmt.italic',
    label: '斜体',
    labelEn: 'Italic',
    icon: 'italic',
    hotkey: 'Mod-I',
    keywords: 'italic em 斜体',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '*', '*', '斜体文本'),
  });
  register({
    id: 'fmt.strike',
    label: '删除线',
    labelEn: 'Strikethrough',
    icon: 'strike',
    hotkey: 'Ctrl-Shift-`',
    keywords: 'strike delete 删除线',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '~~', '~~', '删除线文本'),
  });
  register({
    id: 'fmt.highlight',
    label: '高亮',
    labelEn: 'Highlight',
    icon: 'highlight',
    hotkey: 'Mod-Shift-H',
    keywords: 'highlight mark 高亮',
    run: (e, payload) => {
      const action = typeof payload === 'string' ? payload : '';
      const editor = e as InkMarkEditor;
      const view = viewOf(editor);
      if (action === 'toggle') {
        // 切换语义：已有高亮则移除，否则应用默认高亮（右键菜单 / 快捷按钮）
        const ctx = computeEditorContext(view.state);
        applyHighlight(view, undefined, ctx.formats.has('highlight'));
        return;
      }
      applyHighlight(
        view,
        action && action !== 'default' && action !== 'remove' ? action : undefined,
        action === 'remove',
      );
    },
  });
  register({
    id: 'fmt.code',
    label: '行内代码',
    labelEn: 'Inline code',
    icon: 'code',
    hotkey: 'Mod-Shift-`',
    keywords: 'inline code 行内代码',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '`', '`', '代码'),
  });
  register({
    id: 'fmt.link',
    label: '链接',
    labelEn: 'Link',
    icon: 'link',
    hotkey: 'Mod-K',
    keywords: 'link url 链接',
    run: (e) => insertLink(viewOf(e as InkMarkEditor), false),
  });
  register({
    id: 'fmt.underline',
    label: '下划线',
    labelEn: 'Underline',
    icon: 'underline',
    hotkey: 'Mod-U',
    keywords: 'underline 下划线',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '<u>', '</u>', '下划线文本'),
  });
  register({
    id: 'fmt.superscript',
    label: '上标',
    labelEn: 'Superscript',
    icon: 'superscript',
    keywords: 'superscript sup 上标',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '^', '^', '上标'),
  });
  register({
    id: 'fmt.subscript',
    label: '下标',
    labelEn: 'Subscript',
    icon: 'subscript',
    keywords: 'subscript sub 下标',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '~', '~', '下标'),
  });
  register({
    id: 'fmt.inlineMath',
    label: '行内公式',
    labelEn: 'Inline math',
    icon: 'math',
    keywords: 'inline math formula latex 行内公式',
    run: (e) => wrapSelection(viewOf(e as InkMarkEditor), '$', '$', ''),
  });
  register({
    id: 'fmt.wikilink',
    label: '插入双链',
    labelEn: 'Wiki link',
    icon: 'wikilink',
    hotkey: 'Mod-Shift-L',
    keywords: 'wikilink backlink 双链 反链 引用',
    run: (e) => insertLink(viewOf(e as InkMarkEditor), true),
  });
  register({
    id: 'fmt.image',
    label: '插入图片',
    labelEn: 'Image',
    icon: 'image',
    keywords: 'image picture 图片',
    run: (e) => insertImage(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'fmt.imageBlock',
    label: '插入图片…',
    labelEn: 'Insert image…',
    icon: 'image',
    keywords: 'image picture upload 图片 上传 图片块',
    run: (e) => {
      const editor = e as InkMarkEditor;
      const view = viewOf(editor);
      const hasUploader = typeof editor.options.uploadImage === 'function';
      openImageInsertDialog(view, {
        locale: editor.options.locale,
        uploadImage: hasUploader ? (file, onProgress) => editor.uploadImage(file, onProgress) : undefined,
        onInsert: (markdown) => insertBlock(view, markdown),
      });
    },
  });
  register({
    id: 'fmt.imageLocal',
    label: '插入本地图片…',
    labelEn: 'Insert local images…',
    icon: 'image',
    keywords: 'image local picture upload 本地图片 插入图片',
    run: async (e) => {
      const editor = e as InkMarkEditor;
      const files = await editor.pickLocalImages();
      if (!files.length) return;
      const images: Array<{ alt: string; url: string }> = [];
      const hasUploader = typeof editor.options.uploadImage === 'function';
      for (const file of files) {
        try {
          const url = hasUploader ? await editor.uploadImage(file) : await readFileAsDataURL(file);
          images.push({ alt: file.name.replace(/\.[^.]+$/, '') || 'image', url });
        } catch (error) {
          reportError(hasUploader ? 'uploadImage' : 'readFileAsDataURL', error);
        }
      }
      insertImages(viewOf(editor), images);
    },
  });
  register({
    id: 'fmt.fileLocal',
    label: '插入文件…',
    labelEn: 'Insert file…',
    icon: 'file',
    keywords: 'file attachment upload local 文件 附件 分享 下载 文件块',
    run: (e) => {
      const editor = e as InkMarkEditor;
      const view = viewOf(editor);
      const hasUploader = typeof editor.options.uploadFile === 'function';
      openFileInsertDialog(view, {
        locale: editor.options.locale,
        upload: hasUploader ? (file, onProgress) => editor.uploadFile(file, onProgress) : undefined,
        onInsert: (markdown) => insertBlock(view, markdown),
      });
    },
  });
  register({
    id: 'fmt.videoLocal',
    label: '插入视频…',
    labelEn: 'Insert video…',
    icon: 'video',
    keywords: 'video movie local upload 本地视频 插入视频 视频块',
    run: (e) => {
      const editor = e as InkMarkEditor;
      const view = viewOf(editor);
      const hasUploader = typeof editor.options.uploadVideo === 'function';
      openVideoInsertDialog(view, {
        locale: editor.options.locale,
        upload: hasUploader ? (file, onProgress) => editor.uploadVideo(file, onProgress) : undefined,
        onInsert: (markdown) => insertBlock(view, markdown),
      });
    },
  });
  register({
    id: 'edit.emoji',
    label: '插入表情…',
    labelEn: 'Insert emoji…',
    icon: 'emoji',
    keywords: 'emoji smile 表情',
    run: async (e) => {
      const editor = e as InkMarkEditor;
      const emoji = await editor.openEmojiPicker();
      if (!emoji) return;
      insertAtSelection(viewOf(editor), emoji);
    },
  });
  register({
    id: 'fmt.h1',
    label: '一级标题',
    labelEn: 'Heading 1',
    icon: 'h1',
    palette: false,
    keywords: 'h1 heading 标题',
    run: (e) => setHeading(viewOf(e as InkMarkEditor), 1),
  });
}
