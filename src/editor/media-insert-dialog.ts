/**
 * 媒体插入对话框（图片 / 文件 / 视频共用同一套交互与样式）：
 * - 填写标题（可选）与直链/地址；图片与视频支持即时预览；
 * - 配置了上传方法（uploadImage / uploadFile / uploadVideo）时显示「从本地上传」按钮，
 *   上传返回最终链接并自动填入地址框（标题为空时用文件名补全）；
 * - 图片输出 `![标题](地址)`，文件输出 `> [!FILE] [文件名](地址)`，视频输出 `@video[标题](地址)`；
 * - 留空地址允许插入占位块，之后可通过对应编辑弹窗继续填写/上传。
 */
import type { EditorView } from '@codemirror/view';
import { createFocusTrap } from '../ui/focus-trap';
import { isImeComposing } from '../utils/dom';
import { buildFileBlockMarkdown, fileNameFromUrl, safeFileUrl } from '../utils/file';
import {
  buildImageBlockMarkdown,
  imageAltFromFileName,
  IMAGE_BLOCK_NAME_FALLBACK,
  normalizeImageUrl,
  safeImageUrl,
} from '../utils/image-block';
import { buildVideoBlockMarkdown, safeVideoUrl, VIDEO_BLOCK_NAME_FALLBACK } from '../utils/video';
import { createUploadProgress } from './upload-progress';

export type MediaInsertKind = 'image' | 'file' | 'video';

export interface MediaInsertDialogOptions {
  kind?: MediaInsertKind;
  locale?: string;
  /** 配置了上传方法时提供：接收本地文件与进度回调，返回最终链接；未提供则隐藏上传按钮 */
  upload?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
  onInsert: (markdown: string) => void;
}

export interface ImageInsertDialogOptions {
  locale?: string;
  uploadImage?: (file: File, onProgress?: (percent: number) => void) => Promise<string>;
  onInsert: (markdown: string) => void;
}

interface MediaDialogLabels {
  title: string;
  titleLabel: string;
  titlePlaceholder: string;
  urlLabel: string;
  urlPlaceholder: string;
  upload: string;
  uploading: string;
  cancel: string;
  insert: string;
  hint: string;
  hintTitle: string;
  statusHint: string;
  invalidUrl: string;
  uploadSuccess: string;
}

interface MediaKindConfig {
  labels: Record<'zh' | 'en', MediaDialogLabels>;
  fallbackName: string;
  accept: string;
  preview: 'image' | 'video' | 'none';
  validateUrl: (raw: string) => string;
  normalizeUploadUrl: (raw: string) => string;
  titleFromFileName: (name: string) => string;
  buildMarkdown: (title: string, url: string) => string;
}

