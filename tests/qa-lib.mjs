import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Playwright 浏览器可执行文件：优先使用环境变量，其次查找本机已安装的 Chromium */
function resolveChrome() {
  if (process.env.INK_TEST_CHROME) return process.env.INK_TEST_CHROME;
  const roots = [
    process.env.HOME + '/Library/Caches/ms-playwright',
    process.env.HOME + '/.cache/ms-playwright',
  ];
  for (const root of roots) {
    try {
      const { readdirSync } = require('node:fs');
      const dirs = readdirSync(root).filter((d) => d.startsWith('chromium-')).sort().reverse();
      for (const d of dirs) {
        const candidates = [
          `${root}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
          `${root}/${d}/chrome-mac/Chromium.app/Contents/MacOS/Chromium`,
          `${root}/${d}/chrome-linux/chrome`,
        ];
        for (const c of candidates) {
          if (require('node:fs').existsSync(c)) return c;
        }
      }
    } catch {
      /* ignore */
    }
  }
  return undefined; // 使用 Playwright 自带下载版本
}

export const CHROME = resolveChrome();
export const PROJECT_ROOT = projectRoot;
export const BASE_URL = process.env.INK_TEST_URL || 'http://localhost:5173/playground/';

export async function createSession({ viewport = { width: 1440, height: 900 } } = {}) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('ink-mark', { timeout: 20000 });
  await page.waitForTimeout(2000);
  return { browser, page, errors };
}
export async function mountFresh(page, { value = '', wait = 1200 } = {}) {
  await page.evaluate(async (v) => {
    const ed = document.querySelector('ink-mark');
    ed.setValue(v);
  }, value);
  await page.waitForTimeout(wait);
}
export function makeReporter() {
  let pass = 0, fail = 0;
  const failures = [];
  const check = (name, ok, detail) => {
    if (ok) { pass++; console.log('  PASS ' + name); }
    else { fail++; failures.push(name + ' :: ' + JSON.stringify(detail)); console.log('  FAIL ' + name + ' :: ' + JSON.stringify(detail)); }
  };
  const summary = () => { console.log(`SUMMARY: ${pass}/${pass + fail} passed`); if (fail) { console.log('FAILURES:'); failures.forEach(f => console.log(' - ' + f)); } return fail === 0; };
  return { check, summary, get pass() { return pass; }, get fail() { return fail; } };
}
export async function shotEd(page, name) {
  const el = await page.$('ink-mark');
  const dir = path.join(projectRoot, 'tests', 'shots');
  require('node:fs').mkdirSync(dir, { recursive: true });
  await el.screenshot({ path: path.join(dir, `${name}.png`) });
}
