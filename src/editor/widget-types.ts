/**
 * 实时预览 Widget 公共回调类型（集中在独立文件，避免 Widget 模块循环依赖）。
 */
import type { InkMarkEmbedResult, InkMarkFileInfo, InkMarkFileResult } from '../types';
import type { DiagramContextMenuPayload } from './diagram-widget';

export interface WidgetCallbacks {
  resolveEmbed?: (target: string) => InkMarkEmbedResult | null | undefined;
  resolveLink?: (target: string) => string | null | undefined;
  resolveFile?: (target: string) => InkMarkFileResult | string | null | undefined;
  onLinkClick?: (target: string, event: MouseEvent) => void;
  onFileDownload?: (file: InkMarkFileInfo, event: MouseEvent) => void | boolean;
  onFileClick?: (file: InkMarkFileInfo, event: MouseEvent) => void | boolean;
  mermaidTheme?: () => string;
  locale?: () => string;
  /** 右键点击图表卡片时打开专用图表菜单 */
  onDiagramContextMenu?: (payload: DiagramContextMenuPayload) => void;
  /** 上传本地图片并返回图片链接（由编辑器 configure({ uploadImage }) 提供） */
  uploadImage?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
  /** 当前是否配置了 uploadImage 上传方法（图片块编辑弹窗据此显示本地上传按钮） */
  canUploadImage?: () => boolean;
  /** 上传本地文件并返回链接（由编辑器 configure({ uploadFile }) 提供） */
  uploadFile?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
  canUploadFile?: () => boolean;
  /** 上传本地视频并返回视频链接（由编辑器 configure({ uploadVideo }) 提供） */
  uploadVideo?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
  canUploadVideo?: () => boolean;
}
