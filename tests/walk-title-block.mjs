import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 文章标题块 e2e：
 * - 默认不加载（隐藏），通过 configure({ titleBlock: true }) / HTML 属性 title-block 按需加载；
 * - 标题块位于内容区最顶部（工具栏下、正文编辑/阅读区之上），与正文 Markdown 内容（value）完全分离；
 * - 标题内容通过 getTitle()/setTitle()（及 configure({ title }) / HTML title 属性）读写，
 *   输入与 API 修改触发 title-change / onTitleChange，setTitle(..., false) 静默；
 * - 实时预览/源码模式标题宽度对齐编辑区正文内容宽度，阅读模式对齐阅读区内容宽度；
 * - 只读与阅读模式下标题输入框只读；标题内回车把焦点移到正文开头；
 * - 主题变量 --ink-title-* 可自定义标题颜色与字号。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
const DOC = '# 正文标题\n\n正文第一段。\n\n正文第二段。';

const wait = (ms) => page.waitForTimeout(ms);

try {
  // 1) 默认不加载标题块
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
      readonly: false,
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-title-block');
    const input = sr.querySelector('.ink-title-input');
    const main = sr.querySelector('.ink-main');
    return {
      hasBlock: !!block,
      hidden: block?.hidden === true,
      visibleHeight: block ? Math.round(block.getBoundingClientRect().height) : null,
      title: el.getTitle(),
      titleOpt: el.options.titleBlock,
      editorTitle: el.editor.getTitle(),
      inputTag: input?.tagName,
      inputEditable: input?.getAttribute('contenteditable'),
      inputRole: input?.getAttribute('role'),
      inputPart: input?.getAttribute('part'),
      blockPart: block?.getAttribute('part'),
      mainChildren: [...main.children].map((c) => c.className || c.tagName.toLowerCase()),
    };
  }, DOC);
  r.check(
    '默认不加载文章标题块（隐藏且 getTitle 为空），DOM 中标题块位于正文编辑区之前',
    initial.hasBlock &&
      initial.hidden &&
      initial.title === '' &&
      initial.editorTitle === '' &&
      initial.titleOpt === false &&
      initial.visibleHeight === 0 &&
      initial.inputTag === 'DIV' &&
      initial.inputEditable === 'true' &&
      initial.inputRole === 'textbox' &&
      initial.inputPart === 'title-input' &&
      initial.blockPart === 'title-block' &&
      initial.mainChildren.indexOf('ink-title-block') >= 0 &&
      initial.mainChildren.indexOf('ink-title-block') < initial.mainChildren.indexOf('ink-editor-host'),
    initial,
  );

  // 2) configure 开启标题块并设置初始标题；与正文内容分离
  const enabled = await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    window.__titleEvents = [];
    el.on('title-change', (detail) => window.__titleEvents.push('ev:' + detail.title));
    el.configure({
      titleBlock: true,
      title: '初始标题',
      onTitleChange: (title) => window.__titleEvents.push('cb:' + title),
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-title-block');
    const input = sr.querySelector('.ink-title-input');
    const editorHost = sr.querySelector('.ink-editor-host');
    const main = sr.querySelector('.ink-main');
    const br = block.getBoundingClientRect();
    const er = editorHost.getBoundingClientRect();
    return {
      hidden: block.hidden,
      value: input.textContent,
      placeholder: input.dataset.placeholder,
      ariaLabel: input.getAttribute('aria-label'),
      title: el.getTitle(),
      body: el.getValue(),
      inputBeforeEditor:
        [...main.children].indexOf(block) >= 0 && [...main.children].indexOf(block) < [...main.children].indexOf(editorHost),
      blockBottom: Math.round(br.bottom),
      editorTop: Math.round(er.top),
      blockTop: Math.round(br.top),
      toolbarBottom: Math.round(sr.querySelector('ink-toolbar').getBoundingClientRect().bottom),
      readonly: input.getAttribute('contenteditable') === 'false' && input.getAttribute('aria-readonly') === 'true',
      events: window.__titleEvents.slice(),
    };
  }, DOC);
  r.check(
    'configure({ titleBlock: true, title }) 加载标题块：位于内容区最顶部且与正文 value 分离',
    !enabled.hidden &&
      enabled.value === '初始标题' &&
      enabled.title === '初始标题' &&
      enabled.body === DOC &&
      !enabled.body.includes('初始标题') &&
      enabled.inputBeforeEditor &&
      enabled.blockTop >= enabled.toolbarBottom - 1 &&
      enabled.blockBottom <= enabled.editorTop + 1 &&
      enabled.readonly === false &&
      enabled.placeholder.length > 0 &&
      enabled.ariaLabel.length > 0 &&
      enabled.events.includes('ev:初始标题') &&
      enabled.events.includes('cb:初始标题'),
    enabled,
  );

  // 3) 标题块宽度对齐正文内容区
  const liveAlign = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const input = sr.querySelector('.ink-title-input');
    const content = sr.querySelector('.cm-content');
    const ir = input.getBoundingClientRect();
    const cr = content.getBoundingClientRect();
    const cs = getComputedStyle(content);
    return {
      inputLeft: Math.round(ir.left * 10) / 10,
      contentLeft: Math.round(cr.left * 10) / 10,
      inputWidth: Math.round(ir.width * 10) / 10,
      contentWidth: Math.round(cr.width * 10) / 10,
      contentPaddingTop: cs.paddingTop,
      titleFontSize: getComputedStyle(input).fontSize,
    };
  });
  r.check(
    '实时预览模式：标题块左右与正文内容区对齐，正文顶部留白随标题块启用而收紧',
    Math.abs(liveAlign.inputLeft - liveAlign.contentLeft) <= 2 &&
      Math.abs(liveAlign.inputWidth - liveAlign.contentWidth) <= 2 &&
      liveAlign.contentPaddingTop === '16px' &&
      parseFloat(liveAlign.titleFontSize) >= 24,
    liveAlign,
  );

  // 标题区与内容区之间有克制的分隔线（1px 主题边框色，对齐内容宽度）
  const divider = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const inner = sr.querySelector('.ink-title-block-inner');
    const content = sr.querySelector('.cm-content');
    const cs = getComputedStyle(inner);
    const ir = inner.getBoundingClientRect();
    const cr = content.getBoundingClientRect();
    return {
      borderBottomStyle: cs.borderBottomStyle,
      borderBottomWidth: cs.borderBottomWidth,
      borderBottomColor: cs.borderBottomColor,
      innerLeft: Math.round(ir.left * 10) / 10,
      contentLeft: Math.round(cr.left * 10) / 10,
      innerWidth: Math.round(ir.width * 10) / 10,
      contentWidth: Math.round(cr.width * 10) / 10,
    };
  });
  r.check(
    '标题区与内容区之间有极淡的 1px 分隔线且与正文内容宽度对齐',
    divider.borderBottomStyle === 'solid' &&
      divider.borderBottomWidth === '1px' &&
      divider.borderBottomColor === 'rgba(15, 23, 42, 0.06)' &&
      Math.abs(divider.innerLeft - divider.contentLeft) <= 2 &&
      Math.abs(divider.innerWidth - divider.contentWidth) <= 2,
    divider,
  );

  // 4) 输入标题：实时更新 getTitle / 事件，正文 value 不变
  const inputPoint = await page.evaluate(() => {
    const input = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-title-input');
    input.focus();
    const range = document.createRange();
    range.selectNodeContents(input);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const r = input.getBoundingClientRect();
    return { x: r.left + 12, y: r.top + r.height / 2 };
  });
  await page.mouse.click(inputPoint.x, inputPoint.y);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.type('腾讯文档风格标题');
  await wait(260);
  const typed = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-title-input');
    return {
      title: el.getTitle(),
      value: input.textContent,
      body: el.getValue(),
      focused: sr.activeElement === input,
      events: window.__titleEvents.slice(),
    };
  });
  r.check(
    '在标题块输入：getTitle 实时更新、触发 title-change / onTitleChange，正文 value 不变',
    typed.title === '腾讯文档风格标题' &&
      typed.value === '腾讯文档风格标题' &&
      typed.body === DOC &&
      typed.focused &&
      typed.events.includes('ev:腾讯文档风格标题') &&
      typed.events.includes('cb:腾讯文档风格标题'),
    typed,
  );

  // 5) setTitle / configure({ title }) 双向同步；emit=false 静默
  const api = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-title-input');
    window.__titleEvents = [];
    el.setTitle('API 设置标题');
    const afterSet = { title: el.getTitle(), input: input.textContent, events: window.__titleEvents.slice() };
    window.__titleEvents = [];
    el.setTitle('静默标题', false);
    const afterSilent = { title: el.getTitle(), input: input.textContent, events: window.__titleEvents.slice() };
    window.__titleEvents = [];
    el.configure({ title: '配置标题\n带换行' });
    const afterConfigure = { title: el.getTitle(), input: input.textContent, events: window.__titleEvents.slice() };
    el.editor.setTitle('编辑器实例标题');
    const afterEditor = { title: el.getTitle(), input: input.textContent, events: window.__titleEvents.slice() };
    return { afterSet, afterSilent, afterConfigure, afterEditor };
  });
  r.check(
    'setTitle / configure({ title }) / editor.setTitle 均同步输入框与 getTitle，emit=false 保持静默',
    api.afterSet.title === 'API 设置标题' &&
      api.afterSet.input === 'API 设置标题' &&
      api.afterSet.events.includes('ev:API 设置标题') &&
      api.afterSet.events.includes('cb:API 设置标题') &&
      api.afterSilent.title === '静默标题' &&
      api.afterSilent.input === '静默标题' &&
      api.afterSilent.events.length === 0 &&
      api.afterConfigure.title === '配置标题 带换行' &&
      api.afterConfigure.input === '配置标题 带换行' &&
      api.afterConfigure.events.includes('ev:配置标题 带换行') &&
      api.afterEditor.title === '编辑器实例标题' &&
      api.afterEditor.input === '编辑器实例标题',
    api,
  );

  // 6) 标题内按 Enter：焦点进入正文开头
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const input = el.shadowRoot.querySelector('.ink-title-input');
    input.focus();
    const range = document.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.keyboard.press('Enter');
  await wait(260);
  const afterEnter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    return {
      focus: sr.activeElement?.className || '',
      sel: el.cmView.state.selection.main.head,
    };
  });
  r.check(
    '标题块内按 Enter：焦点移到正文开头（光标位于文档起始位置）',
    afterEnter.focus.includes('cm-content') && afterEnter.sel === 0,
    afterEnter,
  );

  // 7) 只读与阅读模式：标题输入框只读，标题在阅读模式顶部可见并对齐阅读内容
  const readonlyAndReading = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const input = sr.querySelector('.ink-title-input');
    el.configure({ readonly: true });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const readonlyState = { readOnly: input.getAttribute('contenteditable') === 'false' && input.getAttribute('aria-readonly') === 'true' };
    el.setTitle('只读也能程序设置');
    const programmatic = { title: el.getTitle(), input: input.textContent };
    el.configure({ readonly: false, mode: 'reading' });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const titleBlock = sr.querySelector('.ink-title-block');
    const reading = sr.querySelector('.ink-reading-host');
    const readingChild = reading.firstElementChild;
    const tr = input.getBoundingClientRect();
    const rr = readingChild?.getBoundingClientRect();
    return {
      readonlyState,
      programmatic,
      readingVisible: !titleBlock.hidden && !reading.hidden,
      readingReadOnly: input.getAttribute('contenteditable') === 'false' && input.getAttribute('aria-readonly') === 'true',
      titleTop: Math.round(tr.top),
      readingTop: Math.round(reading.getBoundingClientRect().top),
      alignDelta: rr ? Math.abs(tr.left - rr.left) + Math.abs(tr.width - rr.width) : null,
      readingPaddingTop: getComputedStyle(reading).paddingTop,
    };
  });
  r.check(
    '只读模式标题输入框只读（程序 API 仍可设置）；阅读模式标题块可见、只读且与阅读区内容对齐',
    readonlyAndReading.readonlyState.readOnly === true &&
      readonlyAndReading.programmatic.title === '只读也能程序设置' &&
      readonlyAndReading.programmatic.input === '只读也能程序设置' &&
      readonlyAndReading.readingVisible &&
      readonlyAndReading.readingReadOnly === true &&
      readonlyAndReading.titleTop < readonlyAndReading.readingTop &&
      readonlyAndReading.alignDelta != null &&
      readonlyAndReading.alignDelta <= 4 &&
      readonlyAndReading.readingPaddingTop === '16px',
    readonlyAndReading,
  );

  // 8) 主题变量自定义标题颜色/字号
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'live',
      customCss: '.ink-root { --ink-title-color: rgb(10, 20, 30); --ink-title-font-size: 40px; --ink-title-placeholder: rgb(1, 2, 3); }',
    });
    await new Promise((resolve) => setTimeout(resolve, 380));
  });
  const themed = await page.evaluate(() => {
    const input = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-title-input');
    const cs = getComputedStyle(input);
    return { color: cs.color, fontSize: cs.fontSize, caretColor: cs.caretColor };
  });
  r.check(
    '主题变量 --ink-title-color / --ink-title-font-size 可自定义标题样式',
    themed.color === 'rgb(10, 20, 30)' && themed.fontSize === '40px',
    themed,
  );

  // 9) configure 关闭/重新开启标题块保留标题内容；HTML 属性 title-block / title 可读写
  const toggleAndAttrs = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-title-block');
    const input = sr.querySelector('.ink-title-input');
    el.configure({ customCss: '', titleBlock: false });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const hiddenAgain = block.hidden;
    const preserved = el.getTitle();
    el.configure({ titleBlock: true });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const shownAgain = !block.hidden && input.textContent === preserved;

    el.setAttribute('title-block', 'false');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const attrHidden = block.hidden;
    el.setAttribute('title-block', 'true');
    el.setAttribute('title', '属性标题');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const attrShown = !block.hidden && el.getTitle() === '属性标题' && input.textContent === '属性标题';
    el.removeAttribute('title');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const attrCleared = el.getTitle() === '' && input.textContent === '';
    return { hiddenAgain, preserved, shownAgain, attrHidden, attrShown, attrCleared };
  });
  r.check(
    'titleBlock 开关保留标题内容；HTML 属性 title-block 与 title 通过 configure 同步生效',
    toggleAndAttrs.hiddenAgain &&
      toggleAndAttrs.preserved === '只读也能程序设置' &&
      toggleAndAttrs.shownAgain &&
      toggleAndAttrs.attrHidden &&
      toggleAndAttrs.attrShown &&
      toggleAndAttrs.attrCleared,
    toggleAndAttrs,
  );

  // 10) HTML 属性初始化：新建元素 title-block + title 直接渲染
  const freshAttr = await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:600px;height:320px;';
    const fresh = document.createElement('ink-mark');
    fresh.setAttribute('title-block', '');
    fresh.setAttribute('title', '属性初始化标题');
    fresh.setAttribute('value', '正文');
    host.appendChild(fresh);
    document.body.appendChild(host);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const sr = fresh.shadowRoot;
    const res = {
      title: fresh.getTitle(),
      input: sr.querySelector('.ink-title-input')?.textContent,
      blockVisible: sr.querySelector('.ink-title-block') && !sr.querySelector('.ink-title-block').hidden,
      body: fresh.getValue(),
    };
    host.remove();
    return res;
  });
  r.check(
    '新建 <ink-mark title-block title="...">：初始化即加载标题块并保留正文分离',
    freshAttr.blockVisible && freshAttr.title === '属性初始化标题' && freshAttr.input === '属性初始化标题' && freshAttr.body === '正文',
    freshAttr,
  );

  // 11) 重挂载恢复标题与配置
  const remount = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const parent = el.parentElement;
    const next = el.nextSibling;
    el.configure({ titleBlock: true });
    el.setTitle('重挂载标题');
    await new Promise((resolve) => setTimeout(resolve, 120));
    el.remove();
    await new Promise((resolve) => setTimeout(resolve, 40));
    parent.insertBefore(el, next);
    await new Promise((resolve) => setTimeout(resolve, 550));
    const sr = el.shadowRoot;
    return {
      title: el.getTitle(),
      input: sr.querySelector('.ink-title-input')?.textContent,
      visible: sr.querySelector('.ink-title-block') && !sr.querySelector('.ink-title-block').hidden,
    };
  });
  r.check(
    '移除后重新挂载：标题块配置与标题内容完整恢复',
    remount.visible && remount.title === '重挂载标题' && remount.input === '重挂载标题',
    remount,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
