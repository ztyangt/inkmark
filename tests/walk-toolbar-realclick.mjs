import { createSession, mountFresh, makeReporter } from './qa-lib.mjs';
const r = makeReporter();
const { browser, page, errors } = await createSession();
try {
  await mountFresh(page, { value: '段落一\n\n段落二\n' });
  await page.waitForTimeout(800);
  // 真实鼠标点击工具栏「加粗」按钮（坐标来自渲染后的按钮盒）
  const info = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const tb = sr.querySelector('ink-toolbar');
    const b = [...tb.shadowRoot.querySelectorAll('button')].find(x => /加粗/.test(x.title || ''));
    const rect = b.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, title: b.title };
  });
  await page.mouse.click(info.x, info.y);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => document.querySelector('ink-mark').getValue());
  r.check('real mouse click reaches toolbar button', after.includes('**'), after);
  r.check('button title', !!info.title, info);

  // 右键菜单仍可用
  const menu = await page.evaluate(async () => {
    const ed = document.querySelector('ink-mark');
    const sr = ed.shadowRoot;
    const line = sr.querySelector('.cm-line');
    const rect = line.getBoundingClientRect();
    return { x: rect.x + 20, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(menu.x, menu.y, { button: 'right' });
  await page.waitForTimeout(400);
  const ctx = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const m = sr.querySelector('ink-context-menu');
    return { exists: !!m, items: m?.shadowRoot?.querySelectorAll('button, .menu-item').length ?? 0 };
  });
  r.check('context menu opens', ctx.items > 0, ctx);

  r.check('no page errors', errors.length === 0, errors);
} finally { await browser.close(); }
process.exit(r.summary() ? 0 : 1);
