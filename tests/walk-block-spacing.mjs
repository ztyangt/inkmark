import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 内容块上下间距 e2e：
 * - 实时预览中每一种内容块（标题、引用、标注、列表、任务、文件卡片、分割线、frontmatter、
 *   TOC、表格、代码块、公式块、Mermaid 图表）都有明确的上下间距；
 * - 间距通过 padding（或外层包装 padding）实现，块级元素纵向 margin 均为 0，不破坏 CodeMirror 高度图；
 * - 阅读模式中各类块同样具备非零的上下间距（margin/padding）。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
const DOC = [
  '---',
  'title: 间距测试',
  '---',
  '',
  '# 标题一',
  '',
  '## 二级标题',
  '',
  '段落内容。',
  '',
  '[TOC]',
  '',
  '| 列A | 列B |',
  '| --- | --- |',
  '| 1 | 2 |',
  '',
  '```js',
  'const a = 1;',
  '```',
  '',
  '$$',
  'E = mc^2',
  '$$',
  '',
  '```mermaid',
  'flowchart LR',
  '  A --> B',
  '```',
  '',
  '> [!note] 标注标题',
  '> 标注正文',
  '',
  '> 引用第一行',
  '> 引用第二行',
  '',
  '- 列表一',
  '- 列表二',
  '',
  '- [ ] 待办',
  '- [x] 完成',
  '',
  '---',
  '',
  '> [!FILE] [示例文件.pdf](https://example.com/a.pdf)',
  '',
  '结尾段落。',
  '',
].join('\n');

