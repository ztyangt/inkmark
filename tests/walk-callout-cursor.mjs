import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 标注块头部标题光标定位 e2e：
 * - 点击标注标题末尾右侧的头部空白区域时，应聚焦标题并将光标放到标题末尾，
 *   不能把编辑器光标跳到标注正文最后一行 / 下一行
 * - 在标题末尾追加内容并失焦后正确写回 `> [!type] 标题` 源码
 * - 单行标注（仅头部）与默认标题（无标题）场景同样不跳行
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 800 } });
try {
  const setupDoc = async (doc, cursorLine) => {
    await page.evaluate(
      async ({ doc, cursorLine }) => {
        const el = document.querySelector('ink-mark');
        const view = el.cmView;
        el.configure({ mode: 'live', livePreview: true });
        el.setValue(doc, false);
        await new Promise((resolve) => setTimeout(resolve, 250));
        const line = view.state.doc.line(cursorLine);
        view.dispatch({ selection: { anchor: line.to } });
        await new Promise((resolve) => setTimeout(resolve, 300));
      },
      { doc, cursorLine },
    );
  };
  const titlePoint = (offset = 20) =>
    page.evaluate((offsetPx) => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const title = sr.querySelector('.ink-callout-header-title');
      if (!title) return null;
      const rect = title.getBoundingClientRect();
      const widget = title.closest('.ink-callout-header-widget').getBoundingClientRect();
      return {
        x: Math.min(rect.right + offsetPx, widget.right - 40),
        y: rect.top + rect.height / 2,
        titleLength: (title.textContent || '').length,
      };
    }, offset);
  const readState = () =>
    page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const view = el.cmView;
      const title = sr.querySelector('.ink-callout-header-title');
      const active = sr.activeElement;
      const sel = (sr.getSelection ? sr.getSelection() : window.getSelection()) || null;
      const head = view.state.selection.main.head;
      return {
        activeClass: active?.className || active?.tagName || '',
        titleFocused: Boolean(title) && active === title,
        titleText: title?.textContent ?? null,
        anchorOffset: sel?.anchorOffset ?? -1,
        collapsed: sel?.isCollapsed ?? true,
        cmLine: view.state.doc.lineAt(head).number,
        cmHead: head,
        cmFocus: view.hasFocus,
      };
    });

  // 1) 多行标注：点击标题末尾右侧空白 -> 聚焦标题末尾，编辑器光标不跳到正文行
  await setupDoc('> [!note] 标注标题\n> 正文内容\n\n下一段', 4);
  const multiPoint = await titlePoint(20);
  await page.mouse.click(multiPoint.x, multiPoint.y);
  await page.waitForTimeout(140);
  const multiState = await readState();
  r.check(
    '点击标注标题末尾右侧空白：聚焦标题并把光标放在标题末尾',
    multiPoint &&
      multiState.titleFocused &&
      multiState.collapsed &&
      multiState.anchorOffset === multiPoint.titleLength,
    { point: multiPoint, state: multiState },
  );
  r.check(
    '点击标注标题末尾右侧空白：编辑器光标仍停留在原行，不跳到正文/下一行',
    multiState.cmLine === 4 && !multiState.cmFocus,
    multiState,
  );

  // 2) 在标题末尾追加内容并失焦，写回源码
  await page.keyboard.type('X');
  await page.waitForTimeout(100);
  const typedTitle = await page.evaluate(() => document.querySelector('ink-mark').shadowRoot.querySelector('.ink-callout-header-title')?.textContent);
  const bodyPoint = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const line = [...sr.querySelectorAll('.cm-line')].find((l) => l.textContent.includes('正文内容'));
    const rect = line.getBoundingClientRect();
    return { x: rect.left + 80, y: rect.top + rect.height / 2 };
  });
  await page.mouse.click(bodyPoint.x, bodyPoint.y);
  await page.waitForTimeout(220);
  const afterBlur = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return el.cmView.state.doc.line(1).text;
  });
  r.check('标题末尾追加内容后失焦写回源码', typedTitle === '标注标题X' && afterBlur === '> [!note] 标注标题X', { typedTitle, afterBlur });

  // 3) 单行标注（仅头部）
  await setupDoc('> [!tip] 单行标题\n第二段', 2);
  const singlePoint = await titlePoint(20);
  await page.mouse.click(singlePoint.x, singlePoint.y);
  await page.waitForTimeout(140);
  const singleState = await readState();
  r.check(
    '单行标注：点击标题末尾右侧空白聚焦标题末尾且不跳行',
    singleState.titleFocused &&
      singleState.collapsed &&
      singleState.anchorOffset === singlePoint.titleLength &&
      singleState.cmLine === 2,
    { point: singlePoint, state: singleState },
  );

  // 4) 无标题标注（显示默认标题）：点击默认标题末尾右侧空白不跳行
  await setupDoc('> [!note]\n> 正文内容\n\n下一段', 4);
  const defaultPoint = await titlePoint(20);
  await page.mouse.click(defaultPoint.x, defaultPoint.y);
  await page.waitForTimeout(180);
  const defaultState = await readState();
  r.check(
    '无标题标注：点击默认标题末尾右侧空白聚焦标题且不跳行',
    defaultState.titleFocused && defaultState.cmLine === 4,
    { point: defaultPoint, state: defaultState },
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
