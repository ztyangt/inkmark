/**
 * 图片块编辑弹窗（与视频块编辑弹窗一致的交互）：
 * - 直接居中覆盖在图片块上，可修改标题与图片地址；
 * - 配置了 `uploadImage` 上传方法时显示「从本地上传」按钮，上传返回的图片链接自动填入地址框；
 * - 地址经 safeImageUrl 校验，非法协议即时提示并阻止应用；支持取消 / 在文中编辑 / 应用；
 * - Enter 在地址框应用，Ctrl/⌘+Enter 任意位置应用，Esc 取消；输入框使用 textarea 避免 Chrome 密码管理器误判。
 */
import type { EditorView } from '@codemirror/view';
import { isImeComposing } from '../utils/dom';
import { fileNameFromUrl } from '../utils/file';
import {
  buildImageBlockMarkdown,
  imageAltFromFileName,
  IMAGE_BLOCK_NAME_FALLBACK,
  normalizeImageUrl,
  safeImageUrl,
} from '../utils/image-block';
import { createUploadProgress } from './upload-progress';

export interface ImagePopoverLabels {
  edit: string;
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

export function imagePopoverLabels(locale = 'zh-CN'): ImagePopoverLabels {
  const zh = !locale || locale.toLowerCase().startsWith('zh');
  return {
    edit: zh ? '编辑图片' : 'Edit image',
    titleLabel: zh ? '标题' : 'Title',
    titlePlaceholder: zh ? '图片标题 / 描述（可选）' : 'Image title / alt (optional)',
    urlLabel: zh ? '图片地址' : 'Image URL',
    urlPlaceholder: 'https://example.com/photo.png',
    hint: zh ? 'Enter 应用 · Esc 取消' : 'Enter apply · Esc cancel',
    hintTitle: zh
      ? '地址框 Enter 或 Ctrl/⌘+Enter 应用 · Esc 取消 · Tab 切换字段'
      : 'Enter in URL or Ctrl/⌘+Enter apply · Esc cancel · Tab moves fields',
    statusHint: zh
      ? '支持 http(s) / data:image / blob: / 相对路径'
      : 'Supports http(s) / data:image / blob: / relative paths',
    invalidUrl: zh
      ? '图片地址无效：仅支持 http(s)、data:image、blob: 或相对路径'
      : 'Invalid image URL: use http(s), data:image, blob or a relative path',
    upload: zh ? '从本地上传' : 'Upload local image',
    uploading: zh ? '上传中…' : 'Uploading…',
    uploadSuccess: zh ? '上传完成，已填入图片地址' : 'Uploaded — URL filled in',
    editInDoc: zh ? '在文中编辑' : 'Edit in document',
    cancel: zh ? '取消' : 'Cancel',
    apply: zh ? '应用' : 'Apply',
  };
}

export interface OpenImagePopoverOptions {
  name: string;
  url: string;
  from: number;
  to: number;
  locale?: string;
  anchor?: HTMLElement | null;
  /** 配置了自定义上传方法时提供：接收本地文件并返回最终图片链接 */
  uploadImage?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
}

interface ActiveImagePopover {
  el: HTMLElement;
  close: () => void;
}

let activeImagePopover: ActiveImagePopover | null = null;

export function closeImagePopover(): void {
  activeImagePopover?.close();
}

/** 返回当前打开的图片编辑弹窗根元素（仅用于测试与调试） */
export function getOpenImagePopoverElement(): HTMLElement | null {
  return activeImagePopover?.el ?? null;
}

const UPLOAD_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"></path><path d="m7 9 5-5 5 5"></path><path d="M4 20h16"></path></svg>';

export function openImagePopover(view: EditorView, options: OpenImagePopoverOptions): HTMLElement {
  closeImagePopover();
  const locale = options.locale || 'zh-CN';
  const labels = imagePopoverLabels(locale);
  const anchor = options.anchor || null;
  const hasUpload = typeof options.uploadImage === 'function';

  const root = document.createElement('div');
  root.className = 'ink-math-popover ink-video-popover ink-image-popover';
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
  titleInput.className = 'ink-math-popover-input ink-video-popover-title-input ink-image-popover-title-input';
  titleInput.id = `ink-image-title-${Math.random().toString(36).slice(2, 8)}`;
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
  urlInput.className = 'ink-math-popover-input ink-video-popover-url-input ink-image-popover-url-input';
  urlInput.id = `ink-image-url-${Math.random().toString(36).slice(2, 8)}`;
  urlLabel.htmlFor = urlInput.id;
  urlInput.rows = 1;
  urlInput.spellcheck = false;
  urlInput.value = options.url;
  urlInput.placeholder = labels.urlPlaceholder;
  urlInput.setAttribute('aria-label', labels.urlLabel);
  urlField.append(urlLabel, urlInput);

  /* ---------------- 自定义上传（仅在配置了上传方法时显示） ---------------- */
  let uploadBtn: HTMLButtonElement | null = null;
  let uploadFileInput: HTMLInputElement | null = null;
  let uploadProgress: ReturnType<typeof createUploadProgress> | null = null;
  if (hasUpload) {
    const uploadRow = document.createElement('div');
    uploadRow.className = 'ink-image-popover-upload-row';
    uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'ink-image-popover-upload-btn';
    uploadBtn.innerHTML = `${UPLOAD_SVG}<span>${labels.upload}</span>`;
    uploadRow.appendChild(uploadBtn);
    uploadFileInput = document.createElement('input');
    uploadFileInput.type = 'file';
    uploadFileInput.accept = 'image/*';
    uploadFileInput.className = 'ink-image-popover-file-input';
    uploadFileInput.hidden = true;
    uploadFileInput.tabIndex = -1;
    uploadRow.appendChild(uploadFileInput);
    uploadProgress = createUploadProgress();
    root.append(head, titleField, urlField, uploadRow, uploadProgress.el);
  } else {
    root.append(head, titleField, urlField);
  }

  /* ---------------- 状态提示 ---------------- */
  const status = document.createElement('div');
  status.className = 'ink-math-popover-status ink-video-popover-status ink-image-popover-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = labels.statusHint;
  root.appendChild(status);

  /* ---------------- 底部操作栏 ---------------- */
  const actions = document.createElement('div');
  actions.className = 'ink-math-popover-actions';
  const hint = document.createElement('span');
  hint.className = 'ink-math-popover-hint';
  hint.textContent = labels.hint;
  hint.title = labels.hintTitle;

  const editInDocBtn = document.createElement('button');
  editInDocBtn.type = 'button';
  editInDocBtn.className = 'ink-video-popover-doc ink-image-popover-doc';
  editInDocBtn.textContent = labels.editInDoc;
  editInDocBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ink-video-popover-cancel ink-image-popover-cancel';
  cancelBtn.textContent = labels.cancel;
  cancelBtn.addEventListener('mousedown', (e) => e.preventDefault());

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'primary ink-video-popover-apply ink-image-popover-apply';
  applyBtn.textContent = labels.apply;
  applyBtn.addEventListener('mousedown', (e) => e.preventDefault());

  actions.append(hint, editInDocBtn, cancelBtn, applyBtn);
  root.appendChild(actions);

  let closed = false;
  let outsideBound = false;
  let uploading = false;

  const autoResize = () => {
    titleInput.style.height = 'auto';
    titleInput.style.height = `${Math.min(60, Math.max(34, titleInput.scrollHeight))}px`;
    urlInput.style.height = 'auto';
    urlInput.style.height = `${Math.min(96, Math.max(42, urlInput.scrollHeight))}px`;
  };

  const showStatus = (text: string, kind: 'hint' | 'error' | 'success' = 'hint') => {
    status.classList.toggle('is-error', kind === 'error');
    status.classList.toggle('is-success', kind === 'success');
    status.textContent = text;
  };

  const showUrlStatus = () => {
    const raw = urlInput.value.trim();
    const invalid = !!raw && !safeImageUrl(raw);
    showStatus(invalid ? labels.invalidUrl : labels.statusHint, invalid ? 'error' : 'hint');
    return !invalid;
  };

  const close = () => {
    if (closed) return;
    closed = true;
    root.remove();
    document.removeEventListener('mousedown', onOutsideMouseDown, true);
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
    if (activeImagePopover?.el === root) activeImagePopover = null;
  };

  const apply = () => {
    if (closed || uploading) return;
    if (!showUrlStatus()) {
      urlInput.focus();
      return;
    }
    const nextUrl = safeImageUrl(urlInput.value);
    const title = titleInput.value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!view.state.readOnly) {
      const nextName = title || fileNameFromUrl(nextUrl) || IMAGE_BLOCK_NAME_FALLBACK;
      const insert = buildImageBlockMarkdown(nextName, nextUrl);
      view.dispatch({
        changes: { from: options.from, to: options.to, insert },
        userEvent: 'input.image',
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
    if (!options.uploadImage || uploading) return;
    setUploading(true);
    uploadProgress?.start();
    showStatus(labels.uploading, 'hint');
    try {
      const raw = await options.uploadImage(file, (percent) => {
        if (closed) return;
        const value = uploadProgress?.set(percent);
        if (value !== null && value !== undefined) showStatus(`${labels.uploading} ${value}%`, 'hint');
      });
      const safe = normalizeImageUrl(typeof raw === 'string' ? raw : '');
      if (!safe) throw new Error(labels.invalidUrl);
      if (closed) return;
      urlInput.value = safe;
      const currentTitle = titleInput.value.trim();
      if (!currentTitle || currentTitle === IMAGE_BLOCK_NAME_FALLBACK) {
        titleInput.value = imageAltFromFileName(file.name);
      }
      autoResize();
      showStatus(labels.uploadSuccess, 'success');
    } catch (error) {
      if (closed) return;
      showStatus(error instanceof Error ? error.message : String(error), 'error');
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

  // 挂载到 ShadowRoot（复用组件内部样式）或 document.body；position:fixed 相对视口定位
  const mountNode = view.dom.getRootNode() as Document | ShadowRoot;
  if ('body' in mountNode && mountNode.body) mountNode.body.appendChild(root);
  else mountNode.appendChild(root);

  autoResize();
  position();
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  activeImagePopover = { el: root, close };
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
