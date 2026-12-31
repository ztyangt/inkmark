/**
 * AI 面板几何计算（纯函数，便于单测）：
 * - 悬浮球坐标钳制
 * - 对话弹窗坐标钳制
 * - 弹窗相对悬浮球的自动翻转定位与缩放动画原点计算
 */
export interface PanelPoint {
  left: number;
  top: number;
}

export interface PanelSize {
  width: number;
  height: number;
}

export interface PanelRect extends PanelPoint, PanelSize {}

export interface DialogPlacementOptions {
  host: PanelSize;
  dialog: PanelSize;
  ball: PanelRect;
  gap: number;
  margin: number;
}

export interface DialogPlacement extends PanelPoint {
  originX: number;
  originY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** 悬浮球位置钳制在宿主可视区域内（保留 margin 边距） */
export function clampBallPosition(
  left: number,
  top: number,
  host: PanelSize,
  ballSize: number,
  margin: number,
): PanelPoint {
  return {
    left: Math.round(clamp(left, margin, host.width - ballSize - margin)),
    top: Math.round(clamp(top, margin, host.height - ballSize - margin)),
  };
}

/** 对话弹窗位置钳制在宿主可视区域内（保留 margin 边距） */
export function clampDialogPosition(
  left: number,
  top: number,
  host: PanelSize,
  dialog: PanelSize,
  margin: number,
): PanelPoint {
  return {
    left: Math.round(clamp(left, margin, host.width - dialog.width - margin)),
    top: Math.round(clamp(top, margin, host.height - dialog.height - margin)),
  };
}

/** 计算弹窗相对悬浮球的定位：优先左右避开、空间不足时翻转，最后钳制在宿主内 */
export function computeDialogPlacement(options: DialogPlacementOptions): DialogPlacement {
  const { host, dialog, ball, gap, margin } = options;
  const preferRight = ball.left + ball.width / 2 < host.width / 2;
  let left = preferRight ? ball.left + ball.width + gap : ball.left - dialog.width - gap;
  if (left < margin || left + dialog.width > host.width - margin) {
    const alt = preferRight ? ball.left - dialog.width - gap : ball.left + ball.width + gap;
    if (alt >= margin && alt + dialog.width <= host.width - margin) left = alt;
  }
  // 贴齐悬浮球底部；靠近顶部空间不足时改为对齐顶部
  let top = ball.top + ball.height - dialog.height;
  if (top < margin) top = ball.top;
  const point = clampDialogPosition(left, top, host, dialog, margin);
  // 弹窗缩放动画以悬浮球为原点，视觉上从球体展开
  return {
    ...point,
    originX: Math.round(clamp(ball.left + ball.width / 2 - point.left, 0, dialog.width)),
    originY: Math.round(clamp(ball.top + ball.height / 2 - point.top, 0, dialog.height)),
  };
}
