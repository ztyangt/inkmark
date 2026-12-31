/**
 * 大纲 / 章节刻度 / 状态栏统计控制器。
 */
import { EditorView } from '@codemirror/view';
import type { InkMarkHeading, InkMarkOptions } from '../types';
import type { InkOutlineElement } from '../elements/ink-outline';
import type { InkOutlineRailElement } from '../elements/ink-outline-rail';
import type { InkStatusBarElement } from '../elements/ink-status-bar';
import { extractHeadings, extractHeadingsFromDoc } from '../utils/markdown-text';

export interface OutlineControllerHost {
  getValue(): string;
  getMode(): 'live' | 'source' | 'reading';
  getView(): EditorView | null;
  getReadingHost(): HTMLElement;
  getOptions(): Readonly<InkMarkOptions>;
  isDestroyed(): boolean;
}

export interface OutlineControllerDeps {
  outline: InkOutlineElement;
  rail: InkOutlineRailElement;
  status: InkStatusBarElement;
}

export class OutlineController {
  private headings: InkMarkHeading[] = [];
  private headingPosById = new Map<string, number>();

  constructor(
    private readonly host: OutlineControllerHost,
    private readonly deps: OutlineControllerDeps,
  ) {}

  refresh(): void {
    // 优先直接遍历 CodeMirror Text，避免为百万字文档复制整串并拆分全部行
    const view = this.host.getView();
    this.headings = view ? extractHeadingsFromDoc(view.state.doc) : extractHeadings(this.host.getValue());
    this.headingPosById.clear();
    for (const heading of this.headings) this.headingPosById.set(heading.id, heading.pos);
    this.deps.outline.setHeadings(this.headings);
    this.deps.rail.setHeadings(this.headings);
    this.updateActive();
  }

  updateActive(): void {
    if (!this.headings.length) return;
    const anchor = this.getActiveAnchorPos();
    const active = this.headingPosAt(anchor);
    if (active >= 0) this.deps.outline.setActive(active);
    if (!this.deps.rail.hidden) {
      const railActive = this.headingPosAt(anchor, true);
      this.deps.rail.setActive(railActive);
    }
  }

  /** 章节刻度高亮（与大纲共用光标/滚动锚点，保持两者联动一致） */
  syncRailActive(): void {
    if (!this.headings.length || this.deps.rail.hidden) return;
    this.deps.rail.setActive(this.headingPosAt(this.getActiveAnchorPos(), true));
  }

  /**
   * 当前高亮锚点：
   * - 阅读模式：按阅读区滚动位置；
   * - 编辑模式：光标位于可视区域内时以光标所在章节为准（光标与大纲联动）；
   *   当内容滚动使光标离开可视区域时，退化为视口顶部可见章节（滚动与大纲联动）。
   */
  private getActiveAnchorPos(): number {
    if (this.host.getMode() === 'reading') return this.getReadingScrollPosition();
    const view = this.host.getView();
    if (!view) return 0;
    const head = view.state.selection.main.head;
    try {
      const scroller = view.scrollDOM;
      const topPos = view.lineBlockAtHeight(scroller.scrollTop + 64).from;
      const bottomPos = view.lineBlockAtHeight(scroller.scrollTop + Math.max(1, scroller.clientHeight - 8)).to;
      if (head >= topPos && head <= bottomPos) return head;
      return topPos;
    } catch {
      return head;
    }
  }

  private headingPosAt(pos: number, fallbackFirst = false): number {
    let active = fallbackFirst && this.headings.length ? this.headings[0].pos : -1;
    for (const heading of this.headings) {
      if (heading.pos <= pos) active = heading.pos;
      else break;
    }
    return active;
  }

  jumpToPosition(pos: number): void {
    if (this.host.getMode() === 'reading') {
      this.host.getReadingHost().scrollTop = pos <= 0 ? 0 : this.host.getReadingHost().scrollHeight;
      return;
    }
    const view = this.host.getView();
    if (!view) return;
    const target = pos <= 0 ? 0 : Math.min(pos, view.state.doc.length);
    if (target === 0) {
      view.dispatch({ selection: { anchor: 0 }, scrollIntoView: false });
      view.focus();
      view.scrollDOM.scrollTop = 0;
      // 聚焦与测量：聚焦与测量可能在下一帧把滚动拉回，二次归零
      requestAnimationFrame(() => {
        if (!this.host.isDestroyed() && this.host.getView() === view) view.scrollDOM.scrollTop = 0;
      });
      return;
    }
    view.dispatch({
      selection: { anchor: target },
      effects: EditorView.scrollIntoView(target, { y: 'start' }),
    });
    view.focus();
  }

