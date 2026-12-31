import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 阅读模式脚注相互跳转定位 e2e：
 * - 点击正文脚注引用（#fn1）滚动到脚注定义，脚注条目顶部应停在阅读区顶部约 24px 处；
 * - 点击脚注回链（#fnref1）滚动回正文引用，引用位置同样精确停在阅读区顶部约 24px 处（或文档顶部边界内）；
 * - 标题/摘要区位于阅读区上方时也不能把它们的偏移算入滚动目标（不能使用元素 offsetTop）；
 * - 同一文档内其他页内锚点（如 [TOC] 标题链接）同样使用相同的定位逻辑。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const wait = (ms) => page.waitForTimeout(ms);

const intro = Array.from({ length: 10 }, (_, i) => `第 ${i + 1} 段正文，用于制造足够的滚动空间。`).join('\n\n');
const outro = Array.from({ length: 12 }, (_, i) => `后续段落 ${i + 1}，让脚注区域下方仍有滚动余量。`).join('\n\n');
const footnotes = Array.from(
  { length: 40 },
  (_, i) => `[^${i + 1}]: 第 ${i + 1} 条脚注内容，用于验证脚注引用与回链跳转定位精度。`,
).join('\n\n');
const allRefs = Array.from({ length: 40 }, (_, i) => `[^${i + 1}]`).join(' ');
const DOC = `# 脚注测试\n\n${intro}\n\n正文中引用第一条脚注[^1]，并同时引用第二条脚注[^2]。\n\n其余脚注引用：${allRefs}\n\n${outro}\n\n${footnotes}`;

try {
  await page.evaluate(
    async (doc) => {
      const el = document.querySelector('ink-mark');
      el.configure({
        mode: 'reading',
        titleBlock: true,
        title: '脚注跳转测试标题',
        abstractBlock: true,
        abstract: '用于验证标题与摘要区域存在时脚注跳转仍然精准。',
        abstractCollapsed: false,
        customCss: '',
      });
      el.setValue(doc, false);
      await new Promise((resolve) => setTimeout(resolve, 950));
      const host = el.shadowRoot.querySelector('.ink-reading-host');
      host.scrollTo({ top: 0, behavior: 'instant' });
      host.dispatchEvent(new Event('scroll'));
      await new Promise((resolve) => setTimeout(resolve, 200));
    },
    DOC,
  );

  const anchorRects = async (selector) =>
    page.evaluate((sel) => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const host = sr.querySelector('.ink-reading-host');
      const target = host.querySelector(sel);
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      return { x: rect.left + Math.min(rect.width / 2, 40), y: rect.top + rect.height / 2, width: rect.width, height: rect.height };
    }, selector);

  const snap = () =>
    page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const host = sr.querySelector('.ink-reading-host');
      const hostRect = host.getBoundingClientRect();
      const fn = host.querySelector('#fn1');
      const ref = host.querySelector('#fnref1');
      const rel = (node) => {
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return { top: Math.round((rect.top - hostRect.top) * 10) / 10, bottom: Math.round((rect.bottom - hostRect.top) * 10) / 10 };
      };
      return {
        scrollTop: Math.round(host.scrollTop * 10) / 10,
        maxScroll: Math.round((host.scrollHeight - host.clientHeight) * 10) / 10,
        hostTop: Math.round(hostRect.top * 10) / 10,
        fnRel: rel(fn),
        refRel: rel(ref),
        abstractHidden: sr.querySelector('.ink-abstract-block').hidden,
      };
    });

  // 1) 点击正文脚注引用 -> 跳转到脚注定义（定位到阅读区顶部 24px 处）
  const refPoint = await anchorRects('#fnref1');
  await page.mouse.click(refPoint.x, refPoint.y);
  await wait(1000);
  const atFootnote = await snap();
  r.check(
    '点击脚注引用跳转到脚注定义：条目顶部精确停在阅读区顶部约 24px 处',
    atFootnote.scrollTop > 0 &&
      atFootnote.fnRel &&
      Math.abs(atFootnote.fnRel.top - 24) <= 3 &&
      atFootnote.scrollTop < atFootnote.maxScroll - 5,
    { refPoint, atFootnote },
  );

  // 2) 点击脚注回链 -> 跳回正文脚注引用（同样精确到 24px）
  const backPoint = await anchorRects('#fn1 .footnote-backref');
  await page.mouse.click(backPoint.x, backPoint.y);
  await wait(1000);
  const atRef = await snap();
  r.check(
    '点击脚注回链跳回正文引用：引用顶部精确停在阅读区顶部约 24px 处',
    atRef.scrollTop > 0 &&
      atRef.refRel &&
      Math.abs(atRef.refRel.top - 24) <= 3 &&
      atRef.scrollTop < atRef.maxScroll - 5,
    { backPoint, atRef },
  );

  // 3) 第二条脚注同样可精确跳转
  const ref2Point = await anchorRects('#fnref2');
  await page.mouse.click(ref2Point.x, ref2Point.y);
  await wait(1000);
  const atFootnote2 = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const host = sr.querySelector('.ink-reading-host');
    const target = host.querySelector('#fn2');
    const rect = target.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    return {
      relTop: Math.round((rect.top - hostRect.top) * 10) / 10,
      scrollTop: Math.round(host.scrollTop * 10) / 10,
      maxScroll: Math.round((host.scrollHeight - host.clientHeight) * 10) / 10,
    };
  });
  r.check(
    '第二条脚注引用同样精确跳转到脚注定义',
    atFootnote2.scrollTop > 0 && Math.abs(atFootnote2.relTop - 24) <= 3 && atFootnote2.scrollTop < atFootnote2.maxScroll - 5,
    { ref2Point, atFootnote2 },
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
