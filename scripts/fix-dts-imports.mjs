/**
 * 构建后处理：TypeScript 在 moduleResolution=bundler 下生成的 .d.ts 会保留无扩展名的相对导入
 * （如 `import type { X } from '../types'`）。Node16/NodeNext ESM 解析要求显式扩展名，
 * 这里统一为相对导入补上 `.js`（TypeScript 会将其解析到同目录的 `.d.ts`）。
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', 'dist');

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (full.endsWith('.d.ts')) files.push(full);
  }
  return files;
}

function hasExtension(spec) {
  return /\.(?:[cm]?js|json|css|d\.ts)$/i.test(spec);
}

function fixSpec(spec) {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
  if (hasExtension(spec)) return spec;
  return `${spec}.js`;
}

let changed = 0;
for (const file of walk(root)) {
  const source = readFileSync(file, 'utf8');
  const next = source
    .replace(/((?:import|export)\b[^'"]*?\bfrom\s*['"])([^'"]+)(['"])/g, (all, head, spec, tail) =>
      `${head}${fixSpec(spec)}${tail}`,
    )
    .replace(/(\bimport\s+['"])([^'"]+)(['"])/g, (all, head, spec, tail) => `${head}${fixSpec(spec)}${tail}`)
    .replace(/(\bimport\s*\(\s*['"])([^'"]+)(['"]\s*\))/g, (all, head, spec, tail) =>
      `${head}${fixSpec(spec)}${tail}`,
    );
  if (next !== source) {
    writeFileSync(file, next);
    changed++;
  }
}
console.log(`[fix-dts-imports] updated ${changed} declaration file(s)`);
