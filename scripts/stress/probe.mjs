#!/usr/bin/env node
/**
 * Times the read channels that felt slow in the stress run, on the existing
 * 100k profile. Read-only: it never writes business rows.
 *
 *   node scripts/stress/probe.mjs
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PROFILE = path.join(ROOT, 'artifacts', 'stress', 'profile');
const ELECTRON = require('electron');
const PORT = 9353;
const DEVICE_ID = '0123456789abcdef01234567';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let child;
let browser;
let page;

async function waitForDevtools(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await sleep(250);
  }
  throw new Error('devtools endpoint did not open');
}

async function call(channel, payload) {
  return page.evaluate(
    async ([ch, body]) => {
      const started = performance.now();
      const response = await window.api.invoke(ch, body);
      return { ok: response.ok, ms: performance.now() - started, bytes: JSON.stringify(response).length, error: response.error?.code };
    },
    [channel, payload],
  );
}

try {
  child = spawn(ELECTRON, ['.', `--user-data-dir=${path.join(PROFILE, 'electron-probe')}`, `--remote-debugging-port=${PORT}`], {
    cwd: ROOT,
    env: { ...process.env, NASAQ_DATA_DIR: PROFILE, NASAQ_DEVICE_ID: DEVICE_ID },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  await waitForDevtools();
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0];
  page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 60_000 }));
  await page.waitForLoadState('domcontentloaded');
  await sleep(800);
  const login = await call('auth.loginAdmin', { username: 'stressadmin', password: 'stress-2026' });
  if (!login.ok) throw new Error(`login failed: ${login.error}`);

  const cases = [
    ['students.list page 1', { page: 1, pageSize: 50 }],
    ['students.list page 1 again', { page: 1, pageSize: 50 }],
    ['students.list page 2000', { page: 2000, pageSize: 50 }],
    ['students.list deep filter', { page: 1, pageSize: 50, gradeId: 3, sort: 'name' }],
    ['students.list text search', { page: 1, pageSize: 50, q: 'احمد' }],
    ['students.list payment filter', { page: 1, pageSize: 50, payment: 'late' }],
    ['performance.data full', {}],
    ['performance.data grade 1', { gradeId: 1 }],
    ['performance.data 30-day', {}],
    ['system.info', {}],
    ['dashboard', {}],
  ];
  for (const [name, payload] of cases) {
    const channel = name.startsWith('students')
      ? 'students.list'
      : name.startsWith('performance')
        ? 'performance.data'
        : name === 'system.info'
          ? 'system.info'
          : 'dashboard.get';
    const result = await call(channel, payload);
    console.log(`${result.ok ? 'OK  ' : 'FAIL'} ${name.padEnd(30)} ${Math.round(result.ms)} ms  ${(result.bytes / 1024).toFixed(0)} KiB${result.error ? `  ${result.error}` : ''}`);
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  if (child) child.kill();
}
