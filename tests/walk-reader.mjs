import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 纯展示阅读器 reader 入口 e2e：
 * - 动态按需加载 `inkmark-editor/reader`，传入 Markdown 内容纯展示（不加载编辑器 UI）
 * - 可选实时联动大纲：滚动激活、点击跳转、内部滚动容器与事件
 * - 大纲样式灵活可定制：CSS 变量、::part()、customCss/addStyle、outline.render、slot="outline"、自定义主题
 * - 大文档分块渐进渲染复用阅读模式流程
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const readerModulePath = `/@fs${process.cwd().replace(/\\/g, '/')}/src/reader/index.ts`;

try {
  await page.evaluate(async (modulePath) => {
    const mod = await import(modulePath);
    window.__readerMod = mod;
    const wrap = document.createElement('div');
    wrap.id = 'reader-e2e-wrap';
    wrap.style.cssText = 'width:1080px;margin:10px auto;';
    document.body.appendChild(wrap);
  }, readerModulePath);

  const first = await page.evaluate(async () => {
    const mod = window.__readerMod;
    const md = `# 阅读器演示

第一段正文，包含 **加粗**、*斜体*、\`行内代码\` 与 [跳转第二节](#section-2)。

> [!TIP] 提示
> 这是一个标注块。

## Section 1

${Array.from({ length: 18 }, (_, i) => `第 ${i + 1} 段正文内容，用于滚动测试。`).join('\n\n')}

## Section 2

${Array.from({ length: 18 }, (_, i) => `第二节第 ${i + 1} 段正文内容。`).join('\n\n')}

\`\`\`js
const answer = 42;
\`\`\`

| A | B |
| --- | --- |
| 1 | 2 |
`;
    window.__readerMd = md;
    const events = { render: 0, outline: [], click: [] };
    const reader = mod.createReader('#reader-e2e-wrap', {
      content: md,
      theme: 'ink-theme-default',
      outline: { enabled: true, scrollBehavior: 'auto' },
      onOutlineChange: (heading, index) => events.outline.push({ text: heading?.text ?? null, index }),
      onHeadingClick: (heading, index) => events.click.push({ text: heading.text, index }),
    });
    reader.addEventListener('ink:render', () => events.render++);
    reader.addEventListener('ink:outline-change', (e) => events.outline.push({ text: e.detail.heading?.text ?? null, index: e.detail.index }));
    reader.addEventListener('ink:heading-click', (e) => events.click.push({ text: e.detail.heading.text, index: e.detail.index }));
    await reader.whenRendered();
    await new Promise((resolve) => setTimeout(resolve, 120));

    const sr = reader.shadowRoot;
    const content = sr.querySelector('.ink-reader-content');
    const outline = sr.querySelector('.ink-reader-outline');
    const items = [...sr.querySelectorAll('.ink-reader-outline-item')];
    const headings = reader.getHeadings();
    const initial = {
      tag: reader.tagName,
      headingTexts: headings.map((h) => h.text),
      headingLevels: headings.map((h) => h.level),
      items: items.map((b) => ({ text: b.textContent, level: b.dataset.level, part: b.getAttribute('part'), active: b.classList.contains('is-active') })),
      hasCode: !!content.querySelector('pre.ink-code-block'),
      hasCodeCopy: !!content.querySelector('.ink-code-copy'),
      hasTable: !!content.querySelector('table'),
      hasCallout: !!content.querySelector('blockquote.ink-callout'),
      hasEditor: !!sr.querySelector('.cm-editor'),
      editorInPage: !!document.querySelector('ink-mark'),
      outlineHidden: outline.hidden,
      events,
      active: reader.getActiveHeading()?.text,
      activeIndex: reader.getActiveHeadingIndex(),
    };

    // 固定高度 → 内部滚动，滚动激活大纲
    reader.style.setProperty('--ink-reader-height', '420px');
    content.style.scrollBehavior = 'auto';
    await new Promise((resolve) => setTimeout(resolve, 60));
    content.scrollTop = content.scrollHeight;
    content.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))));
    await new Promise((resolve) => setTimeout(resolve, 80));
    const afterScroll = {
      scrollable: content.scrollHeight > content.clientHeight,
      scrollTop: content.scrollTop,
      active: reader.getActiveHeading()?.text,
      activeOutline: sr.querySelector('.ink-reader-outline-item.is-active')?.textContent,
      activePart: sr.querySelector('.ink-reader-outline-item.is-active')?.getAttribute('part'),
    };

    // 点击第二个大纲项跳转
    items[1].click();
    await new Promise((resolve) => setTimeout(resolve, 120));
    const afterClick = {
      active: reader.getActiveHeading()?.text,
      scrollTop: content.scrollTop,
      clicked: events.click.slice(-1)[0],
      activeText: sr.querySelector('.ink-reader-outline-item.is-active')?.textContent,
    };
    return { initial, afterScroll, afterClick, events };
  });

  r.check('纯展示阅读器动态加载并渲染 Markdown 内容（无编辑器 UI）', first.initial.tag === 'INK-MARK-READER' && first.initial.hasCode && first.initial.hasCodeCopy && first.initial.hasTable && first.initial.hasCallout, first.initial);
  r.check('纯展示阅读器不加载 CodeMirror 编辑器 DOM', first.initial.hasEditor === false && first.initial.editorInPage === true, first.initial);
  r.check(
    '阅读器提取标题并生成内置大纲项（含层级、part 与初始激活态）',
    first.initial.headingTexts.length === 3 &&
      first.initial.headingTexts[0] === '阅读器演示' &&
      first.initial.headingTexts[1] === 'Section 1' &&
      first.initial.headingTexts[2] === 'Section 2' &&
      first.initial.items.length === 3 &&
      first.initial.items[0].part.includes('outline-item-active') &&
      first.initial.items[0].active === true &&
      first.initial.items[1].level === '2',
    first.initial,
  );
  r.check('渲染完成事件与 onRender/render 回调触发', first.initial.events.render >= 1, first.events);
  r.check('阅读器内部滚动容器滚动时实时联动大纲激活项', first.afterScroll.scrollable && first.afterScroll.scrollTop > 500 && first.afterScroll.active === 'Section 2' && first.afterScroll.activeOutline === 'Section 2' && first.afterScroll.activePart.includes('outline-item-active'), first.afterScroll);
  r.check('点击大纲项滚动到对应标题并触发 heading-click 回调', first.afterClick.active === 'Section 1' && first.afterClick.activeText === 'Section 1' && first.afterClick.clicked?.text === 'Section 1', first.afterClick);

  const styling = await page.evaluate(async () => {
    const reader = document.querySelector('#reader-e2e-wrap ink-mark-reader');
    const sr = reader.shadowRoot;
    const content = sr.querySelector('.ink-reader-content');
    const outline = sr.querySelector('.ink-reader-outline');
    // 页面级 ::part() 定制
    const pageStyle = document.createElement('style');
    pageStyle.textContent = `
      #reader-e2e-wrap ink-mark-reader::part(outline) { background-color: rgb(230, 240, 255); padding: 12px; }
      #reader-e2e-wrap ink-mark-reader::part(outline-item) { letter-spacing: 0.5px; }
      #custom-reader-theme { --ink-primary: rgb(220, 38, 38); --ink-reader-outline-item-active-color: rgb(220, 38, 38); }
      .my-custom-outline { display: grid; gap: 4px; }
      .my-custom-outline button { color: rgb(20, 80, 200); background: transparent; border: 0; text-align: left; }
    `;
    document.head.appendChild(pageStyle);
    reader.style.setProperty('--ink-reader-outline-width', '200px');
    reader.style.setProperty('--ink-reader-outline-indent', '24px');
    // customCss 内部类选择器定制
    reader.configure({ customCss: '.ink-reader-outline-item { font-size: 17px; }' });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const csOutline = getComputedStyle(outline);
    const item = sr.querySelector('.ink-reader-outline-item');
    const itemCs = getComputedStyle(item);
    const level2 = sr.querySelector('.ink-reader-outline-item[data-level="2"]');
    const after = {
      outlineBg: csOutline.backgroundColor,
      outlinePad: csOutline.paddingTop,
      outlineWidth: Math.round(outline.getBoundingClientRect().width),
      itemFont: itemCs.fontSize,
      itemSpacing: itemCs.letterSpacing,
      itemIndent: getComputedStyle(level2).paddingLeft,
    };
    // addStyle 追加并卸载
    const off = reader.addStyle('.ink-reader-outline-item { text-transform: uppercase; color: rgb(1, 2, 3); }');
    await new Promise((resolve) => setTimeout(resolve, 220));
    const addedColor = getComputedStyle(item).color;
    off();
    await new Promise((resolve) => setTimeout(resolve, 220));
    const removedColor = getComputedStyle(item).color;
    // 自定义主题（全局 CSS 变量继承进 Shadow DOM）
    reader.id = 'custom-reader-theme';
    reader.configure({ theme: 'custom-reader-theme' });
    await new Promise((resolve) => setTimeout(resolve, 220));
    const activeItem = sr.querySelector('.ink-reader-outline-item.is-active');
    const theme = {
      hostClass: reader.classList.contains('custom-reader-theme'),
      shellClass: sr.querySelector('.ink-reader-shell').classList.contains('custom-reader-theme'),
      activeColor: activeItem ? getComputedStyle(activeItem).color : null,
      primary: getComputedStyle(reader).getPropertyValue('--ink-primary').trim(),
    };
    // 右侧大纲模式
    reader.configure({ outline: { enabled: true, mode: 'right', scrollBehavior: 'auto' } });
    await new Promise((resolve) => setTimeout(resolve, 40));
    const contentRect = content.getBoundingClientRect();
    const outlineRect = outline.getBoundingClientRect();
    const mode = {
      attr: sr.querySelector('.ink-reader-shell').dataset.outlineMode,
      outlineOnRight: outlineRect.left >= contentRect.right - 1,
    };
    return { after, addedColor, removedColor, theme, mode };
  });
  r.check(
    '大纲样式可由 CSS 变量与页面 ::part() 定制',
    styling.after.outlineBg === 'rgb(230, 240, 255)' &&
      styling.after.outlinePad === '12px' &&
      Math.abs(styling.after.outlineWidth - 200) <= 2 &&
      styling.after.itemSpacing === '0.5px' &&
      styling.after.itemIndent === '34px',
    styling.after,
  );
  r.check('大纲样式可由 customCss 内部类选择器定制', styling.after.itemFont === '17px', styling.after);
  r.check(
    'addStyle 可追加并卸载自定义样式',
    styling.addedColor === 'rgb(1, 2, 3)' && styling.removedColor !== 'rgb(1, 2, 3)',
    styling,
  );
  r.check(
    '自定义主题 class 同步宿主与内部根并继承自定义变量',
    styling.theme.hostClass && styling.theme.shellClass && styling.theme.activeColor === 'rgb(220, 38, 38)',
    styling.theme,
  );
  r.check('大纲支持右侧模式并正确排布在内容右侧', styling.mode.attr === 'right' && styling.mode.outlineOnRight, styling.mode);

  const custom = await page.evaluate(async () => {
    const reader = document.querySelector('#reader-e2e-wrap ink-mark-reader');
    const sr = reader.shadowRoot;
    const content = sr.querySelector('.ink-reader-content');
    content.style.scrollBehavior = 'auto';
    let renders = 0;
    let lastCtx = null;
    reader.configure({
      outline: {
        enabled: true,
        mode: 'left',
        scrollBehavior: 'auto',
        render: (ctx) => {
          renders++;
          lastCtx = { headings: ctx.headings.map((h) => h.text), activeIndex: ctx.activeIndex, activeText: ctx.activeHeading?.text ?? null, contentLen: ctx.content.length, hasReader: ctx.reader === reader };
          window.__customSelect = ctx.select;
          const nav = document.createElement('nav');
          nav.className = 'my-custom-outline';
          ctx.headings.forEach((h, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.i = String(i);
            btn.textContent = h.text;
            btn.dataset.active = i === ctx.activeIndex ? 'true' : 'false';
            btn.addEventListener('click', () => ctx.select(i));
            nav.appendChild(btn);
          });
          return nav;
        },
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const customEl = reader.querySelector('.ink-reader-outline-custom');
    const buttons = customEl ? [...customEl.querySelectorAll('button')] : [];
    const initial = {
      hasCustom: !!customEl,
      slot: customEl?.getAttribute('slot'),
      renderCount: renders,
      lastCtx,
      buttonCount: buttons.length,
      activeAttr: buttons.map((b) => b.dataset.active),
      builtinHiddenBySlot: sr.querySelector('.ink-reader-outline-builtin')?.getBoundingClientRect().width === 0,
    };
    // 通过自定义大纲按钮 ctx.select 跳转
    buttons[2]?.click();
    await new Promise((resolve) => setTimeout(resolve, 160));
    const afterSelect = {
      active: reader.getActiveHeading()?.text,
      activeIndex: reader.getActiveHeadingIndex(),
      renderCount: renders,
      lastCtx,
      activeAttr: [...customEl.querySelectorAll('button')].map((b) => b.dataset.active),
    };
    // 通过 API scrollToHeading / selectHeading
    reader.scrollToHeading('section-1');
    await new Promise((resolve) => setTimeout(resolve, 100));
    const afterApi = { active: reader.getActiveHeading()?.text };
    return { initial, afterSelect, afterApi };
  });
  r.check(
    'outline.render 可完全自定义大纲 DOM 并接收上下文（slotted 到 light DOM）',
    custom.initial.hasCustom &&
      custom.initial.slot === 'outline' &&
      custom.initial.buttonCount === 3 &&
      custom.initial.lastCtx?.headings.length === 3 &&
      custom.initial.lastCtx.hasReader === true &&
      custom.initial.lastCtx.contentLen > 100,
    custom.initial,
  );
  r.check('自定义大纲 context.select 可联动跳转并触发重新渲染更新激活态', custom.afterSelect.active === 'Section 2' && custom.afterSelect.activeIndex === 2 && custom.afterSelect.activeAttr[2] === 'true' && custom.afterSelect.renderCount > custom.initial.renderCount, custom.afterSelect);
  r.check('scrollToHeading 支持按标题 id 跳转', custom.afterApi.active === 'Section 1', custom.afterApi);

  const slotAndProgressive = await page.evaluate(async () => {
    const mod = window.__readerMod;
    // 手动 slot="outline" + 监听 ink:outline-change
    const wrap2 = document.createElement('div');
    wrap2.style.cssText = 'width:900px;margin:10px auto;';
    document.body.appendChild(wrap2);
    const reader = document.createElement('ink-mark-reader');
    reader.style.setProperty('--ink-reader-height', '260px');
    const manual = document.createElement('nav');
    manual.setAttribute('slot', 'outline');
    manual.className = 'manual-outline';
    manual.innerHTML = '<button type="button">手动大纲</button>';
    reader.appendChild(manual);
    wrap2.appendChild(reader);
    const changes = [];
    reader.addEventListener('ink:outline-change', (e) => changes.push(e.detail.heading?.text ?? null));
    reader.configure({ content: `# 一\n\n段落\n\n## 二\n\n${'内容\n\n'.repeat(30)}\n## 三\n\n${'更多\n\n'.repeat(20)}`, outline: true });
    await reader.whenRendered();
    const sr = reader.shadowRoot;
    const content = sr.querySelector('.ink-reader-content');
    content.style.scrollBehavior = 'auto';
    content.scrollTop = content.scrollHeight;
    content.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))));
    await new Promise((resolve) => setTimeout(resolve, 100));
    const manualResult = {
      slotted: manual.assignedSlot !== null,
      builtinWidth: sr.querySelector('.ink-reader-outline-builtin')?.getBoundingClientRect().width || 0,
      headings: reader.getHeadings().map((h) => h.text),
      changes,
      active: reader.getActiveHeading()?.text,
    };
    // 大文档渐进渲染（> 120,000 字符）
    const unit = '## 章节\n\n这是一段用于测试纯展示阅读器大文档渐进渲染的正文内容。\n\n';
    let big = '';
    let i = 0;
    while (big.length < 135000) big += unit.replace('章节', `章节 ${++i}`);
    const bigReader = mod.createReader(wrap2, { content: big, outline: { enabled: true, minLevel: 2 } });
    await bigReader.whenRendered();
    const bigSr = bigReader.shadowRoot;
    const chunks = bigSr.querySelectorAll('.ink-reading-chunk').length;
    const bigHeadings = bigReader.getHeadings().length;
    const bigOutline = bigSr.querySelectorAll('.ink-reader-outline-item').length;
    const hasLast = bigSr.querySelector('.ink-reader-content').textContent.includes(`章节 ${i}`);
    return { manualResult, big: { chunks, bigHeadings, bigOutline, hasLast, size: big.length } };
  });
  r.check(
    '支持手动 light DOM slot="outline" 完全自定义大纲，仍能联动收到 outline-change 事件',
    slotAndProgressive.manualResult.slotted &&
      slotAndProgressive.manualResult.builtinWidth === 0 &&
      slotAndProgressive.manualResult.headings.length === 3 &&
      slotAndProgressive.manualResult.changes.length > 0 &&
      slotAndProgressive.manualResult.active === '三',
    slotAndProgressive.manualResult,
  );
  r.check(
    '大文档在 reader 中复用分块渐进渲染并生成完整大纲',
    slotAndProgressive.big.chunks > 1 &&
      slotAndProgressive.big.bigHeadings > 100 &&
      slotAndProgressive.big.bigOutline === slotAndProgressive.big.bigHeadings &&
      slotAndProgressive.big.hasLast,
    slotAndProgressive.big,
  );

  r.check('无页面错误', errors.length === 0, errors.slice(0, 8));
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
