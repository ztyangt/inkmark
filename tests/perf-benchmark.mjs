import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 性能基线测量（约 50 万字符长文档）：
 * setValue / 单次输入 dispatch / 大纲刷新 / 统计刷新 / 切换阅读模式渲染。
 * 输出 JSON 指标并做宽松阈值断言，防止出现数量级退化。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
try {
  const block = [
    '## 性能测试章节',
    '',
    '在大型文档中，编辑器仅对视口范围内的内容构建实时预览装饰；语法解析基于 Lezer 增量解析器。',
    '**加粗文本**、*斜体*、`行内代码` 与 ==高亮== 都按需渲染。',
    '',
    '- 列表项一：支持中文智能标点与自动配对',
    '- 列表项二：支持任务列表与块级操作',
    '',
    '> 引用块内容示例：好的工具应该隐入写作本身。',
    '',
    '| 指标 | 数值 | 说明 |',
    '| --- | --- | --- |',
    '| 视口渲染 | 开启 | 仅渲染可见区域 |',
    '| 增量解析 | 开启 | Lezer 语法树复用 |',
    '',
    '```js',
    'function greet(name) { return `Hello, ${name}!`; }',
    '```',
    '',
    '',
  ].join('\n');
  const repeat = Math.ceil(500000 / block.length);
  const doc = block.repeat(repeat);
  const metrics = await page.evaluate(async (value) => {
    const el = document.querySelector('ink-mark');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const time = async (fn) => {
      const t0 = performance.now();
      const result = await fn();
      return { ms: Math.round((performance.now() - t0) * 10) / 10, result };
    };
    const setValue = await time(() => {
      el.setValue(value, false);
    });
    await wait(800);
    const editDispatch = await time(() => {
      const view = el.editor.getView();
      const pos = Math.min(100, view.state.doc.length);
      view.dispatch({ changes: { from: pos, insert: 'x' } });
    });
    await wait(300);
    const outline = await time(() => el.refreshOutline());
    const stats = await time(() => el.editor.outlineController.updateStats());
    const toReading = await time(async () => {
      el.setMode('reading');
      await wait(150);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    });
    el.setMode('live');
    await wait(300);
    return {
      chars: value.length,
      setValueMs: setValue.ms,
      editDispatchMs: editDispatch.ms,
      outlineRefreshMs: outline.ms,
      statsUpdateMs: stats.ms,
      switchReadingMs: toReading.ms,
    };
  }, doc);
  console.log(JSON.stringify(metrics, null, 2));
  r.check('50 万字符 setValue < 3000ms', metrics.setValueMs < 3000, metrics);
  r.check('单次输入 dispatch < 100ms', metrics.editDispatchMs < 100, metrics);
  r.check('大纲刷新 < 1000ms', metrics.outlineRefreshMs < 1000, metrics);
  r.check('字数统计更新 < 500ms', metrics.statsUpdateMs < 500, metrics);
  r.check('切换阅读模式 < 3000ms', metrics.switchReadingMs < 3000, metrics);
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
