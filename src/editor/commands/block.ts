/**
 * 内置命令模块：block
 */
import type { InkMarkEditor } from '../../core/editor';
import { viewOf } from './context';
import type { CommandRegistrar } from './context';
import { deleteCurrentBlock, duplicateBlock, moveBlockByDirection, selectCurrentBlock } from '../block-ops';

export function registerBlockCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  register({
    id: 'block.moveUp',
    label: '上移当前块',
    labelEn: 'Move block up',
    hotkey: 'Alt-Shift-ArrowUp',
    keywords: 'block move up 上移 块',
    run: (e) => moveBlockByDirection(viewOf(e as InkMarkEditor), 'up'),
  });
  register({
    id: 'block.moveDown',
    label: '下移当前块',
    labelEn: 'Move block down',
    hotkey: 'Alt-Shift-ArrowDown',
    keywords: 'block move down 下移 块',
    run: (e) => moveBlockByDirection(viewOf(e as InkMarkEditor), 'down'),
  });
  register({
    id: 'block.duplicate',
    label: '复制当前块',
    labelEn: 'Duplicate block',
    keywords: 'duplicate 复制 块',
    run: (e) => duplicateBlock(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'block.delete',
    label: '删除当前块',
    labelEn: 'Delete block',
    keywords: 'delete 删除 块',
    run: (e) => deleteCurrentBlock(viewOf(e as InkMarkEditor)),
  });
  register({
    id: 'block.select',
    label: '选中当前块',
    labelEn: 'Select block',
    keywords: 'select 选中 块',
    run: (e) => selectCurrentBlock(viewOf(e as InkMarkEditor)),
  });
}
