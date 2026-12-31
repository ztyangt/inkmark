/**
 * 实时预览块级 Widget：Callout 头部、文件卡片、任务复选框、列表符号、分隔线。
 */
import { WidgetType, type EditorView } from '@codemirror/view';
import { copyText, escapeHtml, isImeComposing } from '../utils/dom';
import { iconSvg } from '../ui/icons';
import {
  CALLOUT_TYPES,
  calloutDefaultTitle,
  calloutIconSvg,
  calloutMenuLabel,
  normalizeCalloutType,
} from '../utils/callout';
import {
  buildFileInfo,
  fileIconSvg,
  fileKindLabel,
  fileMetaText,
  triggerFileDownload,
} from '../utils/file';
import type { InkMarkFileInfo } from '../types';
import { videoEmptyLabel } from '../utils/video';
import { openVideoPopover, videoLabels } from './video-popover';
import { filePopoverLabels, openFilePopover } from './file-popover';
import { placeCaretAtEnd, selectElementContents } from './widget-dom';
import type { WidgetCallbacks } from './widget-types';

/* ------------------------------------------------------------------ */
/* Callout / 任务 / 列表 / 分隔线                                         */
/* ------------------------------------------------------------------ */

export class CalloutHeaderWidget extends WidgetType {
  constructor(
    readonly type: string,
    readonly title: string,
    readonly from: number,
    readonly typeFrom: number,
    readonly typeTo: number,
    readonly titleFrom: number,
    readonly titleTo: number,
    readonly locale: string = 'zh-CN',
    readonly foldMark: string = '',
    readonly folded: boolean = false,
    readonly blockTo: number = from,
    readonly emptyBody: boolean = false,
  ) {
    super();
  }
  eq(other: CalloutHeaderWidget) {
    return (
      other.type === this.type &&
      other.title === this.title &&
      other.from === this.from &&
      other.typeFrom === this.typeFrom &&
      other.typeTo === this.typeTo &&
      other.titleFrom === this.titleFrom &&
      other.titleTo === this.titleTo &&
      other.locale === this.locale &&
      other.foldMark === this.foldMark &&
      other.folded === this.folded &&
      other.blockTo === this.blockTo &&
      other.emptyBody === this.emptyBody
    );
  }
  toDOM(view: EditorView) {
    const isEn = this.locale.toLowerCase().startsWith('en');
    const canonical = normalizeCalloutType(this.type);
    const defaultTitle = calloutDefaultTitle(this.type);
    const displayTitle = this.title || defaultTitle;
    const foldTitle = this.folded ? (isEn ? 'Expand' : '展开') : isEn ? 'Collapse' : '折叠';
    const addBodyTitle = isEn ? 'Add content' : '添加正文';
    const el = document.createElement('span');
    el.className = `ink-callout-header-widget ink-callout-header-${canonical}`;
    const foldBtn = this.foldMark
      ? `<button type="button" class="ink-callout-fold" title="${foldTitle}" aria-label="${foldTitle}" aria-expanded="${
          this.folded ? 'false' : 'true'
        }"><svg class="ink-callout-fold-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>`
      : '';
    const addBodyBtn = this.emptyBody
      ? `<button type="button" class="ink-callout-add-body" title="${addBodyTitle}" aria-label="${addBodyTitle}">${iconSvg('plus', 14)}</button>`
      : '';
    el.innerHTML =
      foldBtn +
      `<button type="button" class="ink-callout-header-icon" title="${isEn ? 'Change type' : '更换类型'}" aria-label="${
        isEn ? 'Change type' : '更换类型'
      }">${calloutIconSvg(this.type)}</button>` +
      `<span class="ink-callout-header-title" contenteditable="plaintext-only" spellcheck="false" title="Edit title">${escapeHtml(
        displayTitle,
      )}</span>` +
      addBodyBtn +
      `<button type="button" class="ink-callout-source-btn" title="${isEn ? 'Edit Callout source' : '编辑标注源码'}" aria-label="${
        isEn ? 'Edit Callout source' : '编辑标注源码'
      }">` +
      `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"></path></svg></button>`;
    el.addEventListener('mousedown', (event) => event.stopPropagation());
    el.addEventListener('pointerdown', (event) => event.stopPropagation());
    el.addEventListener('keydown', (event) => event.stopPropagation());
    const titleEl = el.querySelector<HTMLElement>('.ink-callout-header-title')!;
    el.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const target = event.target as HTMLElement;
      if (
        target.closest(
          '.ink-callout-fold, .ink-callout-header-icon, .ink-callout-header-title, .ink-callout-source-btn, .ink-callout-add-body',
        )
      ) {
        return;
      }
      // 点击头部标题末尾右侧的空白区域：聚焦标题并把光标放到标题末尾，
      // 不能把编辑器光标移到块尾（会看起来跳到下一行/正文最后一行）。
      titleEl.focus({ preventScroll: true });
      placeCaretAtEnd(titleEl);
    });

    const iconBtn = el.querySelector<HTMLButtonElement>('.ink-callout-header-icon')!;
    iconBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    iconBtn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    iconBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openTypeMenu(view, iconBtn);
    });

    let cancelled = false;
    const commitTitle = () => {
      const next = (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
      // 空标题时展示的是默认类型名；未修改则不写回源码
      if (!this.title && (!next || next === defaultTitle)) return;
      if (next !== this.title) {
        // 原本没有标题时，插入内容前需要补一个空格，保证 `> [!type] 标题` 语法有效
        const insert = !this.title && next ? ` ${next}` : next;
        view.dispatch({
          changes: { from: this.titleFrom, to: this.titleTo, insert },
          userEvent: 'input.calloutTitle',
        });
      }
    };
    titleEl.addEventListener('focus', () => {
      if (this.title) return;
      setTimeout(() => {
        if (titleEl.matches(':focus')) selectElementContents(titleEl);
      }, 0);
    });
    titleEl.addEventListener('blur', () => {
      if (cancelled) {
        cancelled = false;
        return;
      }
      commitTitle();
    });
    titleEl.addEventListener('keydown', (event) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        event.stopPropagation();
        selectElementContents(titleEl);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (isImeComposing(event)) return;
        titleEl.blur();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        cancelled = true;
        titleEl.textContent = displayTitle;
        titleEl.blur();
      }
    });

    const foldBtnEl = el.querySelector<HTMLButtonElement>('.ink-callout-fold');
    if (foldBtnEl) {
      foldBtnEl.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      foldBtnEl.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      foldBtnEl.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        commitTitle();
        const next = this.folded ? '+' : '-';
        view.dispatch({
          changes: { from: this.typeTo, to: this.typeTo + this.foldMark.length, insert: next },
          userEvent: 'input.calloutFold',
        });
      });
    }

    const addBodyEl = el.querySelector<HTMLButtonElement>('.ink-callout-add-body');
    if (addBodyEl) {
      addBodyEl.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      addBodyEl.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      addBodyEl.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        commitTitle();
        const line = view.state.doc.lineAt(this.from);
        const prefix = /^(?:[ \t]*>[ \t]?)+/.exec(line.text)?.[0] ?? '> ';
        view.dispatch({
          changes: { from: this.blockTo, insert: `\n${prefix}` },
          selection: { anchor: this.blockTo + 1 + prefix.length },
          scrollIntoView: true,
          userEvent: 'input.callout',
        });
        view.focus();
      });
    }

    const sourceBtn = el.querySelector<HTMLButtonElement>('.ink-callout-source-btn')!;
    sourceBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    sourceBtn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    sourceBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      commitTitle();
      view.dispatch({ selection: { anchor: this.from }, scrollIntoView: true });
      view.focus();
    });

    return el;
  }

  private openTypeMenu(view: EditorView, anchor: HTMLElement) {
    const root = view.dom.getRootNode() as Document | ShadowRoot;
    const host = (root instanceof ShadowRoot ? root : document.body) as HTMLElement | ShadowRoot;
    const isEn = this.locale.toLowerCase().startsWith('en');
    host.querySelectorAll('.ink-callout-type-menu').forEach((n) => n.remove());
    const menu = document.createElement('div');
    menu.className = 'ink-callout-type-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '更换标注类型');
    for (const item of CALLOUT_TYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ink-callout-type-item' + (item.key === normalizeCalloutType(this.type) ? ' active' : '');
      btn.setAttribute('role', 'menuitem');
      btn.innerHTML = `<span class="ink-callout-type-item-icon" style="color: var(--ink-callout-${item.key}, #8a8f98)">${calloutIconSvg(
        item.key,
      )}</span><span>${escapeHtml(calloutMenuLabel(item, isEn))}</span>`;
      btn.addEventListener('mousedown', (event) => event.preventDefault());
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        menu.remove();
        document.removeEventListener('pointerdown', close, true);
        document.removeEventListener('keydown', onKey, true);
        if (item.key !== normalizeCalloutType(this.type)) {
          view.dispatch({
            changes: { from: this.typeFrom, to: this.typeTo, insert: `[!${item.key}]` },
            userEvent: 'input.calloutType',
          });
        }
      });
      menu.appendChild(btn);
    }
    const close = (event: Event) => {
      const path = event.composedPath?.() || [];
      if (path.includes(menu) || path.includes(anchor)) return;
      menu.remove();
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        menu.remove();
        document.removeEventListener('pointerdown', close, true);
        document.removeEventListener('keydown', onKey, true);
      }
    };
    (host as ShadowRoot).appendChild(menu);
    const rect = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`;
    setTimeout(() => {
      document.addEventListener('pointerdown', close, true);
      document.addEventListener('keydown', onKey, true);
    }, 0);
  }
  ignoreEvent() {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 文件卡片（> [!FILE] 文件块）                                           */
/* ------------------------------------------------------------------ */

const FILE_PENCIL_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
const FILE_SOURCE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';

export class FileCardWidget extends WidgetType {
  constructor(
    readonly name: string,
    readonly url: string,
    readonly target: string,
    readonly size: number | undefined,
    readonly from: number,
    readonly lineLength: number,
    readonly locale: string = 'zh-CN',
    readonly callbacks: WidgetCallbacks = {},
  ) {
    super();
  }
  get info(): InkMarkFileInfo {
    return buildFileInfo(this.name, this.url, this.target, this.size);
  }
  eq(other: FileCardWidget) {
    return (
      other.name === this.name &&
      other.url === this.url &&
      other.target === this.target &&
      other.size === this.size &&
      other.from === this.from &&
      other.lineLength === this.lineLength &&
      other.locale === this.locale
    );
  }
  toDOM(view: EditorView) {
    const info = this.info;
    const isEn = this.locale.toLowerCase().startsWith('en');
    const downloadTitle = isEn ? 'Download file' : '下载文件';
    const copyTitle = isEn ? 'Copy link' : '复制下载链接';
    const labels = filePopoverLabels(this.locale);
    const editTitle = labels.edit;
    const sourceTitle = labels.source;
    const el = document.createElement('div');
    el.className = 'ink-file-card';
    el.dataset.fileType = info.kind;
    el.dataset.fileName = info.name;
    el.dataset.fileUrl = info.url;
    el.dataset.fileTarget = info.target;
    el.dataset.fileExt = info.ext;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', `${info.name} · ${fileKindLabel(info.kind, this.locale)}`);
    el.innerHTML =
      `<span class="ink-file-icon" data-file-type="${info.kind}">${fileIconSvg(info.kind)}</span>` +
      `<span class="ink-file-info">` +
      `<span class="ink-file-name" title="${escapeHtml(info.name)}">${escapeHtml(info.name)}</span>` +
      `<span class="ink-file-meta">${escapeHtml(fileMetaText(info, this.locale))}</span>` +
      `</span>` +
      `<span class="ink-file-actions">` +
      (info.url
        ? `<button type="button" class="ink-file-btn ink-file-download" title="${downloadTitle}" aria-label="${downloadTitle}">${iconSvg(
            'download',
            16,
          )}</button>` +
          `<button type="button" class="ink-file-btn ink-file-copy" title="${copyTitle}" aria-label="${copyTitle}">${iconSvg(
            'copy',
            16,
          )}</button>`
        : '') +
      `<button type="button" class="ink-file-btn ink-file-edit" title="${editTitle}" aria-label="${editTitle}">${FILE_PENCIL_SVG}</button>` +
      `<button type="button" class="ink-file-btn ink-file-source" title="${sourceTitle}" aria-label="${sourceTitle}">${FILE_SOURCE_SVG}</button>` +
      `</span>`;
    const openEditor = () => {
      if (view.state.readOnly) return;
      const canUpload = Boolean(this.callbacks.canUploadFile?.() ?? this.callbacks.uploadFile);
      openFilePopover(view, {
        name: this.name,
        url: this.url,
        from: this.from,
        to: this.from + this.lineLength,
        locale: this.locale,
        anchor: el,
        uploadFile: canUpload ? this.callbacks.uploadFile : undefined,
      });
    };
    const showSource = () => {
      view.dispatch({
        selection: { anchor: this.from + this.lineLength },
        scrollIntoView: true,
      });
      view.focus();
    };
    el.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    el.addEventListener('pointerdown', (event) => event.stopPropagation());
    el.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const targetEl = event.target as HTMLElement;
      if (targetEl.closest('.ink-file-edit')) {
        openEditor();
        return;
      }
      if (targetEl.closest('.ink-file-source')) {
        showSource();
        return;
      }
      if (targetEl.closest('.ink-file-download')) {
        if (this.callbacks.onFileDownload) this.callbacks.onFileDownload(info, event);
        else if (info.url) triggerFileDownload(info.url, info.name);
        return;
      }
      if (targetEl.closest('.ink-file-copy')) {
        if (info.url) void copyText(info.url).catch(() => undefined);
        return;
      }
      if (this.callbacks.onFileClick) {
        this.callbacks.onFileClick(info, event);
        return;
      }
      if (!info.url) return;
      if (/^https?:\/\//i.test(info.url)) {
        window.open(info.url, '_blank', 'noopener,noreferrer');
      } else {
        triggerFileDownload(info.url, info.name);
      }
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 视频块（@video[标题](地址)）                                          */
/* ------------------------------------------------------------------ */

const VIDEO_PENCIL_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
const VIDEO_SOURCE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';

export class VideoBlockWidget extends WidgetType {
  constructor(
    readonly name: string,
    readonly url: string,
    readonly target: string,
    readonly from: number,
    readonly lineLength: number,
    readonly locale: string = 'zh-CN',
    readonly callbacks: WidgetCallbacks = {},
  ) {
    super();
  }
  eq(other: VideoBlockWidget) {
    return (
      other.name === this.name &&
      other.url === this.url &&
      other.target === this.target &&
      other.from === this.from &&
      other.lineLength === this.lineLength &&
      other.locale === this.locale
    );
  }
  toDOM(view: EditorView) {
    const isEn = this.locale.toLowerCase().startsWith('en');
    const labels = videoLabels(this.locale);
    const editTitle = labels.edit;
    const label = `${this.name} · ${isEn ? 'Video block' : '视频块'}`;
    const el = document.createElement('div');
    el.className = 'ink-video-block' + (this.url ? '' : ' is-empty');
    el.dataset.videoName = this.name;
    el.dataset.videoUrl = this.url;
    el.dataset.videoTarget = this.target;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', label);

    const openEditor = () => {
      if (view.state.readOnly) return;
      const canUpload = Boolean(this.callbacks.canUploadVideo?.() ?? this.callbacks.uploadVideo);
      openVideoPopover(view, {
        name: this.name,
        url: this.url,
        from: this.from,
        to: this.from + this.lineLength,
        locale: this.locale,
        anchor: el,
        uploadVideo: canUpload ? this.callbacks.uploadVideo : undefined,
      });
    };
    const showSource = () => {
      view.dispatch({
        selection: { anchor: this.from + this.lineLength },
        scrollIntoView: true,
      });
      view.focus();
    };

    const frame = document.createElement('div');
    frame.className = 'ink-video-frame';
    if (this.url) {
      const player = document.createElement('ink-video-player');
      player.setAttribute('locale', this.locale);
      const video = document.createElement('video');
      video.className = 'ink-video-player';
      video.src = this.url;
      video.controls = true;
      video.preload = 'metadata';
      video.playsInline = true;
      video.setAttribute('controls', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('preload', 'metadata');
      if (this.name) video.title = this.name;
      player.appendChild(video);
      frame.appendChild(player);
    } else {
      const empty = document.createElement('div');
      empty.className = 'ink-video-empty';
      empty.innerHTML = `<span class="ink-video-empty-icon">${iconSvg('video', 28)}</span><span>${escapeHtml(
        videoEmptyLabel(this.locale),
      )}</span>`;
      frame.appendChild(empty);
    }
    el.appendChild(frame);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ink-video-edit-toggle';
    editBtn.title = editTitle;
    editBtn.setAttribute('aria-label', editTitle);
    editBtn.innerHTML = VIDEO_PENCIL_SVG;
    editBtn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    editBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    editBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openEditor();
    });
    el.appendChild(editBtn);

    const sourceBtn = document.createElement('button');
    sourceBtn.type = 'button';
    sourceBtn.className = 'ink-video-source-toggle';
    sourceBtn.title = labels.source;
    sourceBtn.setAttribute('aria-label', labels.source);
    sourceBtn.innerHTML = VIDEO_SOURCE_SVG;
    sourceBtn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    sourceBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    sourceBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      showSource();
    });
    el.appendChild(sourceBtn);

    if (!this.url) {
      frame.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openEditor();
      });
      frame.style.cursor = 'text';
    }
    el.addEventListener('mousedown', (event) => event.stopPropagation());
    el.addEventListener('pointerdown', (event) => event.stopPropagation());
    el.addEventListener('click', (event) => event.stopPropagation());
    el.addEventListener('keydown', (event) => event.stopPropagation());
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

export class TaskCheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly markerFrom: number,
    readonly markerTo: number,
    readonly readOnly = false,
  ) {
    super();
  }
  eq(other: TaskCheckboxWidget) {
    return other.checked === this.checked && other.markerFrom === this.markerFrom && other.markerTo === this.markerTo && other.readOnly === this.readOnly;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('span');
    wrap.className = 'ink-task-widget';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'ink-task-checkbox-widget';
    input.checked = this.checked;
    input.disabled = this.readOnly || view.state.readOnly;
    input.addEventListener('mousedown', (event) => event.stopPropagation());
    input.addEventListener('click', (event) => {
      event.stopPropagation();
      if (this.readOnly || view.state.readOnly) {
        input.checked = this.checked;
        return;
      }
      const current = view.state.doc.sliceString(this.markerFrom, this.markerTo);
      if (!/^\[[ xX]\]$/.test(current)) return;
      const insert = input.checked ? '[x]' : '[ ]';
      view.dispatch({
        changes: { from: this.markerFrom, to: this.markerTo, insert },
        userEvent: 'input.toggleTask',
      });
    });
    wrap.appendChild(input);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

export class BulletWidget extends WidgetType {
  constructor(readonly textFrom: number = 0) {
    super();
  }
  eq(other: BulletWidget) {
    return other instanceof BulletWidget && other.textFrom === this.textFrom;
  }
  toDOM(view: EditorView) {
    const el = document.createElement('span');
    el.className = 'ink-bullet-widget';
    el.textContent = '•';
    // 点击圆点：光标落到该列表项文字起始处（否则因 ignoreEvent 点击无反应）
    el.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (view.state.readOnly) return;
      view.dispatch({ selection: { anchor: this.textFrom }, scrollIntoView: true, userEvent: 'select.pointer' });
      view.focus();
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

export class HrWidget extends WidgetType {
  constructor(readonly from: number = 0) {
    super();
  }
  eq(other: HrWidget) {
    return other instanceof HrWidget && other.from === this.from;
  }
  toDOM(view: EditorView) {
    const el = document.createElement('span');
    el.className = 'ink-hr-widget';
    // 点击分割线：光标进入该行（显示源码便于编辑/删除）
    el.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (view.state.readOnly) return;
      view.dispatch({ selection: { anchor: this.from }, scrollIntoView: true, userEvent: 'select.pointer' });
      view.focus();
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

