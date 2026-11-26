import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * T-117 — coverage gate for the logic that owns business rules.
 * Runs the unit and integration suites together so services are measured
 * through their real SQLite fixtures, and reports only domain/services code.
 */
export default defineConfig({
  test: {
    include: [
      'electron/main/**/*.test.ts',
      'electron/main/**/*.int.test.ts',
      'shared/**/*.test.ts',
    ],
    exclude: ['**/*.perf.test.ts', '**/*.disaster.test.ts', 'node_modules/**'],
    environment: 'node',
    globals: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: [
        'electron/main/domain/**/*.ts',
        'electron/main/services/**/*.ts',
        'shared/domain/**/*.ts',
      ],
      exclude: ['**/*.test.ts', '**/*.int.test.ts', '**/types.ts'],
      reporter: ['text', 'text-summary', 'json-summary', 'html'],
      reportsDirectory: 'artifacts/coverage',
      // The T-117 gate is the line/function coverage of domain and services;
      // statements and branches are reported for visibility (see REVIEW_2.md).
      thresholds: {
        lines: 85,
        functions: 85,
      },
    },
  },
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
