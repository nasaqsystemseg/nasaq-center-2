import { defineConfig } from '@playwright/test';

/**
 * Functional e2e on an EMPTY profile (T-100).
 *
 * No globalSetup: the demo seeder must never run for these specs. Each spec
 * creates its own profile under `artifacts/e2e-fresh/`.
 */
export default defineConfig({
  testDir: './e2e/fresh',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results/fresh',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
