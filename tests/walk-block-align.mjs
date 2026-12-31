import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 内容块光标定位对齐 e2e：
 * 覆盖实时预览中的全部块级内容类型——frontmatter、[TOC]、表格、代码块、公式块、Mermaid 图表、
 * 折叠标题（折叠章节 Widget）、引用 / Callout（含折叠）、列表 / 任务、分割线、文件卡片，
 * 以及代码块激活态、公式/图表源码钉住态：
 * - 块级 Widget 根节点纵向 margin 必须为 0，且根节点必须是块级盒（不能是 inline / inline-flex，
 *   否则匿名行盒会撑高实际行盒，导致高度图与 DOM 偏移、下方内容点击错位）
 * - 所有可见行的 DOM 顶部与 CodeMirror 高度图对齐（误差 ≤ 1px）
 * - 点击各类内容块之后的段落 / 标题，光标必须落在被点击的行
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
try {
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.configure({ mode: 'live', livePreview: true });
    const doc = [
      '---',
      'title: 测试文档',
      'tags: [a, b]',
      '---',
      '',
      '# 一级标题',
      '',
      '开头段落',
      '',
      '## 目录',
      '',
      '[TOC]',
      '',
      '## 表格',
      '',
      '| 列A | 列B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '表格后段落',
      '',
      '## 代码',
      '',
      '```js',
      'const a = 1;',
      'console.log(a);',
      '```',
      '',
      '代码后段落',
      '',
      '## 公式',
      '',
      '$$',
      'E = mc^2',
      '$$',
      '',
      '公式后段落',
      '',
      '## 图表',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```',
      '',
      '图表后段落',
      '',
      '## 折叠标题',
      '',
      '折叠内容一',
      '',
      '折叠内容二',
      '',
      '## 折叠后标题',
      '',
      '## 引用与 Callout',
      '',
      '> 引用内容',
      '',
      '> [!TIP] 提示标题',
      '> 提示正文',
      '',
      '> [!tip]- 折叠提示',
      '> 默认折叠正文',
      '',
      '引用后段落',
      '',
      '## 列表与任务',
      '',
      '- 项目一',
      '- 项目二',
      '',
      '- [ ] 待办',
      '- [x] 已完成',
      '',
      '列表后段落',
      '',
      '---',
      '',
      '分割线后段落',
      '',
      '## 文件卡片',
      '',
      '> [!FILE] [示例文件.pdf](https://example.com/a.pdf)',
      '',
      '文件块后段落',
      '',
      '行内公式 $a^2+b^2=c^2$ 与 [[双链]] 与 ==高亮==。',
      '',
      '最后段落',
      '',
    ].join('\n');
    el.setValue(doc, false);
    await wait(800);
  });

  const audit = () =>
    page.evaluate(async () => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const view = el.cmView;
      const doc = view.state.doc;
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const issues = [];
      const widgetRoots = {};
      const scroller = view.scrollDOM;
      const maxScroll = scroller.scrollHeight;
      for (let top = 0; top <= maxScroll; top += 420) {
        scroller.scrollTop = top;
        await wait(90);
        for (const l of sr.querySelectorAll('.cm-line')) {
          const rect = l.getBoundingClientRect();
          if (rect.bottom < 110 || rect.top > 865) continue;
          let lineNo = null;
          try {
            lineNo = doc.lineAt(view.posAtDOM(l, 0)).number;
          } catch {
            /* ignore */
          }
          if (!lineNo) continue;
          const line = doc.line(lineNo);
          const block = view.lineBlockAt(line.from);
          const diff = Math.round((rect.top - (view.documentTop + block.top)) * 10) / 10;
          if (Math.abs(diff) > 1) issues.push({ lineNo, diff, text: line.text.slice(0, 18) });
        }
        for (const child of view.contentDOM.children) {
          if (child.classList.contains('cm-line')) continue;
          const rect = child.getBoundingClientRect();
          if (rect.bottom < 110 || rect.top > 865) continue;
          const key = child.className.split(' ').slice(0, 2).join(' ');
          const cs = getComputedStyle(child);
          widgetRoots[key] = {
            display: cs.display,
            marginTop: cs.marginTop,
            marginBottom: cs.marginBottom,
          };
        }
      }
      return { issues: issues.slice(0, 12), issueCount: issues.length, widgetRoots };
    });

  const clickText = async (text) => {
    const info = await page.evaluate(async (needle) => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const view = el.cmView;
      const doc = view.state.doc;
      const pos = doc.toString().indexOf(needle);
      if (pos < 0) return null;
      const line = doc.lineAt(pos);
      const block = view.lineBlockAt(line.from);
      const sc = view.scrollDOM;
      const desiredTop = sc.getBoundingClientRect().top + 180;
      const currentTop = view.documentTop + block.top;
      sc.scrollTop += currentTop - desiredTop;
      await new Promise((resolve) => setTimeout(resolve, 160));
      const domLine = [...sr.querySelectorAll('.cm-line')].find((l) => {
        try {
          return doc.lineAt(view.posAtDOM(l, 0)).number === line.number;
        } catch {
          return false;
        }
      });
      if (!domLine) return null;
      const rect = domLine.getBoundingClientRect();
      return { x: rect.left + Math.min(120, rect.width * 0.4), y: rect.top + rect.height / 2, expected: line.number };
    }, text);
    if (!info) return { expected: null, got: null };
    await page.mouse.click(info.x, info.y);
    await page.waitForTimeout(80);
    const got = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const view = el.cmView;
      const ln = view.state.doc.lineAt(view.state.selection.main.head);
      return { line: ln.number, text: ln.text };
    });
    return { expected: info.expected, got };
  };

  // 1) 各类内容块之后点击标题 / 段落，光标必须落在对应行
  const markers = ['表格后段落', '代码后段落', '公式后段落', '图表后段落', '折叠后标题', '引用后段落', '列表后段落', '分割线后段落', '文件块后段落', '最后段落'];
  const clickFailures = [];
  for (const text of markers) {
    const result = await clickText(text);
    if (!result.expected || result.got.line !== result.expected) clickFailures.push({ text, ...result });
  }
  r.check('点击各类内容块之后的段落/标题，光标落在被点击行', clickFailures.length === 0, clickFailures);

  // 2) 默认态：全部行与高度图对齐，块级 Widget 根节点 margin 为 0 且为块级盒
  const base = await audit();
  r.check('默认态：全部内容块行位置与 CodeMirror 高度图对齐', base.issueCount === 0, base.issues);
  const widgetKeys = Object.keys(base.widgetRoots);
  const badWidgets = Object.entries(base.widgetRoots).filter(
    ([, info]) => info.marginTop !== '0px' || info.marginBottom !== '0px' || info.display.startsWith('inline'),
  );
  r.check(
    '全部块级 Widget（frontmatter/TOC/表格/代码/公式/图表）为块级盒且纵向 margin 为 0',
    widgetKeys.length >= 6 && badWidgets.length === 0,
    { widgetKeys, badWidgets },
  );

  // 3) 折叠标题后：折叠章节 Widget 为块级盒且不偏移后续行，点击折叠后标题正确
  const foldInfo = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const doc = view.state.doc;
    const pos = doc.toString().indexOf('## 折叠标题');
    const line = doc.lineAt(pos);
    const block = view.lineBlockAt(line.from);
    const sc = view.scrollDOM;
    sc.scrollTop += view.documentTop + block.top - (sc.getBoundingClientRect().top + 160);
    await new Promise((resolve) => setTimeout(resolve, 180));
    const btn = [...sr.querySelectorAll('.ink-heading-fold-btn')].find((b) => b.closest('.cm-line')?.textContent.includes('折叠标题'));
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (foldInfo) {
    await page.mouse.click(foldInfo.x, foldInfo.y);
    await page.waitForTimeout(260);
  }
  const foldedWidget = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const btn = el.shadowRoot.querySelector('.ink-heading-fold-ellipsis');
    if (!btn) return null;
    const cs = getComputedStyle(btn);
    return { display: cs.display, marginTop: cs.marginTop, marginBottom: cs.marginBottom, text: btn.textContent };
  });
  const folded = await audit();
  const foldedClick = await clickText('折叠后标题');
  r.check(
    '折叠章节后：所有行仍与高度图对齐，折叠 Widget 为块级盒且无纵向偏移',
    folded.issueCount === 0 &&
      foldedWidget &&
      foldedWidget.display === 'flex' &&
      foldedWidget.marginTop === '0px' &&
      foldedWidget.marginBottom === '0px' &&
      foldedClick.got?.line === foldedClick.expected,
    { issues: folded.issues, foldedWidget, foldedClick },
  );

  // 4) 图表「源码」钉住态：预览 Widget 对齐，点击图表后段落正确
  const diagramHover = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const doc = view.state.doc;
    const line = doc.lineAt(doc.toString().indexOf('```mermaid'));
    const block = view.lineBlockAt(line.from);
    const sc = view.scrollDOM;
    sc.scrollTop += view.documentTop + block.top - (sc.getBoundingClientRect().top + 160);
    await new Promise((resolve) => setTimeout(resolve, 220));
    const widget = sr.querySelector('.ink-mermaid-widget');
    if (!widget) return null;
    const rect = widget.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (diagramHover) {
    await page.mouse.move(diagramHover.x, diagramHover.y);
    await page.waitForTimeout(350);
    const sourceBtn = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const btn = el.shadowRoot.querySelector('.ink-diagram-source');
      if (!btn) return null;
      const rect = btn.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });
    if (sourceBtn) {
      await page.mouse.click(sourceBtn.x, sourceBtn.y);
      await page.waitForTimeout(900);
    }
  }
  const pinnedDiagram = await audit();
  const pinnedDiagramClick = await clickText('图表后段落');
  r.check(
    '图表源码钉住态：预览 Widget 对齐且点击下方段落正确',
    Boolean(pinnedDiagram.widgetRoots['ink-diagram ink-diagram-preview']) &&
      pinnedDiagram.widgetRoots['ink-diagram ink-diagram-preview'].marginTop === '0px' &&
      pinnedDiagram.issueCount === 0 &&
      pinnedDiagramClick.got?.line === pinnedDiagramClick.expected,
    { widget: pinnedDiagram.widgetRoots['ink-diagram ink-diagram-preview'], issues: pinnedDiagram.issues, click: pinnedDiagramClick },
  );

  // 5) 公式「源码」钉住态：预览 Widget 对齐，点击公式后段落正确
  const mathSource = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const doc = view.state.doc;
    const line = doc.lineAt(doc.toString().indexOf('$$'));
    const block = view.lineBlockAt(line.from);
    const sc = view.scrollDOM;
    sc.scrollTop += view.documentTop + block.top - (sc.getBoundingClientRect().top + 160);
    await new Promise((resolve) => setTimeout(resolve, 220));
    const btn = sr.querySelector('.ink-math-source-toggle');
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (mathSource) {
    await page.mouse.click(mathSource.x, mathSource.y);
    await page.waitForTimeout(350);
  }
  const pinnedMath = await audit();
  const pinnedMathClick = await clickText('公式后段落');
  r.check(
    '公式源码钉住态：预览 Widget 对齐且点击下方段落正确',
    pinnedMath.issueCount === 0 && pinnedMathClick.got?.line === pinnedMathClick.expected,
    { issues: pinnedMath.issues, click: pinnedMathClick },
  );

  // 6) 代码块激活编辑态：对齐不受影响，点击代码后段落正确
  const codeClick = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const doc = view.state.doc;
    const line = doc.lineAt(doc.toString().indexOf('```js'));
    const block = view.lineBlockAt(line.from);
    const sc = view.scrollDOM;
    sc.scrollTop += view.documentTop + block.top - (sc.getBoundingClientRect().top + 160);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const code = sr.querySelector('.ink-code-widget');
    if (!code) return null;
    const rect = code.getBoundingClientRect();
    return { x: rect.left + 60, y: rect.top + 40 };
  });
  if (codeClick) {
    await page.mouse.click(codeClick.x, codeClick.y);
    await page.waitForTimeout(300);
  }
  const activeCode = await audit();
  const activeCodeClick = await clickText('代码后段落');
  r.check(
    '代码块激活编辑态：所有行仍对齐且点击代码后段落正确',
    activeCode.issueCount === 0 && activeCodeClick.got?.line === activeCodeClick.expected,
    { issues: activeCode.issues, click: activeCodeClick },
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
