import { defineConfig } from '@playwright/test';

/**
 * Electron end-to-end tests. The application is launched directly (no web
 * server): `e2e/global-setup.ts` builds a fresh demo profile, then each spec
 * starts the packaged `out/` build against that profile.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
