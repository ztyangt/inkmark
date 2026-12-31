/**
 * 斜杠命令控制器
 * 在行首或空白后输入 "/" 触发候选菜单；支持继续输入过滤、上下键选择、Enter/Tab 执行、Esc 关闭。
 */
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import type { InkMarkLocale, InkMarkSlashCommand } from '../types';
import type { InkSlashMenuElement, SlashMenuItem } from '../elements/ink-slash-menu';

const SLASH_SKIP_NODES = new Set(['FencedCode', 'CodeBlock', 'InlineCode', 'URL', 'HTMLBlock']);

export class SlashController {
  private open = false;
  private triggerFrom = -1;
  private triggerTo = -1;
  private query = '';
  private currentItems: InkMarkSlashCommand[] = [];

  /** 选择命令回调（由核心实现实际插入/替换逻辑） */
  onSelect?: (command: InkMarkSlashCommand, from: number, to: number) => void;

  constructor(
    _view: EditorView,
    private menu: InkSlashMenuElement,
    private getCommands: () => InkMarkSlashCommand[],
    private isEnabled: () => boolean,
    private getLocale: () => InkMarkLocale = () => 'zh-CN',
  ) {
    this.menu.onSelect = (item: SlashMenuItem) => {
      const command = this.currentItems.find((c) => c.id === item.id);
      if (command) this.select(command);
    };
  }

  /** 编辑器每次更新时调用 */
  update(update: ViewUpdate) {
    if (!this.isEnabled()) {
      this.hide();
      return;
    }
    const state = update.state;
    if (!update.docChanged && !update.selectionSet && !update.viewportChanged && !update.focusChanged) return;
    if (state.selection.ranges.length !== 1) {
      this.hide();
      return;
    }
    const range = state.selection.main;
    if (!range.empty) {
      this.hide();
      return;
    }
    const pos = range.from;
    const line = state.doc.lineAt(pos);
    const before = state.doc.sliceString(line.from, pos);
    // `/ai <指令>`：直接执行 AI 快捷指令（支持中文/英文参数，如 /ai 润色、/ai translate）
    const aiMatch = before.match(/(?:^|\s)\/(ai)(?:\s+([^\n]*))?$/i);
    if (aiMatch && aiMatch[2] && aiMatch[2].trim()) {
      const raw = aiMatch[0];
      const slashOffset = raw.indexOf('/');
      const slashFrom = line.from + before.length - raw.length + slashOffset;
      const arg = aiMatch[2].trim();
      const command = {
        id: '__ai_run__',
        label: `AI：${arg}`,
        labelEn: `AI: ${arg}`,
        description: '执行 AI 快捷指令',
        icon: 'ai',
        run: (editor: { runSlashAi?: (value: string) => void }) => {
          editor.runSlashAi?.(arg);
        },
      } as InkMarkSlashCommand;
      this.open = true;
      this.triggerFrom = slashFrom;
      this.triggerTo = pos;
      this.query = `ai ${arg}`;
      this.currentItems = [command];
      const startCoords = update.view.coordsAtPos(slashFrom);
      this.menu.setItems(
        [{ id: command.id, label: command.label, description: command.description, icon: command.icon }],
        startCoords
          ? {
              left: startCoords.left,
              top: startCoords.bottom + 4,
              caretTop: startCoords.top,
              maxHeight: Math.max(120, window.innerHeight - startCoords.bottom - 24),
            }
          : undefined,
        0,
      );
      return;
    }
    const match = before.match(/(?:^|\s)\/([^\s/]*)$/);
    if (!match) {
      this.hide();
      return;
    }
    // 跳过代码块/行内代码/URL
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
    while (node) {
      if (SLASH_SKIP_NODES.has(node.name)) {
        this.hide();
        return;
      }
      node = node.parent;
    }
    const query = match[1] || '';
    const slashFrom = pos - query.length - 1;
    const commands = this.getCommands().filter((cmd) => {
      if (!query) return true;
      const q = query.toLowerCase();
      return (
        cmd.id.toLowerCase().includes(q) ||
        cmd.label.toLowerCase().includes(q) ||
        (cmd.labelEn || '').toLowerCase().includes(q) ||
        (cmd.keywords || '').toLowerCase().includes(q)
      );
    });
    if (!commands.length) {
      this.hide();
      return;
    }
    const queryChanged = !this.open || this.query !== query;
    this.open = true;
    this.triggerFrom = slashFrom;
    this.triggerTo = pos;
    this.query = query;
    this.currentItems = commands;
    const coords = update.view.coordsAtPos(slashFrom);
    const isEn = this.getLocale() === 'en-US';
    const menuItems: SlashMenuItem[] = commands.map((cmd) => ({
      id: cmd.id,
      label: isEn ? cmd.labelEn || cmd.label : cmd.label,
      description: cmd.description || cmd.keywords,
      icon: cmd.icon,
    }));
    this.menu.setItems(
      menuItems,
      coords
        ? {
            left: coords.left,
            top: coords.bottom + 4,
            caretTop: coords.top,
            maxHeight: Math.max(120, window.innerHeight - coords.bottom - 24),
          }
        : undefined,
      queryChanged ? 0 : undefined,
    );
  }

  /** 供 CodeMirror keymap 调用：确认当前候选命令 */
  acceptActive(): boolean {
    if (!this.open || !this.menu.isOpen()) return false;
    const active = this.menu.getActive();
    if (active) {
      const command = this.currentItems.find((c) => c.id === active.id);
      if (command) this.select(command);
    }
    return true;
  }

  /** 供 CodeMirror keymap 调用：上下移动候选 */
  moveActive(delta: 1 | -1): boolean {
    if (!this.open || !this.menu.isOpen()) return false;
    this.menu.move(delta);
    return true;
  }

  /** 供 CodeMirror keymap 调用：关闭菜单 */
  closeIfOpen(): boolean {
    if (!this.open) return false;
    this.hide();
    return true;
  }

  /** 处理键盘事件，返回 true 表示已消费（DOM 事件兜底） */
  handleKey(event: KeyboardEvent): boolean {
    if (!this.open || !this.menu.isOpen()) return false;
    if (event.isComposing) return false;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        return this.moveActive(1);
      case 'ArrowUp':
        event.preventDefault();
        return this.moveActive(-1);
      case 'Enter':
      case 'Tab':
        event.preventDefault();
        return this.acceptActive();
      case 'Escape':
        event.preventDefault();
        return this.closeIfOpen();
      default:
        return false;
    }
  }

  private select(command: InkMarkSlashCommand) {
    const from = this.triggerFrom;
    const to = this.triggerTo;
    this.hide();
    this.onSelect?.(command, from, to);
  }

  /** 代码中插入模板，使用 ${cursor} 指定最终光标位置 */
  static applyTemplate(view: EditorView, template: string, from: number, to: number): void {
    const marker = '\u0000';
    const withMarker = template.replace(/\$\{cursor\}/g, marker);
    const markerIndex = withMarker.indexOf(marker);
    const text = withMarker.replace(marker, '');
    const cursorOffset = markerIndex >= 0 ? markerIndex : text.length;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + cursorOffset },
      scrollIntoView: true,
      userEvent: 'input.slash',
    });
    view.focus();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.triggerFrom = -1;
    this.triggerTo = -1;
    this.query = '';
    this.currentItems = [];
    this.menu.hide();
  }

  isOpen() {
    return this.open;
  }
}
