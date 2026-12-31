import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 文章摘要区 e2e（与标题块同样独立于正文内容）：
 * - 默认不加载，configure({ abstractBlock: true }) / HTML 属性 abstract-block 按需加载；
 * - 位于标题块下方、正文编辑/阅读区上方，与标题块一起组成「标题 + 摘要 + 正文」；
 * - getAbstract()/setAbstract()、configure({ abstract })、HTML abstract 属性同步，触发 abstract-change / onAbstractChange；
 * - 多行 textarea 自适应高度（受 --ink-abstract-max-height 限制），Shift+Enter 换行、Enter 聚焦正文开头；
 * - 实时预览/源码对齐编辑区内容宽度，阅读模式对齐阅读区内容宽度；只读/阅读模式只读；
 * - 主题变量 --ink-abstract-* 自定义样式；开关保留内容；重挂载恢复；Playground 演示页默认已启用标题与摘要块。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
const DOC = '# 正文标题\n\n正文第一段。\n\n正文第二段。';

const wait = (ms) => page.waitForTimeout(ms);

try {
  // 1) 演示页面（Playground）默认已启用标题与摘要块
  const demo = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const titleBlock = sr.querySelector('.ink-title-block');
    const abstractBlock = sr.querySelector('.ink-abstract-block');
    const titleInput = sr.querySelector('.ink-title-input');
    const abstractInput = sr.querySelector('.ink-abstract-input');
    return {
      titleBlock: el.options.titleBlock,
      abstractBlock: el.options.abstractBlock,
      title: el.getTitle(),
      abstract: el.getAbstract(),
      titleVisible: titleBlock && !titleBlock.hidden && titleBlock.getBoundingClientRect().height > 0,
      abstractVisible: abstractBlock && !abstractBlock.hidden && abstractBlock.getBoundingClientRect().height > 0,
      titleInput: titleInput?.textContent,
      abstractInput: abstractInput?.value,
    };
  });
  r.check(
    'Playground 演示页面默认加载标题块与摘要块并展示演示内容',
    demo.titleBlock === true &&
      demo.abstractBlock === true &&
      demo.titleVisible &&
      demo.abstractVisible &&
      demo.title.length > 0 &&
      demo.abstract.length > 0 &&
      demo.titleInput === demo.title &&
      demo.abstractInput === demo.abstract,
    demo,
  );

  // 2) 默认关闭及 DOM 顺序：标题块 -> 摘要区 -> 正文编辑区
  const initial = await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'live',
      livePreview: true,
      titleBlock: false,
      title: '',
      abstractBlock: false,
      abstract: '',
      customCss: '',
      onTitleChange: null,
      onAbstractChange: null,
      abstractCollapsed: false,
      readonly: false,
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-abstract-block');
    const input = sr.querySelector('.ink-abstract-input');
    const main = sr.querySelector('.ink-main');
    const children = [...main.children].map((c) => c.className || c.tagName.toLowerCase());
    return {
      hasBlock: !!block,
      hidden: block?.hidden === true,
      height: block ? Math.round(block.getBoundingClientRect().height) : null,
      abstract: el.getAbstract(),
      editorAbstract: el.editor.getAbstract(),
      inputTag: input?.tagName,
      inputPart: input?.getAttribute('part'),
      blockPart: block?.getAttribute('part'),
      order:
        children.indexOf('ink-title-block') < children.indexOf('ink-abstract-block') &&
        children.indexOf('ink-abstract-block') < children.indexOf('ink-editor-host'),
      children,
    };
  }, DOC);
  r.check(
    '默认不加载摘要区；DOM 顺序为标题块 → 摘要区 → 正文编辑区',
    initial.hasBlock &&
      initial.hidden &&
      initial.height === 0 &&
      initial.abstract === '' &&
      initial.editorAbstract === '' &&
      initial.inputTag === 'TEXTAREA' &&
      initial.inputPart === 'abstract-input' &&
      initial.blockPart === 'abstract-block' &&
      initial.order,
    initial,
  );

  // 3) 同时启用标题与摘要：标题->摘要->编辑区，均与正文分离
  const enabled = await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    window.__abstractEvents = [];
    el.on('abstract-change', (detail) => window.__abstractEvents.push('ev:' + detail.abstract));
    el.configure({
      titleBlock: true,
      title: '标题块内容',
      abstractBlock: true,
      abstract: '第一行摘要',
      onAbstractChange: (abstract) => window.__abstractEvents.push('cb:' + abstract),
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-abstract-block');
    const input = sr.querySelector('.ink-abstract-input');
    const titleBlock = sr.querySelector('.ink-title-block');
    const editorHost = sr.querySelector('.ink-editor-host');
    const br = block.getBoundingClientRect();
    const tr = titleBlock.getBoundingClientRect();
    const er = editorHost.getBoundingClientRect();
    return {
      hidden: block.hidden,
      value: input.value,
      abstract: el.getAbstract(),
      body: el.getValue(),
      placeholder: input.placeholder,
      ariaLabel: input.getAttribute('aria-label'),
      readonly: input.readOnly,
      titleBottom: Math.round(tr.bottom),
      abstractTop: Math.round(br.top),
      abstractBottom: Math.round(br.bottom),
      editorTop: Math.round(er.top),
      events: window.__abstractEvents.slice(),
      bodyPaddingTop: getComputedStyle(sr.querySelector('.cm-content')).paddingTop,
      titleDivider: (() => {
        const cs = getComputedStyle(sr.querySelector('.ink-title-block-inner'));
        return { style: cs.borderBottomStyle, width: cs.borderBottomWidth, color: cs.borderBottomColor };
      })(),
      abstractDivider: (() => {
        const cs = getComputedStyle(sr.querySelector('.ink-abstract-block-inner'));
        return { style: cs.borderBottomStyle, width: cs.borderBottomWidth, color: cs.borderBottomColor };
      })(),
    };
  }, DOC);
  r.check(
    'configure 加载标题与摘要区：标题在上、摘要在下、正文内容分离且触发事件',
    !enabled.hidden &&
      enabled.value === '第一行摘要' &&
      enabled.abstract === '第一行摘要' &&
      enabled.body === DOC &&
      !enabled.body.includes('第一行摘要') &&
      enabled.placeholder.length > 0 &&
      enabled.ariaLabel.length > 0 &&
      enabled.readonly === false &&
      enabled.titleBottom <= enabled.abstractTop + 1 &&
      enabled.abstractBottom <= enabled.editorTop + 1 &&
      enabled.bodyPaddingTop === '16px' &&
      enabled.events.includes('ev:第一行摘要') &&
      enabled.events.includes('cb:第一行摘要'),
    enabled,
  );
  r.check(
    '标题区/摘要区与相邻区域之间均有克制的 1px 分隔线',
    enabled.titleDivider.style === 'solid' &&
      enabled.titleDivider.width === '1px' &&
      enabled.titleDivider.color !== 'rgba(0, 0, 0, 0)' &&
      enabled.abstractDivider.style === 'solid' &&
      enabled.abstractDivider.width === '1px' &&
      enabled.abstractDivider.color !== 'rgba(0, 0, 0, 0)',
    { titleDivider: enabled.titleDivider, abstractDivider: enabled.abstractDivider },
  );

  // 4) 对齐与单行高度
  const liveAlign = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const input = sr.querySelector('.ink-abstract-input');
    const content = sr.querySelector('.cm-content');
    const ir = input.getBoundingClientRect();
    const cr = content.getBoundingClientRect();
    const cs = getComputedStyle(input);
    return {
      inputLeft: Math.round(ir.left * 10) / 10,
      contentLeft: Math.round(cr.left * 10) / 10,
      inputWidth: Math.round(ir.width * 10) / 10,
      contentWidth: Math.round(cr.width * 10) / 10,
      inputHeight: Math.round(ir.height * 10) / 10,
      lineHeight: parseFloat(cs.lineHeight),
      fontSize: cs.fontSize,
      readonly: input.readOnly,
    };
  });
  r.check(
    '实时预览模式：摘要区字体 14px、左右与正文内容区对齐，单行高度贴合内容',
    Math.abs(liveAlign.inputLeft - liveAlign.contentLeft) <= 2 &&
      Math.abs(liveAlign.inputWidth - liveAlign.contentWidth) <= 2 &&
      liveAlign.inputHeight >= liveAlign.lineHeight &&
      liveAlign.inputHeight <= liveAlign.lineHeight * 1.6 &&
      liveAlign.fontSize === '14px' &&
      liveAlign.readonly === false,
    liveAlign,
  );

  // 5) 在摘要区输入多行：自动增高、事件与 getAbstract 同步、正文不变
  const inputPoint = await page.evaluate(() => {
    const input = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-abstract-input');
    input.focus();
    input.select();
    const r = input.getBoundingClientRect();
    return { x: r.left + 12, y: r.top + Math.min(12, r.height / 2) };
  });
  await page.mouse.click(inputPoint.x, inputPoint.y);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.type('摘要第一行');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('摘要第二行');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('摘要第三行');
  await wait(280);
  const typed = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-abstract-input');
    const r = input.getBoundingClientRect();
    return {
      abstract: el.getAbstract(),
      value: input.value,
      body: el.getValue(),
      focused: sr.activeElement === input,
      height: Math.round(r.height),
      scrollHeight: input.scrollHeight,
      clientHeight: input.clientHeight,
      overflowY: getComputedStyle(input).overflowY,
      events: window.__abstractEvents.slice(),
    };
  });
  r.check(
    '摘要区输入多行：Shift+Enter 换行、textarea 自动增高、getAbstract 与事件实时同步、正文不变',
    typed.abstract === '摘要第一行\n摘要第二行\n摘要第三行' &&
      typed.value === typed.abstract &&
      typed.body === DOC &&
      typed.focused &&
      typed.height > liveAlign.lineHeight * 2 &&
      typed.scrollHeight <= typed.clientHeight + 1 &&
      typed.overflowY === 'hidden' &&
      typed.events.includes('ev:摘要第一行\n摘要第二行\n摘要第三行') &&
      typed.events.includes('cb:摘要第一行\n摘要第二行\n摘要第三行'),
    typed,
  );

  // 5.1) 标题与摘要同时存在：标题内按 Enter 把光标移到摘要区（而非正文）
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const title = el.shadowRoot.querySelector('.ink-title-input');
    title.focus();
    const range = document.createRange();
    range.selectNodeContents(title);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  const beforeTitleEnter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return { title: el.getTitle(), abstract: el.getAbstract(), body: el.getValue() };
  });
  await page.keyboard.press('Enter');
  await wait(260);
  const titleToAbstract = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-abstract-input');
    return {
      focus: sr.activeElement?.className || '',
      focused: sr.activeElement === ta,
      sel: [ta.selectionStart, ta.selectionEnd],
      len: ta.value.length,
      title: el.getTitle(),
      abstract: el.getAbstract(),
      body: el.getValue(),
    };
  });
  r.check(
    '标题与摘要同时存在时：标题区按 Enter 光标移到摘要区末尾，不跳到正文',
    titleToAbstract.focused &&
      titleToAbstract.focus.includes('ink-abstract-input') &&
      titleToAbstract.sel[0] === titleToAbstract.len &&
      titleToAbstract.sel[1] === titleToAbstract.len &&
      titleToAbstract.title === beforeTitleEnter.title &&
      titleToAbstract.abstract === beforeTitleEnter.abstract &&
      titleToAbstract.body === beforeTitleEnter.body,
    { beforeTitleEnter, titleToAbstract },
  );

  // 6) 超长摘要受 --ink-abstract-max-height 限制并内部滚动
  const limited = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ customCss: '.ink-root { --ink-abstract-max-height: 60px; }' });
    await new Promise((resolve) => setTimeout(resolve, 350));
    el.setAbstract(Array.from({ length: 8 }, (_, i) => `第 ${i + 1} 行摘要`).join('\n'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    const input = el.shadowRoot.querySelector('.ink-abstract-input');
    return {
      clientHeight: input.clientHeight,
      scrollHeight: input.scrollHeight,
      overflowY: getComputedStyle(input).overflowY,
      value: input.value,
    };
  });
  r.check(
    '超长摘要受 --ink-abstract-max-height 限制并出现内部纵向滚动',
    limited.clientHeight <= 60 &&
      limited.scrollHeight > limited.clientHeight &&
      limited.overflowY === 'auto' &&
      limited.value.startsWith('第 1 行摘要'),
    limited,
  );

  // 6.1) 摘要区展开/收起：内容超出收起高度时显示切换按钮，点击后收起为约两行并保持内容
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    window.__collapseEvents = [];
    el.on('abstract-collapse-change', (detail) => window.__collapseEvents.push(detail.collapsed));
    el.configure({ customCss: '', abstractCollapsed: false, abstractBlock: true, mode: 'live' });
    await new Promise((resolve) => setTimeout(resolve, 240));
    el.setAbstract(Array.from({ length: 8 }, (_, i) => `第 ${i + 1} 行摘要`).join('\n'));
    await new Promise((resolve) => setTimeout(resolve, 160));
  });
  const expandedInfo = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-abstract-input');
    const inner = sr.querySelector('.ink-abstract-block-inner');
    const row = sr.querySelector('.ink-abstract-toggle-row');
    const btn = sr.querySelector('.ink-abstract-toggle');
    const br = btn.getBoundingClientRect();
    const tr = ta.getBoundingClientRect();
    const ir = inner.getBoundingClientRect();
    const cs = getComputedStyle(ta);
    return {
      btnVisible: !row.hidden && br.width > 0 && br.height > 0,
      btnText: btn.textContent,
      ariaExpanded: btn.getAttribute('aria-expanded'),
      height: tr.height,
      lineHeight: parseFloat(cs.lineHeight),
      collapsed: el.options.abstractCollapsed,
      value: ta.value,
      innerHeight: Math.round(ir.height * 10) / 10,
      taHeight: Math.round(tr.height * 10) / 10,
      taTop: Math.round(tr.top * 10) / 10,
      taBottom: Math.round(tr.bottom * 10) / 10,
      btnTop: Math.round(br.top * 10) / 10,
      btnBottom: Math.round(br.bottom * 10) / 10,
      click: { x: br.left + br.width / 2, y: br.top + br.height / 2 },
    };
  });
  r.check(
    '摘要内容超出收起高度时：展开态显示「收起」按钮（aria-expanded=true）',
    expandedInfo.btnVisible &&
      expandedInfo.btnText === '收起' &&
      expandedInfo.ariaExpanded === 'true' &&
      expandedInfo.collapsed === false &&
      expandedInfo.height > expandedInfo.lineHeight * 2.5 &&
      expandedInfo.value.startsWith('第 1 行摘要'),
    expandedInfo,
  );
  r.check(
    '收起按钮悬浮于摘要右下角、与末行同高，不单独占一行',
    expandedInfo.innerHeight <= expandedInfo.taHeight + 14 &&
      expandedInfo.btnTop >= expandedInfo.taTop &&
      expandedInfo.btnBottom <= expandedInfo.taBottom + 1,
    {
      innerHeight: expandedInfo.innerHeight,
      taHeight: expandedInfo.taHeight,
      taTop: expandedInfo.taTop,
      taBottom: expandedInfo.taBottom,
      btnTop: expandedInfo.btnTop,
      btnBottom: expandedInfo.btnBottom,
    },
  );
  await page.mouse.click(expandedInfo.click.x, expandedInfo.click.y);
  await wait(260);
  const collapsedInfo = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-abstract-input');
    const row = sr.querySelector('.ink-abstract-toggle-row');
    const btn = sr.querySelector('.ink-abstract-toggle');
    const cs = getComputedStyle(ta);
    return {
      collapsed: el.options.abstractCollapsed,
      btnVisible: !row.hidden && btn.getBoundingClientRect().width > 0,
      btnText: btn.textContent,
      ariaExpanded: btn.getAttribute('aria-expanded'),
      height: ta.getBoundingClientRect().height,
      lineHeight: parseFloat(cs.lineHeight),
      overflowY: cs.overflowY,
      scrollTop: ta.scrollTop,
      value: ta.value,
      events: window.__collapseEvents.slice(),
      readonly: ta.readOnly,
    };
  });
  r.check(
    '点击「收起」：摘要收起为约两行（隐藏溢出、滚动回到顶部）并触发 abstract-collapse-change',
    collapsedInfo.collapsed === true &&
      collapsedInfo.btnVisible &&
      collapsedInfo.btnText === '展开' &&
      collapsedInfo.ariaExpanded === 'false' &&
      collapsedInfo.height >= collapsedInfo.lineHeight * 1.5 &&
      collapsedInfo.height <= collapsedInfo.lineHeight * 2.15 &&
      collapsedInfo.overflowY === 'hidden' &&
      collapsedInfo.scrollTop === 0 &&
      collapsedInfo.value === expandedInfo.value &&
      collapsedInfo.events.includes(true),
    collapsedInfo,
  );
  const collapseBtnPoint = await page.evaluate(() => {
    const btn = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-abstract-toggle');
    const r = btn.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(collapseBtnPoint.x, collapseBtnPoint.y);
  await wait(260);
  const reexpanded = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-abstract-input');
    const btn = sr.querySelector('.ink-abstract-toggle');
    return {
      collapsed: el.options.abstractCollapsed,
      btnText: btn.textContent,
      ariaExpanded: btn.getAttribute('aria-expanded'),
      height: ta.getBoundingClientRect().height,
      events: window.__collapseEvents.slice(),
    };
  });
  r.check(
    '再次点击「展开」：摘要恢复展开态并触发 abstract-collapse-change',
    reexpanded.collapsed === false &&
      reexpanded.btnText === '收起' &&
      reexpanded.ariaExpanded === 'true' &&
      reexpanded.height > expandedInfo.lineHeight * 2.5 &&
      reexpanded.events.includes(false),
    reexpanded,
  );

  // 6.2) 收起态下内容较短时不显示切换按钮；API / configure / HTML 属性控制展开收起
  const collapseApi = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-abstract-input');
    const row = sr.querySelector('.ink-abstract-toggle-row');
    window.__collapseEvents = [];
    el.setAbstract('只有一行摘要');
    await new Promise((resolve) => setTimeout(resolve, 120));
    el.setAbstractCollapsed(true);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const shortState = {
      hidden: row.hidden,
      height: ta.getBoundingClientRect().height,
      collapsed: el.options.abstractCollapsed,
      overflowY: getComputedStyle(ta).overflowY,
    };
    // 恢复长内容测试 API / configure / 属性
    el.setAbstract(Array.from({ length: 8 }, (_, i) => `第 ${i + 1} 行摘要`).join('\n'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    window.__collapseEvents = [];
    el.toggleAbstractCollapsed(false);
    const afterToggleFalse = { collapsed: el.options.abstractCollapsed, btn: sr.querySelector('.ink-abstract-toggle').textContent };
    el.toggleAbstractCollapsed();
    const afterToggle = { collapsed: el.options.abstractCollapsed, btn: sr.querySelector('.ink-abstract-toggle').textContent };
    el.configure({ abstractCollapsed: false });
    const afterConfigure = { collapsed: el.options.abstractCollapsed, btn: sr.querySelector('.ink-abstract-toggle').textContent };
    el.setAttribute('abstract-collapsed', 'true');
    await new Promise((resolve) => setTimeout(resolve, 120));
    const afterAttrTrue = {
      collapsed: el.options.abstractCollapsed,
      collapsedOpt: el.options.abstractCollapsed,
      btn: sr.querySelector('.ink-abstract-toggle').textContent,
      height: ta.getBoundingClientRect().height,
    };
    el.setAttribute('abstract-collapsed', 'false');
    await new Promise((resolve) => setTimeout(resolve, 120));
    const afterAttrFalse = { collapsed: el.options.abstractCollapsed, btn: sr.querySelector('.ink-abstract-toggle').textContent };
    return {
      shortState,
      afterToggleFalse,
      afterToggle,
      afterConfigure,
      afterAttrTrue,
      afterAttrFalse,
      events: window.__collapseEvents.slice(),
    };
  });
  r.check(
    '收起态下内容较短时隐藏切换按钮；setAbstractCollapsed / toggleAbstractCollapsed / configure / 属性均可控制',
    collapseApi.shortState.hidden === true &&
      collapseApi.shortState.collapsed === true &&
      collapseApi.shortState.overflowY === 'hidden' &&
      collapseApi.afterToggleFalse.collapsed === false &&
      collapseApi.afterToggleFalse.btn === '收起' &&
      collapseApi.afterToggle.collapsed === true &&
      collapseApi.afterToggle.btn === '展开' &&
      collapseApi.afterConfigure.collapsed === false &&
      collapseApi.afterConfigure.btn === '收起' &&
      collapseApi.afterAttrTrue.collapsed === true &&
      collapseApi.afterAttrTrue.btn === '展开' &&
      collapseApi.afterAttrTrue.height < expandedInfo.height - 20 &&
      collapseApi.afterAttrFalse.collapsed === false &&
      collapseApi.afterAttrFalse.btn === '收起' &&
      collapseApi.events.includes(true) &&
      collapseApi.events.includes(false),
    collapseApi,
  );

  // 7) setAbstract / configure({ abstract }) 双向同步；emit=false 静默；保留换行
  const api = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-abstract-input');
    el.configure({ customCss: '' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.__abstractEvents = [];
    el.setAbstract('API 摘要\n第二行');
    const afterSet = { abstract: el.getAbstract(), input: input.value, events: window.__abstractEvents.slice() };
    window.__abstractEvents = [];
    el.setAbstract('静默摘要', false);
    const afterSilent = { abstract: el.getAbstract(), input: input.value, events: window.__abstractEvents.slice() };
    window.__abstractEvents = [];
    el.configure({ abstract: '配置摘要\r\n带换行' });
    const afterConfigure = { abstract: el.getAbstract(), input: input.value, events: window.__abstractEvents.slice() };
    el.editor.setAbstract('编辑器实例摘要');
    const afterEditor = { abstract: el.getAbstract(), input: input.value, events: window.__abstractEvents.slice() };
    return { afterSet, afterSilent, afterConfigure, afterEditor };
  });
  r.check(
    'setAbstract / configure({ abstract }) / editor.setAbstract 同步输入框并规范换行，emit=false 静默',
    api.afterSet.abstract === 'API 摘要\n第二行' &&
      api.afterSet.input === 'API 摘要\n第二行' &&
      api.afterSet.events.includes('ev:API 摘要\n第二行') &&
      api.afterSet.events.includes('cb:API 摘要\n第二行') &&
      api.afterSilent.abstract === '静默摘要' &&
      api.afterSilent.input === '静默摘要' &&
      api.afterSilent.events.length === 0 &&
      api.afterConfigure.abstract === '配置摘要\n带换行' &&
      api.afterConfigure.input === '配置摘要\n带换行' &&
      api.afterConfigure.events.includes('ev:配置摘要\n带换行') &&
      api.afterEditor.abstract === '编辑器实例摘要' &&
      api.afterEditor.input === '编辑器实例摘要',
    api,
  );

  // 8) 摘要区按 Enter：焦点进入正文开头
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const input = el.shadowRoot.querySelector('.ink-abstract-input');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
  await page.keyboard.press('Enter');
  await wait(260);
  const afterEnter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return {
      focus: el.shadowRoot.activeElement?.className || '',
      sel: el.cmView.state.selection.main.head,
      abstract: el.getAbstract(),
    };
  });
  r.check(
    '摘要区按 Enter：焦点移到正文开头且不在摘要中插入换行',
    afterEnter.focus.includes('cm-content') && afterEnter.sel === 0 && afterEnter.abstract === '编辑器实例摘要',
    afterEnter,
  );

  // 9) 只读与阅读模式：摘要只读、阅读模式在正文上方可见并对齐阅读内容
  const readonlyAndReading = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-abstract-input');
    el.configure({ readonly: true });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const readonlyState = { readOnly: input.readOnly };
    el.setAbstract('只读程序可设置');
    const programmatic = { abstract: el.getAbstract(), input: input.value };
    el.configure({ readonly: false, mode: 'reading' });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const block = sr.querySelector('.ink-abstract-block');
    const reading = sr.querySelector('.ink-reading-host');
    const readingChild = reading.firstElementChild;
    const ir = input.getBoundingClientRect();
    const rr = readingChild?.getBoundingClientRect();
    return {
      readonlyState,
      programmatic,
      readingVisible: !block.hidden && !reading.hidden,
      readingReadOnly: input.readOnly,
      abstractTop: Math.round(ir.top),
      readingTop: Math.round(reading.getBoundingClientRect().top),
      alignDelta: rr ? Math.abs(ir.left - rr.left) + Math.abs(ir.width - rr.width) : null,
      readingPaddingTop: getComputedStyle(reading).paddingTop,
    };
  });
  r.check(
    '只读模式摘要只读（程序 API 可写）；阅读模式摘要区可见、只读且对齐阅读内容',
    readonlyAndReading.readonlyState.readOnly === true &&
      readonlyAndReading.programmatic.abstract === '只读程序可设置' &&
      readonlyAndReading.programmatic.input === '只读程序可设置' &&
      readonlyAndReading.readingVisible &&
      readonlyAndReading.readingReadOnly === true &&
      readonlyAndReading.abstractTop < readonlyAndReading.readingTop &&
      readonlyAndReading.alignDelta != null &&
      readonlyAndReading.alignDelta <= 4 &&
      readonlyAndReading.readingPaddingTop === '16px',
    readonlyAndReading,
  );

  // 10) 主题变量自定义摘要颜色/字号与分隔线颜色
  await page.mouse.move(10, 10);
  const themed = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'live',
      customCss:
        '.ink-root { --ink-abstract-color: rgb(10, 20, 30); --ink-abstract-font-size: 21px; --ink-article-divider: rgb(11, 22, 33); --ink-abstract-toggle-color: rgb(9, 8, 7); --ink-abstract-collapsed-height: 42px; }',
    });
    await new Promise((resolve) => setTimeout(resolve, 380));
    el.setAbstract(Array.from({ length: 6 }, (_, i) => `主题摘要 ${i + 1}`).join('\n'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    el.setAbstractCollapsed(true);
    await new Promise((resolve) => setTimeout(resolve, 140));
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-abstract-input');
    const toggle = sr.querySelector('.ink-abstract-toggle');
    const cs = getComputedStyle(input);
    const res = {
      color: cs.color,
      fontSize: cs.fontSize,
      titleDivider: getComputedStyle(sr.querySelector('.ink-title-block-inner')).borderBottomColor,
      abstractDivider: getComputedStyle(sr.querySelector('.ink-abstract-block-inner')).borderBottomColor,
      toggleColor: getComputedStyle(toggle).color,
      collapsedHeight: parseFloat(cs.height),
    };
    el.setAbstractCollapsed(false);
    el.setAbstract('只读程序可设置');
    return res;
  });
  r.check(
    '主题变量 --ink-abstract-color / --ink-abstract-font-size / --ink-article-divider / --ink-abstract-toggle-color / --ink-abstract-collapsed-height 生效',
    themed.color === 'rgb(10, 20, 30)' &&
      themed.fontSize === '21px' &&
      themed.titleDivider === 'rgb(11, 22, 33)' &&
      themed.abstractDivider === 'rgb(11, 22, 33)' &&
      themed.toggleColor === 'rgb(9, 8, 7)' &&
      themed.collapsedHeight <= 42 &&
      themed.collapsedHeight > 36,
    themed,
  );

  // 11) 开关保留内容；HTML 属性 abstract-block / abstract 生效
  const toggleAndAttrs = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-abstract-block');
    const input = sr.querySelector('.ink-abstract-input');
    el.configure({ customCss: '', abstractBlock: false });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const hiddenAgain = block.hidden;
    const preserved = el.getAbstract();
    el.configure({ abstractBlock: true });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const shownAgain = !block.hidden && input.value === preserved && input.getBoundingClientRect().height > 0;

    el.setAttribute('abstract-block', 'false');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const attrHidden = block.hidden;
    el.setAttribute('abstract-block', 'true');
    el.setAttribute('abstract', '属性摘要\n第二行');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const attrShown = !block.hidden && el.getAbstract() === '属性摘要\n第二行' && input.value === '属性摘要\n第二行';
    el.removeAttribute('abstract');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const attrCleared = el.getAbstract() === '' && input.value === '';
    return { hiddenAgain, preserved, shownAgain, attrHidden, attrShown, attrCleared };
  });
  r.check(
    'abstractBlock 开关保留摘要内容；HTML 属性 abstract-block / abstract 同步生效',
    toggleAndAttrs.hiddenAgain &&
      toggleAndAttrs.preserved === '只读程序可设置' &&
      toggleAndAttrs.shownAgain &&
      toggleAndAttrs.attrHidden &&
      toggleAndAttrs.attrShown &&
      toggleAndAttrs.attrCleared,
    toggleAndAttrs,
  );

  // 12) 新建元素 HTML 属性初始化
  const freshAttr = await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:600px;height:320px;';
    const fresh = document.createElement('ink-mark');
    fresh.setAttribute('title-block', '');
    fresh.setAttribute('title', '初始化标题');
    fresh.setAttribute('abstract-block', '');
    fresh.setAttribute('abstract', '初始化摘要\n第二行');
    fresh.setAttribute('value', '正文');
    host.appendChild(fresh);
    document.body.appendChild(host);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const sr = fresh.shadowRoot;
    const block = sr.querySelector('.ink-abstract-block');
    const res = {
      title: fresh.getTitle(),
      abstract: fresh.getAbstract(),
      input: sr.querySelector('.ink-abstract-input')?.value,
      visible: block && !block.hidden && block.getBoundingClientRect().height > 0,
      body: fresh.getValue(),
    };
    host.remove();
    return res;
  });
  r.check(
    '新建 <ink-mark title-block abstract-block abstract="...">：初始化即加载标题与摘要区',
    freshAttr.visible &&
      freshAttr.title === '初始化标题' &&
      freshAttr.abstract === '初始化摘要\n第二行' &&
      freshAttr.input === '初始化摘要\n第二行' &&
      freshAttr.body === '正文',
    freshAttr,
  );

  // 13) 重挂载恢复
  const remount = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const parent = el.parentElement;
    const next = el.nextSibling;
    el.configure({ titleBlock: true, abstractBlock: true });
    el.setTitle('重挂载标题');
    el.setAbstract('重挂载摘要');
    await new Promise((resolve) => setTimeout(resolve, 140));
    el.remove();
    await new Promise((resolve) => setTimeout(resolve, 40));
    parent.insertBefore(el, next);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-abstract-block');
    return {
      abstract: el.getAbstract(),
      title: el.getTitle(),
      input: sr.querySelector('.ink-abstract-input')?.value,
      visible: block && !block.hidden && block.getBoundingClientRect().height > 0,
    };
  });
  r.check(
    '移除后重新挂载：摘要区配置与内容完整恢复',
    remount.visible && remount.abstract === '重挂载摘要' && remount.input === '重挂载摘要' && remount.title === '重挂载标题',
    remount,
  );

  // 14) 内容区向下滚动超过阈值自动隐藏摘要区，回到顶部自动恢复（不影响标题与手动收起状态）
  const LONG_DOC =
    '开头段落\n\n' +
    Array.from({ length: 90 }, (_, i) => `第 ${i + 1} 段正文内容，用于滚动测试。`).join('\n\n') +
    '\n\n结尾段落';
  await page.evaluate(
    async ({ doc }) => {
      const el = document.querySelector('ink-mark');
      el.configure({
        mode: 'live',
        livePreview: true,
        customCss: '',
        titleBlock: true,
        title: '滚动联动标题',
        abstractBlock: true,
        abstractCollapsed: false,
        abstract: '滚动联动摘要内容',
        readonly: false,
      });
      el.setValue(doc, false);
      await new Promise((resolve) => setTimeout(resolve, 520));
      const view = el.cmView;
      view.dispatch({ selection: { anchor: 0 } });
      view.scrollDOM.scrollTop = 0;
      view.scrollDOM.dispatchEvent(new Event('scroll'));
      await new Promise((resolve) => setTimeout(resolve, 220));
    },
    { doc: LONG_DOC },
  );
  const scrollVisibility = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const abstractBlock = sr.querySelector('.ink-abstract-block');
    const titleBlock = sr.querySelector('.ink-title-block');
    const scroller = view.scrollDOM;
    const snap = () => ({
      hidden: abstractBlock.hidden,
      height: Math.round(abstractBlock.getBoundingClientRect().height),
      autoHiddenClass: sr.querySelector('.ink-root').classList.contains('ink-abstract-auto-hidden'),
      titleHidden: titleBlock.hidden,
      collapsed: el.options.abstractCollapsed,
      abstract: el.getAbstract(),
    });
    const fireScroll = async (top) => {
      scroller.scrollTop = top;
      scroller.dispatchEvent(new Event('scroll'));
      await wait(top > 0 ? 200 : 240);
    };
    const initial = snap();
    await fireScroll(12);
    const smallScroll = snap();
    await fireScroll(160);
    const scrolled = snap();
    await fireScroll(0);
    const backTop = snap();
    el.setAbstractCollapsed(true);
    await wait(120);
    const collapsedBefore = snap();
    await fireScroll(140);
    const collapsedHidden = snap();
    await fireScroll(0);
    const collapsedRestored = snap();
    el.setAbstractCollapsed(false);
    await wait(100);
    return { initial, smallScroll, scrolled, backTop, collapsedBefore, collapsedHidden, collapsedRestored, abstract: el.getAbstract() };
  });
  r.check(
    '实时预览内容区向下滚动超过阈值自动隐藏摘要区，回到顶部自动恢复（标题保持显示）',
    !scrollVisibility.initial.hidden &&
      scrollVisibility.initial.height > 0 &&
      !scrollVisibility.smallScroll.hidden &&
      scrollVisibility.smallScroll.height > 0 &&
      scrollVisibility.scrolled.hidden === true &&
      scrollVisibility.scrolled.autoHiddenClass &&
      scrollVisibility.scrolled.height === 0 &&
      scrollVisibility.scrolled.titleHidden === false &&
      scrollVisibility.scrolled.collapsed === false &&
      !scrollVisibility.backTop.hidden &&
      scrollVisibility.backTop.height > 0 &&
      !scrollVisibility.backTop.autoHiddenClass &&
      scrollVisibility.abstract === '滚动联动摘要内容',
    scrollVisibility,
  );
  r.check(
    '滚动自动隐藏不改变手动收起状态：收起时滚出隐藏、回顶仍保持收起展示',
    scrollVisibility.collapsedBefore.collapsed === true &&
      scrollVisibility.collapsedHidden.hidden === true &&
      scrollVisibility.collapsedHidden.collapsed === true &&
      scrollVisibility.collapsedRestored.hidden === false &&
      scrollVisibility.collapsedRestored.collapsed === true &&
      scrollVisibility.collapsedRestored.height > 0 &&
      scrollVisibility.collapsedRestored.height < 80,
    scrollVisibility,
  );

  // 阅读模式同样生效
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading', abstractBlock: true, abstractCollapsed: false });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    host.scrollTo({ top: 0, behavior: 'instant' });
    host.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 220));
  });
  const readingScrollVisibility = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const host = sr.querySelector('.ink-reading-host');
    const abstractBlock = sr.querySelector('.ink-abstract-block');
    const snap = () => ({
      hidden: abstractBlock.hidden,
      height: Math.round(abstractBlock.getBoundingClientRect().height),
      rootAuto: sr.querySelector('.ink-root').classList.contains('ink-abstract-auto-hidden'),
    });
    const initial = snap();
    host.scrollTo({ top: 220, behavior: 'instant' });
    host.dispatchEvent(new Event('scroll'));
    await wait(260);
    const scrolled = snap();
    host.scrollTo({ top: 0, behavior: 'instant' });
    host.dispatchEvent(new Event('scroll'));
    await wait(300);
    const backTop = snap();
    return { initial, scrolled, backTop };
  });
  r.check(
    '阅读模式内容区向下滚动超过阈值隐藏摘要区，回到顶部自动恢复',
    !readingScrollVisibility.initial.hidden &&
      readingScrollVisibility.initial.height > 0 &&
      readingScrollVisibility.scrolled.hidden === true &&
      readingScrollVisibility.scrolled.rootAuto === true &&
      readingScrollVisibility.scrolled.height === 0 &&
      readingScrollVisibility.backTop.hidden === false &&
      readingScrollVisibility.backTop.height > 0 &&
      readingScrollVisibility.backTop.rootAuto === false,
    readingScrollVisibility,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
