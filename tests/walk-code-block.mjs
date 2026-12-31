import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 代码块最大宽度/高度与滚动 e2e：
 * - 支持 --ink-code-max-width / --ink-code-max-height 限制代码块尺寸；
 * - 超出宽度出现横向滚动、超出高度出现纵向滚动（实时预览卡片、激活编辑态与阅读模式一致）；
 * - 实时预览代码块卡片宽度不超过内容区且可通过滚动条滚动；激活编辑态在卡片内嵌限高输入区，
 *   连续回车增加行数时始终保持限高并出现内部纵向滚动条；
 * - 卡片态、编辑态与阅读模式滚动到边界后滚轮继续传递给外层（不阻断滚动链）。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const longLine = `const veryLongVariableName = "${'x'.repeat(260)}";`;
const code = Array.from({ length: 48 }, (_, i) => (i === 0 ? longLine : `const line${i} = ${i};`)).join('\n');
const DOC = `# 代码\n\n段落\n\n\`\`\`js\n${code}\n\`\`\`\n\n结尾`;

try {
  const live = await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    el.configure({
      mode: 'live',
      livePreview: true,
      lineWrapping: false,
      customCss: '.ink-root { --ink-code-max-width: 420px; --ink-code-max-height: 260px; }',
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 650));
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const wrap = sr.querySelector('.ink-code-block-widget');
    const card = sr.querySelector('.ink-code-widget');
    const pre = sr.querySelector('.ink-code-pre');
    const content = sr.querySelector('.cm-content');
    const rect = (node) => {
      const r = node.getBoundingClientRect();
      return { width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 };
    };
    const beforeH = pre.scrollLeft;
    const beforeV = pre.scrollTop;
    pre.scrollLeft = 60;
    pre.scrollTop = 80;
    return {
      contentWidth: rect(content).width,
      wrap: rect(wrap),
      card: rect(card),
      pre: rect(pre),
      maxWidthVar: getComputedStyle(pre).maxWidth,
      maxHeight: getComputedStyle(pre).maxHeight,
      overflowX: getComputedStyle(pre).overflowX,
      overflowY: getComputedStyle(pre).overflowY,
      scrollWidth: pre.scrollWidth,
      clientWidth: pre.clientWidth,
      scrollHeight: pre.scrollHeight,
      clientHeight: pre.clientHeight,
      scrolledX: pre.scrollLeft - beforeH,
      scrolledY: pre.scrollTop - beforeV,
      lineCount: view.state.doc.lines,
    };
  }, DOC);

  r.check(
    '实时预览代码块受 --ink-code-max-width / --ink-code-max-height 约束',
    live.wrap.width <= 420.5 &&
      live.card.width <= 420.5 &&
      live.wrap.width <= live.contentWidth &&
      live.maxHeight === '260px' &&
      live.wrap.width > 0 &&
      live.wrap.height <= 260 + 36 + 48,
    live,
  );
  r.check(
    '实时预览代码块超宽/超高可横向与纵向滚动',
    live.overflowX === 'auto' &&
      live.overflowY === 'auto' &&
      live.scrollWidth > live.clientWidth &&
      live.scrollHeight > live.clientHeight &&
      live.scrolledX > 0 &&
      live.scrolledY > 0,
    live,
  );

  const reading = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading' });
    await new Promise((resolve) => setTimeout(resolve, 850));
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    const pre = host.querySelector('pre.ink-code-block');
    const codeEl = pre.querySelector('code');
    const content = host.firstElementChild;
    const rr = pre.getBoundingClientRect();
    const cr = codeEl.getBoundingClientRect();
    const beforeH = codeEl.scrollLeft;
    const beforeV = codeEl.scrollTop;
    codeEl.scrollLeft = 60;
    codeEl.scrollTop = 80;
    return {
      preWidth: Math.round(rr.width * 10) / 10,
      codeWidth: Math.round(cr.width * 10) / 10,
      contentWidth: content ? Math.round(content.getBoundingClientRect().width * 10) / 10 : null,
      maxWidth: getComputedStyle(pre).maxWidth,
      maxHeight: getComputedStyle(codeEl).maxHeight,
      overflowX: getComputedStyle(codeEl).overflowX,
      overflowY: getComputedStyle(codeEl).overflowY,
      scrollWidth: codeEl.scrollWidth,
      clientWidth: codeEl.clientWidth,
      scrollHeight: codeEl.scrollHeight,
      clientHeight: codeEl.clientHeight,
      scrolledX: codeEl.scrollLeft - beforeH,
      scrolledY: codeEl.scrollTop - beforeV,
    };
  });

  r.check(
    '阅读模式代码块受最大宽度/高度约束且可双向滚动',
    reading.preWidth <= 420.5 &&
      reading.maxWidth === '420px' &&
      reading.maxHeight === '260px' &&
      reading.overflowX === 'auto' &&
      reading.overflowY === 'auto' &&
      reading.scrollWidth > reading.clientWidth &&
      reading.scrollHeight > reading.clientHeight &&
      reading.scrolledX > 0 &&
      reading.scrolledY > 0 &&
      (reading.contentWidth == null || reading.preWidth <= reading.contentWidth),
    reading,
  );

  // 激活编辑态：卡片内嵌限高输入区，宽度受约束且超宽/超高可双向滚动
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'live',
      livePreview: true,
      lineWrapping: false,
      customCss: '.ink-root { --ink-code-max-width: 420px; --ink-code-max-height: 260px; }',
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 650));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 350));
  }, DOC);
  const cardPoint = await page.evaluate(() => {
    const pre = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-pre');
    const r = pre.getBoundingClientRect();
    return { x: r.left + 60, y: r.top + 26 };
  });
  await page.mouse.click(cardPoint.x, cardPoint.y);
  await page.waitForTimeout(400);
  const active = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const card = sr.querySelector('.ink-code-widget');
    const ta = sr.querySelector('.ink-code-editing .ink-code-input');
    if (!ta) return { found: false, cls: card?.className };
    const cs = getComputedStyle(ta);
    const beforeH = ta.scrollLeft;
    const beforeV = ta.scrollTop;
    ta.scrollLeft = 60;
    ta.scrollTop = 80;
    return {
      found: true,
      editing: card.classList.contains('ink-code-editing'),
      focus: sr.activeElement === ta,
      cardWidth: Math.round(card.getBoundingClientRect().width * 10) / 10,
      wrapWidth: Math.round(card.closest('.ink-code-block-widget').getBoundingClientRect().width * 10) / 10,
      maxWidth: getComputedStyle(card.closest('.ink-code-block-widget')).maxWidth,
      maxHeight: cs.maxHeight,
      overflowX: cs.overflowX,
      overflowY: cs.overflowY,
      scrollWidth: ta.scrollWidth,
      clientWidth: ta.clientWidth,
      scrollHeight: ta.scrollHeight,
      clientHeight: ta.clientHeight,
      scrolledX: ta.scrollLeft - beforeH,
      scrolledY: ta.scrollTop - beforeV,
    };
  });
  r.check(
    '激活编辑态：代码块以卡片内嵌限高输入区展示，宽度受限且超宽/超高可双向滚动',
    active.found &&
      active.editing &&
      active.focus &&
      active.cardWidth <= 420.5 &&
      active.wrapWidth <= 420.5 &&
      active.maxWidth === '420px' &&
      active.maxHeight === '260px' &&
      active.overflowX === 'auto' &&
      active.overflowY === 'auto' &&
      active.scrollWidth > active.clientWidth &&
      active.scrollHeight > active.clientHeight &&
      active.scrolledX > 0 &&
      active.scrolledY > 0,
    active,
  );

  // 编辑态连续回车很多行：高度始终受 max-height 限制并出现内部纵向滚动条
  const beforeEnter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const ta = el.shadowRoot.querySelector('.ink-code-editing .ink-code-input');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.scrollTop = ta.scrollHeight;
    return {
      docLines: view.state.doc.lines,
      codeLines: ta.value.split('\n').length,
      clientHeight: ta.clientHeight,
      scrollHeight: ta.scrollHeight,
      scrollTop: ta.scrollTop,
      widgetHeight: Math.round(el.shadowRoot.querySelector('.ink-code-block-widget').getBoundingClientRect().height),
    };
  });
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(`extra${i}`);
  }
  await page.waitForTimeout(350);
  const afterEnter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const ta = sr.querySelector('.ink-code-editing .ink-code-input');
    const codeLines = view.state.doc.toString().split('\n');
    const fenceLine = codeLines.findIndex((line) => line.startsWith('extra19'));
    return {
      docLines: view.state.doc.lines,
      codeLines: ta.value.split('\n').length,
      hasInput: !!ta,
      clientHeight: ta.clientHeight,
      scrollHeight: ta.scrollHeight,
      scrollTop: ta.scrollTop,
      widgetHeight: Math.round(sr.querySelector('.ink-code-block-widget').getBoundingClientRect().height),
      lastExtraInDoc: fenceLine >= 0,
      closingFenceIntact: codeLines.filter((line) => line.trim() === '```').length >= 1,
    };
  });
  r.check(
    '编辑态连续回车很多行：输入区高度保持 max-height 限制并显示内部纵向滚动条',
    beforeEnter.scrollHeight > beforeEnter.clientHeight &&
      afterEnter.hasInput &&
      afterEnter.docLines === beforeEnter.docLines + 20 &&
      afterEnter.codeLines === beforeEnter.codeLines + 20 &&
      afterEnter.clientHeight <= 260 &&
      afterEnter.clientHeight === beforeEnter.clientHeight &&
      afterEnter.scrollHeight > afterEnter.clientHeight &&
      afterEnter.scrollTop > 0 &&
      afterEnter.lastExtraInDoc &&
      afterEnter.closingFenceIntact &&
      afterEnter.widgetHeight <= 260 + 36 + 48,
    { beforeEnter, afterEnter },
  );

  // 卡片态｜编辑态｜阅读模式：内部滚动到底后滚轮继续传递给外层编辑器/阅读区
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const tail = Array.from({ length: 30 }, (_, i) => `后续段落 ${i + 1}`).join('\n\n');
    el.configure({
      mode: 'live',
      livePreview: true,
      lineWrapping: false,
      customCss: '.ink-root { --ink-code-max-height: 220px; }',
    });
    el.setValue(`# 代码\n\n\`\`\`js\n${Array.from({ length: 60 }, (_, i) => `const l${i} = ${i};`).join('\n')}\n\`\`\`\n\n${tail}`, false);
    await new Promise((resolve) => setTimeout(resolve, 700));
    const view = el.cmView;
    view.scrollDOM.scrollTop = 0;
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
  const cardChainStart = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const pre = el.shadowRoot.querySelector('.ink-code-pre');
    pre.scrollTop = pre.scrollHeight;
    const r = pre.getBoundingClientRect();
    return { x: r.left + 50, y: r.top + 40, preTop: pre.scrollTop, editorTop: view.scrollDOM.scrollTop };
  });
  await page.mouse.move(cardChainStart.x, cardChainStart.y);
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(250);
  const cardChainEnd = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const pre = el.shadowRoot.querySelector('.ink-code-pre');
    return { preTop: pre.scrollTop, editorTop: el.cmView.scrollDOM.scrollTop };
  });
  r.check(
    '卡片态代码块纵向滚动到底后，滚轮继续滚动外层编辑器',
    cardChainStart.preTop > 0 &&
      cardChainEnd.preTop === cardChainStart.preTop &&
      cardChainEnd.editorTop - cardChainStart.editorTop > 50,
    { start: cardChainStart, end: cardChainEnd },
  );

  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    view.scrollDOM.scrollTop = 0;
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
  const editChainPoint = await page.evaluate(() => {
    const pre = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-pre');
    const r = pre.getBoundingClientRect();
    return { x: r.left + 60, y: r.top + 30 };
  });
  await page.mouse.click(editChainPoint.x, editChainPoint.y);
  await page.waitForTimeout(400);
  const editChainStart = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const ta = el.shadowRoot.querySelector('.ink-code-input');
    ta.scrollTop = ta.scrollHeight;
    const r = ta.getBoundingClientRect();
    return {
      x: r.left + 50,
      y: r.top + 40,
      taTop: ta.scrollTop,
      taMax: ta.scrollHeight - ta.clientHeight,
      editorTop: view.scrollDOM.scrollTop,
    };
  });
  await page.mouse.move(editChainStart.x, editChainStart.y);
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(250);
  const editChainEnd = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const ta = el.shadowRoot.querySelector('.ink-code-input');
    return { taTop: ta.scrollTop, editorTop: el.cmView.scrollDOM.scrollTop };
  });
  r.check(
    '编辑态代码块纵向滚动到底后，滚轮继续滚动外层编辑器',
    editChainStart.taTop > 0 &&
      editChainStart.taTop === editChainStart.taMax &&
      editChainEnd.taTop === editChainStart.taTop &&
      editChainEnd.editorTop - editChainStart.editorTop > 50,
    { start: editChainStart, end: editChainEnd },
  );

  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading', customCss: '.ink-root { --ink-code-max-height: 220px; }' });
    await new Promise((resolve) => setTimeout(resolve, 850));
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    host.scrollTop = 0;
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
  const readingChainStart = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    const codeEl = host.querySelector('pre.ink-code-block code');
    codeEl.scrollTop = codeEl.scrollHeight;
    const r = codeEl.getBoundingClientRect();
    return { x: r.left + 50, y: r.top + 40, codeTop: codeEl.scrollTop, hostTop: host.scrollTop };
  });
  await page.mouse.move(readingChainStart.x, readingChainStart.y);
  // 阅读区使用 scroll-behavior: smooth，连续发送滚轮直到外层阅读区开始滚动
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(250);
  const readingChainEnd = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    const codeEl = host.querySelector('pre.ink-code-block code');
    return { codeTop: codeEl.scrollTop, hostTop: host.scrollTop };
  });
  r.check(
    '阅读模式代码块纵向滚动到底后，滚轮继续滚动阅读区',
    readingChainStart.codeTop > 0 &&
      readingChainEnd.codeTop === readingChainStart.codeTop &&
      readingChainEnd.hostTop - readingChainStart.hostTop > 50,
    { start: readingChainStart, end: readingChainEnd },
  );

  // 代码卡片内文字可拖拽选择（不被迫进入编辑态），随后单击可进入编辑态
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true, lineWrapping: true, customCss: '' });
    el.setValue('# 代码\n\n```js\nconst answer = 42;\nfunction hello() {\n  return "hi";\n}\n```\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 550));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  const preRect = await page.evaluate(() => {
    const pre = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-pre');
    const r = pre.getBoundingClientRect();
    return { left: r.left + 28, top: r.top + 28, right: r.left + 190, bottom: r.top + 62 };
  });
  await page.mouse.move(preRect.left, preRect.top);
  await page.mouse.down();
  await page.mouse.move(preRect.right, preRect.bottom, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const selectedLive = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const sel = sr.getSelection ? sr.getSelection() : window.getSelection();
    return {
      text: sel?.toString() || '',
      widgetStill: !!sr.querySelector('.ink-code-widget'),
      editing: !!sr.querySelector('.ink-code-editing'),
    };
  });
  r.check(
    '实时预览代码卡片内代码可拖拽选择文本且不被迫进入编辑态',
    selectedLive.text.includes('answer = 42') &&
      selectedLive.text.includes('function hello') &&
      selectedLive.widgetStill &&
      !selectedLive.editing,
    selectedLive,
  );
  await page.mouse.click(preRect.left, preRect.top);
  await page.waitForTimeout(300);
  const clickedAfterSelect = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-code-editing .ink-code-input');
    return {
      editing: !!ta,
      typed: ta?.value.includes('answer = 42') && ta?.value.includes('function hello'),
      focus: ta ? sr.activeElement === ta : false,
    };
  });
  r.check(
    '拖拽选择后单击代码区仍可进入编辑态',
    clickedAfterSelect.editing && clickedAfterSelect.typed && clickedAfterSelect.focus,
    clickedAfterSelect,
  );

  // 代码块语言选择：自定义下拉面板（非原生 select），可选择常用编程语言并写回 ```lang；未知语言保留为自定义选项
  const langTrigger = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true, lineWrapping: true, customCss: '' });
    el.setValue('# 代码\n\n```js\nconst answer = 42;\n```\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 520));
    const sr = el.shadowRoot;
    const trigger = sr.querySelector('.ink-code-lang-trigger');
    const rect = trigger?.getBoundingClientRect();
    return {
      exists: !!trigger,
      tag: trigger?.tagName,
      label: sr.querySelector('.ink-code-lang-label')?.textContent,
      ariaHasPopup: trigger?.getAttribute('aria-haspopup'),
      ariaExpanded: trigger?.getAttribute('aria-expanded'),
      ariaLabel: trigger?.getAttribute('aria-label'),
      nativeSelects: sr.querySelectorAll('select').length,
      point: rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null,
    };
  });
  r.check(
    '代码块语言标签为自定义下拉触发器（非原生 select），含常用编程语言并匹配当前 ```js',
    langTrigger.exists &&
      langTrigger.tag === 'BUTTON' &&
      langTrigger.label === 'JavaScript' &&
      langTrigger.ariaHasPopup === 'listbox' &&
      langTrigger.ariaExpanded === 'false' &&
      langTrigger.ariaLabel.length > 0 &&
      langTrigger.nativeSelects === 0,
    langTrigger,
  );
  await page.mouse.click(langTrigger.point.x, langTrigger.point.y);
  await page.waitForTimeout(260);
  const langMenu = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const menu = sr.querySelector('.ink-code-lang-menu');
    const options = menu ? [...menu.querySelectorAll('.ink-code-lang-option')] : [];
    const trigger = sr.querySelector('.ink-code-lang-trigger');
    const selected = options.find((o) => o.getAttribute('aria-selected') === 'true');
    const python = options.find((o) => o.dataset.lang === 'python');
    const pr = python?.getBoundingClientRect();
    return {
      exists: !!menu,
      role: menu?.getAttribute('role'),
      menuInRoot: !!menu && menu.getRootNode() === sr,
      expanded: trigger?.getAttribute('aria-expanded'),
      activeDescendant: trigger?.getAttribute('aria-activedescendant'),
      optionValues: options.map((o) => o.dataset.lang),
      selectedLang: selected?.dataset.lang,
      selectedIsActive: selected?.classList.contains('is-active'),
      activeDescendantMatches: trigger?.getAttribute('aria-activedescendant') === selected?.id,
      pythonPoint: pr ? { x: pr.left + pr.width / 2, y: pr.top + pr.height / 2 } : null,
    };
  });
  r.check(
    '点击语言标签打开自定义下拉面板（非原生 select）：选项齐全、当前语言选中并支持定位',
    langMenu.exists &&
      langMenu.role === 'listbox' &&
      langMenu.menuInRoot &&
      langMenu.expanded === 'true' &&
      langMenu.selectedLang === 'javascript' &&
      langMenu.selectedIsActive &&
      langMenu.activeDescendantMatches &&
      ['text', 'javascript', 'typescript', 'python', 'java', 'go', 'rust', 'sql', 'yaml', 'markdown'].every((l) =>
        langMenu.optionValues.includes(l),
      ) &&
      langMenu.pythonPoint != null,
    langMenu,
  );
  await page.mouse.click(langMenu.pythonPoint.x, langMenu.pythonPoint.y);
  await page.waitForTimeout(340);
  const langChanged = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const trigger = sr.querySelector('.ink-code-lang-trigger');
    return {
      doc: el.cmView.state.doc.toString(),
      label: sr.querySelector('.ink-code-lang-label')?.textContent,
      menuClosed: !sr.querySelector('.ink-code-lang-menu'),
      expanded: trigger?.getAttribute('aria-expanded'),
      datasetLang: sr.querySelector('.ink-code-widget')?.dataset.lang,
      codeClass: sr.querySelector('.ink-code-pre code')?.className,
    };
  });
  r.check(
    '选择语言后写回围栏（```python），卡片语言标签与高亮同步更新、面板关闭且正文内容不变',
    langChanged.doc === '# 代码\n\n```python\nconst answer = 42;\n```\n\n结尾' &&
      langChanged.label === 'Python' &&
      langChanged.menuClosed &&
      langChanged.expanded === 'false' &&
      langChanged.datasetLang === 'python' &&
      langChanged.codeClass.includes('language-python'),
    langChanged,
  );
  const customLang = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('# 代码\n\n```cobol\nDISPLAY "HI".\n```\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 480));
    const sr = el.shadowRoot;
    const trigger = sr.querySelector('.ink-code-lang-trigger');
    const label = sr.querySelector('.ink-code-lang-label')?.textContent;
    const tr = trigger?.getBoundingClientRect();
    return {
      label,
      point: tr ? { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 } : null,
    };
  });
  await page.mouse.click(customLang.point.x, customLang.point.y);
  await page.waitForTimeout(240);
  const customMenu = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const options = [...sr.querySelectorAll('.ink-code-lang-option')];
    const customOpt = options.find((o) => o.dataset.lang === 'cobol');
    const rust = options.find((o) => o.dataset.lang === 'rust');
    rust?.scrollIntoView({ block: 'center' });
    const rr = rust?.getBoundingClientRect();
    return {
      hasCustom: !!customOpt,
      customSelected: customOpt?.getAttribute('aria-selected') === 'true',
      clickCustom: customOpt ? { x: customOpt.getBoundingClientRect().left + 10, y: customOpt.getBoundingClientRect().top + 10 } : null,
      rustPoint: rr ? { x: rr.left + rr.width / 2, y: rr.top + rr.height / 2 } : null,
    };
  });
  await page.mouse.click(customMenu.rustPoint.x, customMenu.rustPoint.y);
  await page.waitForTimeout(320);
  const customAfter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return {
      doc: el.cmView.state.doc.toString(),
      label: el.shadowRoot.querySelector('.ink-code-lang-label')?.textContent,
    };
  });
  r.check(
    '未知自定义语言保留为可选中项，之后可从自定义下拉面板切换为列表中的常用语言',
    customLang.label === 'cobol' &&
      customMenu.hasCustom &&
      customMenu.customSelected &&
      customAfter.doc.includes('```rust') &&
      customAfter.label === 'Rust',
    { customLang, customMenu, customAfter },
  );

  // 键盘操作：方向键打开面板、方向键移动、Enter 选择、Esc 关闭
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('# 代码\n\n```js\nconst answer = 42;\n```\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 460));
    el.shadowRoot.querySelector('.ink-code-lang-trigger')?.focus();
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  const keyboardOpen = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const menu = sr.querySelector('.ink-code-lang-menu');
    const active = menu?.querySelector('.ink-code-lang-option.is-active');
    return { open: !!menu, activeLang: active?.dataset.lang };
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(120);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(320);
  const keyboardSelect = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    return {
      doc: el.cmView.state.doc.toString(),
      label: sr.querySelector('.ink-code-lang-label')?.textContent,
      menuClosed: !sr.querySelector('.ink-code-lang-menu'),
    };
  });
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-lang-trigger')?.focus();
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(180);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  const keyboardEscape = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    return {
      menuClosed: !sr.querySelector('.ink-code-lang-menu'),
      focus: sr.activeElement?.className || '',
      expanded: sr.querySelector('.ink-code-lang-trigger')?.getAttribute('aria-expanded'),
    };
  });
  r.check(
    '自定义语言下拉面板支持键盘操作：方向键打开/移动、Enter 选择、Esc 关闭并归还焦点',
    keyboardOpen.open &&
      keyboardOpen.activeLang === 'javascript' &&
      keyboardSelect.doc.includes('```typescript') &&
      keyboardSelect.label === 'TypeScript' &&
      keyboardSelect.menuClosed &&
      keyboardEscape.menuClosed &&
      keyboardEscape.focus.includes('ink-code-lang-trigger') &&
      keyboardEscape.expanded === 'false',
    { keyboardOpen, keyboardSelect, keyboardEscape },
  );

  // 恢复阅读模式选择测试所需的代码内容
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('# 代码\n\n```js\nconst answer = 42;\nfunction hello() {\n  return "hi";\n}\n```\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 420));
  });

  // 阅读模式代码块文本也可选择
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading' });
    await new Promise((resolve) => setTimeout(resolve, 750));
  });
  const readingPreRect = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    const codeEl = host.querySelector('pre.ink-code-block code');
    const r = codeEl.getBoundingClientRect();
    return { left: r.left + 28, top: r.top + 26, right: r.left + 190, bottom: r.top + 58 };
  });
  await page.mouse.move(readingPreRect.left, readingPreRect.top);
  await page.mouse.down();
  await page.mouse.move(readingPreRect.right, readingPreRect.bottom, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const selectedReading = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const sel = sr.getSelection ? sr.getSelection() : window.getSelection();
    return sel?.toString() || '';
  });
  r.check(
    '阅读模式代码块内代码可拖拽选择文本',
    selectedReading.includes('answer = 42') && selectedReading.includes('function hello'),
    { selectedReading },
  );

  // 阅读模式默认最大宽度 100% 时，代码块仍需与正文内容宽度对齐（不能宽于段落）
  const readingWidths = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading', customCss: '', titleBlock: false, abstractBlock: false });
    el.setValue('# 代码\n\n正文段落用于对比宽度。\n\n```js\nconst a = 1;\n```\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 800));
    const sr = el.shadowRoot;
    const host = sr.querySelector('.ink-reading-host');
    const p = [...host.querySelectorAll('p')].find((node) => node.textContent.includes('正文段落'));
    const pre = host.querySelector('pre.ink-code-block');
    const pr = p.getBoundingClientRect();
    const cr = pre.getBoundingClientRect();
    return {
      paragraphWidth: Math.round(pr.width * 10) / 10,
      codeWidth: Math.round(cr.width * 10) / 10,
      paragraphLeft: Math.round(pr.left * 10) / 10,
      codeLeft: Math.round(cr.left * 10) / 10,
      codeMaxWidth: getComputedStyle(pre).maxWidth,
    };
  });
  r.check(
    '阅读模式代码块默认宽度不超过正文内容宽度且与段落对齐',
    Math.abs(readingWidths.codeWidth - readingWidths.paragraphWidth) <= 1 &&
      Math.abs(readingWidths.codeLeft - readingWidths.paragraphLeft) <= 1 &&
      readingWidths.codeWidth <= readingWidths.paragraphWidth + 1,
    readingWidths,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
