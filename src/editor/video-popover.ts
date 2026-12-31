/**
 * 视频块编辑弹窗
 * - 与公式编辑弹窗一致的现代扁平浮层（复用 `.ink-math-popover` 基础样式）；
 * - 直接居中覆盖在视频块上（水平/垂直对齐视频块中心，限制在视口内，过高时内部滚动）；
 * - 字段：标题 + 视频地址（textarea，避免 Chrome 密码管理器把单行 input 误判为账号框）；
 * - 支持「在文中编辑」、取消、应用（Enter 在地址框应用 / Ctrl⌘+Enter 任意位置应用 / Esc 取消）；
 * - 地址经 safeVideoUrl 校验，非法协议在弹窗内即时提示并阻止应用。
 */
import type { EditorView } from '@codemirror/view';
import { isImeComposing } from '../utils/dom';
import { fileNameFromUrl } from '../utils/file';
import { buildVideoBlockMarkdown, safeVideoUrl, VIDEO_BLOCK_NAME_FALLBACK } from '../utils/video';
import { createUploadProgress } from './upload-progress';

export interface VideoPopoverLabels {
  edit: string;
  source: string;
  titleLabel: string;
  titlePlaceholder: string;
  urlLabel: string;
  urlPlaceholder: string;
  hint: string;
  hintTitle: string;
  statusHint: string;
  invalidUrl: string;
  upload: string;
  uploading: string;
  uploadSuccess: string;
  editInDoc: string;
  cancel: string;
  apply: string;
}

export function videoLabels(locale = 'zh-CN'): VideoPopoverLabels {
  const zh = !locale || locale.toLowerCase().startsWith('zh');
  return {
    edit: zh ? '编辑视频' : 'Edit video',
    source: zh ? '源码' : 'Source',
    titleLabel: zh ? '标题' : 'Title',
    titlePlaceholder: zh ? '视频标题（可选）' : 'Video title (optional)',
    urlLabel: zh ? '视频地址' : 'Video URL',
    urlPlaceholder: zh ? 'https://example.com/video.mp4' : 'https://example.com/video.mp4',
    hint: zh ? 'Enter 应用 · Esc 取消' : 'Enter apply · Esc cancel',
    hintTitle: zh
      ? '地址框 Enter 或 Ctrl/⌘+Enter 应用 · Esc 取消 · Tab 切换字段'
      : 'Enter in URL or Ctrl/⌘+Enter apply · Esc cancel · Tab moves fields',
    statusHint: zh ? '支持 http(s) / data:video / blob: / 相对路径' : 'Supports http(s) / data:video / blob: / relative paths',
    invalidUrl: zh
      ? '视频地址无效：仅支持 http(s)、data:video、blob: 或相对路径'
      : 'Invalid video URL: use http(s), data:video, blob: or a relative path',
    upload: zh ? '从本地上传视频' : 'Upload local video',
    uploading: zh ? '上传中…' : 'Uploading…',
    uploadSuccess: zh ? '上传完成，已填入视频地址' : 'Uploaded — video URL filled in',
    editInDoc: zh ? '在文中编辑' : 'Edit in document',
    cancel: zh ? '取消' : 'Cancel',
    apply: zh ? '应用' : 'Apply',
  };
}

export interface OpenVideoPopoverOptions {
  name: string;
  url: string;
  from: number;
  to: number;
  locale?: string;
  anchor?: HTMLElement | null;
  /** 配置了 uploadVideo 时显示从本地上传视频按钮 */
  uploadVideo?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
}

interface ActiveVideoPopover {
  el: HTMLElement;
  close: () => void;
}

let activePopover: ActiveVideoPopover | null = null;

export function closeVideoPopover(): void {
  activePopover?.close();
}

/** 返回当前打开的视频编辑弹窗根元素（仅用于测试与调试） */
export function getOpenVideoPopoverElement(): HTMLElement | null {
  return activePopover?.el ?? null;
}

