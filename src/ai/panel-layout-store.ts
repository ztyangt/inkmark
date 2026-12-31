/** AI 对话弹窗布局持久化（尺寸与左右停靠状态） */
import { readStorageJson, writeStorageJson } from '../utils/storage';

export const AI_PANEL_LAYOUT_STORAGE_KEY = 'ink-mark:ai-panel-layout';

export type AiPanelDockSide = 'left' | 'right';

export interface AiPanelLayout {
  width?: number;
  height?: number;
  /** 停靠侧：left / right；未设置表示取消停靠 */
  dockSide?: AiPanelDockSide;
  /** @deprecated 兼容旧版本布尔值，读取时映射为 dockSide:'right'，保存时不再写入 */
  docked?: boolean;
}

export const AI_PANEL_MIN_WIDTH = 320;
export const AI_PANEL_MIN_HEIGHT = 360;
/** 左右停靠侧栏的最小/最大宽度（默认值，可由 CSS 变量覆盖） */
export const AI_PANEL_DOCK_MIN_WIDTH = 320;
export const AI_PANEL_DOCK_MAX_WIDTH = 640;
const MIN_WIDTH = AI_PANEL_MIN_WIDTH;
const MAX_WIDTH = 1600;
const MIN_HEIGHT = AI_PANEL_MIN_HEIGHT;
const MAX_HEIGHT = 1600;

function validSize(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  if (rounded < min || rounded > max) return undefined;
  return rounded;
}

export function loadAiPanelLayout(storage?: Storage | null): AiPanelLayout | null {
  const parsed = readStorageJson(AI_PANEL_LAYOUT_STORAGE_KEY, storage);
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Partial<AiPanelLayout>;
  const width = validSize(record.width, MIN_WIDTH, MAX_WIDTH);
  const height = validSize(record.height, MIN_HEIGHT, MAX_HEIGHT);
  let dockSide: AiPanelDockSide | undefined;
  if (record.dockSide === 'left' || record.dockSide === 'right') dockSide = record.dockSide;
  else if (record.docked === true) dockSide = 'right';
  if (width === undefined && height === undefined && dockSide === undefined) return null;
  return {
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(dockSide !== undefined ? { dockSide } : {}),
  };
}

export function saveAiPanelLayout(layout: AiPanelLayout, storage?: Storage | null): boolean {
  const width = validSize(layout.width, MIN_WIDTH, MAX_WIDTH);
  const height = validSize(layout.height, MIN_HEIGHT, MAX_HEIGHT);
  const dockSide = layout.dockSide === 'left' || layout.dockSide === 'right' ? layout.dockSide : undefined;
  const payload: AiPanelLayout = {
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(dockSide !== undefined ? { dockSide } : {}),
  };
  if (!Object.keys(payload).length) return false;
  return writeStorageJson(AI_PANEL_LAYOUT_STORAGE_KEY, payload, storage);
}
