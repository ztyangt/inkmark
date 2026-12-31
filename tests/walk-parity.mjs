import { createSession, mountFresh, makeReporter } from './qa-lib.mjs';

/**
 * 实时预览（live）与阅读模式（reading）双渲染管线的核心特性对等冒烟测试：
 * 同一份包含标题/Callout/表格/高亮/公式/任务列表的文档，在两种模式下都能正确呈现；
 * 同时验证插件 addMarkdownPlugin 的按实例注册/反注册不会泄漏。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession();
try {
  const sample = [
    '# 对等测试',
    '',
    '> [!NOTE] 提示标题',
    '> 提示内容',
    '',
    '| A | B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '==🔴高亮==',
    '',
    '$E=mc^2$',
    '',
    '- [x] 已完成任务',
  ].join('\n');

  await mountFresh(page, { value: sample });
  await page.waitForTimeout(1000);

  const live = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const content = sr.querySelector('.cm-content');
    return { hasContent: !!content, text: content?.textContent || '' };
  });
  r.check('live 模式渲染 CodeMirror 内容', live.hasContent, live);
  r.check('live 模式包含标题与正文', live.text.includes('对等测试') && live.text.includes('提示标题'), live);

  await page.evaluate(() => document.querySelector('ink-mark').setMode('reading'));
  await page.waitForTimeout(1000);

  const reading = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    return {
      visible: !host.hidden,
      h1: !!host.querySelector('h1'),
      callout: !!host.querySelector('.ink-callout'),
      table: !!host.querySelector('table'),
      math: !!host.querySelector('.ink-math'),
      markRed: !!host.querySelector('.ink-mark-red'),
      task: !!host.querySelector('input[type="checkbox"]'),
    };
  });
  r.check('reading 模式可见', reading.visible, reading);
  r.check('reading 模式渲染标题', reading.h1, reading);
  r.check('reading 模式渲染 Callout', reading.callout, reading);
  r.check('reading 模式渲染表格', reading.table, reading);
  r.check('reading 模式渲染公式', reading.math, reading);
  r.check('reading 模式渲染红色高亮', reading.markRed, reading);
  r.check('reading 模式渲染任务列表', reading.task, reading);

  // 插件 addMarkdownPlugin 按实例生效并可卸载
  const pluginResult = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const host = sr.querySelector('.ink-reading-host');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const before = !host.querySelector('.plugin-parity');
    const off = el.registerPlugin({
      name: 'parity-plugin',
      install(ctx) {
        ctx.addMarkdownPlugin((md) => {
          const prev = md.renderer.rules.paragraph_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
          md.renderer.rules.paragraph_open = (tokens, idx, options, env, self) =>
            prev(tokens, idx, options, env, self).replace('<p', '<p class="plugin-parity"');
        });
      },
    });
    await wait(600);
    const applied = !!host.querySelector('p.plugin-parity');
    off();
    await wait(600);
    const cleaned = !host.querySelector('p.plugin-parity');
    return { before, applied, cleaned };
  });
  r.check('插件 markdown 渲染器初始未污染', pluginResult.before, pluginResult);
  r.check('插件 addMarkdownPlugin 生效于当前编辑器', pluginResult.applied, pluginResult);
  r.check('插件卸载后 markdown 插件被移除', pluginResult.cleaned, pluginResult);

  await page.evaluate(() => document.querySelector('ink-mark').setMode('live'));
  await page.waitForTimeout(500);

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