function buildLabels(kind: MediaInsertKind, zh: boolean): MediaDialogLabels {
  const image = kind === 'image';
  const file = kind === 'file';
  const zhText = {
    title: image ? '插入图片' : file ? '插入文件' : '插入视频',
    titleLabel: image ? '标题' : file ? '文件名' : '标题',
    titlePlaceholder: image
      ? '图片标题 / 描述（可选）'
      : file
        ? '文件名称（可选）'
        : '视频标题（可选）',
    urlLabel: image ? '图片地址' : file ? '文件地址' : '视频地址',
    urlPlaceholder: image
      ? '粘贴图片直链 https://…'
      : file
        ? '粘贴文件链接 https://…'
        : '粘贴视频直链 https://…',
    upload: image ? '从本地上传' : file ? '从本地上传文件' : '从本地上传视频',
    uploading: '上传中…',
    cancel: '取消',
    insert: '插入',
    hint: 'Enter 插入 · Esc 取消',
    hintTitle: '链接输入框 Enter 或 Ctrl/⌘+Enter 插入 · Esc 取消 · Tab 切换控件',
    statusHint: image
      ? '支持 http(s)、data:image、blob:、相对路径；留空可插入占位图片块'
      : file
        ? '支持 http(s)、data:、blob:、相对路径；留空可插入占位文件卡片'
        : '支持 http(s)、data:video、blob:、相对路径；留空可插入占位视频块',
    invalidUrl: image
      ? '图片链接无效：仅支持 http(s)、data:image、blob: 或相对路径'
      : file
        ? '文件链接无效：仅支持 http(s)、data:、blob: 或相对路径'
        : '视频链接无效：仅支持 http(s)、data:video、blob: 或相对路径',
    uploadSuccess: image ? '上传完成，已填入图片地址' : file ? '上传完成，已填入文件地址' : '上传完成，已填入视频地址',
  };
  const enText = {
    title: image ? 'Insert image' : file ? 'Insert file' : 'Insert video',
    titleLabel: image ? 'Title' : file ? 'File name' : 'Title',
    titlePlaceholder: image
      ? 'Image title / alt (optional)'
      : file
        ? 'File name (optional)'
        : 'Video title (optional)',
    urlLabel: image ? 'Image URL' : file ? 'File URL' : 'Video URL',
    urlPlaceholder: image
      ? 'Paste image URL https://…'
      : file
        ? 'Paste file URL https://…'
        : 'Paste video URL https://…',
    upload: image ? 'Upload local image' : file ? 'Upload local file' : 'Upload local video',
    uploading: 'Uploading…',
    cancel: 'Cancel',
    insert: 'Insert',
    hint: 'Enter insert · Esc cancel',
    hintTitle: 'Enter in URL or Ctrl/⌘+Enter insert · Esc cancel · Tab moves controls',
    statusHint: image
      ? 'Supports http(s), data:image, blob, relative paths; leave empty to insert a placeholder'
      : file
        ? 'Supports http(s), data, blob, relative paths; leave empty to insert a placeholder'
        : 'Supports http(s), data:video, blob, relative paths; leave empty to insert a placeholder',
    invalidUrl: image
      ? 'Invalid image URL: use http(s), data:image, blob or a relative path'
      : file
        ? 'Invalid file URL: use http(s), data, blob or a relative path'
        : 'Invalid video URL: use http(s), data:video, blob or a relative path',
    uploadSuccess: image ? 'Uploaded — URL filled in' : file ? 'Uploaded — file URL filled in' : 'Uploaded — video URL filled in',
  };
  return zh ? zhText : enText;
}

const MEDIA_CONFIG: Record<MediaInsertKind, MediaKindConfig> = {
  image: {
    labels: {
      zh: buildLabels('image', true),
      en: buildLabels('image', false),
    },
    fallbackName: IMAGE_BLOCK_NAME_FALLBACK,
    accept: 'image/*',
    preview: 'image',
    validateUrl: safeImageUrl,
    normalizeUploadUrl: (raw) => normalizeImageUrl(raw) || '',
    titleFromFileName: imageAltFromFileName,
    buildMarkdown: buildImageBlockMarkdown,
  },
  file: {
    labels: {
      zh: buildLabels('file', true),
      en: buildLabels('file', false),
    },
    fallbackName: '未命名文件',
    accept: '',
    preview: 'none',
    validateUrl: safeFileUrl,
    normalizeUploadUrl: safeFileUrl,
    titleFromFileName: (name) => name || '未命名文件',
    buildMarkdown: buildFileBlockMarkdown,
  },
  video: {
    labels: {
      zh: buildLabels('video', true),
      en: buildLabels('video', false),
    },
    fallbackName: VIDEO_BLOCK_NAME_FALLBACK,
    accept: 'video/*',
    preview: 'video',
    validateUrl: safeVideoUrl,
    normalizeUploadUrl: safeVideoUrl,
    titleFromFileName: (name) => name.replace(/\.[^.]+$/, '') || VIDEO_BLOCK_NAME_FALLBACK,
    buildMarkdown: buildVideoBlockMarkdown,
  },
};

const UPLOAD_SVG =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"></path><path d="m7 9 5-5 5 5"></path><path d="M4 20h16"></path></svg>';

interface ActiveDialog {
  el: HTMLElement;
  close: () => void;
}

let activeDialog: ActiveDialog | null = null;

