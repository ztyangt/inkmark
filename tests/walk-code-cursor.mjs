import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 代码块光标定位 e2e：
 * - 卡片态单击代码区任意行列：进入编辑态并把输入区光标放到被点击的字符位置；
 * - 键盘方向键可进入/穿过/离开代码块（默认会整块跳过）：
 *   - 前一行按 ArrowDown 进入首行（尽量保持列），后一行按 ArrowUp 进入末行（尽量保持列）；
 *   - 行尾按 ArrowRight 进入代码开头，后一行行首按 ArrowLeft 进入代码末尾；
 *   - 输入区首/末视觉行按 ArrowUp/ArrowDown、开头按 ArrowLeft、末尾按 ArrowRight 移出代码块；
 *   - 自动换行的长行仅在首/末视觉行才移出，中间视觉行方向键仍在输入区内移动；
 * - Esc 退出编辑态并把编辑器光标移到代码块围栏外。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const DOC = '段落之前\n\n```js\nconst answer = 42;\nfunction hello() {\n  return "hi";\n}\n```\n\n段落之后';

async function resetDoc(doc = DOC, { anchor = 0, customCss = '', lineWrapping = true } = {}) {
  await page.evaluate(
    async ({ doc, anchor, customCss, lineWrapping }) => {
      const el = document.querySelector('ink-mark');
      el.configure({ mode: 'live', livePreview: true, lineWrapping, customCss });
      el.setValue(doc, false);
      await new Promise((resolve) => setTimeout(resolve, 420));
      const view = el.cmView;
      view.dispatch({ selection: { anchor } });
      view.focus();
      await new Promise((resolve) => setTimeout(resolve, 260));
    },
    { doc, anchor, customCss, lineWrapping },
  );
}

const state = () =>
  page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    const sel = view.state.selection.main;
    const line = view.state.doc.lineAt(sel.head);
    const ta = sr.querySelector('.ink-code-input');
    return {
      head: sel.head,
      line: line.number,
      text: line.text,
      col: sel.head - line.from,
      editing: !!ta,
      taSel: ta ? [ta.selectionStart, ta.selectionEnd] : null,
      focus: sr.activeElement?.tagName + '.' + (sr.activeElement?.className || ''),
    };
  });

async function press(key, times = 1) {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await page.waitForTimeout(180);
  }
  return state();
}

