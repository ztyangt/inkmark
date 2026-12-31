import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 百万字大文档加载与交互性能 e2e：
 * - 1,000,000+ 字符 setValue 快速返回，首帧/大纲/统计不出现秒级阻塞
 * - 块级 Widget 只构建视口窗口内的少量块，大纲/刻度对海量标题启用窗口化渲染
 * - 在文档中部输入保持低延迟（不触发整篇块重建/整篇大纲重渲染）
 * - 阅读模式大文档按分块渐进渲染（非一次性同步阻塞），标题锚点保持全局唯一，滚动仍能联动大纲
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });

const buildDoc = () => {
  const para =
    '在大型文档中，编辑器仅对视口范围内的内容构建实时预览装饰；语法解析基于 Lezer 增量解析器。**加粗文本**、*斜体*、`行内代码` 与 ==高亮== 都按需渲染。\n\n';
  const heading = '## 性能测试章节\n\n';
  const list = '- 列表项一：支持中文智能标点与自动配对\n- 列表项二：支持任务列表与块级操作\n\n';
  const quote = '> 引用块内容示例：好的工具应该隐入写作本身。\n\n';
  const table = '| 指标 | 数值 | 说明 |\n| --- | --- | --- |\n| 视口渲染 | 开启 | 仅渲染可见区域 |\n| 增量解析 | 开启 | Lezer 语法树复用 |\n\n';
  const code = '```js\nfunction greet(name) { return `Hello, ${name}!`; }\n```\n\n';
  const unit = heading + para + list + quote + table + code;
  const parts = [];
  let len = 0;
  let i = 0;
  while (len < 1050000) {
    const chunk = unit.replace('性能测试章节', '性能测试章节 ' + (++i));
    parts.push(chunk);
    len += chunk.length;
  }
  return parts.join('');
};

