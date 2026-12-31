/**
 * 文件块编辑弹窗（与图片 / 视频块编辑弹窗一致）：
 * - 直接居中覆盖在文件卡片上，可修改文件名与文件地址；
 * - 配置了 `uploadFile` 时显示「从本地上传文件」按钮与上传进度，上传链接自动填入地址框；
 * - 地址经 safeFileUrl 校验，非法协议即时提示并阻止应用；支持取消 / 在文中编辑 / 应用；
 * - Enter 在地址框应用，Ctrl/⌘+Enter 任意位置应用，Esc 取消；输入框使用 textarea。
 */
import type { EditorView } from '@codemirror/view';
import { isImeComposing } from '../utils/dom';
import { buildFileBlockMarkdown, fileNameFromUrl, safeFileUrl } from '../utils/file';
import { createUploadProgress } from './upload-progress';

export interface FilePopoverLabels {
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

export function filePopoverLabels(locale = 'zh-CN'): FilePopoverLabels {
  const zh = !locale || locale.toLowerCase().startsWith('zh');
  return {
    edit: zh ? '编辑文件' : 'Edit file',
    source: zh ? '源码' : 'Source',
    titleLabel: zh ? '文件名' : 'File name',
    titlePlaceholder: zh ? '文件名（可选）' : 'File name (optional)',
    urlLabel: zh ? '文件地址' : 'File URL',
    urlPlaceholder: 'https://example.com/files/document.pdf',
    hint: zh ? 'Enter 应用 · Esc 取消' : 'Enter apply · Esc cancel',
    hintTitle: zh
      ? '地址框 Enter 或 Ctrl/⌘+Enter 应用 · Esc 取消 · Tab 切换字段'
      : 'Enter in URL or Ctrl/⌘+Enter apply · Esc cancel · Tab moves fields',
    statusHint: zh ? '支持 http(s) / data / blob / 相对路径' : 'Supports http(s) / data / blob / relative paths',
    invalidUrl: zh
      ? '文件地址无效：仅支持 http(s)、data、blob 或相对路径'
      : 'Invalid file URL: use http(s), data, blob or a relative path',
    upload: zh ? '从本地上传文件' : 'Upload local file',
    uploading: zh ? '上传中…' : 'Uploading…',
    uploadSuccess: zh ? '上传完成，已填入文件地址' : 'Uploaded — file URL filled in',
    editInDoc: zh ? '在文中编辑' : 'Edit in document',
    cancel: zh ? '取消' : 'Cancel',
    apply: zh ? '应用' : 'Apply',
  };
}

export interface OpenFilePopoverOptions {
  name: string;
  url: string;
  from: number;
  to: number;
  locale?: string;
  anchor?: HTMLElement | null;
  /** 配置了 uploadFile 时显示从本地上传文件按钮 */
  uploadFile?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
}

interface ActiveFilePopover {
  el: HTMLElement;
  close: () => void;
}

let activePopover: ActiveFilePopover | null = null;

export function closeFilePopover(): void {
  activePopover?.close();
}

/** 返回当前打开的文件编辑弹窗根元素（仅用于测试与调试） */
export function getOpenFilePopoverElement(): HTMLElement | null {
  return activePopover?.el ?? null;
}

const UPLOAD_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"></path><path d="m7 9 5-5 5 5"></path><path d="M4 20h16"></path></svg>';

export function openFilePopover(view: EditorView, options: OpenFilePopoverOptions): HTMLElement {
  closeFilePopover();
  const locale = options.locale || 'zh-CN';
  const labels = filePopoverLabels(locale);
  const anchor = options.anchor || null;
  const hasUpload = typeof options.uploadFile === 'function';

  const root = document.createElement('div');
  root.className = 'ink-math-popover ink-video-popover ink-file-popover';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', labels.edit);

  const head = document.createElement('div');
  head.className = 'ink-math-popover-head';
  const heading = document.createElement('div');
  heading.className = 'ink-math-popover-heading';
  const titleEl = document.createElement('span');
  titleEl.className = 'ink-math-popover-title';
  titleEl.textContent = labels.edit;
  heading.appendChild(titleEl);
  head.appendChild(heading);

  const titleField = document.createElement('div');
  titleField.className = 'ink-video-popover-field';
  const titleLabel = document.createElement('label');
  titleLabel.className = 'ink-video-popover-label';
  titleLabel.textContent = labels.titleLabel;
  const titleInput = document.createElement('textarea');
  titleInput.className = 'ink-math-popover-input ink-video-popover-title-input ink-file-popover-title-input';
  titleInput.id = `ink-file-title-${Math.random().toString(36).slice(2, 8)}`;
  titleLabel.htmlFor = titleInput.id;
  titleInput.rows = 1;
  titleInput.spellcheck = false;
  titleInput.value = options.name;
  titleInput.placeholder = labels.titlePlaceholder;
  titleInput.setAttribute('aria-label', labels.titleLabel);
  titleField.append(titleLabel, titleInput);

  const urlField = document.createElement('div');
  urlField.className = 'ink-video-popover-field';
  const urlLabel = document.createElement('label');
  urlLabel.className = 'ink-video-popover-label';
  urlLabel.textContent = labels.urlLabel;
  const urlInput = document.createElement('textarea');
  urlInput.className = 'ink-math-popover-input ink-video-popover-url-input ink-file-popover-url-input ink-image-popover-url-input';
  urlInput.id = `ink-file-url-${Math.random().toString(36).slice(2, 8)}`;
  urlLabel.htmlFor = urlInput.id;
  urlInput.rows = 1;
  urlInput.spellcheck = false;
  urlInput.value = options.url;
  urlInput.placeholder = labels.urlPlaceholder;
  urlInput.setAttribute('aria-label', labels.urlLabel);
  urlField.append(urlLabel, urlInput);

  let uploadBtn: HTMLButtonElement | null = null;
  let uploadFileInput: HTMLInputElement | null = null;
  let uploadProgress: ReturnType<typeof createUploadProgress> | null = null;
  if (hasUpload) {
    const uploadRow = document.createElement('div');
    uploadRow.className = 'ink-image-popover-upload-row ink-file-popover-upload-row';
    uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'ink-image-popover-upload-btn ink-file-popover-upload-btn';
    uploadBtn.innerHTML = `${UPLOAD_SVG}<span>${labels.upload}</span>`;
    uploadRow.appendChild(uploadBtn);
    uploadFileInput = document.createElement('input');
    uploadFileInput.type = 'file';
    uploadFileInput.className = 'ink-image-popover-file-input ink-file-popover-file-input';
    uploadFileInput.hidden = true;
    uploadFileInput.tabIndex = -1;
    uploadRow.appendChild(uploadFileInput);
    uploadProgress = createUploadProgress();
    root.append(head, titleField, urlField, uploadRow, uploadProgress.el);
  } else {
    root.append(head, titleField, urlField);
  }

  const status = document.createElement('div');
  status.className = 'ink-math-popover-status ink-video-popover-status ink-image-popover-status ink-file-popover-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = labels.statusHint;
  root.appendChild(status);

  const actions = document.createElement('div');
  actions.className = 'ink-math-popover-actions';
  const hint = document.createElement('span');
  hint.className = 'ink-math-popover-hint';
  hint.textContent = labels.hint;
  hint.title = labels.hintTitle;

  const editInDocBtn = document.createElement('button');
  editInDocBtn.type = 'button';
  editInDocBtn.className = 'ink-video-popover-doc ink-file-popover-doc';
  editInDocBtn.textContent = labels.editInDoc;
  editInDocBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ink-video-popover-cancel ink-file-popover-cancel';
  cancelBtn.textContent = labels.cancel;
  cancelBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'primary ink-video-popover-apply ink-file-popover-apply';
  applyBtn.textContent = labels.apply;
  applyBtn.addEventListener('mousedown', (e) => e.preventDefault());

  actions.append(hint, editInDocBtn, cancelBtn, applyBtn);
  root.appendChild(actions);

  let closed = false;
  let uploading = false;

  const autoResize = () => {
    titleInput.style.height = 'auto';
    titleInput.style.height = `${Math.min(60, Math.max(34, titleInput.scrollHeight))}px`;
    urlInput.style.height = 'auto';
    urlInput.style.height = `${Math.min(96, Math.max(42, urlInput.scrollHeight))}px`;
  };

  const showUrlStatus = () => {
    const raw = urlInput.value.trim();
    const invalid = !!raw && !safeFileUrl(raw);
    status.classList.toggle('is-error', invalid);
    status.classList.remove('is-success');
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
    const nextUrl = safeFileUrl(urlInput.value.trim());
    const title = titleInput.value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!view.state.readOnly) {
      const nextName = title || fileNameFromUrl(nextUrl) || '未命名文件';
      const insert = buildFileBlockMarkdown(nextName, nextUrl);
      view.dispatch({
        changes: { from: options.from, to: options.to, insert },
        userEvent: 'input.file',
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

  const setUploading = (busy: boolean) => {
    uploading = busy;
    uploadBtn?.toggleAttribute('disabled', busy);
    applyBtn.disabled = busy;
    cancelBtn.disabled = busy;
    editInDocBtn.disabled = busy;
    urlInput.disabled = busy;
    titleInput.disabled = busy;
  };

  const uploadLocalFile = async (file: File) => {
    if (!options.uploadFile || uploading) return;
    setUploading(true);
    uploadProgress?.start();
    status.classList.remove('is-error', 'is-success');
    status.textContent = labels.uploading;
    try {
      const raw = await options.uploadFile(file, (percent) => {
        if (closed) return;
        const value = uploadProgress?.set(percent);
        if (value !== null && value !== undefined) status.textContent = `${labels.uploading} ${value}%`;
      });
      const safe = safeFileUrl(typeof raw === 'string' ? raw : '');
      if (!safe) throw new Error(labels.invalidUrl);
      if (closed) return;
      urlInput.value = safe;
      const currentTitle = titleInput.value.trim();
      if (!currentTitle || currentTitle === '未命名文件') {
        titleInput.value = file.name || fileNameFromUrl(safe) || '未命名文件';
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
      setUploading(false);
    }
  };

  titleInput.addEventListener('mousedown', (e) => e.stopPropagation());
  urlInput.addEventListener('mousedown', (e) => e.stopPropagation());
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  root.addEventListener('keydown', (e) => e.stopPropagation());
  titleInput.addEventListener('input', () => {
    if (/[\r\n]/.test(titleInput.value)) titleInput.value = titleInput.value.replace(/[\r\n]+/g, ' ');
    autoResize();
  });
  urlInput.addEventListener('input', () => {
    autoResize();
    showUrlStatus();
  });
  urlInput.addEventListener('paste', (e) => {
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

  if (uploadBtn && uploadFileInput) {
    uploadBtn.addEventListener('mousedown', (e) => e.preventDefault());
    uploadBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!uploading) uploadFileInput!.click();
    });
    uploadFileInput.addEventListener('change', () => {
      const file = uploadFileInput!.files?.[0];
      uploadFileInput!.value = '';
      if (file) void uploadLocalFile(file);
    });
  }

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

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      view.focus();
      return;
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!isImeComposing(e)) apply();
    }
  };
  root.addEventListener('keydown', onKeyDown);

  (view.dom.closest('.ink-root') || document.body).appendChild(root);
  activePopover = { el: root, close };
  autoResize();
  requestAnimationFrame(() => {
    position();
    titleInput.focus();
    titleInput.select();
  });
  position();
  document.addEventListener('mousedown', onOutsideMouseDown, true);
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  return root;
}
