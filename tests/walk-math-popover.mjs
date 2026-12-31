import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 公式编辑弹窗 e2e：
 * - 块级公式弹窗始终位于公式块正下方、水平居中，靠近视口底部时不翻到上方且不溢出视口；
 * - 分类符号/模板面板（常用/结构/希腊/矩阵/符号）、模板多占位符 Tab 切换、选中内容自动填充；
 * - 空格展开 \命令、实时预览与语法错误提示、复制 LaTeX、重置、应用回写；
 * - 行内公式弹窗保持行内模式与定位，应用后写回 $...$。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const BLOCK_DOC = '# 公式测试\n\n段落\n\n$$\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n$$\n\n下面段落\n\n行内公式 $E=mc^2$ 结尾。';

const prepareBlock = async (doc = BLOCK_DOC) => {
  await page.evaluate(
    async (text) => {
      const el = document.querySelector('ink-mark');
      const sr = el.shadowRoot;
      // 关闭可能残留的弹窗
      sr.querySelector('.ink-math-popover-input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      el.configure({ mode: 'live', livePreview: true });
      el.setValue(text, false);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const view = el.cmView;
      const last = view.state.doc.line(view.state.doc.lines);
      view.dispatch({ selection: { anchor: last.to } });
      await new Promise((resolve) => setTimeout(resolve, 350));
    },
    doc,
  );
};

const openBlockPopover = async () => {
  return page.evaluate(async () => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const block = sr.querySelector('.ink-math-block');
    if (!block) return { opened: false };
    block.querySelector('.ink-math-edit-toggle').click();
    await new Promise((resolve) => setTimeout(resolve, 250));
    const pop = sr.querySelector('.ink-math-popover');
    if (!pop) return { opened: false };
    const br = block.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    return {
      opened: true,
      block: { left: br.left, right: br.right, top: br.top, bottom: br.bottom, cx: (br.left + br.right) / 2 },
      pop: { left: pr.left, right: pr.right, top: pr.top, bottom: pr.bottom, cx: (pr.left + pr.right) / 2, width: pr.width },
      gap: Math.round((pr.top - br.bottom) * 10) / 10,
      centerDiff: Math.round(Math.abs((pr.left + pr.right) / 2 - (br.left + br.right) / 2) * 10) / 10,
      innerHeight: window.innerHeight,
      title: pop.querySelector('.ink-math-popover-title')?.textContent,
      badge: pop.querySelector('.ink-math-popover-mode')?.textContent,
      tabs: [...pop.querySelectorAll('.ink-math-popover-tab')].map((t) => t.textContent),
      commonCount: pop.querySelectorAll('.ink-math-popover-symbols button').length,
      hasCopy: !!pop.querySelector('.ink-math-popover-copy'),
      hasReset: !!pop.querySelector('.ink-math-popover-reset'),
      hint: pop.querySelector('.ink-math-popover-hint')?.textContent,
      hintTitle: pop.querySelector('.ink-math-popover-hint')?.getAttribute('title'),
      hintWhiteSpace: getComputedStyle(pop.querySelector('.ink-math-popover-hint')).whiteSpace,
      hintHeight: Math.round(pop.querySelector('.ink-math-popover-hint').getBoundingClientRect().height),
      hintTruncated:
        pop.querySelector('.ink-math-popover-hint').scrollWidth > pop.querySelector('.ink-math-popover-hint').clientWidth + 1,
      actionsWrap: getComputedStyle(pop.querySelector('.ink-math-popover-actions')).flexWrap,
      actionButtonTops: [...pop.querySelectorAll('.ink-math-popover-actions button')].map((b) =>
        Math.round(b.getBoundingClientRect().top),
      ),
      textareaHeight: Math.round(pop.querySelector('.ink-math-popover-input').getBoundingClientRect().height),
    };
  });
};

