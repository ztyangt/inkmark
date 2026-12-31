import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 交互体验与生命周期 e2e：
 * - 命令面板快捷打开 / 过滤 / Tab 焦点陷阱 / Esc 关闭并归还焦点
 * - 输入对话框 Tab 焦点陷阱 / Esc 取消
 * - 只读模式下内置命令与插件命令拦截（mutating 元数据）
 * - 搜索替换面板匹配计数与关闭清理
 * - 元素摘除重挂载后完整配置恢复
 */
const r = makeReporter();
const { browser, page, errors } = await createSession();
const deepActiveScript = `(() => {
  let a = document.activeElement;
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  return a;
})()`;

try {
  // ---------- 命令面板 ----------
  await page.evaluate(() => document.querySelector('ink-mark').focus());
  await page.keyboard.press('Control+p');
  await page.waitForTimeout(250);

  const paletteOpened = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const palette = el.shadowRoot.querySelector('ink-command-palette');
    const panel = palette.shadowRoot.querySelector('.palette');
    const cs = getComputedStyle(panel);
    return {
      open: !palette.shadowRoot.querySelector('.palette-backdrop').hidden,
      borderTop: cs.borderTopWidth,
      radius: parseFloat(cs.borderTopLeftRadius) || 0,
    };
  });
  r.check('命令面板可通过快捷键打开', paletteOpened.open, paletteOpened);
  r.check('命令面板现代扁平风格：无边框且使用小圆角', paletteOpened.borderTop === '0px' && paletteOpened.radius <= 6, paletteOpened);

  await page.keyboard.type('bold');
  await page.waitForTimeout(120);
  const filtered = await page.evaluate(() => {
    const palette = document.querySelector('ink-mark').shadowRoot.querySelector('ink-command-palette');
    const sr = palette.shadowRoot;
    return {
      query: sr.querySelector('.palette-input').value,
      rows: sr.querySelectorAll('.palette-item').length,
    };
  });
  r.check('命令面板输入过滤生效', filtered.query === 'bold' && filtered.rows > 0 && filtered.rows < 20, filtered);

  await page.keyboard.press('Tab');
  const paletteTrap = await page.evaluate(`(() => {
    const palette = document.querySelector('ink-mark').shadowRoot.querySelector('ink-command-palette');
    const active = ${deepActiveScript};
    return palette.shadowRoot.querySelector('.palette').contains(active);
  })()`);
  r.check('命令面板 Tab 焦点保持在面板内', paletteTrap);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const paletteClosed = await page.evaluate(`(() => {
    const el = document.querySelector('ink-mark');
    const palette = el.shadowRoot.querySelector('ink-command-palette');
    const active = ${deepActiveScript};
    return {
      hidden: palette.shadowRoot.querySelector('.palette-backdrop').hidden,
      editorFocused: !!active && !!active.closest && !!active.closest('.cm-editor'),
    };
  })()`);
  r.check('命令面板 Esc 关闭', paletteClosed.hidden, paletteClosed);
  r.check('命令面板关闭后焦点回到编辑器', paletteClosed.editorFocused, paletteClosed);

  // ---------- 下拉菜单（工具栏菜单 / 右键菜单）无边框、小圆角、保留淡阴影 ----------
  const toolbarMenuStyle = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const tb = document.querySelector('ink-mark').shadowRoot.querySelector('ink-toolbar');
    const btn = tb.shadowRoot.querySelector('button[data-command="group.format"]');
    btn?.click();
    await wait(100);
    const menu = tb.shadowRoot.querySelector('.toolbar-menu');
    const cs = menu ? getComputedStyle(menu) : null;
    const res = cs
      ? {
          visible: !menu.hidden,
          borderTop: cs.borderTopWidth,
          borderRight: cs.borderRightWidth,
          borderBottom: cs.borderBottomWidth,
          borderLeft: cs.borderLeftWidth,
          radius: parseFloat(cs.borderTopLeftRadius) || 0,
          shadow: cs.boxShadow,
        }
      : null;
    btn?.click();
    await wait(60);
    return res;
  });
  r.check(
    '工具栏下拉菜单无边框、使用小圆角并保留淡淡阴影',
    toolbarMenuStyle &&
      toolbarMenuStyle.visible &&
      toolbarMenuStyle.borderTop === '0px' &&
      toolbarMenuStyle.borderRight === '0px' &&
      toolbarMenuStyle.borderBottom === '0px' &&
      toolbarMenuStyle.borderLeft === '0px' &&
      toolbarMenuStyle.radius <= 6 &&
      toolbarMenuStyle.shadow !== 'none',
    toolbarMenuStyle,
  );
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const line = el.shadowRoot.querySelector('.cm-line') || el.shadowRoot.querySelector('.cm-content');
    const rect = line.getBoundingClientRect();
    const x = rect.left + Math.min(80, rect.width / 2);
    const y = rect.top + Math.max(10, rect.height / 2);
    line.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
    await new Promise((resolve) => setTimeout(resolve, 180));
  });
  const contextMenuStyle = await page.evaluate(() => {
    const menuHost = document.querySelector('ink-mark').shadowRoot.querySelector('ink-context-menu');
    const menu = menuHost?.shadowRoot.querySelector('.ctx-menu');
    if (!menu) return null;
    const cs = getComputedStyle(menu);
    return {
      borderTop: cs.borderTopWidth,
      borderRight: cs.borderRightWidth,
      borderBottom: cs.borderBottomWidth,
      borderLeft: cs.borderLeftWidth,
      radius: parseFloat(cs.borderTopLeftRadius) || 0,
      shadow: cs.boxShadow,
    };
  });
  r.check(
    '右键菜单无边框、使用小圆角并保留淡淡阴影',
    contextMenuStyle &&
      contextMenuStyle.borderTop === '0px' &&
      contextMenuStyle.borderRight === '0px' &&
      contextMenuStyle.borderBottom === '0px' &&
      contextMenuStyle.borderLeft === '0px' &&
      contextMenuStyle.radius <= 6 &&
      contextMenuStyle.shadow !== 'none',
    contextMenuStyle,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);

  // ---------- 输入对话框焦点陷阱 ----------
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    el.focus();
    window.__promptResult = undefined;
    el.editor.promptText({ title: '测试输入' }).then((value) => {
      window.__promptResult = value;
    });
  });
  await page.waitForTimeout(150);
  const promptOpened = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const prompt = el.shadowRoot.querySelector('ink-prompt-dialog');
    const active = (() => {
      let a = document.activeElement;
      while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
      return a;
    })();
    return {
      open: !prompt.shadowRoot.querySelector('.picker-backdrop').hidden,
      focusedInside: prompt.shadowRoot.querySelector('.prompt-panel').contains(active),
    };
  });
  r.check('输入对话框打开并聚焦输入框', promptOpened.open && promptOpened.focusedInside, promptOpened);
  const promptModern = await page.evaluate(() => {
    const prompt = document.querySelector('ink-mark').shadowRoot.querySelector('ink-prompt-dialog');
    const style = (sel) => {
      const el = prompt.shadowRoot.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        borderTop: cs.borderTopWidth,
        borderRight: cs.borderRightWidth,
        borderBottom: cs.borderBottomWidth,
        borderLeft: cs.borderLeftWidth,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
        bg: cs.backgroundColor,
        boxShadow: cs.boxShadow,
        outlineStyle: cs.outlineStyle,
      };
    };
    const borderless = (s) => s && s.borderTop === '0px' && s.borderRight === '0px' && s.borderBottom === '0px' && s.borderLeft === '0px';
    return {
      panel: style('.prompt-panel'),
      input: style('.prompt-input'),
      cancel: style('.prompt-cancel'),
      ok: style('.prompt-ok'),
      borderlessCheck: {
        panel: borderless(style('.prompt-panel')),
        input: borderless(style('.prompt-input')),
        cancel: borderless(style('.prompt-cancel')),
        ok: borderless(style('.prompt-ok')),
      },
    };
  });
  r.check(
    '输入对话框现代扁平风格：面板/输入框/按钮均无边框且仅使用小圆角',
    promptModern.borderlessCheck.panel &&
      promptModern.borderlessCheck.input &&
      promptModern.borderlessCheck.cancel &&
      promptModern.borderlessCheck.ok &&
      promptModern.panel.radius <= 6 &&
      promptModern.input.radius <= 4 &&
      promptModern.cancel.radius <= 4 &&
      promptModern.ok.radius <= 4 &&
      promptModern.input.boxShadow === 'none' &&
      promptModern.input.outlineStyle === 'none',
    promptModern,
  );
  r.check(
    '输入对话框聚焦态不对输入框添加外圈描边/焦点环（只通过填充底色表达）',
    promptModern.input.boxShadow === 'none' && promptModern.input.outlineStyle === 'none',
    promptModern.input,
  );
  await page.keyboard.press('Tab');
  const promptTrap = await page.evaluate(() => {
    const prompt = document.querySelector('ink-mark').shadowRoot.querySelector('ink-prompt-dialog');
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return prompt.shadowRoot.querySelector('.prompt-panel').contains(a);
  });
  r.check('输入对话框 Tab 焦点保持在面板内', promptTrap);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const promptClosed = await page.evaluate(() => ({
    result: window.__promptResult,
    hidden: document.querySelector('ink-mark').shadowRoot.querySelector('ink-prompt-dialog').shadowRoot.querySelector('.picker-backdrop').hidden,
  }));
  r.check('输入对话框 Esc 取消并返回 null', promptClosed.hidden && promptClosed.result === null, promptClosed);

  // ---------- 只读命令拦截 ----------
  const readonlyResult = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({ readonly: false });
    el.setValue('abc', false);
    const view = el.editor.getView();
    view.dispatch({ selection: { anchor: 0, head: 3 } });
    let readonlyPluginRuns = 0;
    const off = el.registerPlugin({
      name: 'ux-readonly',
      install(ctx) {
        ctx.registerCommand({
          id: 'ux.mutating',
          label: 'mutating',
          run(api) {
            api.insertText('X');
          },
        });
        ctx.registerCommand({
          id: 'ux.readonlySafe',
          label: 'readonly safe',
          mutating: false,
          run() {
            readonlyPluginRuns++;
          },
        });
      },
    });
    el.configure({ readonly: true });
    const before = el.getValue();
    await el.executeCommand('fmt.bold');
    await el.executeCommand('ux.mutating');
    const afterBlocked = el.getValue();
    await el.executeCommand('ux.readonlySafe');
    el.configure({ readonly: false });
    off();
    return {
      builtinBlocked: afterBlocked === before,
      pluginBlocked: afterBlocked === 'abc',
      readonlySafeRan: readonlyPluginRuns === 1,
    };
  });
  r.check('只读模式阻止内置编辑命令', readonlyResult.builtinBlocked, readonlyResult);
  r.check('只读模式默认阻止未声明 mutating 的插件命令', readonlyResult.pluginBlocked, readonlyResult);
  r.check('只读模式允许 mutating:false 的插件命令', readonlyResult.readonlySafeRan, readonlyResult);

  // ---------- 搜索面板 ----------
  const searchResult = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('# 标题\n\n标题内容\n\n另一个标题', false);
    el.openSearch(false);
    const panel = el.shadowRoot.querySelector('ink-search-panel');
    const input = panel.shadowRoot.querySelector('.search-input');
    const opened = !panel.shadowRoot.querySelector('.search-panel').hidden;
    input.value = '标题';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const count = panel.shadowRoot.querySelector('.search-count').textContent;
    const matches = count.split('/');
    el.closeSearch(true);
    return {
      opened,
      count,
      found: matches.length === 2 && Number(matches[1]) >= 2,
      closed: panel.shadowRoot.querySelector('.search-panel').hidden,
    };
  });
  r.check('搜索面板打开并显示匹配计数', searchResult.opened && searchResult.found && searchResult.count.startsWith('1/'), searchResult);
  r.check('搜索面板关闭', searchResult.closed, searchResult);

  // ---------- 重挂载配置恢复 ----------
  const lifecycleResult = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      outline: false,
      lineWidth: 'wide',
      placeholder: 'LIFE-PLACEHOLDER',
      customCss: '.ink-root { --ink-primary: #123456; }',
      aiConfig: { model: 'life-model' },
    });
    const parent = el.parentElement;
    const next = el.nextSibling;
    parent.removeChild(el);
    await new Promise((resolve) => setTimeout(resolve, 40));
    parent.insertBefore(el, next);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const options = el.options;
    return {
      outline: options.outline,
      lineWidth: options.lineWidth,
      placeholder: options.placeholder,
      customCss: options.customCss,
      model: options.aiConfig.model,
      hasValue: el.getValue().length > 0,
    };
  });
  r.check(
    '重挂载后恢复完整配置与内容',
    lifecycleResult.outline === false &&
      lifecycleResult.lineWidth === 'wide' &&
      lifecycleResult.placeholder === 'LIFE-PLACEHOLDER' &&
      lifecycleResult.customCss.includes('#123456') &&
      lifecycleResult.model === 'life-model' &&
      lifecycleResult.hasValue,
    lifecycleResult,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
