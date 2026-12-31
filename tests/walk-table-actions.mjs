import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 表格新增行列按钮（右侧插入列 / 下方插入行）e2e：
 * - 悬浮新增按钮位于表格边缘/聚焦单元格之上，层级高于聚焦描边（z-index >= 6）且命中测试为按钮本身；
 * - hover 背景必须为不透明实色（不能透出下方单元格聚焦描边/边框，造成图标被遮挡的观感）；
 * - 即使在聚焦单元格与按钮重叠的情况下，点击新增行/列按钮仍能正确插入并写回 Markdown。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
try {
  const DOC = '段落\n\n| 列A | 列B | 支持正则与全词的第三列内容 |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n\n结尾';
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true, titleBlock: false, abstractBlock: false, customCss: '' });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 520));
  }, DOC);

  // 聚焦最后一格（第三列较宽，下方插入行按钮会正好落在该单元格底边区域内）
  const cellPoint = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const td = sr.querySelector('.ink-table-widget td[data-row="2"][data-col="2"]');
    const rect = td.getBoundingClientRect();
    return { x: rect.left + 30, y: rect.top + rect.height / 2 };
  });
  await page.mouse.click(cellPoint.x, cellPoint.y);
  await page.waitForTimeout(180);
  await page.mouse.move(cellPoint.x + 4, cellPoint.y + 4);
  await page.waitForTimeout(260);

  const rowBtnPoint = await page.evaluate(() => {
    const btn = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-table-add-row');
    const rect = btn.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, rect: { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom } };
  });
  // 鼠标移到按钮上（触发 hover 样式）
  await page.mouse.move(rowBtnPoint.x, rowBtnPoint.y);
  await page.waitForTimeout(240);
  const rowBtn = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const btn = sr.querySelector('.ink-table-add-row');
    const cell = sr.querySelector('.ink-table-widget td[data-row="2"][data-col="2"]');
    const br = btn.getBoundingClientRect();
    const cr = cell.getBoundingClientRect();
    const cs = getComputedStyle(btn);
    const hit = sr.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
    const parseAlpha = (color) => {
      const m = color.match(/^rgba?\(([^)]+)\)$/);
      if (m) {
        const parts = m[1].split(',').map((s) => s.trim());
        return parts.length === 4 ? parseFloat(parts[3]) : 1;
      }
      if (color.startsWith('color(')) {
        const slash = color.split('/');
        return slash.length > 1 ? parseFloat(slash[1]) : 1;
      }
      return 1;
    };
    return {
      visible: cs.display === 'flex' && br.width > 0,
      zIndex: Number(cs.zIndex),
      background: cs.backgroundColor,
      alpha: parseAlpha(cs.backgroundColor),
      hitsButton: !!hit?.closest?.('.ink-table-add'),
      overlapsFocusedCell: br.bottom > cr.top && br.top < cr.bottom && br.right > cr.left && br.left < cr.right,
      cellFocused: sr.activeElement === cell,
    };
  });
  r.check(
    '下方插入行按钮显示在聚焦单元格之上：层级足够、命中按钮且 hover 背景为不透明确色',
    rowBtn.visible &&
      rowBtn.zIndex >= 6 &&
      rowBtn.alpha === 1 &&
      rowBtn.hitsButton &&
      rowBtn.overlapsFocusedCell &&
      rowBtn.cellFocused,
    rowBtn,
  );

  // 在聚焦单元格与按钮重叠的场景下点击新增行，按钮仍可正常点击并插入
  await page.mouse.click(rowBtnPoint.x, rowBtnPoint.y);
  await page.waitForTimeout(340);
  const afterAddRow = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const lines = el.cmView.state.doc.toString().split('\n');
    const tableLines = lines.filter((l) => l.trim().startsWith('|'));
    return {
      tableLines,
      doc: el.cmView.state.doc.toString(),
      rows: sr.querySelectorAll('.ink-table-widget tr').length,
    };
  });
  r.check(
    '点击下方插入行按钮（按钮位于聚焦单元格之上）可正常新增一行并写回 Markdown',
    afterAddRow.tableLines.length === 5 &&
      afterAddRow.rows === 4 &&
      afterAddRow.doc.includes('| 4 | 5 | 6 |\n|  |  |  |'),
    afterAddRow,
  );

  // 右侧插入列按钮：hover 背景同样为不透明，点击可新增一列
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const first = sr.querySelector('.ink-table-widget td[data-row="1"][data-col="1"]');
    if (!first) return;
    first.scrollIntoView({ block: 'center' });
  });
  const colCellPoint = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const td = [...sr.querySelectorAll('.ink-table-widget td')].find((c) => c.dataset.row === '1' && c.dataset.col === '2');
    const rect = td.getBoundingClientRect();
    return { x: rect.left + rect.width - 20, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(colCellPoint.x, colCellPoint.y);
  await page.waitForTimeout(260);
  const colBtnPoint = await page.evaluate(() => {
    const btn = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-table-add-col');
    const rect = btn.getBoundingClientRect();
    const cs = getComputedStyle(btn);
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, display: cs.display };
  });
  await page.mouse.move(colBtnPoint.x, colBtnPoint.y);
  await page.waitForTimeout(240);
  const colBtn = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const btn = sr.querySelector('.ink-table-add-col');
    const br = btn.getBoundingClientRect();
    const cs = getComputedStyle(btn);
    const hit = sr.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
    const parseAlpha = (color) => {
      const m = color.match(/^rgba?\(([^)]+)\)$/);
      if (m) {
        const parts = m[1].split(',').map((s) => s.trim());
        return parts.length === 4 ? parseFloat(parts[3]) : 1;
      }
      if (color.startsWith('color(')) {
        const slash = color.split('/');
        return slash.length > 1 ? parseFloat(slash[1]) : 1;
      }
      return 1;
    };
    return {
      visible: cs.display === 'flex',
      zIndex: Number(cs.zIndex),
      alpha: parseAlpha(cs.backgroundColor),
      hitsButton: !!hit?.closest?.('.ink-table-add'),
    };
  });
  r.check(
    '右侧插入列按钮层级足够、命中按钮且 hover 背景为不透明确色',
    colBtn.visible && colBtn.zIndex >= 6 && colBtn.alpha === 1 && colBtn.hitsButton,
    { colBtnPoint, colBtn },
  );
  await page.mouse.click(colBtnPoint.x, colBtnPoint.y);
  await page.waitForTimeout(340);
  const afterAddCol = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const lines = el.cmView.state.doc.toString().split('\n').filter((l) => l.trim().startsWith('|'));
    return {
      header: lines[0],
      separator: lines[1],
      doc: el.cmView.state.doc.toString(),
    };
  });
  r.check(
    '点击右侧插入列按钮可正常新增一列并写回 Markdown',
    afterAddCol.header.split('|').length - 2 === 4 &&
      afterAddCol.separator.split('|').length - 2 === 4,
    afterAddCol,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