try {
  // 1) 块级公式弹窗：正下方 + 水平居中 + 基础结构
  await prepareBlock();
  const opened = await openBlockPopover();
  r.check(
    '块级公式编辑框位于公式块正下方并水平居中',
    opened.opened &&
      opened.gap >= 7 &&
      opened.gap <= 12 &&
      opened.centerDiff <= 1 &&
      opened.pop.top >= opened.block.bottom,
    opened,
  );
  r.check(
    '编辑框具备标题/模式徽标/复制/重置/五个分类面板',
    opened.title === '编辑公式' &&
      opened.badge === '块级公式' &&
      opened.hasCopy &&
      opened.hasReset &&
      JSON.stringify(opened.tabs) === JSON.stringify(['常用', '结构', '希腊', '矩阵', '符号']) &&
      opened.commonCount >= 20 &&
      opened.hint.includes('Enter') &&
      opened.hint.includes('应用') &&
      (opened.hintTitle || '').includes('Tab'),
    opened,
  );
  r.check(
    '底部说明文字单行不换行且完整展示，操作按钮同排显示',
    opened.hintWhiteSpace === 'nowrap' &&
      opened.hintHeight <= 18 &&
      !opened.hintTruncated &&
      opened.actionsWrap === 'nowrap' &&
      opened.actionButtonTops.length === 2 &&
      opened.actionButtonTops[0] === opened.actionButtonTops[1],
    opened,
  );
  r.check(
    '单行公式输入框按内容自动收缩为紧凑高度（不是固定 5 行高）',
    opened.textareaHeight >= 42 && opened.textareaHeight <= 70,
    { textareaHeight: opened.textareaHeight },
  );

  // 2) 分类切换
  const categories = await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const click = (id) => {
      pop.querySelector(`.ink-math-popover-tab[data-category="${id}"]`).click();
      return [...pop.querySelectorAll('.ink-math-popover-symbols button')].map((b) => b.textContent);
    };
    const structure = click('structure');
    const greek = click('greek');
    const matrix = click('matrix');
    const symbols = click('symbols');
    const templateCount = pop.querySelectorAll('.ink-math-popover-symbols button.is-template').length;
    return { structure, greek, matrix, symbols, templateCount };
  });
  r.check(
    '分类面板可切换：结构/希腊/矩阵/符号内容正确',
    categories.structure.includes('lim') &&
      categories.greek.includes('Ω') &&
      categories.matrix.includes('2×2') &&
      categories.matrix.includes('cases') &&
      categories.matrix.includes('aligned') &&
      categories.symbols.includes('∞') &&
      categories.symbols.includes('≤'),
    categories,
  );

  // 3) 模板插入 + 多占位符 Tab 切换
  await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.value = '';
    ta.setSelectionRange(0, 0);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    pop.querySelector('.ink-math-popover-tab[data-category="structure"]').click();
    [...pop.querySelectorAll('.ink-math-popover-symbols button')].find((b) => b.title.startsWith('分数')).click();
  });
  await page.keyboard.type('a');
  await page.keyboard.press('Tab');
  await page.keyboard.type('b');
  await page.waitForTimeout(220);
  const templateRes = await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    return {
      value: ta.value,
      start: ta.selectionStart,
      status: pop.querySelector('.ink-math-popover-status').textContent,
      hasPreview: !!pop.querySelector('.ink-math-popover-preview .katex'),
    };
  });
  r.check(
    '模板支持多占位符与 Tab 切换，实时预览正常',
    templateRes.value === '\\frac{a}{b}' &&
      templateRes.hasPreview &&
      templateRes.status === '实时预览',
    templateRes,
  );

  // 4) 选中文本后点击模板：自动填充首个占位符并把光标移到下一占位
  await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.value = 'x+y';
    ta.setSelectionRange(0, 3);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    pop.querySelector('.ink-math-popover-tab[data-category="structure"]').click();
    [...pop.querySelectorAll('.ink-math-popover-symbols button')].find((b) => b.title.startsWith('分数')).click();
  });
  await page.keyboard.type('2');
  await page.waitForTimeout(180);
  const wrapRes = await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    return { value: ta.value, status: pop.querySelector('.ink-math-popover-status').textContent };
  });
  r.check('选中文本后点击模板可自动包裹并跳转到下一占位符', wrapRes.value === '\\frac{x+y}{2}', wrapRes);

  // 5) 空格展开 \命令（\sqrt 后空格）
  await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.focus();
    ta.value = '\\sqrt';
    ta.setSelectionRange(5, 5);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Space');
  await page.keyboard.type('x');
  await page.waitForTimeout(180);
  const spaceRes = await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    return { value: ta.value, status: pop.querySelector('.ink-math-popover-status').textContent };
  });
  r.check('空格展开 \\命令 模板并支持占位输入', spaceRes.value === '\\sqrt{x}' && spaceRes.status === '实时预览', spaceRes);

  // 5.5) 多行内容时输入框自动增高（不超过 220px）
  const autoGrowRes = await page.evaluate(async () => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    const before = ta.getBoundingClientRect().height;
    ta.value = 'a\nb\nc\nd\ne\nf\ng\nh';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    const grown = ta.getBoundingClientRect().height;
    ta.value = 'a';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    const shrunk = ta.getBoundingClientRect().height;
    return { before: Math.round(before), grown: Math.round(grown), shrunk: Math.round(shrunk) };
  });
  r.check(
    '多行公式时输入框自动增高、恢复单行后自动收缩',
    autoGrowRes.grown > autoGrowRes.before + 40 && autoGrowRes.grown <= 220 && autoGrowRes.shrunk <= 70,
    autoGrowRes,
  );

  // 5.6) 回车换行不关闭弹窗；Ctrl/⌘+Enter 才应用
  await page.evaluate(() => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.focus();
    ta.value = 'a';
    ta.setSelectionRange(1, 1);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('b');
  await page.waitForTimeout(150);
  const enterRes = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const pop = sr.querySelector('.ink-math-popover');
    const ta = pop?.querySelector('.ink-math-popover-input');
    return {
      open: !!pop,
      value: ta?.value,
      active: sr.activeElement?.className,
      height: ta ? Math.round(ta.getBoundingClientRect().height) : null,
    };
  });
  r.check(
    '回车在公式输入框中插入换行且弹窗保持打开',
    enterRes.open && enterRes.value === 'a\nb' && enterRes.active === 'ink-math-popover-input' && enterRes.height >= 52,
    enterRes,
  );

  // 6) 语法错误提示
  const invalidRes = await page.evaluate(async () => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.value = '\\frac{';
    ta.setSelectionRange(6, 6);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 250));
    const status = pop.querySelector('.ink-math-popover-status');
    const preview = pop.querySelector('.ink-math-popover-preview');
    const katexErr = preview.querySelector('.katex-error');
    return {
      status: status.textContent,
      statusError: status.classList.contains('is-error'),
      previewError: preview.classList.contains('ink-math-error'),
      hasKatexError: !!katexErr,
      errorColor: katexErr ? getComputedStyle(katexErr).color : null,
    };
  });
  r.check(
    '公式语法错误时显示错误状态与错误预览（主题危险色）',
    invalidRes.status.includes('语法错误') &&
      invalidRes.statusError &&
      invalidRes.previewError &&
      invalidRes.hasKatexError &&
      invalidRes.errorColor === 'rgb(220, 38, 38)',
    invalidRes,
  );

  // 7) 复制 LaTeX 与重置
  const actionRes = await page.evaluate(async () => {
    const pop = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    let copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (v) => { copied = v; } },
      configurable: true,
    });
    ta.value = 'a^2+b^2=c^2';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const copyBtn = pop.querySelector('.ink-math-popover-copy');
    copyBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const copiedText = copied;
    const copyLabel = copyBtn.textContent;
    pop.querySelector('.ink-math-popover-reset').click();
    await new Promise((resolve) => setTimeout(resolve, 60));
    return { copiedText, copyLabel, resetValue: ta.value, status: pop.querySelector('.ink-math-popover-status').textContent };
  });
  r.check(
    '复制 LaTeX 与重置按钮正常工作',
    actionRes.copiedText === 'a^2+b^2=c^2' &&
      actionRes.copyLabel === '已复制' &&
      actionRes.resetValue === '\\int_0^1 x^2 \\, dx = \\frac{1}{3}' &&
      actionRes.status === '实时预览',
    actionRes,
  );

  // 8) 应用回写块级公式
  const applyRes = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const pop = el.shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.value = 'a^2+b^2=c^2';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    pop.querySelector('.ink-math-popover-actions button.primary').click();
    await new Promise((resolve) => setTimeout(resolve, 250));
    return { doc: el.cmView.state.doc.toString(), popGone: !el.shadowRoot.querySelector('.ink-math-popover') };
  });
  r.check(
    '应用按钮回写块级公式并关闭弹窗',
    applyRes.doc.includes('$$\na^2+b^2=c^2\n$$') && applyRes.popGone,
    applyRes,
  );

  // 8.5) Ctrl/⌘+Enter 快捷键应用并关闭弹窗
  await prepareBlock();
  await openBlockPopover();
  const shortcutRes = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const pop = el.shadowRoot.querySelector('.ink-math-popover');
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.focus();
    ta.value = 'x^2+y^2=z^2';
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return { focused: el.shadowRoot.activeElement === ta };
  });
  if (shortcutRes.focused) await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(250);
  const shortcutAfter = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return { doc: el.cmView.state.doc.toString(), popGone: !el.shadowRoot.querySelector('.ink-math-popover') };
  });
  r.check(
    'Ctrl/⌘+Enter 应用公式并关闭弹窗',
    shortcutAfter.popGone && shortcutAfter.doc.includes('$$\nx^2+y^2=z^2\n$$'),
    { shortcutRes, shortcutAfter },
  );

  // 9) 行内公式弹窗
  await prepareBlock('段落\n\n行内公式 $E=mc^2$ 结尾。\n\n下一段');
  const inlineRes = await page.evaluate(async () => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const inlineWidget = sr.querySelector('.ink-math-inline');
    if (!inlineWidget) return { opened: false };
    inlineWidget.querySelector('.ink-math-edit-toggle').click();
    await new Promise((resolve) => setTimeout(resolve, 220));
    const pop = sr.querySelector('.ink-math-popover');
    if (!pop) return { opened: false };
    const ta = pop.querySelector('.ink-math-popover-input');
    ta.value = 'E=mc^2+1';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    pop.querySelector('.ink-math-popover-actions button.primary').click();
    await new Promise((resolve) => setTimeout(resolve, 220));
    return {
      opened: true,
      badge: pop.querySelector('.ink-math-popover-mode')?.textContent,
      doc: document.querySelector('ink-mark').cmView.state.doc.toString(),
    };
  });
  r.check(
    '行内公式弹窗以行内模式打开并写回 $...$',
    inlineRes.opened && inlineRes.badge === '行内公式' && inlineRes.doc.includes('$E=mc^2+1$'),
    inlineRes,
  );

  // 10) 靠近视口底部的块级公式：始终在正下方、不翻到上方且不溢出视口
  const paras = Array.from({ length: 18 }, (_, i) => `段落 ${i + 1}`).join('\n\n');
  await prepareBlock(`${paras}\n\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$\n\n结尾`);
  const bottomRes = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const pos = view.state.doc.toString().indexOf('$$');
    const block = view.lineBlockAt(pos);
    const sc = view.scrollDOM;
    sc.scrollTop = view.documentTop + block.top - 500;
    await new Promise((resolve) => setTimeout(resolve, 250));
    const sr = el.shadowRoot;
    const mathBlock = sr.querySelector('.ink-math-block');
    mathBlock.querySelector('.ink-math-edit-toggle').click();
    await new Promise((resolve) => setTimeout(resolve, 250));
    const pop = sr.querySelector('.ink-math-popover');
    const br = mathBlock.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    return {
      block: { top: br.top, bottom: br.bottom, cx: (br.left + br.right) / 2 },
      pop: { top: pr.top, bottom: pr.bottom, cx: (pr.left + pr.right) / 2 },
      gap: Math.round((pr.top - br.bottom) * 10) / 10,
      inViewport: pr.top >= 0 && pr.bottom <= window.innerHeight + 1,
      below: pr.top >= br.bottom,
      centered: Math.abs((pr.left + pr.right) / 2 - (br.left + br.right) / 2) <= 1,
      innerHeight: window.innerHeight,
    };
  });
  r.check(
    '靠近视口底部时编辑框仍位于公式块正下方且不溢出视口',
    bottomRes.below && bottomRes.gap >= 7 && bottomRes.centered && bottomRes.inViewport,
    bottomRes,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
