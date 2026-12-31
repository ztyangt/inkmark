/**
 * 实时预览 [TOC] 目录卡片 Widget。
 */
import { EditorView, WidgetType } from '@codemirror/view';

/** [TOC] / [[toc]] 目录行（与阅读模式 markdown-it 规则一致） */
export const TOC_LINE_RE = /^\s{0,3}(?:\[TOC\]|\[\[toc\]\])\s*$/i;

export interface TocHeading {
  level: number;
  text: string;
  line: number;
}

/** 清理标题中的行内 Markdown 标记，目录列表仅展示纯文本 */
export function tocHeadingText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`|~~)/g, '')
    .replace(/\s+#+\s*$/, '')
    .trim();
}

/** 实时预览目录卡片：与阅读模式 `.ink-toc` 同构，点击条目跳转到对应标题行 */
export class TocWidget extends WidgetType {
  constructor(
    readonly headings: TocHeading[],
    readonly title: string,
  ) {
    super();
  }
  eq(other: TocWidget) {
    return (
      other.title === this.title &&
      other.headings.length === this.headings.length &&
      other.headings.every(
        (h, i) =>
          h.level === this.headings[i].level &&
          h.text === this.headings[i].text &&
          h.line === this.headings[i].line,
      )
    );
  }

  get estimatedHeight(): number {
    // 外层 padding 24 + 卡片 padding 28 + 标题区 ~34.8 + 每个目录项约 31.8px（与 CSS 实测一致）
    return Math.max(80, 86.8 + this.headings.length * 31.8);
  }
  toDOM(view: EditorView) {
    // 外层负责上下间距（padding，不能用 margin：块级 Widget 纵向 margin 不计入 CM 高度图）
    const outer = document.createElement('div');
    outer.className = 'ink-toc-widget';
    const nav = document.createElement('nav');
    nav.className = 'ink-toc';
    nav.setAttribute('aria-label', this.title);
    const title = document.createElement('div');
    title.className = 'ink-toc-title';
    title.textContent = this.title;
    nav.appendChild(title);
    const ul = document.createElement('ul');
    for (const heading of this.headings) {
      const li = document.createElement('li');
      li.className = `ink-toc-item ink-toc-h${heading.level}`;
      const a = document.createElement('a');
      a.href = '#';
      a.textContent = heading.text;
      a.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      a.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const lineNo = Math.max(1, Math.min(heading.line, view.state.doc.lines));
        const line = view.state.doc.line(lineNo);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: 'start' }),
        });
        view.focus();
      });
      li.appendChild(a);
      ul.appendChild(li);
    }
    nav.appendChild(ul);
    outer.appendChild(nav);
    return outer;
  }
  ignoreEvent() {
    return true;
  }
}
