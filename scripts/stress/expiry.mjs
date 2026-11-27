#!/usr/bin/env node
/**
 * Licence lifecycle phase: expired → read-only → reactivation, then a backwards
 * clock, on the same real 100k profile. Each part is a separate app launch
 * because the licence state is read when the app boots.
 *
 *   node scripts/stress/expiry.mjs
 */
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { dayNumber, encodePayload, formatLicenseKey } from '../../shared/licenseFormat.ts';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PROFILE = path.join(ROOT, 'artifacts', 'stress', 'profile');
const EVIDENCE = path.join(ROOT, 'docs', 'review', 'EVIDENCE', 'stress-100k');
const DB_FILE = path.join(PROFILE, 'nasaq.db');
const Database = require('better-sqlite3-multiple-ciphers');
const ELECTRON = require('electron');
const PORT = 9352;
const DEVICE_ID = '0123456789abcdef01234567';
const ADMIN = { username: 'stressadmin', password: 'stress-2026' };
const results = [];
let page;
let child;
let browser;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeKey(expiryOffset) {
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts', 'dev-keys', 'app-pair.enc.json'), 'utf8'));
  const passphrase = fs.readFileSync(path.join(ROOT, 'artifacts', 'dev-keys', 'app-pair.passphrase'), 'utf8').trim();
  const key = crypto.scryptSync(passphrase, Buffer.from(file.salt, 'base64'), 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(file.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(file.tag, 'base64'));
  const der = Buffer.concat([decipher.update(Buffer.from(file.ciphertext, 'base64')), decipher.final()]);
  const privateKey = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  const today = dayNumber(new Date());
  const payload = encodePayload({
    version: 1,
    deviceId: DEVICE_ID,
    issuedDay: Math.min(today, today + expiryOffset - 30),
    expiryDay: today + expiryOffset,
    keyId: 1,
  });
  return formatLicenseKey(payload, crypto.sign(null, payload, privateKey));
}

function openDb() {
  const raw = JSON.parse(fs.readFileSync(path.join(PROFILE, 'nasaq.key'), 'utf8'));
  const key = Buffer.from(raw.data, 'base64').toString('utf8');
  const db = new Database(DB_FILE);
  db.pragma(`key='${key}'`);
  db.pragma('busy_timeout=5000');
  return db;
}

function forceExpiredLicence() {
  const key = makeKey(-30);
  const db = openDb();
  db.prepare('DELETE FROM licenses').run();
  db.prepare("DELETE FROM meta WHERE key='license.lastSeen'").run();
  const today = new Date().toISOString();
  db.prepare(
    'INSERT INTO licenses (device_id, activation_key, issued_at, expires_at, status, last_check_at) VALUES (?,?,?,?,?,?)',
  ).run(DEVICE_ID, key, today, new Date(Date.now() - 23 * 86_400_000).toISOString(), 'expired', today);
  console.log('LICENCE_FORCED_EXPIRED');
  db.close();
}

function licence(expiryOffset = 365) {
  return makeKey(expiryOffset);
}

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

async function launch() {
  child = spawn(ELECTRON, ['.', `--user-data-dir=${path.join(PROFILE, 'electron-expiry')}`, `--remote-debugging-port=${PORT}`], {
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
  page.setDefaultTimeout(30_000);
  await sleep(800);
}

async function stop() {
  if (browser) await browser.close().catch(() => {});
  browser = null;
  if (child) {
    child.kill();
    await sleep(1500);
  }
  child = null;
}

async function call(channel, payload) {
  return page.evaluate(
    async ([ch, body]) => {
      const started = performance.now();
      const response = await window.api.invoke(ch, body);
      return { ...response, ms: performance.now() - started };
    },
    [channel, payload],
  );
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function scenario(name, action) {
  try {
    const value = await action();
    results.push({ name, ok: true });
    console.log(`OK   ${name}`);
    return value;
  } catch (error) {
    results.push({ name, ok: false, error: error?.message ?? String(error) });
    console.log(`FAIL ${name}: ${error?.message ?? error}`);
  }
}

async function login() {
  const res = await call('auth.loginAdmin', ADMIN);
  if (!res.ok) throw new Error(`login failed: ${res.error?.code}`);
}

async function runExpiredPhase() {
  forceExpiredLicence();
  await launch();
  await scenario('expired: bootstrap reports expired and read-only', async () => {
    const res = await call('app.bootstrap', {});
    assert(res.ok, 'bootstrap failed');
    assert(res.data.license.status === 'expired', `status=${res.data.license.status}`);
    assert(res.data.license.readOnly === true, 'expired licence is not read-only');
  });
  await scenario('expired: activation screen is shown in Arabic', async () => {
    const text = await page.locator('body').innerText();
    assert(text.includes('تفعيل نسق سنتر'), 'activation screen missing');
    assert(text.includes('انتهى الترخيص'), 'expired message missing');
  });
  await login();
  await scenario('expired: a write is refused with LICENSE_READ_ONLY', async () => {
    const res = await call('students.create', { name: 'طالب بعد الانتهاء', gradeId: 1 });
    assert(!res.ok, 'write succeeded on an expired licence');
    assert(res.error.code === 'LICENSE_READ_ONLY', `code=${res.error.code}`);
  });
  await scenario('expired: backup stays allowed in read-only mode', async () => {
    const res = await call('backup.list', {});
    assert(res.ok, `backup.list failed: ${res.error?.code}`);
  });
  await scenario('expired: activation with a valid key restores writing', async () => {
    const activated = await call('license.activate', { key: licence() });
    assert(activated.ok, `activation failed: ${activated.error?.code}`);
    assert(activated.data.status === 'active', `status=${activated.data.status}`);
    const write = await call('students.create', { name: 'طالب بعد التجديد', gradeId: 1 });
    assert(write.ok, `write still refused: ${write.error?.code}`);
  });
  await stop();
}

async function runClockPhase() {
  spawnSync(process.execPath, [path.join(import.meta.dirname, 'seed.mjs'), '--clock-ahead'], { stdio: 'inherit' });
  await launch();
  await scenario('clock: a backwards clock is detected at boot', async () => {
    const res = await call('app.bootstrap', {});
    assert(res.data.license.status === 'invalid', `status=${res.data.license.status}`);
    assert(res.data.license.failure === 'CLOCK_ROLLBACK', `failure=${res.data.license.failure}`);
  });
  await login();
  await scenario('clock: writes are refused while the clock is wrong', async () => {
    const res = await call('students.create', { name: 'طالب بساعة خاطئة', gradeId: 1 });
    assert(!res.ok && res.error.code === 'LICENSE_READ_ONLY', `code=${res.error?.code}`);
  });
  await stop();
  spawnSync(process.execPath, [path.join(import.meta.dirname, 'seed.mjs'), '--clock-reset'], { stdio: 'inherit' });
  await launch();
  await scenario('clock: after repair the licence is active again', async () => {
    const res = await call('app.bootstrap', {});
    assert(res.data.license.status === 'active', `status=${res.data.license.status}`);
    await login();
    const write = await call('students.create', { name: 'طالب بعد إصلاح الساعة', gradeId: 1 });
    assert(write.ok, `write refused: ${write.error?.code}`);
  });
  await stop();
}

try {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  await runExpiredPhase();
  await runClockPhase();
} catch (error) {
  results.push({ name: 'fatal', ok: false, error: error?.message ?? String(error) });
  console.log('FATAL ' + (error?.stack ?? error));
} finally {
  await stop();
  fs.writeFileSync(path.join(EVIDENCE, 'expiry.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  const okCount = results.filter((row) => row.ok).length;
  console.log(`EXPIRY_RESULT ${okCount}/${results.length}`);
  for (const row of results.filter((item) => !item.ok)) console.log(`  FAIL ${row.name} — ${row.error}`);
}
