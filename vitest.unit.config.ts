import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'electron/main/**/*.test.ts',
      'shared/**/*.test.ts',
      'src/**/*.test.{ts,tsx}',
      'tools/**/*.test.ts',
    ],
    exclude: ['**/*.int.test.ts', '**/*.perf.test.ts', '**/*.disaster.test.ts', 'node_modules/**'],
    environment: 'node',
    globals: false,
  },
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
