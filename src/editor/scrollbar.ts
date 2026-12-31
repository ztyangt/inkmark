/**
 * 编辑器主滚动容器滚动条
 *
 * 参考 Element Plus el-scrollbar 的样式与交互实现：
 * - 隐藏原生滚动条，使用 6px 宽/高、距边 2px、圆角 4px 的自定义 bar/thumb
 * - 默认颜色取自 --ink-text-secondary（对应 el-scrollbar 的 --el-text-color-secondary），
 *   默认透明度 0.3、悬停 0.5，颜色/透明度过渡 0.3s
 * - 悬停或滚动时淡入（340ms ease-out），离开后淡出（120ms ease-out）
 * - 支持横向/纵向两轴、thumb 拖拽滚动与最小滑块尺寸 20px
 */

const BAR_INSET = 2;
const MIN_THUMB_SIZE = 20;
const SCROLL_IDLE_MS = 700;
const HIDE_DELAY_MS = 80;

type Axis = 'vertical' | 'horizontal';

interface BarParts {
  bar: HTMLElement;
  thumb: HTMLElement;
}

export interface MainScrollbars {
  update(): void;
  setActive(container: HTMLElement | null): void;
  destroy(): void;
}

/** 给 .ink-main 挂载 el-scrollbar 风格的滚动条，代理当前可见滚动容器 */
export function attachMainScrollbars(
  mainEl: HTMLElement,
  initialContainer: HTMLElement | null,
): MainScrollbars {
  const createBar = (axis: Axis): BarParts => {
    const bar = document.createElement('div');
    bar.className = `ink-scrollbar is-${axis}`;
    bar.setAttribute('aria-hidden', 'true');
    const thumb = document.createElement('div');
    thumb.className = 'ink-scrollbar-thumb';
    bar.appendChild(thumb);
    mainEl.appendChild(bar);
    return { bar, thumb };
  };

  const bars: Record<Axis, BarParts> = {
    vertical: createBar('vertical'),
    horizontal: createBar('horizontal'),
  };

  let active: HTMLElement | null = null;
  let hovering = false;
  let scrolling = false;
  let hideTimer: number | undefined;
  let scrollIdleTimer: number | undefined;
  let rafId = 0;
  let destroyed = false;
  let drag: {
    axis: Axis;
    startPointer: number;
    startScroll: number;
    ratio: number;
  } | null = null;

  const clearHide = () => {
    if (hideTimer !== undefined) {
      clearTimeout(hideTimer);
      hideTimer = undefined;
    }
  };

  const show = () => {
    clearHide();
    for (const axis of ['vertical', 'horizontal'] as const) {
      bars[axis].bar.classList.toggle('is-visible', bars[axis].bar.classList.contains('is-active'));
    }
  };

  const scheduleHide = () => {
    clearHide();
    hideTimer = window.setTimeout(() => {
      hideTimer = undefined;
      if (hovering || scrollIdleTimer !== undefined || drag) return;
      bars.vertical.bar.classList.remove('is-visible');
      bars.horizontal.bar.classList.remove('is-visible');
    }, HIDE_DELAY_MS);
  };

  const refreshAxis = (axis: Axis): { ratio: number; trackSize: number; thumbSize: number } | null => {
    const el = active;
    const parts = bars[axis];
    if (!el || el.hidden || el.offsetParent === null) {
      parts.bar.classList.remove('is-active', 'is-visible');
      return null;
    }
    const client = axis === 'vertical' ? el.clientHeight : el.clientWidth;
    const scroll = axis === 'vertical' ? el.scrollHeight : el.scrollWidth;
    const offset = axis === 'vertical' ? el.scrollTop : el.scrollLeft;
    const maxScroll = scroll - client;
    if (maxScroll <= 1 || client <= 0) {
      parts.bar.classList.remove('is-active', 'is-visible');
      return null;
    }
    parts.bar.classList.add('is-active');
    const trackSize = client - BAR_INSET * 2;
    const thumbSize = Math.min(
      trackSize,
      Math.max(MIN_THUMB_SIZE, (client / scroll) * trackSize),
    );
    const travel = Math.max(1, trackSize - thumbSize);
    const thumbOffset = travel * (offset / maxScroll);
    if (axis === 'vertical') {
      parts.thumb.style.height = `${thumbSize}px`;
      parts.thumb.style.transform = `translateY(${thumbOffset}px)`;
    } else {
      parts.thumb.style.width = `${thumbSize}px`;
      parts.thumb.style.transform = `translateX(${thumbOffset}px)`;
    }
    return { ratio: maxScroll / travel, trackSize, thumbSize };
  };

  function update(): void {
    const v = refreshAxis('vertical');
    const h = refreshAxis('horizontal');
    const hasScrollbar = Boolean(v || h);
    if (hasScrollbar && (hovering || scrolling || drag)) {
      show();
    } else if (!drag) {
      bars.vertical.bar.classList.remove('is-visible');
      bars.horizontal.bar.classList.remove('is-visible');
    }
  }

  const scheduleUpdate = () => {
    if (destroyed || rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      update();
    });
  };

  const onScroll = () => {
    scrolling = true;
    if (scrollIdleTimer !== undefined) clearTimeout(scrollIdleTimer);
    scrollIdleTimer = window.setTimeout(() => {
      scrollIdleTimer = undefined;
      scrolling = false;
      if (!hovering && !drag) scheduleHide();
    }, SCROLL_IDLE_MS);
    scheduleUpdate();
  };

  const onMainEnter = () => {
    hovering = true;
    scheduleUpdate();
  };

  const onMainLeave = () => {
    hovering = false;
    if (!drag && scrollIdleTimer === undefined) scheduleHide();
  };

  const onThumbDown = (axis: Axis, event: MouseEvent) => {
    const el = active;
    if (!el || event.button !== 0) return;
    const metrics = refreshAxis(axis);
    if (!metrics) return;
    event.preventDefault();
    event.stopPropagation();
    drag = {
      axis,
      startPointer: axis === 'vertical' ? event.clientY : event.clientX,
      startScroll: axis === 'vertical' ? el.scrollTop : el.scrollLeft,
      ratio: metrics.ratio,
    };
    bars[axis].thumb.classList.add('is-dragging');
    show();
  };

  const onDocMouseMove = (event: MouseEvent) => {
    if (!drag || !active) return;
    event.preventDefault();
    const pointer = drag.axis === 'vertical' ? event.clientY : event.clientX;
    const next = drag.startScroll + (pointer - drag.startPointer) * drag.ratio;
    if (drag.axis === 'vertical') active.scrollTop = next;
    else active.scrollLeft = next;
  };

  const onDocMouseUp = () => {
    if (!drag) return;
    bars[drag.axis].thumb.classList.remove('is-dragging');
    drag = null;
    if (!hovering && scrollIdleTimer === undefined) scheduleHide();
  };

  const onVerticalDown = (e: MouseEvent) => onThumbDown('vertical', e);
  const onHorizontalDown = (e: MouseEvent) => onThumbDown('horizontal', e);

  bars.vertical.thumb.addEventListener('mousedown', onVerticalDown);
  bars.horizontal.thumb.addEventListener('mousedown', onHorizontalDown);
  mainEl.addEventListener('mouseenter', onMainEnter);
  mainEl.addEventListener('mouseleave', onMainLeave);
  document.addEventListener('mousemove', onDocMouseMove);
  document.addEventListener('mouseup', onDocMouseUp);

  let resizeObserver: ResizeObserver | null = null;
  let mutationObserver: MutationObserver | null = null;

  const observeContent = (el: HTMLElement) => {
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(el);
    const content = el.classList.contains('cm-scroller') ? el.querySelector('.cm-content') : null;
    if (content) resizeObserver.observe(content);
    // 阅读模式内容由多个独立块组成，监听子节点变化以刷新滚动条
    if (!content) {
      mutationObserver = new MutationObserver(scheduleUpdate);
      mutationObserver.observe(el, { childList: true });
    }
  };

  const draggingCleanup = () => {
    if (drag) bars[drag.axis].thumb.classList.remove('is-dragging');
    drag = null;
  };

  const setActive = (container: HTMLElement | null) => {
    if (active === container) {
      scheduleUpdate();
      return;
    }
    if (active) active.removeEventListener('scroll', onScroll);
    active = container;
    hovering = mainEl.matches(':hover');
    scrolling = false;
    draggingCleanup();
    if (scrollIdleTimer !== undefined) {
      clearTimeout(scrollIdleTimer);
      scrollIdleTimer = undefined;
    }
    bars.vertical.bar.classList.remove('is-visible');
    bars.horizontal.bar.classList.remove('is-visible');
    if (active) {
      active.addEventListener('scroll', onScroll, { passive: true });
      observeContent(active);
    } else {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      resizeObserver = null;
      mutationObserver = null;
    }
    scheduleUpdate();
  };

  setActive(initialContainer);

  return {
    update: scheduleUpdate,
    setActive,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      clearHide();
      if (scrollIdleTimer !== undefined) clearTimeout(scrollIdleTimer);
      if (rafId) cancelAnimationFrame(rafId);
      if (active) active.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      bars.vertical.thumb.removeEventListener('mousedown', onVerticalDown);
      bars.horizontal.thumb.removeEventListener('mousedown', onHorizontalDown);
      mainEl.removeEventListener('mouseenter', onMainEnter);
      mainEl.removeEventListener('mouseleave', onMainLeave);
      document.removeEventListener('mousemove', onDocMouseMove);
      document.removeEventListener('mouseup', onDocMouseUp);
      bars.vertical.bar.remove();
      bars.horizontal.bar.remove();
    },
  };
}
