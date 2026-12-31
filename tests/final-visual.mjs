import { createSession, makeReporter } from './qa-lib.mjs';
const r = makeReporter();
const { browser, page, errors } = await createSession();
try {
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/ink-test/shots/final-layout.png' });
  // 滚动后检查大纲与工具栏仍固定
  const scrolled = await page.evaluate(async () => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const sc = sr.querySelector('.cm-scroller');
    sc.scrollTop = 600;
    await new Promise(r => setTimeout(r, 400));
    const tb = sr.querySelector('ink-toolbar').getBoundingClientRect();
    const ol = sr.querySelector('.ink-outline-pane').getBoundingClientRect();
    return { toolbarY: Math.round(tb.y), outlineY: Math.round(ol.y), scrollTop: sc.scrollTop };
  });
  r.check('toolbar stays at column top while scrolling', Math.abs(scrolled.toolbarY - scrolled.outlineY) <= 1, scrolled);
  r.check('scroll happened', scrolled.scrollTop > 0, scrolled);
  await page.screenshot({ path: '/tmp/ink-test/shots/final-scrolled.png' });
  r.check('no page errors', errors.length === 0, errors);
} finally { await browser.close(); }
process.exit(r.summary() ? 0 : 1);
