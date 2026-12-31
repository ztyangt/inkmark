/**
 * 插件宿主：集中管理插件安装、能力注入与清理生命周期。
 * - 每个通过 context 注册的能力都记录清理函数，插件卸载或编辑器销毁时逆序回收
 * - 安装抛错时回滚已注册项
 * - 插件返回的清理函数与 context 能力统一回收；重复调用 cleanup 幂等
 */
import type { MarkdownIt } from 'markdown-it';
import type {
  InkMarkCommand,
  InkMarkCustomBlockDefinition,
  InkMarkEditorApi,
  InkMarkEventMap,
  InkMarkFooterItem,
  InkMarkPlugin,
  InkMarkPluginContext,
  InkMarkSlashCommand,
  InkMarkStyleTarget,
} from '../types';
import type { InkMarkToolbarItem } from '../types';

export interface PluginHostDeps {
  editor: InkMarkEditorApi;
  host: HTMLElement;
  registerCommand(command: InkMarkCommand): () => void;
  registerSlashCommand(command: InkMarkSlashCommand): () => void;
  registerMarkdownPlugin(plugin: (md: MarkdownIt) => void): () => void;
  registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void;
  registerFooterItem(item: InkMarkFooterItem): () => void;
  addToolbarItem(item: InkMarkToolbarItem, after?: string): () => void;
  addStyle(css: string, target?: InkMarkStyleTarget | InkMarkStyleTarget[]): () => void;
  on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void;
}

export class PluginHost {
  private cleanups: Array<() => void> = [];

  constructor(private readonly deps: PluginHostDeps) {}

  private createContext(collect: (fn: () => void) => () => void): InkMarkPluginContext {
    const { deps } = this;
    return {
      editor: deps.editor,
      registerCommand: (command) => collect(deps.registerCommand(command)),
      registerSlashCommand: (command) => collect(deps.registerSlashCommand(command)),
      addToolbarItem: (item, after) => collect(deps.addToolbarItem(item, after)),
      addStyle: (css, target) => collect(deps.addStyle(css, target)),
      addMarkdownPlugin: (plugin) => collect(deps.registerMarkdownPlugin(plugin)),
      registerCustomBlock: (block) => collect(deps.registerCustomBlock(block)),
      registerFooterItem: (item) => collect(deps.registerFooterItem(item)),
      on: (type, handler) => collect(deps.on(type, handler)),
      host: deps.host,
    };
  }

  /**
   * 注册插件；返回独立的 cleanup 函数（幂等）。
   * 每个插件拥有自己的清理集合，手动卸载后不会在 destroy 时重复执行。
   */
  register(plugin: InkMarkPlugin): () => void {
    const local: Array<() => void> = [];
    const collect = (off: () => void): (() => void) => {
      const wrapped = () => {
        const index = local.indexOf(wrapped);
        if (index >= 0) local.splice(index, 1);
        off();
      };
      local.push(wrapped);
      return wrapped;
    };

    const cleanup = () => {
      const fns = local.splice(0).reverse();
      const index = this.cleanups.indexOf(cleanup);
      if (index >= 0) this.cleanups.splice(index, 1);
      for (const fn of fns) {
        try {
          fn();
        } catch (error) {
          console.warn('[ink-mark] 插件清理失败', error);
        }
      }
    };

    try {
      const result = plugin.install(this.createContext(collect));
      if (typeof result === 'function') {
        collect(result);
      }
    } catch (error) {
      console.error(`[ink-mark] 插件 "${plugin.name}" 安装失败`, error);
      cleanup();
      return () => undefined;
    }

    this.cleanups.push(cleanup);
    return cleanup;
  }

  destroy(): void {
    const fns = this.cleanups.splice(0).reverse();
    for (const fn of fns) {
      try {
        fn();
      } catch (error) {
        console.warn('[ink-mark] 插件清理失败', error);
      }
    }
  }
}
