#!/usr/bin/env node
// Packaged-app smoke test: launches the unpacked build from `release/win-unpacked`
// against a throwaway profile, activates the dev license, completes first-run
// setup, logs in, and verifies the database is actually encrypted.
//
// The packaged build disables Node's --inspect switch (fuse), so the renderer is
// driven over the Chromium DevTools protocol instead of Playwright's Electron
// launcher.
//
//   node scripts/smoke-packaged.mjs
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = path.join(ROOT, 'release', 'win-unpacked', 'Nasaq Center.exe');
const PROFILE = path.join(ROOT, 'artifacts', 'packaged-profile');
const LICENSE = path.join(ROOT, 'docs', 'dev', 'test-license.txt');
const PORT = 9333;

function fail(message) {
  console.error('PACKAGED_SMOKE_FAIL: ' + message);
  process.exit(1);
}

async function waitForDevtools(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('devtools endpoint did not open');
}

if (!fs.existsSync(EXE)) fail(`missing ${EXE} — run "npm run package" first`);
if (!fs.existsSync(LICENSE)) fail(`missing ${LICENSE}`);
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });

const key = fs.readFileSync(LICENSE, 'utf8').trim();
let child;
let browser;
const steps = [];
try {
  child = spawn(EXE, [`--remote-debugging-port=${PORT}`], {
    cwd: path.dirname(EXE),
    env: {
      ...process.env,
      NASAQ_DATA_DIR: PROFILE,
      NASAQ_DEVICE_ID: '0123456789abcdef01234567',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });

  await waitForDevtools(90_000);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0];
  if (!context) throw new Error('no browser context');
  const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 30_000 }));
  await page.waitForLoadState('domcontentloaded');

  // 1) First-run setup comes before activation (center name, then admin).
  await page.getByRole('heading', { name: 'مرحبًا بك في نسق سنتر' }).waitFor({ timeout: 60_000 });
  await page.getByLabel('اسم السنتر').fill('سنتر النسخ المجمّع');
  await page.getByRole('button', { name: 'متابعة', exact: true }).click();
  await page.getByLabel('اسم المدير المعروض').fill('مدير النسخة المجمّعة');
  await page.getByLabel('اسم المستخدم').fill('packaged');
  await page.getByLabel('كلمة المرور', { exact: true }).fill('packaged-2026');
  await page.getByLabel('تأكيد كلمة المرور').fill('packaged-2026');
  await page.getByRole('button', { name: 'إنشاء الحساب وبدء الاستخدام' }).click();
  steps.push('setup');

  // 2) Recovery key screen (shown once).
  await page.getByRole('heading', { name: 'مفتاح الاستعادة — اظهر مرة واحدة فقط' }).waitFor({ timeout: 30_000 });
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'متابعة إلى البرنامج' }).click();
  steps.push('recovery-key');

  // 3) Activation screen, now that a user exists.
  await page.getByRole('heading', { name: 'تفعيل نسق سنتر' }).waitFor({ timeout: 30_000 });
  await page.locator('textarea').fill(key);
  await page.getByRole('button', { name: 'تفعيل البرنامج' }).click();
  steps.push('activation');

  // 4) Setup established the session; activation lands in the shell.
  await page.getByRole('heading', { level: 1, name: 'الرئيسية' }).waitFor({ timeout: 30_000 });
  steps.push('dashboard');

  // 5) A real screen query must work inside the packaged asar.
  await page.evaluate(() => {
    window.location.hash = '#/system';
  });
  await page.getByRole('heading', { level: 1, name: 'معلومات النظام' }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800);
  const body = await page.locator('body').innerText();
  if (body.includes('حدث خطأ غير متوقع')) fail('system screen showed an error state');
  steps.push('system-screen');

  // 6) The database on disk must be SQLCipher-encrypted (no plaintext header).
  const dbFile = path.join(PROFILE, 'nasaq.db');
  if (!fs.existsSync(dbFile)) fail('database file was not created');
  const header = Buffer.alloc(16);
  const fd = fs.openSync(dbFile, 'r');
  fs.readSync(fd, header, 0, 16, 0);
  fs.closeSync(fd);
  if (header.subarray(0, 15).toString('latin1') === 'SQLite format 3') fail('database is plaintext, encryption is off');
  steps.push('encrypted-db');

  const windowTitle = await page.title();
  console.log('PACKAGED_SMOKE_OK ' + JSON.stringify({ steps, windowTitle, dbBytes: fs.statSync(dbFile).size }));
} catch (error) {
  if (browser) {
    try {
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        console.error('PAGE_TEXT: ' + (await page.locator('body').innerText()).slice(0, 2000));
        await page.screenshot({ path: path.join(ROOT, 'artifacts', 'packaged-smoke-failure.png'), fullPage: false });
      }
    } catch {
      // diagnostics only
    }
  }
  console.error('PACKAGED_SMOKE_FAIL: ' + (error?.stack ?? error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (child && !child.killed) {
    child.kill();
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}