export function closeMediaInsertDialog(): void {
  activeDialog?.close();
}

/** 兼容旧命名：关闭当前打开的插入对话框 */
export const closeImageInsertDialog = closeMediaInsertDialog;

/** 返回当前打开的插入对话框根元素（仅用于测试与调试） */
export function getOpenMediaInsertDialogElement(): HTMLElement | null {
  return activeDialog?.el ?? null;
}

/** 兼容旧命名 */
export const getOpenImageInsertDialogElement = getOpenMediaInsertDialogElement;

export function openMediaInsertDialog(view: EditorView, options: MediaInsertDialogOptions): HTMLElement {
  closeMediaInsertDialog();
  const kind = options.kind || 'image';
  const config = MEDIA_CONFIG[kind];
  const zh = !options.locale || options.locale.toLowerCase().startsWith('zh');
  const labels = config.labels[zh ? 'zh' : 'en'];
  const hasUpload = typeof options.upload === 'function';
  let busy = false;
  let closed = false;
  let trap: ReturnType<typeof createFocusTrap> | null = null;

  const backdrop = document.createElement('div');
  backdrop.className = 'ink-image-dialog-backdrop';
  backdrop.dataset.kind = kind;
  const dialog = document.createElement('div');
  dialog.className = 'ink-image-dialog';
  dialog.dataset.kind = kind;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', labels.title);

  const head = document.createElement('div');
  head.className = 'ink-image-dialog-head';
  const titleEl = document.createElement('div');
  titleEl.className = 'ink-image-dialog-title';
  titleEl.textContent = labels.title;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ink-image-dialog-close';
  closeBtn.setAttribute('aria-label', labels.cancel);
  closeBtn.title = labels.cancel;
  closeBtn.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
  head.append(titleEl, closeBtn);

  const body = document.createElement('div');
  body.className = 'ink-image-dialog-body';

  const titleField = document.createElement('div');
  titleField.className = 'ink-image-dialog-field';
  const titleLabel = document.createElement('label');
  titleLabel.className = 'ink-image-dialog-label';
  titleLabel.textContent = labels.titleLabel;
  const titleInput = document.createElement('textarea');
  titleInput.className = 'ink-image-dialog-title-input';
  titleInput.rows = 1;
  titleInput.spellcheck = false;
  titleInput.placeholder = labels.titlePlaceholder;
  titleInput.setAttribute('aria-label', labels.titleLabel);
  const titleId = `ink-media-title-${Math.random().toString(36).slice(2, 8)}`;
  titleInput.id = titleId;
  titleLabel.htmlFor = titleId;
  titleField.append(titleLabel, titleInput);

  const urlField = document.createElement('div');
  urlField.className = 'ink-image-dialog-field';
  const urlLabel = document.createElement('label');
  urlLabel.className = 'ink-image-dialog-label';
  urlLabel.textContent = labels.urlLabel;
  const urlInput = document.createElement('textarea');
  urlInput.className = 'ink-image-dialog-url';
  urlInput.rows = 1;
  urlInput.spellcheck = false;
  urlInput.placeholder = labels.urlPlaceholder;
  urlInput.setAttribute('aria-label', labels.urlLabel);
  const urlId = `ink-media-url-${Math.random().toString(36).slice(2, 8)}`;
  urlInput.id = urlId;
  urlLabel.htmlFor = urlId;
  urlField.append(urlLabel, urlInput);

  body.append(titleField, urlField);

  let uploadBtn: HTMLButtonElement | null = null;
  let fileInput: HTMLInputElement | null = null;
  if (hasUpload) {
    const uploadRow = document.createElement('div');
    uploadRow.className = 'ink-image-dialog-upload-row';
    uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'ink-image-dialog-upload';
    uploadBtn.innerHTML = `${UPLOAD_SVG}<span>${labels.upload}</span>`;
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    if (config.accept) fileInput.accept = config.accept;
    fileInput.className = 'ink-image-dialog-file';
    fileInput.hidden = true;
    uploadRow.append(uploadBtn, fileInput);
    body.appendChild(uploadRow);
  }

  const progress = createUploadProgress();
  body.appendChild(progress.el);

  const status = document.createElement('div');
  status.className = 'ink-image-dialog-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = labels.statusHint;
  body.appendChild(status);

  const preview = document.createElement('div');
  preview.className = 'ink-image-dialog-preview';
  preview.hidden = true;
  let previewImg: HTMLImageElement | null = null;
  let previewVideo: HTMLVideoElement | null = null;
  if (config.preview === 'image') {
    previewImg = document.createElement('img');
    previewImg.alt = '';
    preview.appendChild(previewImg);
    body.appendChild(preview);
  } else if (config.preview === 'video') {
    previewVideo = document.createElement('video');
    previewVideo.controls = true;
    previewVideo.muted = true;
    previewVideo.playsInline = true;
    previewVideo.preload = 'metadata';
    preview.appendChild(previewVideo);
    body.appendChild(preview);
  }

  const actions = document.createElement('div');
  actions.className = 'ink-image-dialog-actions';
  const hint = document.createElement('span');
  hint.className = 'ink-image-dialog-hint';
  hint.textContent = labels.hint;
  hint.title = labels.hintTitle;
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ink-image-dialog-cancel';
  cancelBtn.textContent = labels.cancel;
  const insertBtn = document.createElement('button');
  insertBtn.type = 'button';
  insertBtn.className = 'ink-image-dialog-insert primary';
  insertBtn.textContent = labels.insert;
  actions.append(hint, cancelBtn, insertBtn);

  dialog.append(head, body, actions);
  backdrop.appendChild(dialog);

  const setStatus = (text: string, statusKind: 'hint' | 'error' | 'success' = 'hint') => {
    status.textContent = text;
    status.classList.toggle('is-error', statusKind === 'error');
    status.classList.toggle('is-success', statusKind === 'success');
  };

  const updatePreview = () => {
    const raw = urlInput.value.trim();
    const safe = raw ? config.validateUrl(raw) : '';
    if (!previewImg && !previewVideo) return;
    preview.hidden = !safe;
    if (previewImg) {
      if (safe) previewImg.src = safe;
      else previewImg.removeAttribute('src');
    }
    if (previewVideo) {
      if (safe) previewVideo.src = safe;
      else previewVideo.removeAttribute('src');
    }
  };

  const autoResize = () => {
    titleInput.style.height = 'auto';
    titleInput.style.height = `${Math.min(60, Math.max(36, titleInput.scrollHeight))}px`;
    urlInput.style.height = 'auto';
    urlInput.style.height = `${Math.min(96, Math.max(40, urlInput.scrollHeight))}px`;
  };

  const close = (restoreFocus = true) => {
    if (closed) return;
    closed = true;
    try {
      trap?.deactivate(restoreFocus);
    } catch {
      /* ignore */
    }
    backdrop.remove();
    if (activeDialog?.el === backdrop) activeDialog = null;
    if (restoreFocus) view.focus();
  };

  const insert = () => {
    if (closed || busy || view.state.readOnly) return;
    const raw = urlInput.value.trim();
    if (raw && !config.validateUrl(raw)) {
      setStatus(labels.invalidUrl, 'error');
      urlInput.focus();
      return;
    }
    const url = config.validateUrl(raw);
    const title = titleInput.value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    const finalTitle = title || fileNameFromUrl(url) || config.fallbackName;
    const markdown = config.buildMarkdown(finalTitle, url);
    close(false);
    options.onInsert(markdown);
  };

  const uploadFile = async (file: File) => {
    if (busy || !options.upload) return;
    busy = true;
    if (uploadBtn) uploadBtn.disabled = true;
    insertBtn.disabled = true;
    cancelBtn.disabled = true;
    urlInput.disabled = true;
    titleInput.disabled = true;
    progress.start();
    setStatus(labels.uploading, 'hint');
    try {
      const rawUrl = await options.upload(file, (percent) => {
        if (closed) return;
        const value = progress.set(percent);
        if (value !== null) setStatus(`${labels.uploading} ${value}%`, 'hint');
      });
      const safe = config.normalizeUploadUrl(typeof rawUrl === 'string' ? rawUrl : '');
      if (!safe) throw new Error(labels.invalidUrl);
      if (closed) return;
      urlInput.value = safe;
      if (!titleInput.value.trim() || titleInput.value.trim() === config.fallbackName) {
        titleInput.value = config.titleFromFileName(file.name);
      }
      autoResize();
      updatePreview();
      setStatus(labels.uploadSuccess, 'success');
    } catch (error) {
      if (closed) return;
      setStatus(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      progress.done();
      busy = false;
      if (uploadBtn) uploadBtn.disabled = false;
      insertBtn.disabled = false;
      cancelBtn.disabled = false;
      urlInput.disabled = false;
      titleInput.disabled = false;
    }
  };

  closeBtn.addEventListener('click', () => close(true));
  cancelBtn.addEventListener('click', () => close(true));
  insertBtn.addEventListener('click', () => insert());
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close(true);
  });
  if (uploadBtn && fileInput) {
    uploadBtn.addEventListener('click', () => {
      if (!busy) fileInput!.click();
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput!.files?.[0];
      fileInput!.value = '';
      if (file) void uploadFile(file);
    });
  }
  titleInput.addEventListener('input', () => {
    if (/[\r\n]/.test(titleInput.value)) titleInput.value = titleInput.value.replace(/[\r\n]+/g, ' ');
    autoResize();
  });
  urlInput.addEventListener('input', () => {
    if (/[\r\n]/.test(urlInput.value)) urlInput.value = urlInput.value.replace(/\s+/g, '');
    setStatus(labels.statusHint, 'hint');
    autoResize();
    updatePreview();
  });
  urlInput.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text/plain');
    if (text && /[\r\n]/.test(text)) {
      event.preventDefault();
      urlInput.value = text.replace(/\s+/g, '');
      setStatus(labels.statusHint, 'hint');
      autoResize();
      updatePreview();
    }
  });
  titleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Enter' && !isImeComposing(event)) {
      event.preventDefault();
      urlInput.focus();
      urlInput.select();
    }
  });
  urlInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Enter' && !isImeComposing(event)) {
      event.preventDefault();
      insert();
    }
  });
  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !isImeComposing(event)) {
      event.preventDefault();
      insert();
    }
  });
  dialog.addEventListener('mousedown', (event) => event.stopPropagation());

  // 挂载到编辑器所在 ShadowRoot 以复用内部样式与主题变量
  const mountRoot = view.dom.getRootNode() as Document | ShadowRoot;
  if ('body' in mountRoot && mountRoot.body) mountRoot.body.appendChild(backdrop);
  else mountRoot.appendChild(backdrop);

  const eventRoot = backdrop.getRootNode() as Document | ShadowRoot;
  try {
    trap = createFocusTrap(eventRoot);
    trap.activate(dialog, urlInput);
  } catch {
    urlInput.focus();
  }
  activeDialog = { el: backdrop, close: () => close(false) };
  autoResize();
  updatePreview();
  window.setTimeout(() => {
    if (!closed) urlInput.focus();
  }, 0);
  return backdrop;
}

/** 兼容旧入口：打开图片插入对话框 */
export function openImageInsertDialog(view: EditorView, options: ImageInsertDialogOptions): HTMLElement {
  return openMediaInsertDialog(view, {
    kind: 'image',
    locale: options.locale,
    upload: options.uploadImage,
    onInsert: options.onInsert,
  });
}

/** 打开文件插入对话框 */
export function openFileInsertDialog(
  view: EditorView,
  options: Omit<MediaInsertDialogOptions, 'kind'>,
): HTMLElement {
  return openMediaInsertDialog(view, { ...options, kind: 'file' });
}

/** 打开视频插入对话框 */
export function openVideoInsertDialog(
  view: EditorView,
  options: Omit<MediaInsertDialogOptions, 'kind'>,
): HTMLElement {
  return openMediaInsertDialog(view, { ...options, kind: 'video' });
}