export function openVideoPopover(view: EditorView, options: OpenVideoPopoverOptions): HTMLElement {
  closeVideoPopover();
  const locale = options.locale || 'zh-CN';
  const labels = videoLabels(locale);
  const anchor = options.anchor || null;

  const root = document.createElement('div');
  root.className = 'ink-math-popover ink-video-popover';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', labels.edit);

  /* ---------------- 头部 ---------------- */
  const head = document.createElement('div');
  head.className = 'ink-math-popover-head';
  const heading = document.createElement('div');
  heading.className = 'ink-math-popover-heading';
  const titleEl = document.createElement('span');
  titleEl.className = 'ink-math-popover-title';
  titleEl.textContent = labels.edit;
  heading.appendChild(titleEl);
  head.appendChild(heading);

  /* ---------------- 标题字段 ---------------- */
  const titleField = document.createElement('div');
  titleField.className = 'ink-video-popover-field';
  const titleLabel = document.createElement('label');
  titleLabel.className = 'ink-video-popover-label';
  titleLabel.textContent = labels.titleLabel;
  const titleInput = document.createElement('textarea');
  titleInput.className = 'ink-math-popover-input ink-video-popover-title-input';
  titleInput.id = `ink-video-title-${Math.random().toString(36).slice(2, 8)}`;
  titleLabel.htmlFor = titleInput.id;
  titleInput.rows = 1;
  titleInput.spellcheck = false;
  titleInput.value = options.name;
  titleInput.placeholder = labels.titlePlaceholder;
  titleInput.setAttribute('aria-label', labels.titleLabel);
  titleField.append(titleLabel, titleInput);

  /* ---------------- 地址字段 ---------------- */
  const urlField = document.createElement('div');
  urlField.className = 'ink-video-popover-field';
  const urlLabel = document.createElement('label');
  urlLabel.className = 'ink-video-popover-label';
  urlLabel.textContent = labels.urlLabel;
  const urlInput = document.createElement('textarea');
  urlInput.className = 'ink-math-popover-input ink-video-popover-url-input';
  urlInput.id = `ink-video-url-${Math.random().toString(36).slice(2, 8)}`;
  urlLabel.htmlFor = urlInput.id;
  urlInput.rows = 1;
  urlInput.spellcheck = false;
  urlInput.value = options.url;
  urlInput.placeholder = labels.urlPlaceholder;
  urlInput.setAttribute('aria-label', labels.urlLabel);
  urlField.append(urlLabel, urlInput);

  /* ---------------- 状态提示 ---------------- */
  const status = document.createElement('div');
  status.className = 'ink-math-popover-status ink-video-popover-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = labels.statusHint;

  /* ---------------- 底部操作栏 ---------------- */
  const actions = document.createElement('div');
  actions.className = 'ink-math-popover-actions';
  const hint = document.createElement('span');
  hint.className = 'ink-math-popover-hint';
  hint.textContent = labels.hint;
  hint.title = labels.hintTitle;

  const editInDocBtn = document.createElement('button');
  editInDocBtn.type = 'button';
  editInDocBtn.className = 'ink-video-popover-doc';
  editInDocBtn.textContent = labels.editInDoc;
  editInDocBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ink-video-popover-cancel';
  cancelBtn.textContent = labels.cancel;
  cancelBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'primary ink-video-popover-apply';
  applyBtn.textContent = labels.apply;
  applyBtn.addEventListener('mousedown', (e) => e.preventDefault());

  actions.append(hint, editInDocBtn, cancelBtn, applyBtn);

  /* ---------------- 自定义上传（仅在配置了 uploadVideo 时显示） ---------------- */
  let uploadBtn: HTMLButtonElement | null = null;
  let uploadFileInput: HTMLInputElement | null = null;
  let uploadProgress: ReturnType<typeof createUploadProgress> | null = null;
  if (typeof options.uploadVideo === 'function') {
    const uploadRow = document.createElement('div');
    uploadRow.className = 'ink-image-popover-upload-row ink-video-popover-upload-row';
    uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'ink-image-popover-upload-btn ink-video-popover-upload-btn';
    uploadBtn.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"></path><path d="m7 9 5-5 5 5"></path><path d="M4 20h16"></path></svg><span>' +
      labels.upload +
      '</span>';
    uploadRow.appendChild(uploadBtn);
    uploadFileInput = document.createElement('input');
    uploadFileInput.type = 'file';
    uploadFileInput.accept = 'video/*';
    uploadFileInput.className = 'ink-image-popover-file-input ink-video-popover-file-input';
    uploadFileInput.hidden = true;
    uploadFileInput.tabIndex = -1;
    uploadRow.appendChild(uploadFileInput);
    uploadProgress = createUploadProgress();
    root.append(head, titleField, urlField, uploadRow, uploadProgress.el, status, actions);
  } else {
    root.append(head, titleField, urlField, status, actions);
  }

  let closed = false;
  let outsideBound = false;
  let uploading = false;

  const autoResize = () => {
    titleInput.style.height = 'auto';
    titleInput.style.height = `${Math.min(60, Math.max(34, titleInput.scrollHeight))}px`;
    urlInput.style.height = 'auto';
    urlInput.style.height = `${Math.min(96, Math.max(42, urlInput.scrollHeight))}px`;
  };

  const showUrlStatus = () => {
    const raw = urlInput.value.trim();
    const invalid = !!raw && !safeVideoUrl(raw);
    status.classList.toggle('is-error', invalid);
    status.textContent = invalid ? labels.invalidUrl : labels.statusHint;
    return !invalid;
  };

  const close = () => {
    if (closed) return;
    closed = true;
    root.remove();
    document.removeEventListener('mousedown', onOutsideMouseDown, true);
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
    if (activePopover?.el === root) activePopover = null;
  };

  const apply = () => {
    if (closed || uploading) return;
    if (!showUrlStatus()) {
      urlInput.focus();
      return;
    }
    const nextUrl = safeVideoUrl(urlInput.value.trim());
    const title = titleInput.value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!view.state.readOnly) {
      const nextName = title || fileNameFromUrl(nextUrl) || VIDEO_BLOCK_NAME_FALLBACK;
      const insert = buildVideoBlockMarkdown(nextName, nextUrl);
      view.dispatch({
        changes: { from: options.from, to: options.to, insert },
        userEvent: 'input.video',
      });
    }
    close();
    view.focus();
  };

  const editInDocument = () => {
    close();
    const doc = view.state.doc;
    const line = doc.lineAt(Math.min(options.from, doc.length));
    view.dispatch({ selection: { anchor: line.to } });
    view.focus();
  };

  const onOutsideMouseDown = (ev: MouseEvent) => {
    const path = ev.composedPath ? ev.composedPath() : [];
    if (path.includes(root)) return;
    if (ev.target instanceof Node && root.contains(ev.target)) return;
    close();
  };

  const position = () => {
    if (closed || !root.isConnected) return;
    const width = Math.min(460, window.innerWidth - 24);
    root.style.width = `${width}px`;
    if (!anchor || !anchor.isConnected) return;
    const ar = anchor.getBoundingClientRect();
    // 直接覆盖在视频块上：水平/垂直都以视频块为中心，并限制在视口内
    const left = Math.max(12, Math.min(ar.left + ar.width / 2 - width / 2, window.innerWidth - width - 12));
    const maxHeight = Math.max(120, window.innerHeight - 24);
    root.style.maxHeight = 'none';
    root.style.overflowY = 'visible';
    const naturalHeight = root.scrollHeight;
    const visibleHeight = Math.min(naturalHeight, maxHeight);
    const centeredTop = ar.top + ar.height / 2 - visibleHeight / 2;
    const top = Math.max(12, Math.min(centeredTop, window.innerHeight - visibleHeight - 12));
    root.style.left = `${left}px`;
    root.style.top = `${top}px`;
    root.style.maxHeight = `${maxHeight}px`;
    root.style.overflowY = naturalHeight > maxHeight ? 'auto' : 'visible';
  };

  const uploadLocalFile = async (file: File) => {
    if (!options.uploadVideo || uploading) return;
    uploading = true;
    uploadBtn?.toggleAttribute('disabled', true);
    applyBtn.disabled = true;
    urlInput.disabled = true;
    titleInput.disabled = true;
    uploadProgress?.start();
    status.classList.remove('is-error', 'is-success');
    status.textContent = labels.uploading;
    try {
      const raw = await options.uploadVideo(file, (percent) => {
        if (closed) return;
        const value = uploadProgress?.set(percent);
        if (value !== null && value !== undefined) status.textContent = `${labels.uploading} ${value}%`;
      });
      const safe = safeVideoUrl(typeof raw === 'string' ? raw : '');
      if (!safe) throw new Error(labels.invalidUrl);
      if (closed) return;
      urlInput.value = safe;
      const currentTitle = titleInput.value.trim();
      if (!currentTitle || currentTitle === VIDEO_BLOCK_NAME_FALLBACK) {
        titleInput.value = file.name.replace(/\.[^.]+$/, '') || VIDEO_BLOCK_NAME_FALLBACK;
      }
      autoResize();
      status.classList.remove('is-error');
      status.classList.add('is-success');
      status.textContent = labels.uploadSuccess;
    } catch (error) {
      if (closed) return;
      status.classList.remove('is-success');
      status.classList.add('is-error');
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      uploadProgress?.done();
      uploading = false;
      uploadBtn?.toggleAttribute('disabled', false);
      applyBtn.disabled = false;
      urlInput.disabled = false;
      titleInput.disabled = false;
    }
  };

  if (uploadBtn && uploadFileInput) {
    uploadBtn.addEventListener('mousedown', (e) => e.preventDefault());
    uploadBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!uploading) uploadFileInput!.click();
    });
    uploadFileInput.addEventListener('change', () => {
      const file = uploadFileInput!.files?.[0];
      uploadFileInput!.value = '';
      if (file) void uploadLocalFile(file);
    });
  }

  titleInput.addEventListener('mousedown', (e) => e.stopPropagation());
  urlInput.addEventListener('mousedown', (e) => e.stopPropagation());
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  root.addEventListener('keydown', (e) => e.stopPropagation());
  titleInput.addEventListener('input', () => {
    if (/[\r\n]/.test(titleInput.value)) {
      titleInput.value = titleInput.value.replace(/[\r\n]+/g, ' ');
    }
    autoResize();
  });
  urlInput.addEventListener('input', () => {
    autoResize();
    showUrlStatus();
  });
  urlInput.addEventListener('paste', (e) => {
    // 允许粘贴，但去掉 URL 中的换行/空白，避免误插入换行
    const text = e.clipboardData?.getData('text/plain');
    if (text && /[\r\n]/.test(text)) {
      e.preventDefault();
      urlInput.value = text.replace(/\s+/g, '');
      autoResize();
      showUrlStatus();
    }
  });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      view.focus();
      return;
    }
    if (e.key === 'Enter') {
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (!isImeComposing(e)) apply();
        return;
      }
      e.preventDefault();
      if (isImeComposing(e)) return;
      urlInput.focus();
      urlInput.select();
    }
  });
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      view.focus();
      return;
    }
    if (e.key === 'Enter') {
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (!isImeComposing(e)) apply();
        return;
      }
      e.preventDefault();
      if (isImeComposing(e)) return;
      apply();
    }
  });

  editInDocBtn.addEventListener('click', (e) => {
    e.preventDefault();
    editInDocument();
  });
  cancelBtn.addEventListener('click', (e) => {
    e.preventDefault();
    close();
    view.focus();
  });
  applyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    apply();
  });

  // 挂载到 ShadowRoot（复用组件内部样式）或 document.body；position:fixed 相对视口定位
  const mountNode = view.dom.getRootNode() as Document | ShadowRoot;
  if ('body' in mountNode && mountNode.body) mountNode.body.appendChild(root);
  else mountNode.appendChild(root);

  autoResize();
  position();
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  activePopover = { el: root, close };
  window.setTimeout(() => {
    if (closed) return;
    titleInput.focus();
    titleInput.select();
    if (!outsideBound) {
      outsideBound = true;
      document.addEventListener('mousedown', onOutsideMouseDown, true);
    }
  }, 0);

  return root;
}
