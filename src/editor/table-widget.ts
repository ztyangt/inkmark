/**
 * 实时预览所见即所得表格 Widget（支持表格编辑、行列操作与预览）。
 */
import { WidgetType, type EditorView } from '@codemirror/view';
import { copyText, isImeComposing } from '../utils/dom';
import { selectElementContents } from './widget-dom';
import {
  parseMarkdownTable,
  serializeMarkdownTable,
  type MarkdownTableData,
  type TableAlign,
} from '../utils/table';

/* ------------------------------------------------------------------ */
/* 表格所见即所得 Widget                                                 */
/* ------------------------------------------------------------------ */

export class TableWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly from: number,
    readonly readOnly = false,
  ) {
    super();
  }

  eq(other: TableWidget) {
    return other.source === this.source && other.from === this.from && other.readOnly === this.readOnly;
  }

  get estimatedHeight(): number {
    // 源码行数 = 表头 + 对齐分隔行 + 数据行；实际渲染行数 = 源码行数 - 1
    const rows = Math.max(1, this.source.split('\n').length - 1);
    return Math.max(80, 22.4 + rows * 44.6);
  }

  toDOM(view: EditorView): HTMLElement {
    const initial = parseMarkdownTable(this.source);
    const data: MarkdownTableData = initial
      ? { rows: initial.rows.map((r) => [...r]), aligns: [...initial.aligns] }
      : { rows: [['列 1', '列 2'], ['', '']], aligns: ['none', 'none'] };

    const wrapper = document.createElement('div');
    wrapper.className = 'ink-table-widget';
    wrapper.contentEditable = 'false';
    wrapper.dataset.tableKey = String(this.from);

    // 外层只负责上下间距（padding），卡片边框/背景在内层，避免 margin 导致高度图错位
    const card = document.createElement('div');
    card.className = 'ink-table-card';
    wrapper.appendChild(card);

    const scroll = document.createElement('div');
    scroll.className = 'ink-table-scroll';
    card.appendChild(scroll);

    const table = document.createElement('table');
    table.className = 'ink-table-grid';
    scroll.appendChild(table);

    // 默认的悬浮控件：右上角预览、列/行拖动柄、右侧插入列、下方插入行
    const makeOverlay = (tag: 'button' | 'div', cls: string, title: string, svg: string) => {
      const el = document.createElement(tag);
      el.className = cls;
      el.title = title;
      el.setAttribute('aria-label', title);
      el.tabIndex = -1;
      el.innerHTML = svg;
      if (tag === 'button') (el as HTMLButtonElement).type = 'button';
      wrapper.appendChild(el);
      return el;
    };
    const plusSvg = '<svg viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9"></path></svg>';
    const previewBtn = makeOverlay(
      'button',
      'ink-table-preview-btn',
      '预览表格',
      '<svg viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>',
    ) as HTMLButtonElement;
    const colGrip = makeOverlay(
      'div',
      'ink-table-grip ink-table-grip-col',
      '拖动移动本列',
      '<svg viewBox="0 0 16 16"><path d="M4 8h8M6 5.5L3.5 8 6 10.5M10 5.5l2.5 2.5L10 10.5"/></svg>',
    );
    const rowGrip = makeOverlay(
      'div',
      'ink-table-grip ink-table-grip-row',
      '拖动移动本行',
      '<svg viewBox="0 0 16 16"><path d="M8 4v8M5.5 6L8 3.5 10.5 6M5.5 10L8 12.5 10.5 10"/></svg>',
    );
    const addColBtn = makeOverlay('button', 'ink-table-add ink-table-add-col', '右侧插入列', plusSvg) as HTMLButtonElement;
    const addRowBtn = makeOverlay('button', 'ink-table-add ink-table-add-row', '下方插入行', plusSvg) as HTMLButtonElement;
    previewBtn.addEventListener('mousedown', (event) => event.preventDefault());
    previewBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openPreview();
    });

    let committed = false;
    let sourceLength = this.source.length;
    const originalFrom = this.from;

    const commit = () => {
      if (committed || this.readOnly || view.state.readOnly) return;
      const nextSource = serializeMarkdownTable(data);
      const state = view.state;
      let from = originalFrom;
      if (state.doc.sliceString(from, from + sourceLength) !== this.source) {
        // 尝试按当前 DOM 位置定位（例如上方内容发生位移）
        try {
          from = view.posAtDOM(wrapper);
        } catch {
          /* ignore */
        }
        if (state.doc.sliceString(from, from + sourceLength) !== this.source) {
          // 最后回退：在文档中查找相同源码
          const found = state.doc.toString().indexOf(this.source);
          if (found >= 0) from = found;
        }
      }
      if (nextSource !== this.source) {
        committed = true;
        view.dispatch({
          changes: { from, to: from + sourceLength, insert: nextSource },
          userEvent: 'input.table',
        });
      }
    };

    const openPreview = () => {
      const root = view.dom.getRootNode() as Document | ShadowRoot;
      const host = (root instanceof ShadowRoot ? root : document.body) as HTMLElement | ShadowRoot;
      host.querySelectorAll('.ink-table-preview-modal').forEach((n) => n.remove());
      const backdrop = document.createElement('div');
      backdrop.className = 'ink-table-preview-modal';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-label', '表格预览');
      const panel = document.createElement('div');
      panel.className = 'ink-table-preview-panel';
      const title = document.createElement('div');
      title.className = 'ink-table-preview-title';
      title.textContent = '表格预览';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ink-table-preview-close';
      closeBtn.title = '关闭';
      closeBtn.setAttribute('aria-label', '关闭');
      closeBtn.textContent = '×';
      title.appendChild(closeBtn);
      const previewTable = document.createElement('table');
      previewTable.className = 'ink-table-preview-grid';
      for (const row of data.rows) {
        const tr = document.createElement('tr');
        for (const cell of row) {
          const td = document.createElement('td');
          td.textContent = cell;
          tr.appendChild(td);
        }
        previewTable.appendChild(tr);
      }
      const actions = document.createElement('div');
      actions.className = 'ink-table-preview-actions';
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = '复制表格';
      copyBtn.addEventListener('click', () => {
        void copyText(data.rows.map((r) => r.join('\t')).join('\n'));
      });
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'primary';
      cancelBtn.textContent = '关闭';
      actions.append(copyBtn, cancelBtn);
      panel.append(title, previewTable, actions);
      backdrop.appendChild(panel);
      const close = () => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey, true);
      };
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      };
      closeBtn.addEventListener('click', close);
      cancelBtn.addEventListener('click', close);
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) close();
      });
      (host as ShadowRoot).appendChild(backdrop);
      document.addEventListener('keydown', onKey, true);
    };

    const getCells = () => Array.from(table.querySelectorAll<HTMLElement>('[contenteditable="true"]'));

    const placeCaret = (cell: HTMLElement) => {
      cell.focus();
      const range = document.createRange();
      range.selectNodeContents(cell);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    };

    const focusCell = (row: number, col: number) => {
      const cell = table.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);
      if (cell) placeCaret(cell);
    };

    // 默认行为：记录当前聚焦/悬停单元格，写回文档后在新 DOM 中恢复焦点
    let active: { row: number; col: number } | null = null;
    let hover: { row: number; col: number } | null = null;
    const focusAfterCommit = (row: number, col: number) => {
      setTimeout(() => {
        const root = view.dom.getRootNode() as Document | ShadowRoot;
        const key = wrapper.dataset.tableKey;
        const host =
          root.querySelector<HTMLElement>(`.ink-table-widget[data-table-key="${key}"]`) ||
          root.querySelector<HTMLElement>('.ink-table-widget');
        const cell = host?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);
        if (cell) placeCaret(cell);
      }, 0);
    };

    const insertRow = (at: number) => {
      const index = Math.max(1, at);
      data.rows.splice(index, 0, Array.from({ length: data.aligns.length }, () => ''));
      rebuild();
      commit();
    };
    const deleteRow = (row: number) => {
      if (row < 0 || row >= data.rows.length) return;
      if (row === 0) {
        // ：删除表头行时清空表头并把第一行数据提升为新表头
        data.rows[0] = data.rows[0].map(() => '');
        if (data.rows.length > 1) {
          const promoted = data.rows.splice(1, 1)[0];
          promoted.forEach((value, c) => {
            data.rows[0][c] = value;
          });
        }
      } else {
        data.rows.splice(row, 1);
      }
      rebuild();
      commit();
    };
    const insertColumn = (at: number) => {
      const index = Math.max(0, Math.min(at, data.aligns.length));
      data.rows.forEach((row) => row.splice(index, 0, ''));
      data.aligns.splice(index, 0, 'none');
      rebuild();
      commit();
    };
    const deleteTable = () => {
      if (this.readOnly || view.state.readOnly) return;
      const state = view.state;
      let from = originalFrom;
      if (state.doc.sliceString(from, from + sourceLength) !== this.source) {
        const found = state.doc.toString().indexOf(this.source);
        if (found >= 0) from = found;
      }
      let to = from + sourceLength;
      if (from >= 2 && state.doc.sliceString(from - 2, from) === '\n\n') from -= 1;
      if (to < state.doc.length && state.doc.sliceString(to, to + 1) === '\n') to += 1;
      committed = true;
      view.dispatch({
        changes: { from, to },
        selection: { anchor: Math.min(from, state.doc.length) },
        userEvent: 'delete.table',
      });
      view.focus();
    };
    const deleteColumn = (col: number) => {
      if (data.aligns.length <= 1) {
        deleteTable();
        return;
      }
      if (col < 0 || col >= data.aligns.length) return;
      data.rows.forEach((row) => row.splice(col, 1));
      data.aligns.splice(col, 1);
      rebuild();
      commit();
    };
    const moveRow = (from: number, delta: number, allowHeader = false) => {
      const to = from + delta;
      const min = allowHeader ? 0 : 1;
      if (from < min || from >= data.rows.length || to < min || to >= data.rows.length) return false;
      const [row] = data.rows.splice(from, 1);
      data.rows.splice(to, 0, row);
      rebuild();
      commit();
      return true;
    };
    const moveColumn = (from: number, delta: number) => {
      const to = from + delta;
      if (from < 0 || from >= data.aligns.length || to < 0 || to >= data.aligns.length) return false;
      const [align] = data.aligns.splice(from, 1);
      data.aligns.splice(to, 0, align);
      data.rows.forEach((row) => {
        const [value] = row.splice(from, 1);
        row.splice(to, 0, value);
      });
      rebuild();
      commit();
      return true;
    };
    const setAlign = (col: number, align: TableAlign) => {
      if (col < 0 || col >= data.aligns.length) return;
      data.aligns[col] = data.aligns[col] === align ? 'none' : align;
      rebuild();
      commit();
    };
    const sortRows = (col: number, dir: 1 | -1) => {
      if (data.rows.length < 3 || col < 0 || col >= data.aligns.length) return;
      const body = data.rows.slice(1);
      const numeric = body.every((row) => {
        const v = (row[col] || '').trim();
        return v === '' || !Number.isNaN(Number(v));
      });
      body.sort((a, b) => {
        const av = (a[col] || '').trim();
        const bv = (b[col] || '').trim();
        const cmp = numeric ? Number(av || 0) - Number(bv || 0) : av.localeCompare(bv, 'zh-CN');
        return cmp * dir;
      });
      data.rows = [data.rows[0], ...body];
      rebuild();
      commit();
    };

    const attachCell = (cell: HTMLElement, r: number, c: number) => {
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.contentEditable = this.readOnly || view.state.readOnly ? 'false' : 'true';
      cell.spellcheck = false;
      cell.addEventListener('focus', () => {
        active = { row: r, col: c };
      });
      cell.addEventListener('input', () => {
        const value = (cell.innerText || '').replace(/\u200b/g, '').replace(/\n/g, ' ').trim();
        if (data.rows[r]) data.rows[r][c] = value;
      });
      cell.addEventListener('beforeinput', (event) => {
        if (this.readOnly || view.state.readOnly) event.preventDefault();
      });
      cell.addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (this.readOnly || view.state.readOnly) {
          if (event.key === 'Escape') cell.blur();
          else event.preventDefault();
          return;
        }
        const mod = event.metaKey || event.ctrlKey;
        // 单元格内 Cmd/Ctrl+A 只全选当前单元格，避免原生全选把焦点移到外层编辑器正文
        if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a') {
          event.preventDefault();
          selectElementContents(cell);
          return;
        }
        if (event.key === 'Tab') {
          event.preventDefault();
          const cells = getCells();
          const idx = cells.indexOf(cell);
          const next = cells[idx + (event.shiftKey ? -1 : 1)];
          if (next) {
            placeCaret(next);
          } else if (!event.shiftKey) {
            // ：最后一格 Tab 新增一行并聚焦首列
            const newIndex = data.rows.length;
            insertRow(newIndex);
            focusAfterCommit(newIndex, 0);
          }
        } else if (event.key === 'Enter' && mod) {
          // ：Cmd/Ctrl + Enter 在下方插入行
          event.preventDefault();
          insertRow(r + 1);
          focusAfterCommit(r + 1, c);
        } else if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          if (isImeComposing(event)) return;
          if (r < data.rows.length - 1) {
            focusCell(r + 1, c);
          } else {
            const newIndex = data.rows.length;
            insertRow(newIndex);
            focusAfterCommit(newIndex, c);
          }
        } else if (event.key === 'Backspace' && mod && event.shiftKey) {
          // ：Cmd/Ctrl + Shift + Backspace 删除本行
          event.preventDefault();
          deleteRow(r);
          focusAfterCommit(Math.min(r, data.rows.length - 1), c);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          commit();
          cell.blur();
          view.focus();
        }
      });
      cell.addEventListener('paste', (event) => {
        event.preventDefault();
        if (this.readOnly || view.state.readOnly) return;
        const text = event.clipboardData?.getData('text/plain') || '';
        document.execCommand('insertText', false, text.replace(/\r?\n/g, ' '));
      });
    };

    const renderTable = () => {
      table.replaceChildren();
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      const headerCells = data.rows[0] || [];
      for (let c = 0; c < data.aligns.length; c++) {
        const th = document.createElement('th');
        th.textContent = headerCells[c] ?? '';
        th.style.textAlign = data.aligns[c] === 'none' ? 'left' : data.aligns[c];
        attachCell(th, 0, c);
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      for (let r = 1; r < data.rows.length; r++) {
        const tr = document.createElement('tr');
        for (let c = 0; c < data.aligns.length; c++) {
          const td = document.createElement('td');
          td.textContent = data.rows[r][c] ?? '';
          td.style.textAlign = data.aligns[c] === 'none' ? 'left' : data.aligns[c];
          attachCell(td, r, c);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
    };

    const rebuild = () => renderTable();
    renderTable();

    // 默认的悬浮定位：列柄/行柄随悬停单元格定位，+ 按钮只在末列/末行或越出右/下边界时出现
    type TableDrag = { kind: 'col' | 'row'; from: number; target: number; startX: number; startY: number };
    let drag: TableDrag | null = null;
    let gripStart = 0;
    const pointer = { x: 0, y: 0 };
    colGrip.draggable = false;
    rowGrip.draggable = false;
    const hideOverlays = () => {
      if (drag) return;
      for (const el of [colGrip, rowGrip, addColBtn, addRowBtn]) el.style.display = 'none';
    };
    const positionOverlays = (event: PointerEvent) => {
      if (drag || this.readOnly || view.state.readOnly) {
        hideOverlays();
        return;
      }
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('.ink-table-grip, .ink-table-add')) return;
      const cell = target?.closest?.('td, th') as HTMLElement | null;
      if (!cell || !wrapper.contains(cell)) return;
      const wrapRect = wrapper.getBoundingClientRect();
      const cellRect = cell.getBoundingClientRect();
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);
      hover = { row: r, col: c };
      const headCell = table.querySelector<HTMLElement>(`thead th[data-col="${c}"]`);
      if (headCell) {
        const hr = headCell.getBoundingClientRect();
        let left = hr.left + hr.width / 2 - wrapRect.left;
        if (c === data.aligns.length - 1) left = Math.min(left, wrapRect.width - 36);
        colGrip.style.left = `${left}px`;
        colGrip.dataset.col = String(c);
        colGrip.style.display = 'flex';
      }
      rowGrip.style.top = `${cellRect.top + cellRect.height / 2 - wrapRect.top}px`;
      rowGrip.dataset.row = String(r);
      rowGrip.style.display = 'flex';
      const colCount = data.aligns.length;
      addColBtn.style.display = c === colCount - 1 || event.clientX > cellRect.right ? 'flex' : 'none';
      addRowBtn.style.display = r === data.rows.length - 1 || event.clientY > cellRect.bottom ? 'flex' : 'none';
    };

    wrapper.addEventListener('pointermove', positionOverlays);
    wrapper.addEventListener('pointerleave', (event) => {
      if (!wrapper.contains(event.relatedTarget as Node)) hideOverlays();
    });

    // 按 offsetTop/offsetLeft 定位指针所在行列（不受拖拽 transform 影响）
    // 注意：单元格的 offsetParent 是 table，因此坐标基准需用 table 的矩形（wrapper 含上下 padding）
    const indexAt = (clientX: number, clientY: number, kind: 'col' | 'row'): number | null => {
      const tableRect = table.getBoundingClientRect();
      if (kind === 'row') {
        const y = clientY - tableRect.top;
        const rows = table.rows;
        for (let i = 0; i < rows.length; i++) {
          const cell = rows[i].cells[0] as HTMLElement | undefined;
          if (cell && y >= cell.offsetTop && y < cell.offsetTop + cell.offsetHeight) return i;
        }
      } else {
        const x = clientX - tableRect.left;
        const headRow = table.rows[0];
        if (!headRow) return null;
        for (let i = 0; i < headRow.cells.length; i++) {
          const cell = headRow.cells[i] as HTMLElement;
          if (x >= cell.offsetLeft && x < cell.offsetLeft + cell.offsetWidth) return i;
        }
      }
      return null;
    };

    const setCellsOffset = (index: number, kind: 'col' | 'row', transform: string) => {
      const clear = transform === '';
      if (kind === 'row') {
        const row = table.rows[index];
        if (!row) return;
        for (const cell of Array.from(row.cells) as HTMLElement[]) {
          if (clear) {
            cell.style.transition = '';
            cell.style.transform = '';
            cell.style.position = '';
            cell.style.zIndex = '';
          } else {
            cell.style.transition = 'transform 0.15s ease, opacity 0.15s ease';
            cell.style.transform = transform;
          }
        }
      } else {
        for (const row of Array.from(table.rows)) {
          const cell = row.cells[index] as HTMLElement | undefined;
          if (!cell) continue;
          if (clear) {
            cell.style.transition = '';
            cell.style.transform = '';
            cell.style.position = '';
            cell.style.zIndex = '';
          } else {
            cell.style.transition = 'transform 0.15s ease, opacity 0.15s ease';
            cell.style.transform = transform;
          }
        }
      }
    };
    const clearPreviewOffsets = (kind: 'col' | 'row', from: number) => {
      if (kind === 'row') {
        for (let i = 0; i < table.rows.length; i++) if (i !== from) setCellsOffset(i, 'row', '');
      } else {
        const count = table.rows[0]?.cells.length ?? 0;
        for (let i = 0; i < count; i++) if (i !== from) setCellsOffset(i, 'col', '');
      }
    };
    const clearPreview = () => {
      for (const row of Array.from(table.rows)) {
        for (const cell of Array.from(row.cells) as HTMLElement[]) {
          cell.style.transition = '';
          cell.style.transform = '';
          cell.style.position = '';
          cell.style.zIndex = '';
          cell.classList.remove('ink-table-drag-dim');
        }
      }
    };
    // 拖拽时弱化非相关行列，突出被拖行/列与目标行/列
    const updateDragDim = () => {
      const rows = Array.from(table.rows);
      const from = drag?.from ?? -1;
      const target = drag?.target ?? -1;
      rows.forEach((row, r) => {
        Array.from(row.cells).forEach((raw, c) => {
          const cell = raw as HTMLElement;
          const dim = drag?.kind === 'row'
            ? r !== from && r !== target
            : drag?.kind === 'col'
              ? c !== from && c !== target
              : false;
          cell.classList.toggle('ink-table-drag-dim', dim);
        });
      });
    };
    const applyPreview = (clientX: number, clientY: number) => {
      if (!drag) return;
      const { kind, from, target, startX, startY } = drag;
      if (kind === 'row') {
        const dy = clientY - startY;
        const rows = table.rows;
        if (!rows[from]) return;
        const rowHeight = rows[from].getBoundingClientRect().height;
        const dir = target > from ? -1 : 1;
        rowGrip.style.top = `${gripStart + dy}px`;
        for (const cell of Array.from(rows[from].cells) as HTMLElement[]) {
          cell.style.transition = 'none';
          cell.style.transform = `translateY(${dy}px)`;
          cell.style.position = 'relative';
          cell.style.zIndex = '1';
        }
        if (target !== from) setCellsOffset(target, 'row', `translateY(${dir * rowHeight}px)`);
      } else {
        const dx = clientX - startX;
        const dir = target > from ? -1 : 1;
        colGrip.style.left = `${gripStart + dx}px`;
        for (const row of Array.from(table.rows)) {
          const cell = row.cells[from] as HTMLElement | undefined;
          if (!cell) continue;
          cell.style.transition = 'none';
          cell.style.transform = `translateX(${dx}px)`;
          cell.style.position = 'relative';
          cell.style.zIndex = '1';
        }
        if (target !== from) {
          const width = table.rows[0]?.cells[from]?.getBoundingClientRect().width ?? 0;
          setCellsOffset(target, 'col', `translateX(${dir * width}px)`);
        }
      }
    };

    // 默认的 pointer capture 拖拽：手柄跟随指针、目标行/列让位预览、松手写回 Markdown
    const startDrag = (event: PointerEvent, kind: 'col' | 'row') => {
      event.preventDefault();
      event.stopPropagation();
      const initial = kind === 'row'
        ? (hover?.row ?? active?.row ?? 0)
        : (hover?.col ?? active?.col ?? 0);
      drag = { kind, from: initial, target: initial, startX: event.clientX, startY: event.clientY };
      updateDragDim();
      const grip = kind === 'row' ? rowGrip : colGrip;
      grip.classList.add('ink-table-dragging');
      grip.style.cursor = 'grabbing';
      gripStart = parseFloat(kind === 'row' ? grip.style.top : grip.style.left) || 0;
      document.body.style.userSelect = 'none';
      try {
        grip.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      const onMove = (raw: Event) => {
        const e = raw as PointerEvent;
        if (!drag) return;
        const current = drag;
        const index = indexAt(e.clientX, e.clientY, current.kind);
        if (index === null || index === current.target) {
          applyPreview(e.clientX, e.clientY);
          return;
        }
        const ratio = current.kind === 'col' ? 0.5 : 0.25;
        const rect = table.getBoundingClientRect();
        const cell = (current.kind === 'row'
          ? table.rows[index]?.cells[0]
          : table.rows[0]?.cells[index]) as HTMLElement | undefined;
        if (cell) {
          const pos = current.kind === 'row' ? e.clientY - rect.top : e.clientX - rect.left;
          const size = current.kind === 'row' ? cell.offsetHeight : cell.offsetWidth;
          const start = current.kind === 'row' ? cell.offsetTop : cell.offsetLeft;
          if (index > current.target && pos < start + size * ratio - 1) {
            applyPreview(e.clientX, e.clientY);
            return;
          }
          if (index < current.target && current.kind === 'col' && pos > start + size * (1 - ratio) + 1) {
            applyPreview(e.clientX, e.clientY);
            return;
          }
        }
        clearPreviewOffsets(current.kind, current.from);
        current.target = index;
        updateDragDim();
        applyPreview(e.clientX, e.clientY);
      };
      const onEnd = () => {
        const from = drag?.from ?? initial;
        const target = drag?.target ?? initial;
        clearPreview();
        drag = null;
        grip.classList.remove('ink-table-dragging');
        grip.style.cursor = '';
        document.body.style.userSelect = '';
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onEnd);
        grip.removeEventListener('pointercancel', onEnd);
        if (target !== from) {
          if (kind === 'row') {
            moveRow(from, target - from, true);
            active = { row: target, col: Math.min(active?.col ?? 0, data.aligns.length - 1) };
          } else {
            moveColumn(from, target - from);
            active = { row: Math.min(active?.row ?? 0, data.rows.length - 1), col: target };
          }
        }
        focusAfterCommit(
          kind === 'row' ? target : Math.min(active?.row ?? 0, data.rows.length - 1),
          kind === 'col' ? target : Math.min(active?.col ?? 0, data.aligns.length - 1),
        );
      };
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onEnd);
      grip.addEventListener('pointercancel', onEnd);
    };
    colGrip.addEventListener('pointerdown', (event: Event) => startDrag(event as PointerEvent, 'col'));
    rowGrip.addEventListener('pointerdown', (event: Event) => startDrag(event as PointerEvent, 'row'));

    // 悬浮 + 按钮：右侧插入列 / 下方插入行，点击后聚焦新增列/行
    for (const btn of [addColBtn, addRowBtn]) {
      btn.addEventListener('mousedown', (event) => event.preventDefault());
      btn.addEventListener('pointerdown', (event) => event.preventDefault());
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const colCount = data.aligns.length;
        const rowCount = data.rows.length;
        const ar = Math.min(active?.row ?? hover?.row ?? 0, rowCount - 1);
        const ac = Math.min(active?.col ?? hover?.col ?? 0, colCount - 1);
        if (btn === addColBtn) {
          insertColumn(colCount);
          focusAfterCommit(ar, colCount);
        } else {
          insertRow(rowCount);
          focusAfterCommit(rowCount, ac);
        }
        hideOverlays();
      });
    }

    // 表格右键菜单：插入/删除行列、对齐、移动、排序、删除表格
    let menuEl: HTMLElement | null = null;
    const closeContextMenu = () => {
      if (menuEl) {
        menuEl.remove();
        menuEl = null;
      }
      document.removeEventListener('pointerdown', onOutsideMenu, true);
      document.removeEventListener('keydown', onMenuKey, true);
    };
    const onOutsideMenu = (event: PointerEvent) => {
      // Shadow DOM 中 event.target 会被重定向到宿主，需用 composedPath 判断真实点击目标
      if (menuEl && !event.composedPath().includes(menuEl)) closeContextMenu();
    };
    const onMenuKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeContextMenu();
      }
    };
    const openContextMenu = (event: MouseEvent, row: number, col: number) => {
      event.preventDefault();
      event.stopPropagation();
      closeContextMenu();
      const root = view.dom.getRootNode();
      const host = (root instanceof ShadowRoot ? root : document.body) as HTMLElement | ShadowRoot;
      const menu = document.createElement('div');
      menu.className = 'ink-table-context-menu';
      menu.setAttribute('role', 'menu');
      type MenuItem = { label?: string; icon?: string; action?: () => void; separator?: boolean };
      const items: MenuItem[] = [
        { label: '预览表格…', icon: '⤢', action: () => openPreview() },
        { label: '复制表格', icon: '⧉', action: () => void copyText(data.rows.map((r) => r.join('\t')).join('\n')) },
        { separator: true },
        { label: '左对齐', icon: '⇤', action: () => setAlign(col, 'left') },
        { label: '居中', icon: '⇔', action: () => setAlign(col, 'center') },
        { label: '右对齐', icon: '⇥', action: () => setAlign(col, 'right') },
        { separator: true },
        { label: '在上方插入行', icon: '↑+', action: () => { const at = Math.max(1, row); insertRow(at); focusAfterCommit(at, col); } },
        { label: '在下方插入行', icon: '↓+', action: () => { const at = row + 1; insertRow(at); focusAfterCommit(at, col); } },
        { label: '删除本行', icon: '−▤', action: () => { deleteRow(row); focusAfterCommit(Math.min(row, data.rows.length - 1), col); } },
        { separator: true },
        { label: '在左侧插入列', icon: '←+', action: () => { insertColumn(col); focusAfterCommit(row, col); } },
        { label: '在右侧插入列', icon: '→+', action: () => { insertColumn(col + 1); focusAfterCommit(row, col + 1); } },
        { label: '删除本列', icon: '−▥', action: () => { deleteColumn(col); focusAfterCommit(row, Math.min(col, data.aligns.length - 1)); } },
        { separator: true },
        { label: '上移本行', icon: '↑', action: () => { if (moveRow(row, -1)) focusAfterCommit(row - 1, col); } },
        { label: '下移本行', icon: '↓', action: () => { if (moveRow(row, 1)) focusAfterCommit(row + 1, col); } },
        { label: '左移本列', icon: '←', action: () => { if (moveColumn(col, -1)) focusAfterCommit(row, col - 1); } },
        { label: '右移本列', icon: '→', action: () => { if (moveColumn(col, 1)) focusAfterCommit(row, col + 1); } },
        { separator: true },
        { label: '按本列升序', icon: '↑↓', action: () => sortRows(col, 1) },
        { label: '按本列降序', icon: '↓↑', action: () => sortRows(col, -1) },
        { separator: true },
        { label: '删除表格', icon: '✕', action: () => deleteTable() },
      ];
      for (const item of items) {
        if (item.separator) {
          const sep = document.createElement('div');
          sep.className = 'ink-table-context-sep';
          menu.appendChild(sep);
          continue;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ink-table-context-item';
        btn.setAttribute('role', 'menuitem');
        btn.innerHTML = `<span class="ink-table-context-icon">${item.icon || ''}</span><span>${item.label}</span>`;
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeContextMenu();
          item.action?.();
        });
        menu.appendChild(btn);
      }
      (host as HTMLElement).appendChild(menu);
      menuEl = menu;
      const pad = 8;
      const rect = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(pad, Math.min(event.clientX, window.innerWidth - rect.width - pad))}px`;
      menu.style.top = `${Math.max(pad, Math.min(event.clientY, window.innerHeight - rect.height - pad))}px`;
      document.addEventListener('pointerdown', onOutsideMenu, true);
      document.addEventListener('keydown', onMenuKey, true);
    };
    wrapper.addEventListener('contextmenu', (event) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>('td, th');
      if (!cell || !wrapper.contains(cell)) return;
      openContextMenu(event, Number(cell.dataset.row), Number(cell.dataset.col));
    });

    // 焦点离开整个表格时统一提交，避免输入过程中重建 DOM 导致焦点丢失
    // 注意：Shadow DOM 中 document.activeElement 始终是宿主，需要读取 ShadowRoot.activeElement
    wrapper.addEventListener('focusout', () => {
      setTimeout(() => {
        const root = wrapper.getRootNode() as Document | ShadowRoot;
        const active = (root as ShadowRoot).activeElement || document.activeElement;
        if (!active || !wrapper.contains(active)) commit();
      }, 0);
    });

    // 防止 CodeMirror 处理表格内部的按键与鼠标选择
    wrapper.addEventListener('keydown', (event) => event.stopPropagation());
    wrapper.addEventListener('mousedown', (event) => event.stopPropagation());
    wrapper.addEventListener('click', (event) => event.stopPropagation());

    (wrapper as HTMLElement & { __inkCommitTable?: () => void }).__inkCommitTable = commit;
    return wrapper;
  }

  ignoreEvent() {
    return true;
  }
}

