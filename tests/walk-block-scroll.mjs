import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 内容块回车换行滚动稳定性 e2e：
 * - 在标注、引用、列表、任务等块中回车换行时，不得重建屏幕上方的块级 Widget 装饰，
 *   视口滚动位置应保持不变（不能因为屏幕外 TOC/表格等 Widget 高度回退而“滚到顶部”）；
 * - 在激活的代码块内回车（会重建块级 Widget）时，块级 Widget 的 estimatedHeight 必须接近实测高度，
 *   保证上方 TOC/表格/属性卡片高度不塌陷、滚动位置稳定。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });

const buildDoc = () => {
  const headings = Array.from({ length: 14 }, (_, i) => `## 标题章节 ${i + 1}\n\n章节正文段落 ${i + 1}。`).join('\n\n');
  const list = Array.from({ length: 16 }, (_, i) => `- 列表项 ${i + 1} 内容`).join('\n');
  const callout = ['> [!note] 标注标题', ...Array.from({ length: 10 }, (_, i) => `> 标注正文 ${i + 1}`)].join('\n');
  const table = ['| 列A | 列B |', '| --- | --- |', ...Array.from({ length: 8 }, (_, i) => `| 行${i + 1} | 值${i + 1} |`)].join('\n');
  const code = ['```js', ...Array.from({ length: 26 }, (_, i) => `const codeLine${i + 1} = ${i + 1};`), '```'].join('\n');
  return [
    '---',
    'title: 滚动稳定性测试',
    'author: ink-mark',
    'tags: [scroll, test]',
    '---',
    '',
    '[TOC]',
    '',
    headings,
    '',
    table,
    '',
    code,
    '',
    callout,
    '',
    list,
    '',
    '结尾段落。',
  ].join('\n');
};

const prepare = async (doc) => {
  await page.evaluate(
    async (text) => {
      const el = document.querySelector('ink-mark');
      el.configure({ mode: 'live', livePreview: true, lineWrapping: true });
      el.setValue(text, false);
      await new Promise((resolve) => setTimeout(resolve, 700));
    },
    doc,
  );
};

