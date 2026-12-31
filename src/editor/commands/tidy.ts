/**
 * 内置命令模块：tidy
 */
import type { InkMarkEditor } from '../../core/editor';
import { viewOf } from './context';
import type { CommandRegistrar } from './context';
import { collapseBlankLines, padTables, removeBlankLines, tidyChineseTypography, trimTrailingWhitespace } from '../tidy';

export function registerTidyCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  register({
    id: 'tidy.typography',
    label: '整理中文排版',
    labelEn: 'Tidy Chinese typography',
    keywords: 'tidy typography chinese 整理 中文排版 中英文空格',
    run: (e) => {
      tidyChineseTypography(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'tidy.trimTrailing',
    label: '删除行尾空白',
    labelEn: 'Trim trailing whitespace',
    keywords: 'trim trailing whitespace 删除 行尾空白',
    run: (e) => {
      trimTrailingWhitespace(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'tidy.collapseBlank',
    label: '压缩连续空行',
    labelEn: 'Collapse blank lines',
    keywords: 'collapse blank lines 压缩 连续空行',
    run: (e) => {
      collapseBlankLines(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'tidy.removeBlank',
    label: '去除空行',
    labelEn: 'Remove blank lines',
    keywords: 'remove blank lines 去除空行',
    run: (e) => {
      removeBlankLines(viewOf(e as InkMarkEditor));
    },
  });
  register({
    id: 'tidy.padTables',
    label: '表格前后补空行',
    labelEn: 'Pad tables with blank lines',
    keywords: 'table pad blank lines 表格 空行',
    run: (e) => {
      padTables(viewOf(e as InkMarkEditor));
    },
  });
}
