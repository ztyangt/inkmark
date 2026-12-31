import { createSession, mountFresh, makeReporter } from './qa-lib.mjs';
const r = makeReporter();
const { browser, page, errors } = await createSession();
try {
  await mountFresh(page, { value: '# 一级标题\n\n正文\n\n## 二级标题\n\n- 列表\n' });
  await page.waitForTimeout(800);

  // 光标置于标题行 → 标题按钮激活
  const h1 = await page.evaluate(async () => {
    const ed = document.querySelector('ink-mark');
    const v = ed.editor.getView();
    const line = v.state.doc.line(1);
    v.dispatch({ selection: { anchor: line.from + 1 } });
    v.focus();
    await new Promise(r => setTimeout(r, 400));
    const tb = ed.shadowRoot.querySelector('ink-toolbar');
    const btns = [...tb.shadowRoot.querySelectorAll('button')];
    const active = btns.filter(b => b.classList.contains('active')).map(b => b.title || b.getAttribute('aria-label'));
    return { active, total: btns.length };
  });
  r.check('heading activates toolbar button', h1.active.length > 0, h1);

  // 列表行 → 列表按钮激活
  const li = await page.evaluate(async () => {
    const ed = document.querySelector('ink-mark');
    const v = ed.editor.getView();
    let target = null;
    for (let i = 1; i <= v.state.doc.lines; i++) {
      const l = v.state.doc.line(i);
      if (l.text.startsWith('- ')) { target = l; break; }
    }
    v.dispatch({ selection: { anchor: target.from + 2 } });
    v.focus();
    await new Promise(r => setTimeout(r, 400));
    const tb = ed.shadowRoot.querySelector('ink-toolbar');
    const btns = [...tb.shadowRoot.querySelectorAll('button')];
    const active = btns.filter(b => b.classList.contains('active')).map(b => b.title || b.getAttribute('aria-label'));
    return { active, line: target.text };
  });
  r.check('list line activates toolbar button', li.active.length > 0, li);

  // 工具栏插入动作仍生效（在右列内）
  const insert = await page.evaluate(async () => {
    const ed = document.querySelector('ink-mark');
    const v = ed.editor.getView();
    v.dispatch({ selection: { anchor: 0 } });
    const before = ed.getValue();
    v.focus();
    await new Promise(r => setTimeout(r, 200));
    const tb = ed.shadowRoot.querySelector('ink-toolbar');
    const b = [...tb.shadowRoot.querySelectorAll('button')].find(x => /加粗|Bold/i.test(x.title || x.getAttribute('aria-label') || ''));
    if (!b) return { found: false, titles: [...tb.shadowRoot.querySelectorAll('button')].map(x => x.title) };
    b.click();
    await new Promise(r => setTimeout(r, 400));
    return { found: true, changed: ed.getValue() !== before, value: ed.getValue() };
  });
  r.check('bold button found', insert.found, insert);
  r.check('bold click applies format', insert.changed === true, insert);

  r.check('no page errors', errors.length === 0, errors);
} finally { await browser.close(); }
process.exit(r.summary() ? 0 : 1);
