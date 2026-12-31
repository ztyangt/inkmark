import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/env.d.ts'],
      // 当前全量源码覆盖率基线约 10%–12%（DOM/组件逻辑主要由 e2e 覆盖），先锁定下限防止回退，后续逐步抬高
      thresholds: {
        statements: 10,
        branches: 8,
        functions: 9,
        lines: 10,
      },
    },
  },
});
