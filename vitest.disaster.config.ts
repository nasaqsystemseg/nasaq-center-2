import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['electron/main/**/*.disaster.test.ts', 'perf/**/*.disaster.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
