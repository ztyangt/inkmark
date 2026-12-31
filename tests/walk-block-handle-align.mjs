import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 块手柄左对齐 e2e：
 * - 所有块左侧悬浮的可拖拽手柄必须左对齐到同一列（与块类型/缩进无关）：
 *   固定位于左侧手柄槽位（--ink-handle-gutter）内距左缘 4px；
 * - 覆盖标题、段落、列表、任务、引用、标注、表格、代码块、公式、图表、分割线、文件卡片等；
 * - 标题手柄不得与标题折叠按钮重叠；刻度可见时不得与大纲刻度重叠。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const DOC = [
  '---',
  'title: 对齐测试',
  '---',
  '',
  '# 一级标题',
  '',
  '普通段落内容。',
  '',
  '## 二级标题',
  '',
  '[TOC]',
  '',
  '- 无序列表一',
  '- 无序列表二',
  '',
  '- [ ] 待办',
  '',
  '> 引用第一行',
  '> 引用第二行',
  '',
  '> [!note] 标注标题',
  '> 标注正文',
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
  '---',
  '',
  '> [!FILE] [示例.pdf](https://example.com/a.pdf)',
  '',
  '结尾段落。',
  '',
].join('\n');

try {
  const res = await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    el.configure({
      mode: 'live',
      livePreview: true,
      outline: true,
      outlineMode: 'left',
      outlineCollapsed: false,
      outlineRail: true,
      outlineRailSide: 'left',
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 700));
    const view = el.cmView;
    const scroller = view.scrollDOM;
    const maxScroll = scroller.scrollHeight;
    const samples = [];
    for (let top = 0; top <= maxScroll; top += 420) {
      scroller.scrollTop = top;
      await new Promise((resolve) => setTimeout(resolve, 140));
      for (const h of sr.querySelectorAll('.ink-block-handle')) {
        const rect = h.getBoundingClientRect();
        const line = h.dataset.line;
        if (line && !samples.some((s) => s.line === line)) {
          samples.push({
            line,
            left: Math.round(rect.left * 10) / 10,
            right: Math.round(rect.right * 10) / 10,
            top: Math.round(rect.top),
          });
        }
      }
    }
    const root = sr.querySelector('.ink-root');
    const csRoot = getComputedStyle(root);
    const contentRect = view.contentDOM.getBoundingClientRect();
    const gutter = parseFloat(csRoot.getPropertyValue('--ink-handle-gutter')) || 44;
    const expectedLeft = Math.round((contentRect.left - gutter + 4) * 10) / 10;
    // 标题手柄与折叠按钮间距
    scroller.scrollTop = 0;
    await new Promise((resolve) => setTimeout(resolve, 200));
    const headingLine = sr.querySelector('.cm-line.ink-h1');
    const headingFold = headingLine?.querySelector('.ink-heading-fold-btn');
    const headingHandle = [...sr.querySelectorAll('.ink-block-handle')].find((h) => h.dataset.line === '1');
    const headingGap =
      headingHandle && headingFold
        ? Math.round((headingFold.getBoundingClientRect().left - headingHandle.getBoundingClientRect().right) * 10) / 10
        : null;
    const rail = sr.querySelector('ink-outline-rail')?.shadowRoot?.querySelector('.outline-rail');
    const railRect = rail ? rail.getBoundingClientRect() : null;
    // 收集出现的块类型数量（仅断言覆盖到多类块即可）
    const lineTexts = view.state.doc.toString().split('\n');
    const sampledTexts = samples.map((s) => lineTexts[Number(s.line) - 1] ?? '');
    return {
      samples,
      expectedLeft,
      gutter,
      contentLeft: Math.round(contentRect.left * 10) / 10,
      headingGap,
      rail: railRect ? { right: Math.round(railRect.right * 10) / 10 } : null,
      sampledTexts,
    };
  }, DOC);

  const lefts = res.samples.map((s) => s.left);
  const maxDiff = lefts.length ? Math.max(...lefts) - Math.min(...lefts) : 999;
  r.check(
    '所有块的手柄左对齐到同一列（与块类型/缩进无关）',
    res.samples.length >= 8 && maxDiff <= 0.5 && lefts.every((v) => Math.abs(v - res.expectedLeft) <= 0.5),
    { expectedLeft: res.expectedLeft, maxDiff, samples: res.samples, sampledTexts: res.sampledTexts },
  );
  r.check(
    '标题手柄不与标题折叠按钮重叠',
    res.headingGap != null && res.headingGap >= 4,
    { headingGap: res.headingGap },
  );
  r.check(
    '手柄位于左侧槽位内且不与大纲刻度重叠',
    res.rail == null || res.expectedLeft > res.rail.right,
    { expectedLeft: res.expectedLeft, rail: res.rail },
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
