/**
 * 图片块实时预览 Widget（独立成行的标准 Markdown 图片语法 `![描述](地址)`）：
 * - 显示单张图片（带淡背景卡片、圆角 6px、最大高度限制）；编辑模式下不打开灯箱（灯箱仅在阅读模式/纯展示阅读器使用）；
 * - 右上角悬停显示与公式/视频块一致的「编辑」「源码」两个 22px 小按钮；
 * - 点击「编辑」或空占位打开图片编辑弹窗（标题 + 图片地址，配置了 uploadImage 时显示从本地上传）；
 * - 光标进入该行或点击「源码」时恢复标准 Markdown 图片源码编辑。
 */
import { WidgetType, type EditorView } from '@codemirror/view';
import { iconSvg } from '../ui/icons';
import { escapeHtml } from '../utils/dom';
import { imageEmptyLabel } from '../utils/image-block';
import { openImagePopover } from './image-popover';
import type { WidgetCallbacks } from './widget-types';

const IMAGE_PENCIL_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
const IMAGE_SOURCE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';

export class ImageBlockWidget extends WidgetType {
  constructor(
    readonly name: string,
    readonly url: string,
    readonly target: string,
    readonly from: number,
    readonly lineLength: number,
    readonly locale = 'zh-CN',
    readonly callbacks: WidgetCallbacks = {},
  ) {
    super();
  }

  eq(other: ImageBlockWidget): boolean {
    return (
      other.name === this.name &&
      other.url === this.url &&
      other.target === this.target &&
      other.from === this.from &&
      other.lineLength === this.lineLength &&
      other.locale === this.locale
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const isEn = this.locale.toLowerCase().startsWith('en');
    const editTitle = isEn ? 'Edit image' : '编辑图片';
    const sourceTitle = isEn ? 'Source' : '源码';
    const label = `${this.name} · ${isEn ? 'Image block' : '图片块'}`;
    const el = document.createElement('div');
    el.className = 'ink-image-block' + (this.url ? '' : ' is-empty');
    el.dataset.imageName = this.name;
    el.dataset.imageUrl = this.url;
    el.dataset.imageTarget = this.target;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', label);

    const openEditor = () => {
      if (view.state.readOnly) return;
      const canUpload = Boolean(this.callbacks.canUploadImage?.() ?? this.callbacks.uploadImage);
      const uploadImage = canUpload ? this.callbacks.uploadImage : undefined;
      openImagePopover(view, {
        name: this.name,
        url: this.url,
        from: this.from,
        to: this.from + this.lineLength,
        locale: this.locale,
        anchor: el,
        uploadImage,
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
    frame.className = 'ink-image-frame';
    if (this.url) {
      const img = document.createElement('img');
      img.className = 'ink-image-block-img';
      img.src = this.url;
      img.alt = this.name;
      img.title = this.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.draggable = false;
      img.addEventListener('error', () => el.classList.add('is-error'));
      frame.appendChild(img);
    } else {
      frame.classList.add('is-empty');
      const empty = document.createElement('div');
      empty.className = 'ink-image-empty';
      empty.innerHTML = `<span class="ink-image-empty-icon">${iconSvg('image', 28)}</span><span>${escapeHtml(
        imageEmptyLabel(this.locale),
      )}</span>`;
      frame.appendChild(empty);
      frame.style.cursor = 'text';
      frame.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openEditor();
      });
    }
    el.appendChild(frame);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ink-image-edit-toggle';
    editBtn.title = editTitle;
    editBtn.setAttribute('aria-label', editTitle);
    editBtn.innerHTML = IMAGE_PENCIL_SVG;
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
    sourceBtn.className = 'ink-image-source-toggle';
    sourceBtn.title = sourceTitle;
    sourceBtn.setAttribute('aria-label', sourceTitle);
    sourceBtn.innerHTML = IMAGE_SOURCE_SVG;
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

    el.addEventListener('mousedown', (event) => event.stopPropagation());
    el.addEventListener('pointerdown', (event) => event.stopPropagation());
    el.addEventListener('click', (event) => event.stopPropagation());
    el.addEventListener('keydown', (event) => event.stopPropagation());
    return el;
  }

  ignoreEvent(): boolean {
    return true;
  }
}
