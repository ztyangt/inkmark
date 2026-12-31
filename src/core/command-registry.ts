/**
 * 命令注册表：统一管理命令面板、工具栏、快捷键可调用的所有命令。
 */
import type { InkMarkCommand, InkMarkEditorApi } from '../types';

export class CommandRegistry {
  private commands = new Map<string, InkMarkCommand>();

  register(command: InkMarkCommand): () => void {
    this.commands.set(command.id, command);
    return () => this.unregister(command.id);
  }

  unregister(id: string): void {
    this.commands.delete(id);
  }

  get(id: string): InkMarkCommand | undefined {
    return this.commands.get(id);
  }

  has(id: string): boolean {
    return this.commands.has(id);
  }

  list(): InkMarkCommand[] {
    return Array.from(this.commands.values());
  }

  async execute(id: string, editor: InkMarkEditorApi, payload?: unknown): Promise<void> {
    const command = this.commands.get(id);
    if (!command) {
      console.warn(`[ink-mark] 未找到命令: ${id}`);
      return;
    }
    await command.run(editor, payload);
  }
}