try {
  const doc = await page.evaluate((value) => {
    window.__largeDoc = value;
    return value.length;
  }, buildDoc());

  const load = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    el.setValue('', false);
    await wait(250);
    const tasks = [];
    const t0 = performance.now();
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) tasks.push({ at: Math.round(e.startTime - t0), dur: Math.round(e.duration) });
    });
    try {
      po.observe({ entryTypes: ['longtask'] });
    } catch {
      /* ignore */
    }
    const start = performance.now();
    el.setValue(window.__largeDoc, false);
    const setValueMs = Math.round((performance.now() - start) * 10) / 10;
    const frameStart = performance.now();
    await frame();
    const firstFrameMs = Math.round((performance.now() - frameStart) * 10) / 10;
    await wait(500);
    po.disconnect();
    const sr = el.shadowRoot;
    const outlineShadow = sr.querySelector('ink-outline').shadowRoot;
    const railShadow = sr.querySelector('ink-outline-rail').shadowRoot;
    const counts = {
      outlineItems: outlineShadow.querySelectorAll('.outline-item').length,
      outlineActive: outlineShadow.querySelector('.outline-item.active')?.textContent || '',
      railItems: railShadow.querySelectorAll('.outline-rail-item').length,
      cmLines: sr.querySelectorAll('.cm-line').length,
      blockWidgets: sr.querySelectorAll('.ink-code-widget, .ink-table-widget, .ink-toc-widget').length,
    };
    const outlineStart = performance.now();
    el.refreshOutline();
    const outlineRefreshMs = Math.round((performance.now() - outlineStart) * 10) / 10;
    const statsStart = performance.now();
    el.editor.outlineController.updateStats();
    const statsUpdateMs = Math.round((performance.now() - statsStart) * 10) / 10;
    const maxTask = tasks.reduce((m, t) => Math.max(m, t.dur), 0);
    return { setValueMs, firstFrameMs, outlineRefreshMs, statsUpdateMs, counts, maxTask, tasks };
  });

  r.check('1,000,000+ 字符文档 setValue 快速返回（< 500ms）', doc > 1000000 && load.setValueMs < 500, load);
  r.check('加载后首帧不卡顿（< 200ms）', load.firstFrameMs < 200, load);
  r.check('加载阶段无秒级长任务（最长任务 < 300ms）', load.maxTask < 300, load.tasks);
  r.check(
    '海量标题下大纲/刻度启用窗口化渲染（DOM 节点保持很小）',
    load.counts.outlineItems > 0 && load.counts.outlineItems <= 160 && load.counts.railItems > 0 && load.counts.railItems <= 260,
    load.counts,
  );
  r.check('块级 Widget 仅构建视口窗口内的少量块（不渲染整篇数千块）', load.counts.blockWidgets > 0 && load.counts.blockWidgets <= 20, load.counts);
  r.check('百万字文档大纲刷新保持快速（< 500ms）', load.outlineRefreshMs < 500, load);
  r.check('百万字文档字数统计保持快速（< 200ms）', load.statsUpdateMs < 200, load);

  // 在文档中部输入：连续按键不应触发整篇重扫/重建
  const typing = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    const view = el.cmView;
    const pos = Math.floor(view.state.doc.length / 2);
    view.dispatch({ selection: { anchor: pos } });
    await frame();
    await wait(200);
    const times = [];
    let p = pos;
    for (let i = 0; i < 8; i++) {
      const start = performance.now();
      view.dispatch({ changes: { from: p, insert: '测' }, selection: { anchor: p + 1 } });
      times.push(Math.round((performance.now() - start) * 10) / 10);
      p += 1;
      await frame();
    }
    await wait(450);
    const sr = el.shadowRoot;
    return {
      times,
      avg: Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10,
      max: Math.max(...times),
      outlineItems: sr.querySelector('ink-outline').shadowRoot.querySelectorAll('.outline-item').length,
      blockWidgets: sr.querySelectorAll('.ink-code-widget, .ink-table-widget').length,
      len: view.state.doc.length,
    };
  });
  r.check(
    '百万字文档中部连续输入保持低延迟（平均 < 60ms，单次 < 150ms）',
    typing.avg < 60 && typing.max < 150,
    typing,
  );
  r.check('输入过程中大纲/块窗口保持受控规模', typing.outlineItems <= 160 && typing.blockWidgets <= 20, typing);

  // 阅读模式：分块渐进渲染（非一次性同步阻塞）
  const reading = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    const tasks = [];
    let t0 = performance.now();
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) tasks.push({ at: Math.round(e.startTime - t0), dur: Math.round(e.duration) });
    });
    try {
      po.observe({ entryTypes: ['longtask'] });
    } catch {
      /* ignore */
    }
    const start = performance.now();
    el.setMode('reading');
    const switchReturnMs = Math.round((performance.now() - start) * 10) / 10;
    let chunks = 0;
    let readyMs = 0;
    for (let i = 0; i < 80; i++) {
      await wait(100);
      chunks = host.querySelectorAll('.ink-reading-chunk').length;
      // 出现最后章节文本即视为渲染完成
      if (chunks > 1 && host.textContent.includes('性能测试章节 3285')) {
        readyMs = Math.round((performance.now() - start) * 10) / 10;
        break;
      }
    }
    po.disconnect();
    const maxTask = tasks.reduce((m, t) => Math.max(m, t.dur), 0);
    const headings = [...host.querySelectorAll('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]')];
    const ids = headings.map((h) => h.id);
    const uniqueIds = new Set(ids).size;
    // 滚动到底部验证大纲联动（instant，避免 smooth 滚动动画干扰）
    host.style.scrollBehavior = 'auto';
    host.scrollTop = host.scrollHeight;
    await frame();
    await wait(150);
    const outlineShadow = el.shadowRoot.querySelector('ink-outline').shadowRoot;
    const activeOutline = [...outlineShadow.querySelectorAll('.outline-item.active')].map((b) => b.textContent);
    host.style.scrollBehavior = '';
    el.setMode('live');
    await wait(250);
    return {
      switchReturnMs,
      chunks,
      readyMs,
      maxTask,
      tasks,
      headingCount: headings.length,
      uniqueIds,
      activeOutline,
      progressiveClass: host.classList.contains('is-progressive'),
      editorVisible: !el.shadowRoot.querySelector('.ink-editor-host').hidden,
      len: el.getValue().length,
    };
  });
  r.check('阅读模式切换立即返回（不等待整篇渲染，< 500ms）', reading.switchReturnMs < 500, reading);
  r.check(
    '百万字文档阅读模式使用分块渐进渲染（同源内容完整、标题锚点全局去重）',
    reading.chunks > 1 &&
      reading.readyMs > 0 &&
      reading.readyMs < 6000 &&
      reading.headingCount === 3285 &&
      reading.uniqueIds === reading.headingCount,
    reading,
  );
  r.check('渐进渲染过程中无秒级长任务（最长任务 < 350ms）', reading.maxTask < 350, reading.tasks);
  r.check(
    '阅读模式滚动到底部仍能联动大纲到末尾章节',
    reading.activeOutline.length === 1 && /性能测试章节 3\d{3}/.test(reading.activeOutline[0] || ''),
    reading.activeOutline,
  );
  r.check('切回实时预览模式后编辑器内容完整可用', reading.editorVisible && reading.len > 1000000, reading);

  // 初始即带超大 value 属性挂载：不应在同步挂载阶段卡死
  const mount = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.setValue('', false);
    await wait(200);
    const fresh = document.createElement('ink-mark');
    fresh.setAttribute('value', window.__largeDoc);
    fresh.style.height = '360px';
    const start = performance.now();
    document.body.appendChild(fresh);
    const mountMs = Math.round((performance.now() - start) * 10) / 10;
    await wait(350);
    const items = fresh.shadowRoot
      ? fresh.shadowRoot.querySelector('ink-outline').shadowRoot.querySelectorAll('.outline-item').length
      : -1;
    const len = fresh.editor ? fresh.editor.getValue().length : -1;
    fresh.remove();
    await wait(80);
    return { mountMs, items, len };
  });
  r.check(
    '初始即带百万字 value 挂载可快速完成且大纲窗口化',
    mount.mountMs < 800 && mount.items > 0 && mount.items <= 160 && mount.len > 1000000,
    mount,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
