import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 斜杠命令空模板 e2e：
 * - 所有带模板的斜杠命令插入后只保留必要的 Markdown 结构/定界符，不预填任何占位文字
 *   （如「标题」「列表项」「任务」「text」「code」「https://」「graph TD」「标题 1」等）；
 * - 光标落在便于直接输入的位置（标题/列表行尾、包裹格式内部、空表格首个数据单元格等）。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const wait = (ms) => page.waitForTimeout(ms);

const CASES = [
  { cmd: 'h1', doc: '# ', cursor: 2 },
  { cmd: 'h2', doc: '## ', cursor: 3 },
  { cmd: 'h3', doc: '### ', cursor: 4 },
  { cmd: 'bullet', doc: '- ', cursor: 2 },
  { cmd: 'ordered', doc: '1. ', cursor: 3 },
  { cmd: 'task', doc: '- [ ] ', cursor: 6 },
  { cmd: 'quote', doc: '> ', cursor: 2 },
  { cmd: 'callout', doc: '> [!note]\n> ', cursor: 12 },
  { cmd: 'code', doc: '```\n\n```', cursor: 4 },
  { cmd: 'math', doc: '$$\n\n$$', cursor: 3 },
  { cmd: 'mermaid', doc: '```mermaid\n\n```', cursor: 11 },
  { cmd: 'table', doc: '|  |  |\n| --- | --- |\n|  |  |', cursor: 24 },
  { cmd: 'link', doc: '[]()', cursor: 1 },
  { cmd: 'wikilink', doc: '[[]]', cursor: 2 },
  { cmd: 'image', doc: '![]()', cursor: 2 },
  { cmd: 'bold', doc: '****', cursor: 2 },
  { cmd: 'italic', doc: '**', cursor: 1 },
  { cmd: 'highlightSlash', doc: '====', cursor: 2 },
  { cmd: 'strikeSlash', doc: '~~~~', cursor: 2 },
  { cmd: 'inlineCode', doc: '``', cursor: 1 },
  { cmd: 'hr', doc: '---\n', cursor: 4 },
];

try {
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'live',
      livePreview: true,
      titleBlock: false,
      abstractBlock: false,
      customCss: '',
      readonly: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
  });

  const results = [];
  for (const c of CASES) {
    await page.evaluate(async () => {
      const el = document.querySelector('ink-mark');
      el.setValue('', false);
      await new Promise((resolve) => setTimeout(resolve, 60));
      el.cmView.focus();
      el.cmView.dispatch({ selection: { anchor: 0 } });
    });
    await page.keyboard.type(`/${c.cmd}`);
    await wait(110);
    await page.keyboard.press('Enter');
    await wait(140);
    const got = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      return {
        doc: el.cmView.state.doc.toString(),
        cursor: el.cmView.state.selection.main.head,
        slashLeft: el.cmView.state.doc.toString().startsWith('/'),
      };
    });
    results.push({ cmd: c.cmd, expected: c.doc, expectedCursor: c.cursor, ...got });
  }

  const failures = results.filter((x) => x.doc !== x.expected || x.cursor !== x.expectedCursor || x.slashLeft);
  r.check(
    '所有斜杠命令插入空模板：无预填占位内容（标题/列表项/text/code/url/graph TD/表格标题等）',
    failures.length === 0 && results.length === CASES.length,
    failures.slice(0, 6),
  );
  r.check(
    '斜杠命令插入后光标位于可直接输入的位置',
    results.every((x) => x.cursor === x.expectedCursor),
    failures.filter((x) => x.cursor !== x.expectedCursor).slice(0, 6),
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
