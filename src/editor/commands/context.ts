/**
 * 内置命令模块共享工具：EditorView 获取与本地文件读取。
 */
import type { InkMarkEditor } from '../../core/editor';

export type CommandRegistrar = (command: import('../../types').InkMarkCommand) => void;

export function viewOf(editor: InkMarkEditor) {
  // 阅读模式下执行编辑命令时自动切回实时预览
  if (editor.getMode() === 'reading') editor.setMode('live');
  const view = editor.getView();
  if (!view) throw new Error('EditorView 尚未初始化');
  return view;
}

/** 读取本地图片为 data URL（用于不依赖服务端的本地图片插入） */
export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
