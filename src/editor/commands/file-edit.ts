/**
 * 内置命令模块：file-edit
 */
import { addCursorAbove, addCursorBelow, redo, selectAll, undo } from '@codemirror/commands';
import { selectNextOccurrence } from '@codemirror/search';
import type { InkMarkEditor } from '../../core/editor';
import { viewOf } from './context';
import type { CommandRegistrar } from './context';
import { insertDateTime } from '../markdown-commands';

export function registerFileEditCommands(register: CommandRegistrar, editor: InkMarkEditor): void {
  register({
    id: 'file.save',
    label: '保存',
    labelEn: 'Save',
    icon: 'save',
    hotkey: 'Mod-S',
    keywords: 'save 保存',
    run: () => editor.triggerSave(),
  });
  register({
    id: 'edit.undo',
    label: '撤销',
    labelEn: 'Undo',
    icon: 'undo',
    hotkey: 'Mod-Z',
    keywords: 'undo 撤销',
    run: (e) => {
      undo(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'edit.redo',
    label: '重做',
    labelEn: 'Redo',
    icon: 'redo',
    hotkey: 'Mod-Shift-Z',
    keywords: 'redo 重做',
    run: (e) => {
      redo(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'edit.selectAll',
    label: '全选',
    labelEn: 'Select all',
    hotkey: 'Mod-A',
    keywords: 'select all 全选',
    run: (e) => {
      selectAll(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'edit.find',
    label: '查找与替换',
    labelEn: 'Find and replace',
    icon: 'search',
    hotkey: 'Mod-F',
    keywords: 'find search replace 查找 搜索 替换',
    run: (e) => (e as InkMarkEditor).openSearch(),
  });
  register({
    id: 'edit.findReplace',
    label: '查找与替换（展开替换）',
    labelEn: 'Replace',
    hotkey: 'Mod-Alt-F',
    palette: false,
    run: (e) => (e as InkMarkEditor).openSearch(true),
  });
  register({
    id: 'edit.addCursorAbove',
    label: '在上方添加光标',
    labelEn: 'Add cursor above',
    hotkey: 'Mod-Alt-ArrowUp',
    keywords: 'cursor 多光标',
    run: (e) => {
      addCursorAbove(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'edit.addCursorBelow',
    label: '在下方添加光标',
    labelEn: 'Add cursor below',
    hotkey: 'Mod-Alt-ArrowDown',
    keywords: 'cursor 多光标',
    run: (e) => {
      addCursorBelow(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'edit.selectNextOccurrence',
    label: '选中下一个相同文本',
    labelEn: 'Select next occurrence',
    hotkey: 'Mod-D',
    keywords: 'occurrence 多光标 选中',
    run: (e) => {
      selectNextOccurrence(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'edit.insertDate',
    label: '插入当前日期时间',
    labelEn: 'Insert date & time',
    icon: 'typewriter',
    keywords: 'date time 日期 时间',
    run: (e) => insertDateTime(viewOf(e as InkMarkEditor)),
  });
}
