/**
 * 上传进度条（插入对话框与编辑弹窗共用）：
 * - 上传开始时显示不确定进度动画；上传函数调用 onProgress 后切换为确定百分比进度条
 * - 通过 ARIA progressbar 语义暴露当前进度
 */
export interface UploadProgressView {
  el: HTMLElement;
  /** 开始上传：显示进度条（默认不确定动画） */
  start: () => void;
  /** 更新进度（0–100）；返回取整后的百分比 */
  set: (percent: number) => number | null;
  /** 结束/取消上传：隐藏进度条并重置 */
  done: () => void;
}

export function createUploadProgress(): UploadProgressView {
  const el = document.createElement('div');
  el.className = 'ink-upload-progress';
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  el.hidden = true;
  const bar = document.createElement('div');
  bar.className = 'ink-upload-progress-bar';
  el.appendChild(bar);

  return {
    el,
    start() {
      el.hidden = false;
      el.classList.add('is-indeterminate');
      el.removeAttribute('aria-valuenow');
      el.removeAttribute('aria-valuetext');
      bar.style.width = '';
    },
    set(percent: number) {
      if (typeof percent !== 'number' || !Number.isFinite(percent)) return null;
      const value = Math.max(0, Math.min(100, Math.round(percent)));
      el.classList.remove('is-indeterminate');
      el.setAttribute('aria-valuenow', String(value));
      el.setAttribute('aria-valuetext', `${value}%`);
      bar.style.width = `${value}%`;
      return value;
    },
    done() {
      el.hidden = true;
      el.classList.remove('is-indeterminate');
      el.removeAttribute('aria-valuenow');
      el.removeAttribute('aria-valuetext');
      bar.style.width = '';
    },
  };
}
