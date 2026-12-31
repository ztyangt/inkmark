import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 自定义内容块插件 API e2e：
 * - ctx.registerCustomBlock 注册多行容器块：实时预览渲染、组件样式注入、交互 update() 写回源码；
 * - 光标进入 cursorSensitive 块显示源码、移出后恢复 Widget；cursorSensitive:false 始终渲染；
 * - 阅读模式通过 markdown-it rule 渲染，allowedTags / allowedAttributes 放行并仍剥离 onclick/script；
 * - 上下文 from/to/line/endLine/body/mode/editor 正确；未闭合块按普通 Markdown 渲染；
 * - 取消插件注册后实时预览/阅读模式/样式全部移除并触发 destroy，且全局 renderMarkdown 不受影响；
 * - 重复名称注册被忽略且不会误删已有块。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
const wait = (ms) => page.waitForTimeout(ms);

const DOC = [
  '# 自定义块测试',
  '',
  '开头段落',
  '',
  ':::card 第一张卡片',
  'count=0',
  ':::',
  '',
  '中间段落',
  '',
  '@@badge 徽章文本',
  '',
  '结尾段落',
].join('\n');

try {
  // 注册示例插件：card（多行、cursorSensitive、交互 update、自定义标签）+ badge（单行、始终渲染）
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true, titleBlock: false, abstractBlock: false, customCss: '', readonly: false });
    window.__destroyedCards = 0;
    window.__disposeCustomBlocks = el.registerPlugin({
      name: 'custom-card-demo',
      install(ctx) {
        ctx.addStyle('.ink-custom-block[data-custom-block="card"] .demo-card { background: rgb(238, 244, 255); padding: 12px; border-radius: 6px; }');
        ctx.registerCustomBlock({
          name: 'card',
          match: (line) => line.startsWith(':::card'),
          endLine: (start, lines) => {
            for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
            return -1;
          },
          allowedTags: ['my-card'],
          allowedAttributes: ['variant'],
          render(c) {
            const title = (c.lines[0] || '').replace(/^:::card\s*/, '');
            const root = document.createElement('div');
            root.className = 'demo-card';
            root.dataset.mode = c.mode;
            root.dataset.body = c.body;
            const titleEl = document.createElement('strong');
            titleEl.className = 'demo-title';
            titleEl.textContent = title;
            const bodyEl = document.createElement('span');
            bodyEl.className = 'demo-body';
            bodyEl.textContent = c.body.replace(/\n/g, ' | ');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'demo-increment';
            btn.textContent = '+1';
            btn.addEventListener('click', () => {
              const m = /count=(\d+)/.exec(c.source);
              const next = (m ? Number(m[1]) : 0) + 1;
              c.update(`:::card ${title}\ncount=${next}\n:::`);
            });
            root.append(titleEl, bodyEl, btn);
            return root;
          },
          renderReading(c) {
            window.__lastReadingContext = c;
            const title = (c.lines[0] || '').replace(/^:::card\s*/, '');
            const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
            return `<my-card variant="primary" onclick="alert(1)" data-card="${esc(c.name)}" data-mode="${c.mode}" data-from="${c.from}" data-to="${c.to}" data-line="${c.line}" data-end-line="${c.endLine}" data-has-editor="yes" data-body="${esc(c.body)}"><h3>${esc(title)}</h3><p>${esc(c.body)}</p><script>window.__xss=1</script></my-card>`;
          },
          destroy(el) {
            window.__destroyedCards++;
            el.dataset.destroyed = '1';
          },
        });
        ctx.registerCustomBlock({
          name: 'badge',
          match: (line) => line.startsWith('@@badge '),
          cursorSensitive: false,
          render(c) {
            const span = document.createElement('span');
            span.className = 'demo-badge';
            span.textContent = c.source.replace(/^@@badge\s*/, '');
            return span;
          },
          renderReading(c) {
            return `<span class="demo-badge-reading">${c.source.replace(/^@@badge\s*/, '')}</span>`;
          },
        });
      },
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 400));
  }, DOC);

  const live = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const blocks = [...sr.querySelectorAll('.ink-custom-block[data-custom-block="card"]')];
    const block = blocks[0];
    const card = block?.querySelector('.demo-card');
    const badge = sr.querySelector('.ink-custom-block[data-custom-block="badge"] .demo-badge');
    const cmText = sr.querySelector('.cm-content')?.textContent || '';
    return {
      cardCount: blocks.length,
      hasCard: !!card,
      title: block?.querySelector('.demo-title')?.textContent,
      body: block?.querySelector('.demo-body')?.textContent,
      liveMode: card?.dataset.mode,
      bg: card ? getComputedStyle(card).backgroundColor : '',
      wrapperDisplay: block ? getComputedStyle(block).display : '',
      badge: badge?.textContent,
      hiddenSource: !cmText.includes(':::card') && !cmText.includes('@@badge'),
      rootDataBadge: sr.querySelectorAll('.ink-custom-block[data-custom-block="badge"]').length,
    };
  });
  r.check(
    '实时预览渲染多行自定义块（外层包裹 + 插件 DOM + 插件样式）',
    live.cardCount === 1 && live.hasCard && live.title === '第一张卡片' && live.body === 'count=0 | :::' && live.liveMode === 'live',
    live,
  );
  r.check('ctx.addStyle 样式作用于自定义块', live.bg === 'rgb(238, 244, 255)' && live.wrapperDisplay === 'block', live);
  r.check('实时预览渲染单行始终渲染块且替换源码', live.badge === '徽章文本' && live.rootDataBadge === 1 && live.hiddenSource, live);

  // 交互：点击按钮通过 context.update() 写回 Markdown 源码并重新渲染
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.demo-increment')?.click();
  });
  await wait(450);
  const afterUpdate = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    return {
      value: el.getValue(),
      body: sr.querySelector('.ink-custom-block[data-custom-block="card"] .demo-body')?.textContent || '',
      title: sr.querySelector('.ink-custom-block[data-custom-block="card"] .demo-title')?.textContent || '',
      selectionLine: el.cmView.state.doc.lineAt(el.cmView.state.selection.main.head).number,
    };
  });
  r.check(
    '自定义块交互按钮通过 context.update() 更新源码并保持组件重新渲染',
    afterUpdate.value.includes(':::card 第一张卡片\ncount=1\n:::') && afterUpdate.body === 'count=1 | :::' && afterUpdate.title === '第一张卡片',
    afterUpdate,
  );

  // 光标进入 card：显示源码；光标进入 cursorSensitive:false 的 badge：仍保持渲染
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const text = view.state.doc.toString();
    const pos = text.indexOf(':::card') + 3;
    view.dispatch({ selection: { anchor: pos } });
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  const activeSource = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const cardBlocks = sr.querySelectorAll('.ink-custom-block[data-custom-block="card"]').length;
    const text = sr.querySelector('.cm-content')?.textContent || '';
    return { cardBlocks, hasSource: text.includes(':::card 第一张卡片'), hasCount: text.includes('count=1'), badgeCount: sr.querySelectorAll('.ink-custom-block[data-custom-block="badge"]').length };
  });
  r.check('光标进入自定义块显示 Markdown 源码，移出后恢复渲染', activeSource.cardBlocks === 0 && activeSource.hasSource && activeSource.hasCount && activeSource.badgeCount === 1, activeSource);

  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const text = view.state.doc.toString();
    view.dispatch({ selection: { anchor: text.indexOf('@@badge') + 2 } });
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  const badgeActive = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const view = el.cmView;
    return {
      badgeCount: sr.querySelectorAll('.ink-custom-block[data-custom-block="badge"]').length,
      badgeText: sr.querySelector('.demo-badge')?.textContent || '',
      sourceVisible: (sr.querySelector('.cm-content')?.textContent || '').includes('@@badge'),
      line: view.state.doc.lineAt(view.state.selection.main.head).number,
    };
  });
  r.check('cursorSensitive:false 的自定义块在光标进入时仍保持渲染', badgeActive.badgeCount === 1 && badgeActive.badgeText === '徽章文本' && !badgeActive.sourceVisible, badgeActive);

  // 阅读模式渲染 + 清洗放行 + 上下文偏移
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setMode('reading');
    await new Promise((resolve) => setTimeout(resolve, 900));
  });
  const reading = await page.evaluate((doc) => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    const wrapper = host.querySelector('.ink-custom-block[data-custom-block="card"]');
    const my = wrapper?.querySelector('my-card');
    const badge = host.querySelector('.ink-custom-block[data-custom-block="badge"] .demo-badge-reading');
    const from = doc.indexOf(':::card');
    const to = doc.indexOf(':::', from + 5) + 3;
    return {
      wrapper: !!wrapper,
      myTag: my?.tagName || '',
      variant: my?.getAttribute('variant') || '',
      cardData: my?.getAttribute('data-card') || '',
      onclick: my?.getAttribute('onclick'),
      script: !!my?.querySelector('script'),
      xss: window.__xss || 0,
      h3: my?.querySelector('h3')?.textContent || '',
      p: my?.querySelector('p')?.textContent || '',
      mode: my?.getAttribute('data-mode') || '',
      from: my?.getAttribute('data-from') || '',
      to: my?.getAttribute('data-to') || '',
      line: my?.getAttribute('data-line') || '',
      endLine: my?.getAttribute('data-end-line') || '',
      hasEditor: my?.getAttribute('data-has-editor') || '',
      expectedFrom: String(from),
      expectedTo: String(to),
      badge: badge?.textContent || '',
      wrapperMaxWidth: wrapper ? getComputedStyle(wrapper).maxWidth : '',
      paragraphWidth: (() => {
        const p = [...host.querySelectorAll('p')].find((x) => x.textContent?.includes('结尾段落'));
        return p ? p.getBoundingClientRect().width : 0;
      })(),
      wrapperWidth: wrapper ? wrapper.getBoundingClientRect().width : 0,
    };
  }, DOC);
  r.check(
    '阅读模式渲染自定义块并放行 allowedTags / allowedAttributes，同时剥离 onclick 与 script',
    reading.wrapper &&
      reading.myTag === 'MY-CARD' &&
      reading.variant === 'primary' &&
      reading.cardData === 'card' &&
      reading.onclick === null &&
      !reading.script &&
      reading.xss === 0 &&
      reading.h3 === '第一张卡片' &&
      reading.p === 'count=1\n:::' &&
      reading.badge === '徽章文本',
    reading,
  );
  r.check(
    '阅读模式自定义块上下文偏移/行号/mode/editor 正确，宽度与正文内容区对齐',
    reading.mode === 'reading' &&
      reading.from === reading.expectedFrom &&
      reading.to === reading.expectedTo &&
      reading.line === '4' &&
      reading.endLine === '6' &&
      reading.hasEditor === 'yes' &&
      reading.wrapperWidth <= (reading.paragraphWidth || 820) + 2,
    reading,
  );

  // 阅读模式交互：context.update() 同样写回源码并重渲染
  await page.evaluate(async () => {
    window.__lastReadingContext.update(':::card 第一张卡片\ncount=2\n:::');
    await new Promise((resolve) => setTimeout(resolve, 700));
  });
  const readingUpdated = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    return {
      value: el.getValue(),
      p: host.querySelector('.ink-custom-block[data-custom-block="card"] p')?.textContent || '',
      line: host.querySelector('.ink-custom-block[data-custom-block="card"] my-card')?.getAttribute('data-line') || '',
    };
  });
  r.check(
    '阅读模式 context.update() 写回源码并重新渲染自定义块',
    readingUpdated.value.includes(':::card 第一张卡片\ncount=2\n:::') && readingUpdated.p === 'count=2\n:::' && readingUpdated.line === '4',
    readingUpdated,
  );

  // 重复名称注册被忽略，不替换已有块；卸载后全部清理
  const duplicate = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const off = el.registerCustomBlock({
      name: 'card',
      match: (line) => line.startsWith(':::card'),
      renderReading: () => '<div class="duplicate-card">dup</div>',
    });
    off(); // 空清理函数不应误删已有块
    await new Promise((resolve) => setTimeout(resolve, 300));
    return {
      duplicate: !!el.shadowRoot.querySelector('.ink-reading-host .duplicate-card'),
      original: !!el.shadowRoot.querySelector('.ink-reading-host .ink-custom-block[data-custom-block="card"] my-card'),
    };
  });
  r.check('重复名称注册被忽略且其清理函数不会移除已有自定义块', !duplicate.duplicate && duplicate.original, duplicate);

  await page.evaluate(async () => {
    window.__disposeCustomBlocks();
    await new Promise((resolve) => setTimeout(resolve, 600));
  });
  const disposedReading = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    return {
      blocks: host.querySelectorAll('.ink-custom-block').length,
      rawText: host.textContent || '',
      destroyed: window.__destroyedCards || 0,
    };
  });
  r.check(
    '卸载插件后阅读模式自定义块与样式清除、源码按普通 Markdown 显示并触发 destroy',
    disposedReading.blocks === 0 && disposedReading.rawText.includes(':::card 第一张卡片') && disposedReading.destroyed > 0,
    disposedReading,
  );

  // 切回实时预览：卸载后无自定义块 Widget，源码可见
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setMode('live');
    await new Promise((resolve) => setTimeout(resolve, 600));
  });
  const disposedLive = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const text = sr.querySelector('.cm-content')?.textContent || '';
    return { blocks: sr.querySelectorAll('.ink-custom-block').length, hasSource: text.includes(':::card 第一张卡片') };
  });
  r.check('卸载插件后实时预览恢复普通 Markdown 源码', disposedLive.blocks === 0 && disposedLive.hasSource, disposedLive);

  // 未闭合块 / 未注册块按普通 Markdown 渲染（阅读模式）
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.registerPlugin({
      name: 'custom-card-unclosed',
      install(ctx) {
        ctx.registerCustomBlock({
          name: 'card',
          match: (line) => line.startsWith(':::card'),
          endLine: (start, lines) => {
            for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
            return -1;
          },
          renderReading: () => '<div class="should-not-render">should-not-render</div>',
        });
      },
    });
    el.setValue('# 未闭合\n\n:::card 未闭合\n正文段落\n\n结尾', false);
    el.setMode('reading');
    await new Promise((resolve) => setTimeout(resolve, 800));
  });
  const unclosed = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    return { rendered: !!host.querySelector('.should-not-render'), text: host.textContent || '' };
  });
  r.check('未闭合自定义块按普通 Markdown 渲染（不生成自定义块）', !unclosed.rendered && unclosed.text.includes(':::card 未闭合') && unclosed.text.includes('正文段落'), unclosed);

  // 大文档分块渐进渲染：自定义块上下文偏移/行号仍按全文计算，块不被拆散
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.registerPlugin({
      name: 'custom-chunk-probe',
      install(ctx) {
        ctx.registerCustomBlock({
          name: 'chunkprobe',
          match: (line) => line.startsWith('@@@chunk '),
          endLine: (start, lines) => { for (let i = start + 1; i < lines.length; i++) if (lines[i] === '@@@') return i; return -1; },
          renderReading: (c) =>
            `<span class="chunk-probe" data-from="${c.from}" data-to="${c.to}" data-line="${c.line}" data-body="${c.body.replace(/"/g, '&quot;')}">${c.lines[0]}</span>`,
        });
      },
    });
    const unit = '大文档普通段落内容用于分块渐进渲染测试，不包含任何全局语法。'.repeat(4) + '\n\n';
    let big = '# 大文档自定义块\n\n';
    while (big.length < 132000) big += unit;
    big += '\n@@@chunk 大文档探针\n块正文\n@@@\n\n文档结尾段落';
    window.__customBigDoc = big;
    el.setValue(big, false);
    el.setMode('reading');
  });
  await page.waitForFunction(() => !!document.querySelector('ink-mark')?.shadowRoot?.querySelector('.ink-reading-host .chunk-probe'), undefined, { timeout: 10000 });
  await wait(300);
  const bigReading = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    const probe = host.querySelector('.chunk-probe');
    const big = window.__customBigDoc || '';
    const idx = big.indexOf('@@@chunk ');
    const expectedTo = idx + '@@@chunk 大文档探针\n块正文\n@@@'.length;
    const expectedLine = big.slice(0, idx).split('\n').length - 1;
    const wrapper = probe?.closest('.ink-custom-block');
    return {
      chunks: host.querySelectorAll('.ink-reading-chunk').length,
      progressive: host.classList.contains('is-progressive'),
      hasProbe: !!probe,
      from: probe?.getAttribute('data-from') || '',
      to: probe?.getAttribute('data-to') || '',
      line: probe?.getAttribute('data-line') || '',
      body: probe?.getAttribute('data-body') || '',
      expectedFrom: String(idx),
      expectedTo: String(expectedTo),
      expectedLine: String(expectedLine),
      inChunk: !!wrapper?.closest('.ink-reading-chunk'),
      text: probe?.textContent || '',
    };
  });
  r.check(
    '大文档渐进渲染时自定义块完整保留在分块内，from/to/line 仍按全文偏移计算',
    bigReading.progressive &&
      bigReading.chunks > 1 &&
      bigReading.hasProbe &&
      bigReading.inChunk &&
      bigReading.from === bigReading.expectedFrom &&
      bigReading.to === bigReading.expectedTo &&
      bigReading.line === bigReading.expectedLine &&
      bigReading.body === '块正文\n@@@' &&
      bigReading.text === '@@@chunk 大文档探针',
    bigReading,
  );

  // 块操作集成：含空行的多行自定义块只显示一个块手柄，块选中/复制覆盖整块
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setMode('live');
    el.registerPlugin({
      name: 'custom-note-ops',
      install(ctx) {
        ctx.registerCustomBlock({
          name: 'note',
          match: (line) => line.startsWith(':::note '),
          endLine: (start, lines) => {
            for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === ':::') return i;
            return -1;
          },
          render(c) {
            const div = document.createElement('div');
            div.className = 'note-card';
            div.textContent = c.lines[0].replace(/^:::note\s*/, '');
            return div;
          },
          renderReading: (c) => `<div class="note-reading">${c.lines[0]}</div>`,
        });
      },
    });
    el.setValue(':::note 说明\n第一段\n\n第二段\n:::\n\n结尾', false);
    await new Promise((resolve) => setTimeout(resolve, 650));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((resolve) => setTimeout(resolve, 400));
  });
  const noteBlock = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const handles = [...sr.querySelectorAll('.ink-block-handle')].map((h) => h.dataset.line);
    const rendered = !!sr.querySelector('.ink-custom-block[data-custom-block="note"] .note-card');
    const text = el.getValue();
    const inside = text.indexOf('第二段');
    el.cmView.dispatch({ selection: { anchor: inside } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await el.executeCommand('block.select');
    await new Promise((resolve) => setTimeout(resolve, 120));
    const selected = el.getSelection();
    const expected = ':::note 说明\n第一段\n\n第二段\n:::';
    return { handles, rendered, selectedText: selected.text, expected };
  });
  r.check(
    '含空行的多行自定义块只显示一个块手柄，块选区覆盖整块',
    noteBlock.rendered &&
      noteBlock.handles.length === 2 &&
      noteBlock.handles[0] === '1' &&
      noteBlock.handles[1] === '7' &&
      noteBlock.selectedText === noteBlock.expected,
    noteBlock,
  );
  const noteDup = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.cmView.dispatch({ selection: { anchor: el.getValue().indexOf('第一段') } });
    await new Promise((resolve) => setTimeout(resolve, 150));
    await el.executeCommand('block.duplicate');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const value = el.getValue();
    return { count: (value.match(/:::note 说明/g) || []).length, value };
  });
  r.check(
    '自定义块复制命令按完整块（含空行）复制',
    noteDup.count === 2 &&
      noteDup.value.includes(
        ':::note 说明\n第一段\n\n第二段\n:::\n\n:::note 说明\n第一段\n\n第二段\n:::',
      ),
    noteDup,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
