/**
 * 文档导出校验：扫描 docs/**\/*.md 中 `import { ... } from 'inkmark-editor'` / `'inkmark-editor/renderer'`
 * 的代码片段，确认引用的符号都真实存在于对应源码模块导出中，防止 API 文档与源码漂移。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function walk(dir, ext) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, ext));
    else if (full.endsWith(ext)) out.push(full);
  }
  return out;
}

function collectExports(file) {
  const src = readFileSync(file, 'utf8');
  const names = new Set();
  // export { a, b as c } from '...'
  for (const m of src.matchAll(/export\s+(?:type\s+)?\{([\s\S]*?)\}\s+from\s+['"][^'"]+['"]/g)) {
    for (const raw of m[1].split(',')) {
      const part = raw.trim().replace(/^type\s+/, '');
      if (!part) continue;
      const alias = part.split(/\s+as\s+/).pop().trim();
      if (alias) names.add(alias);
    }
  }
  // export function/const/class/interface/type
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|class|interface|type)\s+(\w+)/g)) {
    names.add(m[1]);
  }
  return names;
}

const entries = {
  'inkmark-editor': collectExports(path.join(root, 'src/index.ts')),
  'inkmark-editor/renderer': collectExports(path.join(root, 'src/renderer/markdown.ts')),
  'inkmark-editor/reader': collectExports(path.join(root, 'src/reader/index.ts')),
};

const problems = [];
let checked = 0;
for (const file of walk(path.join(root, 'docs'), '.md')) {
  const content = readFileSync(file, 'utf8');
  for (const m of content.matchAll(/import\s+(?:type\s+)?\{([\s\S]*?)\}\s+from\s+['"](inkmark-editor(?:\/renderer|\/reader)?)['"]/g)) {
    const moduleName = m[2];
    const exportsSet = entries[moduleName];
    const importsBlock = m[1].replace(/\/\/[^\n]*/g, '');
    for (const raw of importsBlock.split(',')) {
      const part = raw.trim().replace(/^type\s+/, '');
      if (!part) continue;
      const name = part.split(/\s+as\s+/)[0].trim();
      checked++;
      if (!exportsSet.has(name)) {
        problems.push(`${path.relative(root, file)}: '${name}' 未从 ${moduleName} 导出`);
      }
    }
  }
}

if (problems.length) {
  console.error('[check-docs-exports] 发现文档引用了未导出的符号：');
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}
console.log(`[check-docs-exports] 校验通过（共检查 ${checked} 个文档导入符号）`);
