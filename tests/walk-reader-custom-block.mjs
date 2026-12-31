import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 纯展示阅读器 reader 自定义内容块 e2e：
 * - createReader({ customBlocks }) 复用编辑器的 InkMarkCustomBlockDefinition（renderReading 优先、render 回退）
 * - 阅读上下文 editor=undefined / readOnly=true / mode='reading'，from/to/line/endLine 正确
 * - allowedTags / allowedAttributes 放行自定义元素与属性，仍剥离 onclick / script
 * - customCss 可样式化 .ink-custom-block；context.update() 在只读 reader 中忽略；context.refresh() 重新渲染
 * - configure({ customBlocks }) 动态增删并重建渲染器；不加载 CodeMirror
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const readerModulePath = `/@fs${process.cwd().replace(/\\/g, '/')}/src/reader/index.ts`;
const DOC = [
  '# Reader 自定义块',
  '',
  '前文段落',
  '',
  ':::card 阅读器卡片',
  '第一行',
  '第二行',
  ':::',
  '',
  '@@badge 徽章',
  '',
  '后文段落',
].join('\n');

try {
  await page.evaluate(async ({ modulePath, doc }) => {
    const mod = await import(modulePath);
    window.__readerMod = mod;
    const wrap = document.createElement('div');
    wrap.id = 'reader-custom-wrap';
    wrap.style.cssText = 'width: 960px; margin: 16px auto;';
    document.body.appendChild(wrap);
    window.__readerXss = 0;
    const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    const cardDef = {
      name: 'card',
      match: (line) => line.startsWith(':::card '),
      endLine: (start, lines) => {
        for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
        return -1;
      },
      allowedTags: ['my-card'],
      allowedAttributes: ['variant'],
      renderReading(ctx) {
        window.__readerCtx = ctx;
        const title = (ctx.lines[0] || '').replace(/^:::card\s*/, '') + (window.__readerTitleSuffix || '');
        return `<my-card variant="primary" onclick="window.__readerXss=1" data-mode="${ctx.mode}" data-has-editor="${ctx.editor ? 'yes' : 'no'}" data-readonly="${ctx.readOnly}" data-from="${ctx.from}" data-to="${ctx.to}" data-line="${ctx.line}" data-end-line="${ctx.endLine}"><h3>${esc(title)}</h3><p>${esc(ctx.body)}</p><script>window.__readerXss=1</script></my-card>`;
      },
    };
    const badgeDef = {
      name: 'badge',
      match: (line) => line.startsWith('@@badge '),
      cursorSensitive: false,
      render(ctx) {
        const span = document.createElement('span');
        span.className = 'demo-badge';
        span.dataset.fallback = 'yes';
        span.dataset.mode = ctx.mode;
        span.textContent = ctx.source.replace(/^@@badge\s*/, '');
        return span;
      },
    };
    window.__readerCustomDefs = [cardDef, badgeDef];
    const reader = mod.createReader('#reader-custom-wrap', {
      content: doc,
      customCss: '.ink-custom-block[data-custom-block="card"] my-card { background: rgb(238, 244, 255); padding: 10px; }',
      customBlocks: [cardDef, badgeDef],
    });
    window.__reader = reader;
    await reader.whenRendered();
    await new Promise((resolve) => setTimeout(resolve, 120));
  }, { modulePath: readerModulePath, doc: DOC });

  const initial = await page.evaluate((doc) => {
    const reader = window.__reader;
    const sr = reader.shadowRoot;
    const host = sr.querySelector('.ink-reader-content');
    const wrapper = host.querySelector('.ink-custom-block[data-custom-block="card"]');
    const my = wrapper?.querySelector('my-card');
    const badge = host.querySelector('.ink-custom-block[data-custom-block="badge"] .demo-badge');
    const from = doc.indexOf(':::card');
    const to = doc.indexOf(':::', from + 5) + 3;
    const expectedLine = doc.slice(0, from).split('\n').length - 1;
    const expectedEndLine = doc.slice(0, to).split('\n').length - 1;
    return {
      wrapper: !!wrapper,
      myTag: my?.tagName || '',
      variant: my?.getAttribute('variant') || '',
      onclick: my?.getAttribute('onclick'),
      script: !!my?.querySelector('script'),
      xss: window.__readerXss || 0,
      h3: my?.querySelector('h3')?.textContent || '',
      p: my?.querySelector('p')?.textContent || '',
      mode: my?.getAttribute('data-mode') || '',
      hasEditor: my?.getAttribute('data-has-editor') || '',
      readOnly: my?.getAttribute('data-readonly') || '',
      from: my?.getAttribute('data-from') || '',
      to: my?.getAttribute('data-to') || '',
      line: my?.getAttribute('data-line') || '',
      endLine: my?.getAttribute('data-end-line') || '',
      expectedFrom: String(from),
      expectedTo: String(to),
      expectedLine: String(expectedLine),
      expectedEndLine: String(expectedEndLine),
      bg: my ? getComputedStyle(my).backgroundColor : '',
      badgeText: badge?.textContent || '',
      badgeFallback: badge?.getAttribute('data-fallback') || '',
      badgeMode: badge?.getAttribute('data-mode') || '',
      hasEditorUi: !!sr.querySelector('.cm-editor'),
      content: reader.getContent(),
    };
  }, DOC);
  r.check(
    '纯展示阅读器识别自定义块并优先调用 renderReading',
    initial.wrapper &&
      initial.myTag === 'MY-CARD' &&
      initial.variant === 'primary' &&
      initial.h3 === '阅读器卡片' &&
      initial.p === '第一行\n第二行\n:::' &&
      initial.badgeText === '徽章' &&
      initial.badgeFallback === 'yes' &&
      initial.badgeMode === 'reading',
    initial,
  );
  r.check(
    'reader 自定义块上下文：mode=reading / readOnly=true / editor=undefined / 全文偏移与行号正确',
    initial.mode === 'reading' &&
      initial.hasEditor === 'no' &&
      initial.readOnly === 'true' &&
      initial.from === initial.expectedFrom &&
      initial.to === initial.expectedTo &&
      initial.line === initial.expectedLine &&
      initial.endLine === initial.expectedEndLine,
    initial,
  );
  r.check(
    'reader 自定义块 DOMPurify 放行 allowedTags/allowedAttributes 并剥离 onclick/script，customCss 生效',
    initial.onclick === null && !initial.script && initial.xss === 0 && initial.bg === 'rgb(238, 244, 255)',
    initial,
  );
  r.check('reader 渲染自定义块不会加载 CodeMirror 编辑器 UI', !initial.hasEditorUi, initial);

  // update 只读忽略；refresh 重新渲染
  const interaction = await page.evaluate(async () => {
    const reader = window.__reader;
    window.__readerTitleSuffix = '！';
    window.__readerCtx.update(':::card 改标题\n新正文\n:::');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const afterUpdate = {
      content: reader.getContent(),
      title: reader.shadowRoot.querySelector('.ink-custom-block[data-custom-block="card"] h3')?.textContent || '',
    };
    window.__readerCtx.refresh();
    await new Promise((resolve) => setTimeout(resolve, 450));
    const afterRefresh = {
      title: reader.shadowRoot.querySelector('.ink-custom-block[data-custom-block="card"] h3')?.textContent || '',
      suffix: window.__readerTitleSuffix,
    };
    return { afterUpdate, afterRefresh };
  });
  r.check(
    '纯展示阅读器中 context.update() 被忽略（内容不变），context.refresh() 触发重新渲染',
    interaction.afterUpdate.content === DOC &&
      interaction.afterUpdate.title === '阅读器卡片' &&
      interaction.afterRefresh.title === '阅读器卡片！',
    interaction,
  );

  // configure({ customBlocks }) 动态移除 / 恢复
  const reconfigured = await page.evaluate(async () => {
    const reader = window.__reader;
    reader.configure({ customBlocks: [] });
    await reader.whenRendered();
    await new Promise((resolve) => setTimeout(resolve, 120));
    const host = reader.shadowRoot.querySelector('.ink-reader-content');
    const removed = {
      blocks: host.querySelectorAll('.ink-custom-block').length,
      text: host.textContent || '',
    };
    reader.configure({ customBlocks: window.__readerCustomDefs });
    await reader.whenRendered();
    await new Promise((resolve) => setTimeout(resolve, 120));
    const restored = {
      blocks: host.querySelectorAll('.ink-custom-block').length,
      card: !!host.querySelector('.ink-custom-block[data-custom-block="card"] my-card'),
      badge: !!host.querySelector('.ink-custom-block[data-custom-block="badge"] .demo-badge'),
    };
    return { removed, restored };
  });
  r.check(
    'reader.configure({ customBlocks }) 可动态移除并恢复自定义块（渲染器与清洗放行同步重建）',
    reconfigured.removed.blocks === 0 &&
      reconfigured.removed.text.includes(':::card 阅读器卡片') &&
      reconfigured.restored.blocks === 2 &&
      reconfigured.restored.card &&
      reconfigured.restored.badge,
    reconfigured,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
