import { defineConfig } from '@playwright/test';

/**
 * Phase 10 — deep button-level QA.
 *
 * Runs against the deterministic demo profile (`e2e/global-setup.ts`) so every
 * screen has data, groups, payments, exams and expenses to act on. Evidence is
 * written under `docs/qa/evidence/`.
 */
export default defineConfig({
  testDir: './e2e/qa',
  globalSetup: './e2e/global-setup.ts',
  timeout: 900_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results/qa',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
