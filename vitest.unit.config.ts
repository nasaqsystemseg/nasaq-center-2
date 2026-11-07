import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['electron/main/**/*.test.ts', 'shared/**/*.test.ts'],
    exclude: ['**/*.int.test.ts', '**/*.perf.test.ts', '**/*.disaster.test.ts', 'node_modules/**'],
    environment: 'node',
    globals: false,
  },
  resolve: {
    alias: {
      '@shared': new URL('./shared', import.meta.url).pathname,
    },
  },
});
