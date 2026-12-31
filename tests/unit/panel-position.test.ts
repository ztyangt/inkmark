import { describe, expect, it } from 'vitest';
import {
  clampBallPosition,
  clampDialogPosition,
  computeDialogPlacement,
} from '../../src/ai/panel-position';

describe('AI 面板几何定位', () => {
  it('悬浮球坐标钳制在宿主内并取整', () => {
    const host = { width: 1000, height: 600 };
    expect(clampBallPosition(-20, 900, host, 46, 8)).toEqual({ left: 8, top: 546 });
    expect(clampBallPosition(2000, -5, host, 46, 8)).toEqual({ left: 946, top: 8 });
    expect(clampBallPosition(120.4, 200.6, host, 46, 8)).toEqual({ left: 120, top: 201 });
  });

  it('宿主比元素还小时不会产生负坐标范围', () => {
    expect(clampBallPosition(50, 50, { width: 30, height: 30 }, 46, 8)).toEqual({ left: 8, top: 8 });
    expect(clampDialogPosition(50, 50, { width: 100, height: 100 }, { width: 300, height: 400 }, 12)).toEqual({
      left: 12,
      top: 12,
    });
  });

  it('弹窗优先出现在悬浮球右侧/左侧并贴齐底部', () => {
    const host = { width: 1000, height: 800 };
    const dialog = { width: 400, height: 500 };
    const rightBall = { left: 80, top: 600, width: 46, height: 46 };
    const right = computeDialogPlacement({ host, dialog, ball: rightBall, gap: 12, margin: 12 });
    expect(right.left).toBe(138);
    expect(right.top).toBe(146);
    expect(right.originX).toBe(0);
    expect(right.originY).toBeGreaterThan(0);

    const leftBall = { left: 800, top: 600, width: 46, height: 46 };
    const left = computeDialogPlacement({ host, dialog, ball: leftBall, gap: 12, margin: 12 });
    expect(left.left).toBe(388);
    expect(left.top).toBe(146);
    expect(left.originX).toBe(400);
  });

  it('左右空间不足时翻转，仍然不足则钳制在宿主内', () => {
    const host = { width: 700, height: 600 };
    const dialog = { width: 400, height: 500 };
    // 球在左侧但右侧放不下 → 翻转到左侧？左侧也放不下 → 最终钳制
    const middle = { left: 320, top: 300, width: 46, height: 46 };
    const result = computeDialogPlacement({ host, dialog, ball: middle, gap: 12, margin: 12 });
    expect(result.left).toBeGreaterThanOrEqual(12);
    expect(result.left + dialog.width).toBeLessThanOrEqual(host.width - 12);
    expect(result.top).toBeGreaterThanOrEqual(12);
    expect(result.top + dialog.height).toBeLessThanOrEqual(host.height - 12);
  });

  it('靠近顶部时弹窗改为对齐悬浮球顶部并钳制动画原点', () => {
    const host = { width: 1000, height: 800 };
    const dialog = { width: 400, height: 500 };
    const ball = { left: 900, top: 20, width: 46, height: 46 };
    const result = computeDialogPlacement({ host, dialog, ball, gap: 12, margin: 12 });
    expect(result.top).toBe(20);
    expect(result.left).toBe(488);
    expect(result.originX).toBeGreaterThanOrEqual(0);
    expect(result.originX).toBeLessThanOrEqual(dialog.width);
    expect(result.originY).toBeGreaterThanOrEqual(0);
    expect(result.originY).toBeLessThanOrEqual(dialog.height);
  });
});
