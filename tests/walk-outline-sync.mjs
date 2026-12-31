import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 光标/滚动与大纲章节联动 e2e：
 * - 光标进入某章节内容区时，大纲当前章节与章节刻度高亮同步到该章节
 * - 内容滚动使光标离开可视区域时，大纲跟随视口顶部可见章节
 * - 大纲列表较长时，当前高亮项自动滚动到可视区域内
 * - 阅读模式滚动时大纲同步高亮
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 820 } });
try {
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.configure({ outline: true, outlineMode: 'left', outlineCollapsed: false, outlineRail: true, outlineRailSide: 'left', mode: 'live' });
    const filler = (label) => Array.from({ length: 24 }, (_, i) => `${label} 段落 ${i + 1}：用于撑开文档高度以测试滚动联动。`).join('\n\n');
    const doc = [
      '# 第一章',
      '',
      filler('第一章'),
      '',
      '## 第一节',
      '',
      filler('第一节'),
      '',
      '# 第二章',
      '',
      filler('第二章'),
      '',
      '## 第二节',
      '',
      filler('第二节'),
    ].join('\n');
    el.setValue(doc, false);
    await wait(500);
  });

  const activeOutline = () =>
    page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      const active = [...sr.querySelector('ink-outline').shadowRoot.querySelectorAll('.outline-item.active')].map((b) => b.textContent);
      const railActive = [...sr.querySelector('ink-outline-rail').shadowRoot.querySelectorAll('.outline-rail-item.active')].map((e) => e.getAttribute('aria-label'));
      const view = el.cmView;
      const head = view.state.selection.main.head;
      const line = view.state.doc.lineAt(head);
      return { active, railActive, head, lineNo: line.number, scrollTop: view.scrollDOM.scrollTop };
    });

  // 1) 光标定位到「第二节」内容区
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const doc = view.state.doc.toString();
    const pos = doc.indexOf('第二节 段落 4');
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  const atSecond = await activeOutline();
  r.check('光标进入章节内容区时大纲高亮对应章节', JSON.stringify(atSecond.active) === JSON.stringify(['第二节']), atSecond);
  r.check('光标进入章节内容区时刻度高亮同步章节', JSON.stringify(atSecond.railActive) === JSON.stringify(['第二节']), atSecond);

  // 2) 光标移动到「第一章」
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const pos = view.state.doc.toString().indexOf('第一章 段落 3');
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  });
  await page.waitForTimeout(300);
  const atFirst = await activeOutline();
  r.check('光标回到第一章时大纲与刻度同步切换', JSON.stringify(atFirst.active) === JSON.stringify(['第一章']) && JSON.stringify(atFirst.railActive) === JSON.stringify(['第一章']), atFirst);

  // 3) 保持光标不动，向下滚动到第二章（光标离开可视区）
  const scrollResult = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const doc = view.state.doc.toString();
    const targetPos = doc.indexOf('# 第二章');
    const block = view.lineBlockAt(targetPos);
    view.scrollDOM.scrollTop = Math.max(0, block.top + 80);
    view.scrollDOM.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 350));
    return { targetPos, scrollTop: view.scrollDOM.scrollTop, cursorHead: view.state.selection.main.head };
  });
  const afterScroll = await activeOutline();
  r.check(
    '内容滚动且光标离开可视区时大纲跟随可见章节',
    JSON.stringify(afterScroll.active) === JSON.stringify(['第二章']) && JSON.stringify(afterScroll.railActive) === JSON.stringify(['第二章']),
    { afterScroll, scrollResult },
  );

  // 4) 光标仍在可视区内时轻微滚动，应以光标章节为准
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const doc = view.state.doc.toString();
    const pos = doc.indexOf('第二章 段落 5');
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  });
  await page.waitForTimeout(250);
  const beforeSmallScroll = await activeOutline();
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    view.scrollDOM.scrollTop += 40;
    view.scrollDOM.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  const afterSmallScroll = await activeOutline();
  r.check('光标仍在可视区时滚动不丢失光标章节联动', JSON.stringify(beforeSmallScroll.active) === JSON.stringify(['第二章']) && JSON.stringify(afterSmallScroll.active) === JSON.stringify(['第二章']), { beforeSmallScroll, afterSmallScroll });

  // 5) 长大纲：当前章节项自动滚入大纲可视区
  const longOutline = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const sections = Array.from({ length: 28 }, (_, i) => `## 章节 ${i + 1}\n\n${'内容 '.repeat(30)}\n`).join('\n');
    el.setValue(`# 总览\n\n${sections}`, false);
    await wait(450);
    const view = el.cmView;
    const pos = view.state.doc.toString().lastIndexOf('## 章节 28');
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    await wait(300);
    const outline = el.shadowRoot.querySelector('ink-outline').shadowRoot;
    const list = outline.querySelector('.outline-list');
    const active = outline.querySelector('.outline-item.active');
    const listRect = list.getBoundingClientRect();
    const itemRect = active?.getBoundingClientRect();
    return {
      activeText: active?.textContent,
      scrollTop: list.scrollTop,
      itemVisible: !!itemRect && itemRect.top >= listRect.top - 1 && itemRect.bottom <= listRect.bottom + 1,
    };
  });
  r.check('大纲当前项自动滚动保持在可视区', longOutline.activeText === '章节 28' && longOutline.scrollTop > 0 && longOutline.itemVisible, longOutline);

  // 6) 点击大纲项：实时预览内容自动滚动到视口内
  const clickScrollLive = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.configure({ mode: 'live' });
    await wait(250);
    const view = el.cmView;
    view.scrollDOM.scrollTop = 0;
    await wait(120);
    const outline = el.shadowRoot.querySelector('ink-outline').shadowRoot;
    const items = [...outline.querySelectorAll('.outline-item')];
    items[items.length - 1].click();
    await wait(350);
    const head = view.state.selection.main.head;
    const coords = view.coordsAtPos(head);
    const sc = view.scrollDOM.getBoundingClientRect();
    return { visible: !!coords && coords.top >= sc.top && coords.bottom <= sc.bottom, scrollTop: view.scrollDOM.scrollTop };
  });
  r.check('点击大纲项时实时预览内容自动滚动到视口内', clickScrollLive.visible && clickScrollLive.scrollTop > 0, clickScrollLive);

  // 7) 点击大纲项：阅读模式内容立即滚动到视口内
  const reading = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.configure({ mode: 'reading' });
    await wait(500);
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    host.scrollTop = 0;
    const outline = el.shadowRoot.querySelector('ink-outline').shadowRoot;
    const items = [...outline.querySelectorAll('.outline-item')];
    items[items.length - 1].click();
    await wait(120);
    const h2s = [...host.querySelectorAll('h2')];
    const target = h2s[h2s.length - 1];
    const rr = target?.getBoundingClientRect();
    const hr = host.getBoundingClientRect();
    const clickVisible = !!rr && rr.top >= hr.top && rr.top <= hr.bottom;
    host.scrollTop = Math.round(host.scrollHeight * 0.85);
    host.dispatchEvent(new Event('scroll'));
    await wait(300);
    const active = [...outline.querySelectorAll('.outline-item.active')].map((b) => b.textContent);
    el.configure({ mode: 'live' });
    await wait(250);
    return { active, clickVisible, targetTop: rr && Math.round(rr.top), hostTop: Math.round(hr.top), hostBottom: Math.round(hr.bottom) };
  });
  r.check('点击大纲项时阅读模式内容立即滚动到视口内', reading.clickVisible, reading);
  r.check('阅读模式滚动时大纲同步高亮', reading.active.length === 1 && reading.active[0] !== '总览', reading);

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
