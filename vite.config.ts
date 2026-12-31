import { defineConfig } from 'vite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * InkMark 库构建配置
 * - 输出 ESM 单入口（Web Components 库，内部按需拆分动态 chunk）
 * - 所有 Shadow DOM 样式通过 `?inline` 内联进 JS，vite 会把它们提取到 style.css；
 *   这里仍通过 closeBundle 复制一份独立的 themes.css 方便外部主题覆盖。
 */
export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    // Vite 8 底层使用 Rolldown；显式使用 Terser 进行更紧凑的压缩
    minify: 'terser',
    terserOptions: {
      compress: {
        passes: 2,
        drop_debugger: true,
        pure_getters: true,
      },
      mangle: true,
      format: {
        comments: false,
      },
    },
    cssCodeSplit: false,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        renderer: resolve(import.meta.dirname, 'src/renderer/markdown.ts'),
        reader: resolve(import.meta.dirname, 'src/reader/index.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => (entryName === 'index' ? 'ink-mark.js' : `${entryName}.js`),
    },
    rolldownOptions: {
      // 依赖保持外部化，避免把 mermaid / codemirror 等打进库导致体积不可控
      external: [
        /^@codemirror\//,
        /^@lezer\//,
        'katex',
        'mermaid',
        'highlight.js',
        'markdown-it',
        'markdown-it-footnote',
        'dompurify',
      ],
      output: {
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (asset) => {
          if (asset.name === 'style.css' || asset.name === 'ink-mark.css') return 'ink-mark.css';
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
  plugins: [
    {
      name: 'ink-mark-copy-themes',
      closeBundle() {
        try {
          mkdirSync(resolve(import.meta.dirname, 'dist'), { recursive: true });
          copyFileSync(
            resolve(import.meta.dirname, 'src/styles/themes.css'),
            resolve(import.meta.dirname, 'dist/themes.css'),
          );
        } catch (error) {
          console.warn('[ink-mark] copy themes.css failed:', error);
        }
      },
    },
  ],
});
