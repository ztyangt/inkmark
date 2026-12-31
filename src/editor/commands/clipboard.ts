/**
 * 内置命令模块：clipboard
 */
import type { InkMarkEditor } from '../../core/editor';
import { viewOf } from './context';
import type { CommandRegistrar } from './context';
import { getBlockLink, getCopySource, toPlainText } from '../markdown-commands';
import { readClipboard, writeClipboard } from '../../utils/clipboard';

export function registerClipboardCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  register({
    id: 'edit.cut',
    label: '剪切',
    labelEn: 'Cut',
    hotkey: 'Mod-X',
    palette: false,
    keywords: 'cut 剪切',
    run: (e) => {
      const view = viewOf(e as InkMarkEditor);
      if (view.state.readOnly) return;
      const range = view.state.selection.main;
      if (range.empty) {
        const line = view.state.doc.lineAt(range.from);
        if (!line.text) return;
        void writeClipboard(line.text);
        const from = line.number > 1 ? line.from - 1 : 0;
        const to = line.number > 1 ? line.to : Math.min(view.state.doc.length, line.to + 1);
        view.dispatch({
          changes: { from, to, insert: '' },
          selection: { anchor: Math.max(0, line.number > 1 ? line.from - 1 : 0) },
          userEvent: 'delete.cut',
        });
      } else {
        void writeClipboard(view.state.doc.sliceString(range.from, range.to));
        view.dispatch({
          changes: { from: range.from, to: range.to, insert: '' },
          selection: { anchor: range.from },
          userEvent: 'delete.cut',
        });
      }
      view.focus();
    },
  });
  register({
    id: 'edit.copy',
    label: '复制',
    labelEn: 'Copy',
    hotkey: 'Mod-C',
    palette: false,
    keywords: 'copy 复制',
    run: (e) => {
      const view = viewOf(e as InkMarkEditor);
      void writeClipboard(getCopySource(view));
    },
  });
  register({
    id: 'edit.copyPlain',
    label: '复制为纯文本',
    labelEn: 'Copy as plain text',
    palette: false,
    keywords: 'copy plain text 复制纯文本',
    run: (e) => {
      const view = viewOf(e as InkMarkEditor);
      void writeClipboard(toPlainText(getCopySource(view)));
    },
  });
  register({
    id: 'edit.copyMarkdown',
    label: '复制为 Markdown',
    labelEn: 'Copy as Markdown',
    hotkey: 'Mod-Shift-C',
    keywords: 'copy markdown 复制 markdown',
    run: (e) => {
      const view = viewOf(e as InkMarkEditor);
      void writeClipboard(getCopySource(view));
    },
  });
  register({
    id: 'edit.paste',
    label: '粘贴',
    labelEn: 'Paste',
    hotkey: 'Mod-V',
    palette: false,
    keywords: 'paste 粘贴',
    run: async (e) => {
      const editor = e as InkMarkEditor;
      const text = await readClipboard();
      const view = viewOf(editor);
      if (!text || view.state.readOnly) return;
      const range = view.state.selection.main;
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: text },
        selection: { anchor: range.from + text.length },
        scrollIntoView: true,
        userEvent: 'input.paste',
      });
      view.focus();
    },
  });
  register({
    id: 'edit.pastePlain',
    label: '粘贴为纯文本',
    labelEn: 'Paste as plain text',
    hotkey: 'Mod-Shift-V',
    palette: false,
    keywords: 'paste plain 粘贴纯文本',
    run: async (e) => {
      const editor = e as InkMarkEditor;
      const text = await readClipboard();
      const view = viewOf(editor);
      if (!text || view.state.readOnly) return;
      const range = view.state.selection.main;
      const plain = text.replace(/\r\n/g, '\n');
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: plain },
        selection: { anchor: range.from + plain.length },
        scrollIntoView: true,
        userEvent: 'input.paste',
      });
      view.focus();
    },
  });
  register({
    id: 'block.copyLink',
    label: '复制块链接',
    labelEn: 'Copy block link',
    keywords: 'block link copy 复制块链接',
    run: (e) => {
      const view = viewOf(e as InkMarkEditor);
      void writeClipboard(getBlockLink(view));
    },
  });
}
