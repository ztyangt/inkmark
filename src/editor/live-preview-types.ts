/**
 * 实时预览公共类型。
 */
import type { InkMarkCustomBlockDefinition, InkMarkEditorApi } from '../types';
import type { WidgetCallbacks } from './widget-types';

export interface LivePreviewConfig extends WidgetCallbacks {
  enabled: () => boolean;
  /** 斜杠命令菜单是否打开（打开时方向键用于菜单导航，不进入代码块） */
  isSlashMenuOpen?: () => boolean;
  /** 当前编辑器已注册的自定义块定义（按注册顺序） */
  customBlocks?: () => readonly InkMarkCustomBlockDefinition[];
  /** 编辑器 API（传给自定义块渲染上下文） */
  editor?: InkMarkEditorApi;
  /** 自定义块调用 context.refresh() 时请求重绘（实时预览 + 阅读模式） */
  onCustomBlockRefresh?: () => void;
}
