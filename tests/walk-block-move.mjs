import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 块移动后光标保持 e2e：
 * - 通过手柄拖拽、块菜单「上移块/下移块」、命令移动块后，若光标位于被移动的块内，
 *   必须保持光标在该块内的相对位置（行内列偏移不变），而不是跳到块首/文档其他位置；
 * - 光标位于其他块时，光标跟随其所在块，保持行与列偏移。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 800 } });
const DOC = '第一段内容\n\n第二段内容\n\n第三段内容';

const setup = (anchorText, anchorOffset = 2) =>
  page.evaluate(
    async ({ doc, anchorText, anchorOffset }) => {
      const el = document.querySelector('ink-mark');
      const view = el.cmView;
      el.configure({ mode: 'live', livePreview: true });
      el.setValue(doc, false);
      await new Promise((resolve) => setTimeout(resolve, 350));
      const pos = doc.indexOf(anchorText);
      const lineNo = view.state.doc.lineAt(pos).number;
      const targetLine = view.state.doc.line(lineNo);
      view.dispatch({ selection: { anchor: targetLine.from + anchorOffset } });
      view.focus();
      await new Promise((resolve) => setTimeout(resolve, 200));
    },
    { doc: DOC, anchorText, anchorOffset },
  );

const state = () =>
  page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const sel = view.state.selection.main;
    const line = view.state.doc.lineAt(sel.head);
    return {
      doc: view.state.doc.toString(),
      lineText: line.text,
      col: sel.head - line.from,
      head: sel.head,
    };
  });

try {
  // 1) 手柄拖拽：光标在第一段内偏移 2，向下拖到第二段之后
  await setup('第一段内容', 2);
  const rects = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const find = (text) => {
      const line = [...sr.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(text));
      const rect = line.getBoundingClientRect();
      return { x: rect.left + 80, y: rect.top + rect.height / 2, top: rect.top, bottom: rect.bottom };
    };
    return { first: find('第一段内容'), second: find('第二段内容') };
  });
  await page.mouse.move(rects.first.x, rects.first.y);
  await page.mouse.move(rects.first.x + 1, rects.first.y + 1);
  await page.waitForTimeout(350);
  const handle = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const h = [...sr.querySelectorAll('.ink-block-handle')].find(
      (item) => item.classList.contains('ink-handle-visible') && item.dataset.line === '1',
    );
    if (!h) return null;
    const rect = h.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (handle) {
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(rects.second.x, rects.second.top + (rects.second.bottom - rects.second.top) * 0.85, { steps: 8 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(400);
  }
  const afterDrag = await state();
  r.check(
    '拖拽移动块后：光标保持在原块内相同相对位置',
    Boolean(handle) &&
      afterDrag.doc === '第二段内容\n\n第一段内容\n\n第三段内容' &&
      afterDrag.lineText === '第一段内容' &&
      afterDrag.col === 2,
    { handle, afterDrag },
  );

  // 2) 块菜单「下移块」：光标在第一段内偏移 2
  await setup('第一段内容', 2);
  const menuRect = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const line = [...sr.querySelectorAll('.cm-line')].find((l) => l.textContent.includes('第一段内容'));
    const rect = line.getBoundingClientRect();
    return { x: rect.left + 80, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(menuRect.x, menuRect.y);
  await page.mouse.move(menuRect.x + 1, menuRect.y + 1);
  await page.waitForTimeout(350);
  const handle2 = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const h = [...sr.querySelectorAll('.ink-block-handle')].find(
      (item) => item.classList.contains('ink-handle-visible') && item.dataset.line === '1',
    );
    if (!h) return null;
    const rect = h.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (handle2) await page.mouse.click(handle2.x, handle2.y);
  await page.waitForTimeout(200);
  const menuClicked = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const btn = sr.querySelector('.ink-block-menu button[data-action="moveDown"]');
    if (!btn) return false;
    btn.click();
    return true;
  });
  await page.waitForTimeout(300);
  const afterMenu = await state();
  r.check(
    '块菜单「下移块」后：光标保持在原块内相同相对位置',
    menuClicked &&
      afterMenu.doc === '第二段内容\n\n第一段内容\n\n第三段内容' &&
      afterMenu.lineText === '第一段内容' &&
      afterMenu.col === 2,
    { menuClicked, afterMenu },
  );

  // 3) 命令移动块（block.moveDown）：光标在第一段内偏移 2
  await setup('第一段内容', 2);
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    await el.executeCommand('block.moveDown');
  });
  await page.waitForTimeout(300);
  const afterCommand = await state();
  r.check(
    '命令 block.moveDown 后：光标保持在原块内相同相对位置',
    afterCommand.doc === '第二段内容\n\n第一段内容\n\n第三段内容' && afterCommand.lineText === '第一段内容' && afterCommand.col === 2,
    afterCommand,
  );

  // 4) 光标在其他块（第三段偏移 1）：拖拽移动第一段后光标跟随第三段不变
  await setup('第三段内容', 1);
  const outsideBefore = await state();
  const outsideRects = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const find = (text) => {
      const line = [...sr.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(text));
      const rect = line.getBoundingClientRect();
      return { x: rect.left + 80, y: rect.top + rect.height / 2, top: rect.top, bottom: rect.bottom };
    };
    return { first: find('第一段内容'), second: find('第二段内容') };
  });
  await page.mouse.move(outsideRects.first.x, outsideRects.first.y);
  await page.mouse.move(outsideRects.first.x + 1, outsideRects.first.y + 1);
  await page.waitForTimeout(350);
  const handle3 = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const h = [...sr.querySelectorAll('.ink-block-handle')].find(
      (item) => item.classList.contains('ink-handle-visible') && item.dataset.line === '1',
    );
    if (!h) return null;
    const rect = h.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (handle3) {
    await page.mouse.move(handle3.x, handle3.y);
    await page.mouse.down();
    await page.mouse.move(outsideRects.second.x, outsideRects.second.top + (outsideRects.second.bottom - outsideRects.second.top) * 0.85, { steps: 8 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(400);
  }
  const afterOutside = await state();
  r.check(
    '光标在其他块时拖拽移动：光标跟随其所在块并保持列偏移',
    outsideBefore.lineText === '第三段内容' &&
      outsideBefore.col === 1 &&
      afterOutside.doc === '第二段内容\n\n第一段内容\n\n第三段内容' &&
      afterOutside.lineText === '第三段内容' &&
      afterOutside.col === 1,
    { before: outsideBefore, after: afterOutside, handle3 },
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
