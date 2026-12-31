import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 光标定位对齐 e2e：
 * - 实时预览中的块级 Widget 不能有纵向 margin（CodeMirror 高度图不计入 Widget 纵向 margin，
 *   会导致其下方所有行点击/光标定位偏移——曾导致 [TOC] 之后的标题无法用鼠标定位光标）
 * - 点击 [TOC] 之后的各级标题（H2~H6）与正文行，光标必须落在被点击的行上
 * - 阅读模式下 .ink-toc 仍保留上下留白
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
try {
  const setup = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    el.configure({ mode: 'live', livePreview: true });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const doc = view.state.doc;
    const headings = [];
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i);
      if (/^#{2,6}\s/.test(line.text) && /标题|H[3-6]|行内格式|列表与任务/.test(line.text)) {
        headings.push({ line: i, text: line.text });
      }
    }
    // 滚动到 [TOC] 块位置，确保后续标题进入视口
    const tocLine = doc.line(17);
    const block = view.lineBlockAt(tocLine.from);
    view.scrollDOM.scrollTop = Math.max(0, block.top + 80);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { headingLines: headings.map((h) => h.line) };
  });

  // 逐级点击 [TOC] 后面的标题（取视口内可见的若干标题）
  const clickResults = [];
  for (const lineNo of setup.headingLines.slice(0, 8)) {
    const rect = await page.evaluate(async (n) => {
      const el = document.querySelector('ink-mark');
      const view = el.cmView;
      const sr = el.shadowRoot;
      const doc = view.state.doc;
      const line = doc.line(n);
      const block = view.lineBlockAt(line.from);
      // 将目标标题滚动到视口中部
      view.scrollDOM.scrollTop = Math.max(0, block.top - 240);
      await new Promise((resolve) => setTimeout(resolve, 180));
      const domLine = [...sr.querySelectorAll('.cm-line')].find((l) => {
        try {
          return l.getBoundingClientRect().height > 0 && doc.lineAt(view.posAtDOM(l, 0)).number === n;
        } catch {
          return false;
        }
      });
      if (!domLine) return null;
      const b = domLine.getBoundingClientRect();
      return { x: b.left + b.width * 0.35, y: b.top + b.height * 0.5, cls: domLine.className };
    }, lineNo);
    if (!rect) continue;
    await page.mouse.click(rect.x, rect.y);
    await page.waitForTimeout(70);
    const got = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const view = el.cmView;
      const head = view.state.selection.main.head;
      const ln = view.state.doc.lineAt(head);
      return { line: ln.number, from: ln.from, to: ln.to, head };
    });
    clickResults.push({ lineNo, got, cls: rect.cls });
  }
  r.check(
    '点击 [TOC] 之后的各级标题（H2~H6）光标落在被点击标题行',
    clickResults.length >= 4 && clickResults.every((item) => item.got.line === item.lineNo && item.got.head >= item.got.from && item.got.head <= item.got.to),
    clickResults,
  );

  // 检查 TOC 之后可见行的 DOM 位置与 CodeMirror 高度图完全对齐
  const alignment = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const sr = el.shadowRoot;
    const doc = view.state.doc;
    view.scrollDOM.scrollTop = 1200;
    await new Promise((resolve) => setTimeout(resolve, 300));
    const rows = [];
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
      rows.push({ lineNo, diff: Math.round((rect.top - (view.documentTop + block.top)) * 10) / 10 });
    }
    const tocLive = sr.querySelector('.cm-content .ink-toc');
    const liveStyle = tocLive ? getComputedStyle(tocLive) : null;
    const liveMarginTop = liveStyle?.marginTop;
    const liveMarginBottom = liveStyle?.marginBottom;
    el.configure({ mode: 'reading' });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const tocReading = sr.querySelector('.ink-reading-host .ink-toc');
    const readingStyle = tocReading ? getComputedStyle(tocReading) : null;
    el.configure({ mode: 'live' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    return {
      rows,
      liveMarginTop,
      liveMarginBottom,
      readingMarginTop: readingStyle?.marginTop,
      hasTocLive: Boolean(tocLive),
      hasTocReading: Boolean(tocReading),
    };
  });
  r.check(
    '实时预览 [TOC] 之后的可见行与 CodeMirror 高度图位置完全对齐',
    alignment.rows.length >= 5 && alignment.rows.every((row) => Math.abs(row.diff) <= 1),
    alignment.rows,
  );
  r.check(
    '实时预览 .ink-toc 纵向 margin 为 0（不破坏高度图），阅读模式仍保留上下留白',
    alignment.hasTocLive &&
      alignment.hasTocReading &&
      alignment.liveMarginTop === '0px' &&
      alignment.liveMarginBottom === '0px' &&
      alignment.readingMarginTop !== '0px',
    alignment,
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