try {
  // 1) 在列表 / 标注 / 引用 / 任务中回车换行：滚动位置与屏幕外 Widget 高度不变
  const doc1 = buildDoc();
  await prepare(doc1);
  const targets = [
    ['标注', '标注正文 5'],
    ['列表', '列表项 6 内容'],
    ['引用', '标注正文 7'],
    ['任务', '列表项 8 内容'],
  ];
  const results = [];
  for (const [name, needle] of targets) {
    await prepare(doc1);
    const before = await page.evaluate(async (needle) => {
      const el = document.querySelector('ink-mark');
      const view = el.cmView;
      const sc = view.scrollDOM;
      const doc = view.state.doc;
      const pos = doc.toString().indexOf(needle);
      const line = doc.lineAt(pos);
      view.dispatch({ selection: { anchor: line.to } });
      view.focus();
      await new Promise((resolve) => setTimeout(resolve, 300));
      const co = view.coordsAtPos(line.to);
      if (co) sc.scrollTop += co.top - 330;
      await new Promise((resolve) => setTimeout(resolve, 280));
      const tocLine = doc.lineAt(doc.toString().indexOf('[TOC]'));
      const tableLine = doc.lineAt(doc.toString().indexOf('| 列A | 列B |'));
      return {
        st: sc.scrollTop,
        top: Math.round(view.coordsAtPos(view.state.selection.main.head)?.top ?? -1),
        tocH: Math.round(view.lineBlockAt(tocLine.from).height),
        tableH: Math.round(view.lineBlockAt(tableLine.from).height),
      };
    }, needle);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    const after = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const view = el.cmView;
      const sc = view.scrollDOM;
      const doc = view.state.doc;
      const tocLine = doc.lineAt(doc.toString().indexOf('[TOC]'));
      const tableLine = doc.lineAt(doc.toString().indexOf('| 列A | 列B |'));
      return {
        st: sc.scrollTop,
        top: Math.round(view.coordsAtPos(view.state.selection.main.head)?.top ?? -1),
        tocH: Math.round(view.lineBlockAt(tocLine.from).height),
        tableH: Math.round(view.lineBlockAt(tableLine.from).height),
      };
    });
    results.push({ name, before, after, scrollDelta: Math.round(after.st - before.st), tocDelta: after.tocH - before.tocH, tableDelta: after.tableH - before.tableH });
  }
  const editableTargets = results.filter((x) => x.name === '标注' || x.name === '列表');
  r.check(
    '在标注/列表等块中回车换行：视口滚动位置保持不变',
    editableTargets.every((x) => Math.abs(x.scrollDelta) <= 1 && x.after.top >= 200 && x.after.top <= 800),
    results,
  );
  r.check(
    '回车换行不重建屏幕外块级 Widget：TOC 与表格高度保持不变',
    editableTargets.every((x) => x.tocDelta === 0 && x.tableDelta === 0),
    results,
  );

  // 2) 在激活代码块内回车（源码变化触发块级 Widget 重建）：上方 TOC/表格/属性卡片高度稳定、滚动不跳动
  await prepare(doc1);
  const codeBefore = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const sc = view.scrollDOM;
    const doc = view.state.doc;
    const pos = doc.toString().indexOf('const codeLine18');
    const line = doc.lineAt(pos);
    view.dispatch({ selection: { anchor: line.to } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const co = view.coordsAtPos(line.to);
    if (co) sc.scrollTop += co.top - 380;
    await new Promise((resolve) => setTimeout(resolve, 300));
    const ta = el.shadowRoot.querySelector('.ink-code-editing .ink-code-input');
    if (ta) {
      ta.focus();
      const offset = ta.value.indexOf('const codeLine18') + 'const codeLine18 = 18;'.length;
      ta.setSelectionRange(offset, offset);
    }
    const tocLine = doc.lineAt(doc.toString().indexOf('[TOC]'));
    const tableLine = doc.lineAt(doc.toString().indexOf('| 列A | 列B |'));
    return {
      st: sc.scrollTop,
      top: Math.round(view.coordsAtPos(view.state.selection.main.head)?.top ?? -1),
      tocH: Math.round(view.lineBlockAt(tocLine.from).height),
      tableH: Math.round(view.lineBlockAt(tableLine.from).height),
      fmH: Math.round(view.lineBlockAt(1).height),
      editing: !!ta,
      focus: ta ? el.shadowRoot.activeElement === ta : false,
      docLines: doc.lines,
    };
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  const codeAfter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const sc = view.scrollDOM;
    const doc = view.state.doc;
    const tocLine = doc.lineAt(doc.toString().indexOf('[TOC]'));
    const tableLine = doc.lineAt(doc.toString().indexOf('| 列A | 列B |'));
    const ta = el.shadowRoot.querySelector('.ink-code-editing .ink-code-input');
    return {
      st: sc.scrollTop,
      top: Math.round(view.coordsAtPos(view.state.selection.main.head)?.top ?? -1),
      tocH: Math.round(view.lineBlockAt(tocLine.from).height),
      tableH: Math.round(view.lineBlockAt(tableLine.from).height),
      fmH: Math.round(view.lineBlockAt(1).height),
      lineText: doc.lineAt(view.state.selection.main.head).text,
      docLines: doc.lines,
      stillEditing: !!ta,
    };
  });
  r.check(
    '激活代码块内回车：视口滚动位置与光标位置不跳到顶部',
    Math.abs(codeAfter.st - codeBefore.st) <= 2 &&
      codeAfter.docLines === codeBefore.docLines + 1 &&
      codeAfter.stillEditing &&
      codeAfter.top >= codeBefore.top &&
      codeAfter.top - codeBefore.top <= 60 &&
      codeAfter.top < 800,
    { before: codeBefore, after: codeAfter, scrollDelta: codeAfter.st - codeBefore.st },
  );
  r.check(
    '激活代码块内回车：上方屏幕外块级 Widget（属性卡片/TOC/表格）高度不塌陷',
    codeBefore.editing &&
      codeBefore.focus &&
      Math.abs(codeAfter.tocH - codeBefore.tocH) <= 2 &&
      Math.abs(codeAfter.tableH - codeBefore.tableH) <= 2 &&
      Math.abs(codeAfter.fmH - codeBefore.fmH) <= 2,
    {
      before: { editing: codeBefore.editing, focus: codeBefore.focus, toc: codeBefore.tocH, table: codeBefore.tableH, fm: codeBefore.fmH },
      after: { toc: codeAfter.tocH, table: codeAfter.tableH, fm: codeAfter.fmH },
    },
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
