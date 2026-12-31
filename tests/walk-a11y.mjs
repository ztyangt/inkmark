import { createRequire } from 'node:module';
import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 可访问性自动审计（axe-core）：
 * 覆盖 Playground 页面与编辑器 Shadow DOM（open shadow root 会被 axe 穿透扫描），
 * 要求无任何 axe 违规项（当前基线为 0）。
 */
const require = createRequire(import.meta.url);
const r = makeReporter();
const { browser, page, errors } = await createSession();
try {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { resultTypes: ['violations'] });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      count: v.nodes.length,
      targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    }));
  });
  r.check('axe-core 审计无违规项', violations.length === 0, violations);

  // 打开设置面板后再审计一次（覆盖所有配置控件）
  await page.evaluate(() => document.querySelector('.pg-settings-toggle')?.click());
  await page.waitForTimeout(200);
  const panelViolations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { resultTypes: ['violations'] });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      count: v.nodes.length,
      targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    }));
  });
  r.check('设置面板展开后 axe-core 审计无违规项', panelViolations.length === 0, panelViolations);

  // 打开 AI 对话弹窗后再审计一次
  await page.keyboard.press('Escape');
  await page.waitForTimeout(160);
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(true);
  });
  await page.waitForTimeout(320);
  const aiViolations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { resultTypes: ['violations'] });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      count: v.nodes.length,
      targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    }));
  });
  r.check('AI 对话弹窗打开后 axe-core 审计无违规项', aiViolations.length === 0, aiViolations);
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