  private getReadingScrollPosition(): number {
    if (!this.headings.length) return 0;
    const host = this.host.getReadingHost();
    const hostRect = host.getBoundingClientRect();
    const root = host.getRootNode() as ShadowRoot | Document;
    const hitTest = (root as unknown as { elementFromPoint?: (x: number, y: number) => Element | null }).elementFromPoint;
    if (typeof hitTest !== 'function' || hostRect.height <= 0) return this.getReadingScrollPositionSlow();
    const y = hostRect.top + 80;
    const x = hostRect.left + Math.min(hostRect.width / 2, Math.max(24, hostRect.width * 0.3));
    const el = hitTest.call(root, x, y) as HTMLElement | null;
    if (!el) return 0;
    // 只检查当前可见分块/容器内的标题（大文档分块渲染时避免每次滚动查询全部数千个标题）
    const container = (el.closest?.('.ink-reading-chunk') as HTMLElement | null) || host;
    const headingEls = container.querySelectorAll<HTMLElement>('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]');
    let bestPos: number | null = null;
    if (el === container && container !== host) {
      // 命中分块容器自身（例如落在块间距/背景上）：在当前可见分块内按实际位置找最后一个经过的标题
      for (const headingEl of headingEls) {
        if (headingEl.getBoundingClientRect().top > y) break;
        const pos = this.headingPosById.get(headingEl.id);
        if (pos != undefined) bestPos = pos;
      }
    } else {
      for (const headingEl of headingEls) {
        const before =
          headingEl === el ||
          headingEl.contains(el) ||
          (headingEl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        if (!before) break;
        const pos = this.headingPosById.get(headingEl.id);
        if (pos != undefined) bestPos = pos;
      }
    }
    if (bestPos != null) return bestPos;
    // 落在当前分块首个标题之前：回退到前一个分块的最后一个标题
    let prev = container !== host ? (container.previousElementSibling as HTMLElement | null) : null;
    while (prev) {
      const headings = prev.querySelectorAll<HTMLElement>('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]');
      if (headings.length) {
        const pos = this.headingPosById.get(headings[headings.length - 1].id);
        if (pos != undefined) return pos;
      }
      prev = prev.previousElementSibling as HTMLElement | null;
    }
    return 0;
  }

  /** 兜底：环境不支持 elementFromPoint 时按全文标题偏移计算（小文档/旧环境） */
  private getReadingScrollPositionSlow(): number {
    const scroller = this.host.getReadingHost();
    const scrollTop = scroller.scrollTop;
    let best = 0;
    for (const heading of this.headings) {
      const el = scroller.querySelector<HTMLElement>(`[id="${cssEscape(heading.id)}"]`);
      if (el && el.offsetTop <= scrollTop + 80) best = heading.pos;
    }
    return best;
  }

  gotoHeading(heading: InkMarkHeading): void {
    if (this.host.getMode() === 'reading') {
      const host = this.host.getReadingHost();
      const el = host.querySelector<HTMLElement>(`[id="${cssEscape(heading.id)}"]`);
      if (el) {
        // 按实际视口坐标定位并立即滚入视口，避免 offsetParent / 平滑滚动导致目标仍不可见
        const hostRect = host.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const top = Math.max(0, host.scrollTop + elRect.top - hostRect.top - 24);
        host.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
      }
      return;
    }
    const view = this.host.getView();
    if (!view) return;
    const pos = Math.min(heading.pos, view.state.doc.length);
    const line = view.state.doc.lineAt(pos);
    const prefix = line.text.match(/^\s{0,3}#{1,6}[ \t]+/);
    // 光标放到标题正文起点（# 号之后），避免在行首 # 之前输入导致语法被破坏
    const targetPos = line.from + (prefix ? prefix[0].length : pos - line.from);
    view.dispatch({
      selection: { anchor: targetPos },
      effects: EditorView.scrollIntoView(targetPos, { y: 'start', yMargin: 24 }),
    });
    view.focus();
  }

  updateStats(): void {
    const view = this.host.getView();
    const doc = view && this.host.getMode() !== 'reading' ? view.state.doc : null;
    const value = doc ? null : this.host.getValue();
    const chars = doc ? doc.length : value!.length;
    let line = 1;
    let col = 1;
    if (doc && view) {
      const head = view.state.selection.main.head;
      const ln = doc.lineAt(head);
      line = ln.number;
      col = head - ln.from + 1;
    }
    const words = doc ? countWords(doc.toString()) : countWords(value!);
    this.deps.status.setStats({
      words,
      chars,
      line,
      col,
      mode: this.host.getOptions().mode,
      focusMode: this.host.getOptions().focusMode,
    });
  }

}

/**
 * 统计字数：中文按字计，英文/数字按词计。
 * 单次线性扫描（无正则大数组分配），百万字文档仅需几毫秒；跳过代码块 / 行内代码 / 图片，链接保留文字。
 */
function countWords(text: string): number {
  const len = text.length;
  let count = 0;
  let inFence = false;
  let pos = 0;
  const isAlnum = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  const isCjk = (c: number) => (c >= 0x3400 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff);
  while (pos < len) {
    let lineEnd = text.indexOf('\n', pos);
    if (lineEnd < 0) lineEnd = len;
    let lead = pos;
    while (lead < lineEnd && lead - pos < 3 && text.charCodeAt(lead) === 32) lead++;
    const fence =
      lineEnd - lead >= 3 &&
      text.charCodeAt(lead) === 96 &&
      text.charCodeAt(lead + 1) === 96 &&
      text.charCodeAt(lead + 2) === 96;
    if (fence) {
      inFence = !inFence;
      pos = lineEnd + 1;
      continue;
    }
    if (inFence) {
      pos = lineEnd + 1;
      continue;
    }
    let i = pos;
    let inWord = false;
    while (i < lineEnd) {
      const c = text.charCodeAt(i);
      if (c === 96) {
        // 行内代码：跳到同一行的下一个反引号
        const close = text.indexOf('`', i + 1);
        if (close >= 0 && close < lineEnd) {
          if (inWord) {
            count++;
            inWord = false;
          }
          i = close + 1;
          continue;
        }
        if (inWord) {
          count++;
          inWord = false;
        }
        i++;
        continue;
      }
      if (c === 33 && i + 1 < lineEnd && text.charCodeAt(i + 1) === 91) {
        // 图片 ![alt](url)：整段跳过
        const closeBracket = text.indexOf(']', i + 2);
        if (closeBracket >= 0 && closeBracket < lineEnd && text.charCodeAt(closeBracket + 1) === 40) {
          const closeParen = text.indexOf(')', closeBracket + 2);
          if (closeParen >= 0 && closeParen < lineEnd) {
            if (inWord) {
              count++;
              inWord = false;
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
      if (c === 93 && i + 1 < lineEnd && text.charCodeAt(i + 1) === 40) {
        // 链接 ](url)：跳过 URL，链接文字已按普通文本统计
        const closeParen = text.indexOf(')', i + 2);
        if (closeParen >= 0 && closeParen < lineEnd) {
          if (inWord) {
            count++;
            inWord = false;
          }
          i = closeParen + 1;
          continue;
        }
      }
      if (isCjk(c)) {
        if (inWord) {
          count++;
          inWord = false;
        }
        count++;
        i++;
        continue;
      }
      if (isAlnum(c)) {
        inWord = true;
        i++;
        continue;
      }
      if ((c === 39 || c === 0x2019) && inWord) {
        const next = text.charCodeAt(i + 1);
        if (isAlnum(next)) {
          i++;
          continue;
        }
      }
      if (inWord) {
        count++;
        inWord = false;
      }
      i++;
    }
    if (inWord) count++;
    pos = lineEnd + 1;
  }
  return count;
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/["\\]/g, '\\$&');
}
