import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 文件块回车行为 e2e：
 * - 光标位于文件块（> [!FILE] ...）行尾按 Enter 时，应结束引用块并新建普通段落行，
 *   不能沿用 markdown 的 `> ` 续写前缀导致下一行输入变成引用块；
 * - 输入的新文字必须是普通段落行（非 ink-blockquote-line / ink-callout-line / ink-file-line），
 *   文件块与前后段落保持空行分隔。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });

const prepare = (doc) =>
  page.evaluate(async (text) => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    el.configure({ mode: 'live', livePreview: true });
    el.setValue(text, false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const fileLine = view.state.doc.line(1);
    view.dispatch({ selection: { anchor: fileLine.to } });
    view.focus();
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { sourceActive: !!sr.querySelector('.cm-line.ink-file-line.is-active') };
  }, doc);

try {
  // 1) 文件块 + 空行 + 下一段
  const FILE_BLOCK = '> [!FILE] [A.pdf](https://example.com/a.pdf)';
  const prep1 = await prepare(`${FILE_BLOCK}\n\n下一段`);
  await page.keyboard.press('Enter');
  await page.keyboard.type('新段落');
  await page.waitForTimeout(300);
  const res1 = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const lines = [...sr.querySelectorAll('.cm-line')].map((l) => ({ cls: l.className, text: l.textContent.slice(0, 20) }));
    return { doc: view.state.doc.toString(), lines, hasFileCard: !!sr.querySelector('.ink-file-card') };
  });
  const newLine = res1.lines.find((l) => l.text === '新段落');
  r.check(
    '文件块行尾回车后输入文字为普通段落，不变成引用块',
    prep1.sourceActive &&
      res1.doc === `${FILE_BLOCK}\n\n新段落\n\n下一段` &&
      newLine &&
      newLine.cls === 'cm-line' &&
      !res1.lines.some((l) => l.text === '新段落' && /blockquote|callout|file-line/.test(l.cls)),
    res1,
  );
  r.check('输入新段落后文件块恢复为文件卡片展示', res1.hasFileCard, res1);

  // 2) 文件块位于文档末尾
  const prep2 = await prepare(FILE_BLOCK);
  await page.keyboard.press('Enter');
  await page.keyboard.type('结尾文字');
  await page.waitForTimeout(300);
  const res2 = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    return {
      doc: view.state.doc.toString(),
      lines: [...sr.querySelectorAll('.cm-line')].map((l) => ({ cls: l.className, text: l.textContent.slice(0, 20) })),
    };
  });
  const tailLine = res2.lines.find((l) => l.text === '结尾文字');
  r.check(
    '文档末尾文件块回车后输入文字也是普通段落',
    prep2.sourceActive && res2.doc === `${FILE_BLOCK}\n\n结尾文字` && tailLine && tailLine.cls === 'cm-line',
    res2,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