try {
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 700));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 400));
  }, DOC);

  const live = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const doc = view.state.doc;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const scrollToText = async (needle) => {
      const pos = doc.toString().indexOf(needle);
      if (pos < 0) return;
      const line = doc.lineAt(pos);
      const block = view.lineBlockAt(line.from);
      const sc = view.scrollDOM;
      sc.scrollTop += view.documentTop + block.top - (sc.getBoundingClientRect().top + 200);
      await wait(160);
    };
    const px = (value) => parseFloat(value) || 0;
    const check = async (needle, selector, topProp, bottomProp) => {
      await scrollToText(needle);
      const node = sr.querySelector(selector);
      if (!node) return { selector, missing: true };
      const cs = getComputedStyle(node);
      return {
        selector,
        present: true,
        marginTop: cs.marginTop,
        marginBottom: cs.marginBottom,
        top: px(cs[topProp]),
        bottom: px(cs[bottomProp]),
        topProp,
        bottomProp,
      };
    };
    const pad = (needle, selector, selectorBottom) => checkPair(needle, selector, selectorBottom);
    const checkPair = async (needle, topSelector, bottomSelector) => {
      await scrollToText(needle);
      const topNode = sr.querySelector(topSelector);
      const bottomNode = bottomSelector ? sr.querySelector(bottomSelector) : topNode;
      if (!topNode || !bottomNode) return { topSelector, bottomSelector, missing: true };
      const topCs = getComputedStyle(topNode);
      const bottomCs = getComputedStyle(bottomNode);
      return {
        topSelector,
        bottomSelector,
        present: true,
        top: px(topCs.paddingTop),
        bottom: px(bottomCs.paddingBottom),
        topNodeMarginTop: topCs.marginTop,
        bottomNodeMarginBottom: bottomCs.marginBottom,
      };
    };
    return {
      heading: await pad('## 二级标题', '.cm-line.ink-h2'),
      paragraph: await pad('段落内容。', '.cm-line.ink-paragraph-first', '.cm-line.ink-paragraph-last'),
      toc: await check('[TOC]', '.ink-toc-widget', 'paddingTop', 'paddingBottom'),
      tocInnerMargin: await check('[TOC]', '.ink-toc', 'marginTop', 'marginBottom'),
      table: await check('列A', '.ink-table-widget', 'paddingTop', 'paddingBottom'),
      code: await check('const a = 1;', '.ink-code-block-widget', 'paddingTop', 'paddingBottom'),
      codeCard: await check('const a = 1;', '.ink-code-widget', 'marginTop', 'marginBottom'),
      math: await check('E = mc^2', '.ink-math-block', 'paddingTop', 'paddingBottom'),
      mermaid: await check('flowchart LR', '.ink-mermaid-widget', 'paddingTop', 'paddingBottom'),
      callout: await pad('标注标题', '.cm-line.ink-callout-first', '.cm-line.ink-callout-last'),
      quote: await pad('引用第一行', '.cm-line.ink-blockquote-first', '.cm-line.ink-blockquote-last'),
      list: await check('列表一', '.cm-line.ink-list-line', 'paddingTop', 'paddingBottom'),
      task: await check('待办', '.cm-line.ink-task-line', 'paddingTop', 'paddingBottom'),
      hr: await check('示例文件.pdf', '.cm-line.ink-hr-line', 'paddingTop', 'paddingBottom'),
      file: await check('示例文件.pdf', '.cm-line.ink-file-line', 'paddingTop', 'paddingBottom'),
      frontmatter: await check('title: 间距测试', '.ink-frontmatter-widget', 'paddingTop', 'paddingBottom'),
    };
  });

  const hasSpacing = (item) => item && item.present && item.top > 0 && item.bottom > 0;
  const hasParagraphSpacing = live.paragraph?.present && live.paragraph.top > 0 && live.paragraph.bottom > 0;
  const noVerticalMargin = (item) => item && item.marginTop === '0px' && item.marginBottom === '0px';
  r.check(
    '实时预览：标题/引用/标注/列表/任务/文件/分割线均有上下间距',
    hasSpacing(live.heading) &&
      hasSpacing(live.callout) &&
      hasSpacing(live.quote) &&
      hasSpacing(live.list) &&
      hasSpacing(live.task) &&
      hasSpacing(live.hr) &&
      hasSpacing(live.file) &&
      hasSpacing(live.paragraph),
    { heading: live.heading, callout: live.callout, quote: live.quote, list: live.list, task: live.task, hr: live.hr, file: live.file, paragraph: live.paragraph },
  );
  r.check(
    '实时预览：正文段落首行/末行有上下间距（padding 实现）',
    hasParagraphSpacing &&
      live.paragraph.topNodeMarginTop === '0px' &&
      live.paragraph.bottomNodeMarginBottom === '0px',
    { paragraph: live.paragraph },
  );
  r.check(
    '实时预览：frontmatter/TOC/表格/代码/公式/图表均有上下间距',
    hasSpacing(live.frontmatter) &&
      hasSpacing(live.toc) &&
      hasSpacing(live.table) &&
      hasSpacing(live.code) &&
      hasSpacing(live.math) &&
      hasSpacing(live.mermaid),
    { frontmatter: live.frontmatter, toc: live.toc, table: live.table, code: live.code, math: live.math, mermaid: live.mermaid },
  );
  r.check(
    '块级 Widget 的纵向间距使用 padding 实现，margin 为 0（不破坏高度图）',
    noVerticalMargin(live.toc) &&
      noVerticalMargin(live.table) &&
      noVerticalMargin(live.code) &&
      noVerticalMargin(live.math) &&
      noVerticalMargin(live.mermaid) &&
      noVerticalMargin(live.frontmatter) &&
      live.tocInnerMargin.marginTop === '0px' &&
      live.tocInnerMargin.marginBottom === '0px' &&
      live.codeCard.marginTop === '0px' &&
      live.codeCard.marginBottom === '0px',
    { toc: live.toc, table: live.table, code: live.code, math: live.math, mermaid: live.mermaid, frontmatter: live.frontmatter, tocInnerMargin: live.tocInnerMargin, codeCard: live.codeCard },
  );

  // 阅读模式
  const reading = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading' });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    const px = (value) => parseFloat(value) || 0;
    const read = (selector) => {
      const node = host.querySelector(selector);
      if (!node) return { selector, missing: true };
      const cs = getComputedStyle(node);
      return {
        selector,
        present: true,
        top: px(cs.marginTop) + px(cs.paddingTop),
        bottom: px(cs.marginBottom) + px(cs.paddingBottom),
      };
    };
    return {
      p: read('p'),
      h2: read('h2'),
      quote: read('blockquote'),
      list: read('ul, ol'),
      table: read('table'),
      code: read('pre.ink-code-block:not(.ink-code-mermaid)'),
      toc: read('nav.ink-toc'),
      math: read('.ink-math-block'),
      diagram: read('.ink-mermaid, .ink-diagram, pre.ink-code-mermaid'),
      hr: read('hr'),
      file: read('.ink-file-card'),
      frontmatter: read('.ink-frontmatter'),
    };
  });
  const readingBad = Object.values(reading).filter((item) => !item.present || item.top <= 0 || item.bottom <= 0);
  r.check('阅读模式：各类内容块均有上下间距', readingBad.length === 0, { bad: readingBad, all: reading });

  // 文件块实时预览：卡片使用 inline-flex，不能与 widgetBuffer 形成额外空行盒导致上下间距过大
  const fileSpacing = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true });
    el.setValue(
      '> [!FILE] [A.pdf](https://example.com/a.pdf)\n\n> [!FILE] [B.xlsx](https://example.com/b.xlsx)\n\n> [!FILE] [C.docx](https://example.com/c.docx)\n\n结尾',
      false,
    );
    await new Promise((resolve) => setTimeout(resolve, 350));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const cards = [...el.shadowRoot.querySelectorAll('.ink-file-line .ink-file-card')];
    const lines = [...el.shadowRoot.querySelectorAll('.cm-line.ink-file-line')];
    const cardRects = cards.map((c) => c.getBoundingClientRect());
    const lineRects = lines.map((l) => l.getBoundingClientRect());
    const display = cards[0] ? getComputedStyle(cards[0]).display : null;
    return {
      cardCount: cards.length,
      display,
      extraHeights: lineRects.map((r, i) => Math.round((r.height - cardRects[i].height) * 10) / 10),
      gaps: cardRects.slice(1).map((r, i) => Math.round((r.top - cardRects[i].bottom) * 10) / 10),
      widths: cardRects.map((r) => Math.round(r.width)),
    };
  });
  r.check(
    '实时预览文件卡片为 inline-flex，无额外空行盒且上下间距紧凑',
    fileSpacing.cardCount === 3 &&
      fileSpacing.display === 'inline-flex' &&
      fileSpacing.extraHeights.every((h) => h >= 0 && h <= 20) &&
      fileSpacing.gaps.every((g) => g >= 0 && g <= 50),
    fileSpacing,
  );

  // 引用块：多行引用的左侧竖线必须连成整块，仅首行/末行外角有圆角，行间不能出现缺口
  const quoteContinuity = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true });
    el.setValue('> 第一行引用内容\n> 第二行引用内容\n> 第三行引用内容\n\n> 单行引用\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const lines = [...el.shadowRoot.querySelectorAll('.cm-line.ink-blockquote-line')];
    const radius = (line) => {
      const cs = getComputedStyle(line, '::before');
      return {
        tl: cs.borderTopLeftRadius,
        tr: cs.borderTopRightRadius,
        bl: cs.borderBottomLeftRadius,
        br: cs.borderBottomRightRadius,
      };
    };
    const rects = lines.map((l) => l.getBoundingClientRect());
    return {
      count: lines.length,
      classes: lines.map((l) => l.className),
      radii: lines.map(radius),
      bg: lines.map((l) => getComputedStyle(l).backgroundColor),
      contiguous: rects.slice(1).map((r, i) => Math.abs(r.top - rects[i].bottom) <= 0.5),
    };
  });
  const [q1, q2, q3, qSingle] = quoteContinuity.radii;
  r.check(
    '多行引用块左侧竖线连成整块：仅首尾行外角圆角、行间无缺口',
    quoteContinuity.count === 4 &&
      quoteContinuity.classes[0].includes('ink-blockquote-first') &&
      !quoteContinuity.classes[1].includes('ink-blockquote-first') &&
      !quoteContinuity.classes[1].includes('ink-blockquote-last') &&
      quoteContinuity.classes[2].includes('ink-blockquote-last') &&
      q1?.tl === '3px' &&
      q1?.bl === '0px' &&
      q2?.tl === '0px' &&
      q2?.bl === '0px' &&
      q2?.tr === '0px' &&
      q2?.br === '0px' &&
      q3?.tl === '0px' &&
      q3?.bl === '3px' &&
      qSingle?.tl === '3px' &&
      qSingle?.bl === '3px' &&
      quoteContinuity.contiguous.slice(0, 2).every(Boolean) &&
      quoteContinuity.contiguous[2] === false &&
      new Set(quoteContinuity.bg.slice(0, 3)).size === 1,
    quoteContinuity,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