try {
  const blockFrom = DOC.indexOf('```js');
  const blockTo = DOC.indexOf('```\n\n段落之后') + 3;
  const codeFrom = DOC.indexOf('const answer');
  const codeEnd = DOC.indexOf('```\n\n段落之后') - 1;
  // 开围栏前一行（空行）的行尾位置 = 开围栏行起始位置前一位
  const prevLineEnd = blockFrom - 1;
  const nextLineStart = blockTo + 1;

  // 1) 卡片态点击代码区任意行列：光标落在被点击字符位置
  await resetDoc(DOC, { anchor: 0 });
  const clickChecks = [];
  for (let lineIdx = 0; lineIdx < 4; lineIdx++) {
    const point = await page.evaluate(() => {
      const pre = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-pre');
      const r = pre.getBoundingClientRect();
      const cs = getComputedStyle(pre);
      return {
        left: r.left + parseFloat(cs.paddingLeft) + 48,
        top: r.top + parseFloat(cs.paddingTop),
        lineHeight: parseFloat(cs.lineHeight),
      };
    });
    await page.mouse.click(point.left, point.top + point.lineHeight * lineIdx + point.lineHeight / 2);
    await page.waitForTimeout(320);
    const afterClick = await state();
    clickChecks.push(afterClick);
    // 退出编辑态，准备下一次点击
    await page.evaluate(async () => {
      const el = document.querySelector('ink-mark');
      el.cmView.dispatch({ selection: { anchor: 0 } });
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
  }
  const expectedLines = [4, 5, 6, 7];
  r.check(
    '单击代码区每一行：进入编辑态且输入区光标落在对应代码行',
    clickChecks.every(
      (s, i) => s.editing && s.focus === 'TEXTAREA.ink-code-input' && s.line === expectedLines[i] && s.taSel[0] === s.head - codeFrom,
    ) && clickChecks.map((s) => s.line).join(',') === expectedLines.join(','),
    clickChecks,
  );
  // CodeMirror 的 hideNativeSelection 会注入 `.cm-content :focus { caret-color: initial !important }`，
  // 输入区文字为 transparent 时必须确保 caret-color 未被覆盖成透明，否则点击后看不到光标
  const caretPoint = await page.evaluate(() => {
    const pre = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-pre');
    const r = pre.getBoundingClientRect();
    const cs = getComputedStyle(pre);
    return { x: r.left + parseFloat(cs.paddingLeft) + 30, y: r.top + parseFloat(cs.paddingTop) + parseFloat(cs.lineHeight) / 2 };
  });
  await page.mouse.click(caretPoint.x, caretPoint.y);
  await page.waitForTimeout(350);
  const caretStyle = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    if (!ta) return { missing: true };
    ta.focus();
    const cs = getComputedStyle(ta);
    const probe = document.createElement('div');
    probe.style.color = 'var(--ink-code-text, #24292f)';
    sr.querySelector('.ink-root').appendChild(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    const sel = getComputedStyle(ta, '::selection');
    return { caretColor: cs.caretColor, color: cs.color, expected, selectionBg: sel.backgroundColor };
  });
  r.check(
    '点击进入编辑态后输入区光标颜色可见（不被 CodeMirror 主题覆盖为透明）',
    caretStyle.caretColor === caretStyle.expected && caretStyle.caretColor !== 'rgba(0, 0, 0, 0)' && caretStyle.color === 'rgba(0, 0, 0, 0)',
    caretStyle,
  );

  // 2) 键盘上下键进入/离开代码块（保持列位置）
  await resetDoc(DOC, { anchor: prevLineEnd });
  const downEnter = await press('ArrowDown');
  r.check(
    '前一行按 ArrowDown：进入代码块首行并聚焦输入区（不整块跳过）',
    downEnter.editing && downEnter.focus === 'TEXTAREA.ink-code-input' && downEnter.line === 4 && downEnter.col === 0,
    downEnter,
  );
  const downSecond = await press('ArrowDown');
  r.check(
    '代码块内按 ArrowDown：光标移动到下一行并保持相对列位置',
    downSecond.editing && downSecond.line === 5 && downSecond.col === 0 && downSecond.taSel[0] === 19,
    downSecond,
  );
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('select', { bubbles: true }));
  });
  await page.waitForTimeout(160);
  const downExit = await press('ArrowDown');
  r.check(
    '输入区末行按 ArrowDown：移出代码块到闭围栏后一行',
    !downExit.editing && downExit.line === 9 && downExit.col === 0 && downExit.head === nextLineStart,
    downExit,
  );
  const upReenter = await press('ArrowUp');
  const lastCodeLineStart = DOC.lastIndexOf('\n}', codeEnd) + 1;
  r.check(
    '代码块后一行按 ArrowUp：重新进入代码块末行并保持列位置',
    upReenter.editing && upReenter.line === 7 && upReenter.taSel[0] === lastCodeLineStart - codeFrom,
    upReenter,
  );
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    ta.focus();
    ta.setSelectionRange(0, 0);
    ta.dispatchEvent(new Event('select', { bubbles: true }));
  });
  await page.waitForTimeout(160);
  const upExit = await press('ArrowUp');
  r.check(
    '输入区首行按 ArrowUp：移出代码块到开围栏前一行',
    !upExit.editing && upExit.line === 2 && upExit.head === prevLineEnd,
    upExit,
  );

  // 3) 键盘左右键进入/离开代码块
  await resetDoc(DOC, { anchor: prevLineEnd });
  const rightEnter = await press('ArrowRight');
  r.check(
    '代码块前一行行尾按 ArrowRight：进入代码块开头并聚焦输入区',
    rightEnter.editing && rightEnter.focus === 'TEXTAREA.ink-code-input' && rightEnter.line === 4 && rightEnter.taSel[0] === 0,
    rightEnter,
  );
  const leftExit = await press('ArrowLeft');
  r.check(
    '输入区开头按 ArrowLeft：移出代码块到前一行行尾',
    !leftExit.editing && leftExit.line === 2 && leftExit.head === prevLineEnd,
    leftExit,
  );
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      ta.dispatchEvent(new Event('select', { bubbles: true }));
    }
  });
  await resetDoc(DOC, { anchor: nextLineStart });
  const leftEnter = await press('ArrowLeft');
  r.check(
    '代码块后一行行首按 ArrowLeft：进入代码块末尾并聚焦输入区',
    leftEnter.editing && leftEnter.focus === 'TEXTAREA.ink-code-input' && leftEnter.line === 7 && leftEnter.taSel[0] === codeEnd - codeFrom,
    leftEnter,
  );
  const rightExit = await press('ArrowRight');
  r.check(
    '输入区末尾按 ArrowRight：移出代码块到闭围栏后一行',
    !rightExit.editing && rightExit.line === 9 && rightExit.head === nextLineStart,
    rightExit,
  );

  // 4) Esc 退出编辑态
  await resetDoc(DOC, { anchor: prevLineEnd });
  await press('ArrowDown');
  const escExit = await press('Escape');
  r.check(
    '输入区按 Esc：退出编辑态并把编辑器光标移到代码块围栏外',
    !escExit.editing && escExit.focus === 'DIV.cm-content cm-lineWrapping' && escExit.line === 2 && escExit.head === prevLineEnd,
    escExit,
  );

  // 5) 自动换行长行：仅在首/末视觉行移出，中间视觉行仍在输入区内移动
  const longCode = 'x'.repeat(180);
  const DOC_WRAP = `前\n\n\`\`\`js\n${longCode}\n\`\`\`\n\n后`;
  const wrapPrevEnd = DOC_WRAP.indexOf('```js') - 1;
  await resetDoc(DOC_WRAP, { anchor: wrapPrevEnd, customCss: '.ink-root { --ink-code-max-width: 320px; }' });
  const wrapEnter = await press('ArrowDown');
  const wrapDownInside = await press('ArrowDown', 2);
  const wrapCaret = await page.evaluate(() => {
    const ta = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-code-input');
    return { sel: ta.selectionStart, valueLen: ta.value.length, focused: document.querySelector('ink-mark').shadowRoot.activeElement === ta };
  });
  r.check(
    '自动换行长行：ArrowDown 进入后中间视觉行仍在输入区内移动不退出',
    wrapEnter.editing && wrapDownInside.editing && wrapCaret.focused && wrapCaret.sel > 0 && wrapDownInside.taSel[0] === wrapCaret.sel,
    { wrapEnter, wrapDownInside, wrapCaret },
  );
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('select', { bubbles: true }));
  });
  await page.waitForTimeout(160);
  // 末视觉行还需要再按一次 ArrowDown 才退出（单逻辑行 -> 末视觉行由镜像判断）
  const wrapEndDown = await press('ArrowDown');
  r.check(
    '自动换行长行：在末视觉行按 ArrowDown 才移出代码块',
    !wrapEndDown.editing && wrapEndDown.line === 6 && wrapEndDown.focus === 'DIV.cm-content cm-lineWrapping',
    wrapEndDown,
  );
  // 同一长行中间视觉行按 ArrowUp 不应退出
  await resetDoc(DOC_WRAP, { anchor: wrapPrevEnd, customCss: '.ink-root { --ink-code-max-width: 320px; }' });
  await press('ArrowDown');
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    const pos = Math.round(ta.value.length * 0.6);
    ta.focus();
    ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event('select', { bubbles: true }));
  });
  await page.waitForTimeout(160);
  const wrapMidUp = await press('ArrowUp');
  r.check(
    '自动换行长行：在中间视觉行按 ArrowUp 不退出代码块',
    wrapMidUp.editing && wrapMidUp.focus === 'TEXTAREA.ink-code-input' && wrapMidUp.taSel[0] > 0,
    wrapMidUp,
  );

  // 6) 键盘进入代码块后可直接输入，光标保持在输入区
  await resetDoc(DOC, { anchor: prevLineEnd });
  await press('ArrowDown');
  await page.keyboard.type('X');
  await page.waitForTimeout(220);
  const typed = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const ta = sr.querySelector('.ink-code-input');
    return { doc: el.cmView.state.doc.toString(), taVal: ta?.value, focused: sr.activeElement === ta, sel: el.cmView.state.selection.main.head };
  });
  r.check(
    '方向键进入代码块后可直接输入且文档/输入区同步',
    typed.focused && typed.taVal.startsWith('Xconst answer = 42;') && typed.doc.includes('```js\nXconst answer = 42;'),
    typed,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
