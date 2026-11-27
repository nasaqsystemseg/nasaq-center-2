#!/usr/bin/env node
/**
 * Real-application stress run.
 *
 * Launches the built Electron app against an isolated profile that holds
 * 100,000 students and 500 groups, drives every capability through the real
 * preload IPC bridge, and records latency, failures and console errors.
 *
 *   node scripts/stress/run.mjs            # main phase
 *   node scripts/stress/run.mjs --prepare  # only create schema + seed
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { dayNumber, encodePayload, formatLicenseKey } from '../../shared/licenseFormat.ts';
import { openAppDb } from './seed.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PROFILE = path.join(ROOT, 'artifacts', 'stress', 'profile');
const WORK = path.join(ROOT, 'artifacts', 'stress');
const EVIDENCE = path.join(ROOT, 'docs', 'review', 'EVIDENCE', 'stress-100k');
const ELECTRON = require('electron');
const PORT = 9351;
const DEVICE_ID = '0123456789abcdef01234567';
const ADMIN = { username: 'stressadmin', password: 'stress-2026' };
const PAIR = path.join(ROOT, 'artifacts', 'dev-keys', 'app-pair.enc.json');
const PASSPHRASE = path.join(ROOT, 'artifacts', 'dev-keys', 'app-pair.passphrase');

const results = [];
const appLog = [];
const consoleErrors = [];
let page = null;
let child = null;
let browser = null;

function log(message = '') {
  appLog.push(message);
  console.log(message);
}

function ensureDirs() {
  fs.mkdirSync(WORK, { recursive: true });
  fs.mkdirSync(EVIDENCE, { recursive: true });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function launchApp() {
  const started = Date.now();
  child = spawn(
    ELECTRON,
    ['.', `--user-data-dir=${path.join(PROFILE, 'electron')}`, `--remote-debugging-port=${PORT}`],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        NASAQ_DATA_DIR: PROFILE,
        NASAQ_DEVICE_ID: DEVICE_ID,
        ELECTRON_ENABLE_LOGGING: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  child.stdout.on('data', (chunk) => log(`[app] ${String(chunk).trimEnd()}`));
  child.stderr.on('data', (chunk) => {
    const text = String(chunk).trimEnd();
    if (text) log(`[app:err] ${text}`);
  });
  child.on('exit', (code) => log(`[app] exited ${code}`));
  return started;
}

async function attach() {
  await waitForDevtools();
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0];
  page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 60_000 }));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  await page.waitForLoadState('domcontentloaded');
  page.setDefaultTimeout(30_000);
}

async function stopApp() {
  if (browser) await browser.close().catch(() => {});
  browser = null;
  if (child && !child.killed) {
    child.kill();
    await sleep(1500);
  }
  child = null;
  await sleep(500);
}

async function waitForSchema() {
  const key = JSON.parse(fs.readFileSync(path.join(PROFILE, 'nasaq.key'), 'utf8'));
  const dbKey = Buffer.from(key.data, 'base64').toString('utf8');
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const db = openAppDb(dbKey);
      const version = Number(db.pragma('user_version', { simple: true }) ?? 0);
      const seeded = !!db.prepare("SELECT 1 FROM settings WHERE key='center.name'").get();
      db.close();
      if (version >= 4 && seeded) return;
    } catch {
      // database still locked/being created
    }
    await sleep(400);
  }
  throw new Error('schema did not initialise');
}

async function call(channel, payload) {
  const result = await page.evaluate(
    async ([ch, body]) => {
      const started = performance.now();
      const response = await window.api.invoke(ch, body);
      return { ...response, ms: performance.now() - started };
    },
    [channel, payload],
  );
  return result;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function ok(channel, payload, label) {
  const response = await call(channel, payload);
  if (!response.ok) {
    throw new Error(`${label ?? channel} failed: ${response.error?.code} ${response.error?.message ?? ''}`);
  }
  return response;
}

async function expectCode(channel, payload, code) {
  const response = await call(channel, payload);
  if (response.ok) throw new Error(`${channel} unexpectedly succeeded`);
  if (response.error.code !== code) throw new Error(`${channel} failed with ${response.error.code}, expected ${code}`);
  return response;
}

async function scenario(group, name, action) {
  const started = Date.now();
  try {
    const value = await Promise.race([
      action(),
      sleep(90_000).then(() => {
        throw new Error('scenario timed out after 90s');
      }),
    ]);
    const ms = Date.now() - started;
    results.push({ group, name, ok: true, ms });
    log(`OK   [${group}] ${name} (${ms} ms)`);
    return { ok: true, value };
  } catch (error) {
    const ms = Date.now() - started;
    results.push({ group, name, ok: false, ms, error: error?.message ?? String(error) });
    log(`FAIL [${group}] ${name} (${ms} ms): ${error?.message ?? error}`);
    return { ok: false, error };
  }
}

function decryptPair(file, passphrase) {
  const key = crypto.scryptSync(passphrase, Buffer.from(file.salt, 'base64'), 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(file.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(file.tag, 'base64'));
  const der = Buffer.concat([decipher.update(Buffer.from(file.ciphertext, 'base64')), decipher.final()]);
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

function signKey(privateKey, { deviceId, issuedDay, expiryDay, keyId }) {
  const payload = encodePayload({ version: 1, deviceId, issuedDay, expiryDay, keyId });
  const signature = crypto.sign(null, payload, privateKey);
  return formatLicenseKey(payload, signature);
}

function licenceKeys() {
  const file = JSON.parse(fs.readFileSync(PAIR, 'utf8'));
  const passphrase = fs.readFileSync(PASSPHRASE, 'utf8').trim();
  const privateKey = decryptPair(file, passphrase);
  const today = dayNumber(new Date());
  const make = (deviceId, issuedDay, expiryDay) => signKey(privateKey, { deviceId, issuedDay, expiryDay, keyId: 1 });
  const foreign = crypto.generateKeyPairSync('ed25519');
  return {
    valid: make(DEVICE_ID, today, today + 365),
    expiring: make(DEVICE_ID, today, today + 2),
    expired: make(DEVICE_ID, today - 60, today - 10),
    grace: make(DEVICE_ID, today - 40, today - 1),
    otherDevice: make('fedcba9876543210fedcba98', today, today + 365),
    foreign: signKey(foreign.privateKey, {
      deviceId: DEVICE_ID,
      issuedDay: today,
      expiryDay: today + 30,
      keyId: 1,
    }),
    malformed: 'NSQ1-ABC-DEF',
  };
}

async function main() {
  ensureDirs();
  const mode = process.argv[2];
  const keys = licenceKeys();

  if (mode !== '--app-only') {
    // Fresh isolated profile.
    fs.rmSync(PROFILE, { recursive: true, force: true });
    fs.rmSync(path.join(WORK, 'electron'), { recursive: true, force: true });
    const init = spawn(process.execPath, [path.join(import.meta.dirname, 'seed.mjs'), '--init'], { stdio: 'inherit' });
    await new Promise((resolve, reject) => init.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('init failed')))));

    const firstStart = launchApp();
    await attach();
    await waitForSchema();
    log(`SCHEMA_READY startupMs=${Date.now() - firstStart}`);
    await stopApp();

    const seeded = spawn(process.execPath, [path.join(import.meta.dirname, 'seed.mjs'), '--seed', '100000'], { stdio: 'inherit' });
    await new Promise((resolve, reject) => seeded.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('seed failed')))));
    if (mode === '--prepare') {
      log('PREPARE_ONLY');
      return;
    }
  }

  const started = launchApp();
  await attach();
  const login = await ok('auth.loginAdmin', ADMIN, 'login');
  assert(login.data?.auth?.needsSetup === false, 'admin was not seeded');
  log(`LOGIN_OK startupMs=${Date.now() - started}`);

  const activation = await scenario('licence', 'activate a valid key', () => ok('license.activate', { key: keys.valid }, 'activation'));
  assert(activation.value.data.status === 'active', 'licence is not active after activation');

  // Discover the seeded world through the app's own read channels.
  const firstPage = await call('students.list', { page: 1, pageSize: 5 });
  assert(firstPage.ok, 'students.list failed');
  const total = firstPage.data.total;
  const sampleStudent = firstPage.data.items[0];
  const groups = (await ok('groups.list', {})).data;
  const grades = (await ok('grades.list', { includeInactive: true })).data;
  const today = await page.evaluate(() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });
  const sessions = (await ok('sessions.list', { date: today })).data;
  log(`WORLD students=${total} groups=${groups.length} grades=${grades.length} sessions=${sessions.length} today=${today}`);

  const group = groups[0];
  const grade = grades[0];
  const members = (await ok('students.list', { groupId: group.id, page: 1, pageSize: 60 })).data.items;
  const member = members.find((s) => s.payment !== 'exempt') ?? members[0];
  const session = sessions.find((s) => s.groupId === group.id) ?? sessions[0];

  // ---------------------------------------------------------------- licence
  await scenario('licence', 'status is active with days left', async () => {
    const res = await ok('license.status', {});
    assert(res.data.status === 'active', `status=${res.data.status}`);
    assert(res.data.daysLeft > 300, `daysLeft=${res.data.daysLeft}`);
    assert(!res.data.readOnly, 'licence is read-only');
    return res.data;
  });
  await scenario('licence', 'rejects a malformed key', () => expectCode('license.activate', { key: keys.malformed }, 'MALFORMED_KEY'));
  await scenario('licence', 'rejects a foreign-signed key', () => expectCode('license.activate', { key: keys.foreign }, 'INVALID_SIGNATURE'));
  await scenario('licence', 'rejects a key for another device', () => expectCode('license.activate', { key: keys.otherDevice }, 'DEVICE_MISMATCH'));
  await scenario('licence', 'rejects an expired key', () => expectCode('license.activate', { key: keys.expired }, 'EXPIRED'));
  await scenario('licence', 'accepts a key in its grace week', async () => {
    const res = await ok('license.activate', { key: keys.grace });
    assert(res.data.status === 'grace', `status=${res.data.status}`);
    assert(res.data.readOnly === false, 'grace should stay writable');
    assert(res.data.graceDaysLeft > 0, 'grace days missing');
    await ok('license.activate', { key: keys.valid });
  });
  await scenario('licence', 'accepts a key expiring in two days', async () => {
    const res = await ok('license.activate', { key: keys.expiring });
    assert(res.data.status === 'active', `status=${res.data.status}`);
    assert(res.data.daysLeft <= 3, `daysLeft=${res.data.daysLeft}`);
  });
  await scenario('licence', 'reactivates the long key', async () => {
    const res = await ok('license.activate', { key: keys.valid });
    assert(res.data.daysLeft > 300, `daysLeft=${res.data.daysLeft}`);
  });
  await scenario('licence', 'exposes the public licence view', async () => {
    const res = await ok('license.get', {});
    assert(res.data.deviceIdFormatted.length >= 24, 'device id missing');
  });

  // ------------------------------------------------------------ scale reads
  for (const params of [
    { page: 1, pageSize: 50 },
    { page: 2, pageSize: 50 },
    { page: 10, pageSize: 50 },
    { page: 100, pageSize: 50 },
    { page: 1000, pageSize: 50 },
    { page: 2000, pageSize: 50 },
    { page: 1, pageSize: 200 },
    { page: 1, pageSize: 200, sort: 'name', direction: 'desc' },
    { page: 1, pageSize: 200, sort: 'registered', direction: 'desc' },
  ]) {
    await scenario('students.read', `list ${JSON.stringify(params)}`, async () => {
      const res = await ok('students.list', params);
      assert(res.data.items.length <= params.pageSize, 'page overflows pageSize');
      assert(res.data.total === total, `total=${res.data.total}`);
      return res.data.items.length;
    });
  }
  for (const term of ['احمد', 'أحمد', 'منى', 'مريم', 'عبدالله', 'الشريف', '1001', '100', '0100000', '100956']) {
    await scenario('students.search', `search "${term}"`, async () => {
      const res = await ok('students.list', { q: term, page: 1, pageSize: 50, canSearchPhone: true });
      assert(res.data.items.length > 0, 'no rows');
      assert(res.data.items.length <= 50, 'page overflow');
      return res.data.total;
    });
  }
  for (const filter of [
    { gradeId: grade.id },
    { groupId: group.id },
    { status: 'archived' },
    { payment: 'paid' },
    { payment: 'late' },
    { payment: 'due' },
    { payment: 'exempt' },
    { highAbsenceOnly: true },
  ]) {
    await scenario('students.filter', JSON.stringify(filter), async () => {
      const res = await ok('students.list', { ...filter, page: 1, pageSize: 50 });
      assert(Array.isArray(res.data.items), 'items missing');
      return res.data.total;
    });
  }
  await scenario('students.read', 'get one student by code', async () => {
    const res = await ok('students.get', { code: sampleStudent.code });
    assert(res.data.code === sampleStudent.code, 'wrong student');
    return res.data.id;
  });
  await scenario('groups.read', 'list 500 groups', async () => {
    const res = await ok('groups.list', {});
    assert(res.data.length === 500, `groups=${res.data.length}`);
  });
  await scenario('groups.read', 'get one group', async () => {
    const res = await ok('groups.get', { id: group.id });
    assert(res.data.id === group.id, 'wrong group');
  });
  await scenario('sessions.read', 'today has 500 sessions', async () => {
    assert(sessions.length === 500, `sessions=${sessions.length}`);
  });
  await scenario('sessions.read', 'session detail loads a 200-student roster', async () => {
    const res = await ok('sessions.detail', { id: session.id });
    assert(res.data.roster.length > 0, 'empty roster');
    return res.data.roster.length;
  });
  await scenario('sessions.read', 'session summary', () => ok('sessions.summary', { id: session.id }));
  await scenario('sessions.read', 'session counters', () => ok('sessions.counters', { id: session.id }));
  await scenario('sessions.read', 'session edit trail', () => ok('sessions.edits', { id: session.id }));
  for (const [label, channel, payload] of [
    ['dashboard', 'dashboard.get', {}],
    ['payments list', 'payments.list', { page: 1, pageSize: 50 }],
    ['payments counts', 'payments.counts', {}],
    ['payments recent', 'payments.recent', { limit: 20 }],
    ['reports', 'reports.data', { month: today.slice(0, 7) }],
    ['performance', 'performance.data', {}],
    ['alerts', 'alerts.list', { limit: 100 }],
    ['archive days', 'archive.days', { month: today.slice(0, 7) }],
    ['system info', 'system.info', {}],
    ['logs', 'logs.list', { limit: 200 }],
    ['grades', 'grades.list', { includeInactive: true }],
    ['handouts', 'handouts.list', { includeInactive: true }],
    ['exams', 'exams.list', {}],
    ['expenses', 'expenses.list', { page: 1, pageSize: 50 }],
    ['users', 'users.list', {}],
    ['backup list', 'backup.list', {}],
    ['backup info', 'backup.info', {}],
    ['handout stats', 'handouts.stats', {}],
    ['expenses summary', 'expenses.summary', {}],
    ['payments revenue', 'payments.revenue', { from: today.slice(0, 7) + '-01', to: today }],
  ]) {
    await scenario('reads', label, async () => {
      const res = await ok(channel, payload);
      return Array.isArray(res.data) ? res.data.length : typeof res.data;
    });
  }

  // ---------------------------------------------------------------- writes
  let createdStudentId = null;
  await scenario('students.write', 'create a student in a group', async () => {
    const res = await ok('students.create', {
      name: 'طالب ضغط جديد',
      phone: '01099998888',
      gradeId: grade.id,
      groupId: group.id,
    });
    createdStudentId = res.data.student.id;
    assert(res.data.student.code > total, 'code not increasing');
  });
  await scenario('students.write', 'update the student name', async () => {
    const res = await ok('students.update', { id: createdStudentId, name: 'طالب ضغط معدل' });
    assert(res.data.name === 'طالب ضغط معدل', 'name not changed');
  });
  await scenario('students.write', 'move the student to another group', async () => {
    const res = await ok('students.moveGroup', { ids: [createdStudentId], groupId: groups[1].id, overrideCapacity: true });
    assert(res.data.moved === 1, 'not moved');
  });
  await scenario('students.write', 'archive with a reason', async () => {
    await ok('students.archive', { id: createdStudentId, reason: 'اختبار الضغط' });
    const row = await ok('students.get', { id: createdStudentId });
    assert(row.data.status === 'archived', `status=${row.data.status}`);
  });
  await scenario('students.write', 'archive without a reason is rejected', () =>
    expectCode('students.archive', { id: sampleStudent.id, reason: 'x' }, 'INVALID_INPUT'),
  );
  await scenario('students.write', 'set status paused then active', async () => {
    await ok('students.setStatus', { id: sampleStudent.id, status: 'paused', reason: 'اختبار' });
    await ok('students.setStatus', { id: sampleStudent.id, status: 'active', reason: 'اختبار' });
  });
  await scenario('groups.write', 'create a one-seat group', async () => {
    const res = await ok('groups.create', {
      name: 'مجموعة سعة واحد',
      gradeId: grade.id,
      days: ['sun', 'mon', 'tue', 'wed', 'thu', 'sat'],
      startTime: '23:00',
      endTime: '23:45',
      capacity: 1,
    });
    return res.data.id;
  });
  await scenario('grades.write', 'create and update a grade', async () => {
    const created = await ok('grades.create', {
      name: 'صف الضغط',
      shortName: 'ض',
      subscriptionPriceCents: 30000,
      sessionPriceCents: 5000,
    });
    await ok('grades.update', { id: created.data.id, subscriptionPriceCents: 32000 });
    return created.data.id;
  });

  let examId = null;
  await scenario('exams.write', 'create an exam', async () => {
    const res = await ok('exams.create', {
      name: 'امتحان ضغط',
      gradeId: grade.id,
      groupId: group.id,
      maxDegree: 100,
      passDegree: 50,
      date: today,
    });
    examId = res.data.id;
    return examId;
  });
  await scenario('exams.write', 'enter a score by code', async () => {
    const res = await ok('exams.enterScore', { examId, code: member.code, degree: 88 });
    assert(res.data.degree === 88, 'score not stored');
  });
  await scenario('exams.write', 're-entering the score updates it', async () => {
    const res = await ok('exams.enterScore', { examId, code: member.code, degree: 91 });
    assert(res.data.degree === 91, 'score not updated');
  });
  await scenario('exams.write', 'a score above the maximum is rejected', () =>
    expectCode('exams.enterScore', { examId, code: member.code, degree: 101 }, 'DEGREE_OUT_OF_RANGE'),
  );
  await scenario('exams.read', 'exam summary and roster', async () => {
    const summary = await ok('exams.summary', { id: examId });
    const roster = await ok('exams.roster', { id: examId });
    assert(Array.isArray(roster.data.students), 'roster students missing');
    assert(roster.data.students.length > 0, 'empty roster');
    return { summary: summary.data, roster: roster.data.students.length };
  });

  // Collect from the registration month so a student registered today is due.
  await ok('settings.update', { values: { 'collection.startAfterDay': 28 } });
  let paymentId = null;
  let payerId = null;
  await scenario('payments.write', 'register one month', async () => {
    const fresh = await ok('students.create', {
      name: 'طالب الدفع الأول',
      gradeId: grade.id,
      groupId: group.id,
      overrideCapacity: true,
    });
    payerId = fresh.data.student.id;
    const res = await ok('payments.register', { studentId: payerId, months: 1 });
    paymentId = res.data.paymentIds?.[0] ?? null;
    assert(res.data.amountCents > 0, 'amount is zero');
    return res.data.amountCents;
  });
  await scenario('payments.write', 'a repeated month prepays the next one, never duplicates', async () => {
    const before = await ok('payments.status', { studentId: payerId });
    const res = await ok('payments.register', { studentId: payerId, months: 1 });
    const duplicates = res.data.months.filter((month) => before.data.paidMonths.includes(month));
    assert(duplicates.length === 0, `already-paid month charged again: ${duplicates.join(',')}`);
    return res.data.months;
  });
  await scenario('payments.write', 'register three months', async () => {
    const res = await ok('payments.register', { studentId: payerId, months: 3 });
    assert(res.data.months.length >= 1, 'no months');
  });
  await scenario('payments.read', 'payment detail', async () => {
    if (!paymentId) throw new Error('no payment id');
    const res = await ok('payments.detail', { recordType: 'payment', id: paymentId });
    assert(res.data, 'no detail');
  });
  await scenario('payments.read', 'student payment status', async () => {
    const res = await ok('payments.status', { studentId: payerId });
    assert(['paid', 'late', 'due', 'exempt'].includes(res.data.state), `state=${res.data.state}`);
  });
  await scenario('payments.read', 'payment months preview', () => ok('payments.months', { studentId: payerId, count: 6 }));
  await scenario('payments.write', 'cancelling a payment lowers revenue', async () => {
    const todayMonth = today.slice(0, 7);
    const before = await ok('payments.revenue', { from: `${todayMonth}-01`, to: today });
    if (!paymentId) throw new Error('no payment id');
    await ok('payments.cancel', { id: paymentId, reason: 'اختبار الضغط' });
    const after = await ok('payments.revenue', { from: `${todayMonth}-01`, to: today });
    const detail = await ok('payments.detail', { recordType: 'payment', id: paymentId });
    assert(
      after.data.total < before.data.total,
      `revenue did not drop: before=${before.data.total} after=${after.data.total} today=${today} createdAt=${JSON.stringify(detail.data).slice(0, 200)}`,
    );
    return before.data.total - after.data.total;
  });
  await scenario('payments.write', 'a full exemption makes the student exempt', async () => {
    const fresh = await ok('students.create', {
      name: 'طالب إعفاء كامل',
      gradeId: grade.id,
      groupId: group.id,
      overrideCapacity: true,
    });
    await ok('exemptions.create', {
      studentId: fresh.data.student.id,
      type: 'full',
      fromMonth: today.slice(0, 7),
      reason: 'اختبار الضغط',
    });
    const status = await ok('payments.status', { studentId: fresh.data.student.id });
    assert(status.data.state === 'exempt', `state=${status.data.state}`);
    return status.data.stateForSecretary;
  });
  await scenario('payments.write', 'create an exemption', async () => {
    const res = await ok('exemptions.create', {
      studentId: sampleStudent.id,
      type: 'percent',
      percent: 50,
      fromMonth: today.slice(0, 7),
      reason: 'اختبار الضغط',
    });
    return res.data.id;
  });
  await scenario('payments.read', 'exemptions list', () => ok('exemptions.list', { studentId: sampleStudent.id }));

  await scenario('expenses.write', 'create and cancel an expense', async () => {
    const categories = await ok('expenses.categories', {});
    const res = await ok('expenses.create', {
      categoryId: categories.data[0].id,
      amountCents: 12345,
      note: 'مصروف ضغط',
      date: today,
    });
    await ok('expenses.cancel', { id: res.data.id, reason: 'اختبار الضغط' });
  });

  await scenario('settings.write', 'update a free setting', async () => {
    await ok('settings.update', { values: { 'students.codeDigits': 5 } });
    await ok('settings.update', { values: { 'students.codeDigits': 4 } });
  });
  await scenario('settings.write', 'an invalid value is rejected', () =>
    expectCode('settings.update', { values: { 'students.codeDigits': 99 } }, 'INVALID_SETTING'),
  );
  await scenario('settings.read', 'read settings', async () => {
    const res = await ok('settings.get', {});
    assert(res.data['center.name'], 'center name missing');
  });
  // Handouts: a student can only take a handout of their own grade.
  await ok('settings.update', { values: { 'collection.reservationMode': 'deposit' } });
  const handouts = (await ok('handouts.list', {})).data;
  const handout = handouts[0];
  const handoutStudent = (
    await ok('students.create', {
      name: 'طالب المذكرة',
      gradeId: handout.gradeId,
      overrideCapacity: true,
    })
  ).data.student;
  await scenario('handouts.write', 'reserve a handout with a deposit', async () => {
    const res = await ok('handouts.reserve', { studentId: handoutStudent.id, handoutId: handout.id });
    assert(res.data.operationId > 0, 'no handout operation id');
    return res.data.amountCents;
  });
  await scenario('handouts.read', 'handout state', async () => {
    const res = await ok('handouts.state', { studentId: handoutStudent.id, handoutId: handout.id });
    assert(res.data.state !== 'none', 'state none');
    return res.data.state;
  });
  await scenario('handouts.write', 'pay the remaining amount', async () => {
    const state = await ok('handouts.state', { studentId: handoutStudent.id, handoutId: handout.id });
    const remaining = state.data.remainingCents ?? 0;
    if (remaining > 0) await ok('handouts.pay', { studentId: handoutStudent.id, handoutId: handout.id });
    return remaining;
  });
  await scenario('handouts.write', 'deliver the handout', () =>
    ok('handouts.deliver', { studentId: handoutStudent.id, handoutId: handout.id }),
  );
  await scenario('handouts.read', 'handout operations list', () => ok('handouts.operations', { page: 1, pageSize: 50 }));
  await scenario('handouts.write', 'cancel a reservation with a reason', async () => {
    const another = handouts[1];
    const student = (
      await ok('students.create', { name: 'طالب إلغاء الحجز', gradeId: another.gradeId, overrideCapacity: true })
    ).data.student;
    await ok('handouts.reserve', { studentId: student.id, handoutId: another.id });
    await ok('handouts.cancel', { studentId: student.id, handoutId: another.id, reason: 'اختبار الضغط' });
    const state = await ok('handouts.state', { studentId: student.id, handoutId: another.id });
    assert(state.data.state === 'none', `state after cancel=${state.data.state}`);
  });

  // Backup on a 100k database (real SQLCipher copy + verification).
  let backupPath = null;
  await scenario('backup', 'create a verified snapshot', async () => {
    const res = await ok('backup.create', {});
    backupPath = res.data.path;
    assert(res.data.integrityOk === true, 'integrity check failed');
    return res.data.size;
  });
  await scenario('backup', 'preview the snapshot', async () => {
    if (!backupPath) throw new Error('no backup');
    const res = await ok('backup.preview', { path: backupPath });
    assert(res.data.valid === true, 'preview invalid');
    assert(res.data.counts.students >= 100000, `students=${res.data.counts.students}`);
    return res.data.counts;
  });
  await scenario('backup', 'list snapshots', async () => {
    const res = await ok('backup.list', {});
    assert(res.data.length >= 1, 'no backups listed');
  });

  // ------------------------------------------------------------- attendance
  await ok('settings.update', { values: { 'attendance.allowLate': true } });
  await scenario('attendance.write', 'start the session', () => ok('sessions.start', { id: session.id }));
  await scenario('attendance.write', 'register a member', async () => {
    const card = await ok('attendance.card', { sessionId: session.id, code: member.code });
    assert(card.data.studentId === member.id, 'card for wrong student');
    const res = await ok('attendance.register', { sessionId: session.id, code: member.code });
    assert(res.data.attendanceId > 0, 'no attendance id');
    return res.data.card.paymentState;
  });
  await scenario('attendance.write', 'a duplicate registration is rejected', () =>
    expectCode('attendance.register', { sessionId: session.id, code: member.code }, 'DUPLICATE'),
  );
  await scenario('attendance.write', 'an unknown code is rejected', () =>
    expectCode('attendance.register', { sessionId: session.id, code: 999999 }, 'INVALID_STUDENT'),
  );
  await scenario('attendance.write', 'an outsider needs a makeup flag', async () => {
    const res = await call('attendance.register', { sessionId: session.id, code: 100999 });
    assert(!res.ok, 'outsider was accepted as regular');
  });
  await scenario('attendance.write', 'edit the registration status', async () => {
    const detail = await ok('sessions.detail', { id: session.id });
    const row = detail.data.attendances.find((a) => a.studentId === member.id);
    if (!row) throw new Error('registration row missing');
    await ok('attendance.update', { id: row.id, status: 'late', reason: 'اختبار الضغط' });
  });
  await scenario('attendance.write', 'cancel the registration with a reason', async () => {
    const detail = await ok('sessions.detail', { id: session.id });
    const row = detail.data.attendances.find((a) => a.studentId === member.id);
    await ok('attendance.cancel', { id: row.id, reason: 'اختبار الضغط' });
  });
  await scenario('attendance.write', 're-add the registration', async () => {
    const res = await ok('attendance.add', { sessionId: session.id, code: member.code, status: 'present' });
    assert(res.data, 'no result');
  });
  await scenario('attendance.write', 'end the session', () => ok('sessions.end', { id: session.id }));
  await scenario('attendance.write', 'end again is rejected', () =>
    expectCode('sessions.end', { id: session.id }, 'INVALID_SESSION_TRANSITION'),
  );

  // ------------------------------------------------------------- concurrency
  await scenario('concurrency', '20 parallel searches', async () => {
    const calls = Array.from({ length: 20 }, (_, index) => call('students.list', { q: index % 2 ? 'احمد' : 'مريم', page: 1, pageSize: 50 }));
    const responses = await Promise.all(calls);
    const failed = responses.filter((r) => !r.ok);
    assert(failed.length === 0, `${failed.length} parallel reads failed`);
    return Math.max(...responses.map((r) => r.ms));
  });
  await scenario('concurrency', 'concurrent payments never charge the same month', async () => {
    const fresh = await ok('students.create', { name: 'طالب تزامن الدفع', gradeId: grade.id, groupId: group.id, overrideCapacity: true });
    const [a, b] = await Promise.all([
      call('payments.register', { studentId: fresh.data.student.id, months: 1 }),
      call('payments.register', { studentId: fresh.data.student.id, months: 1 }),
    ]);
    const accepted = [a, b].filter((r) => r.ok);
    const months = accepted.flatMap((r) => r.data.months ?? []);
    assert(new Set(months).size === months.length, `duplicate month charged: ${months.join(',')}`);
    assert(accepted.length >= 1, 'neither concurrent payment was accepted');
    return { accepted: accepted.length, months };
  });
  await scenario('concurrency', 'write then read is consistent', async () => {
    const created = await ok('students.create', { name: 'طالب قراءة فورية', gradeId: grade.id, groupId: group.id, overrideCapacity: true });
    const read = await ok('students.get', { id: created.data.student.id });
    assert(read.data.name === 'طالب قراءة فورية', 'read-your-write failed');
  });

  // --------------------------------------------------- integration / tougher
  await scenario('integrity', 'pages 1-5 contain no duplicate students', async () => {
    const seen = new Set();
    for (let pageNo = 1; pageNo <= 5; pageNo += 1) {
      const res = await ok('students.list', { page: pageNo, pageSize: 200 });
      for (const row of res.data.items) {
        assert(!seen.has(row.id), `duplicate id ${row.id} on page ${pageNo}`);
        seen.add(row.id);
      }
    }
    assert(seen.size === 1000, `expected 1000 rows, got ${seen.size}`);
    return seen.size;
  });
  await scenario('students.write', 'bulk move 500 students', async () => {
    const ids = [];
    for (let pageNo = 1; pageNo <= 3; pageNo += 1) {
      const res = await ok('students.list', { groupId: group.id, page: pageNo, pageSize: 200 });
      ids.push(...res.data.items.map((row) => row.id));
    }
    const batch = ids.slice(0, 500);
    const target = groups.find((row) => row.gradeId === group.gradeId && row.id !== group.id);
    if (!target) throw new Error('no sibling group for the same grade');
    const res = await ok('students.moveGroup', { ids: batch, groupId: target.id, overrideCapacity: true });
    assert(res.data.moved > 0, 'nothing moved');
    return res.data.moved;
  });
  await scenario('sessions.write', 'generate a week of sessions', async () => {
    const from = await page.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 2);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    });
    const to = await page.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 9);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    });
    const res = await ok('groups.generateSessions', { from, to });
    return res.data;
  });
  await scenario('sessions.write', 'create an extra open session', async () => {
    const res = await ok('sessions.extra', { kind: 'extra_open', startTime: '21:00', endTime: '22:00' });
    assert(res.data?.id, 'no session id');
  });
  await scenario('sessions.write', 'cancel the next day with a reason', async () => {
    const tomorrow = await page.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    });
    return ok('sessions.cancelDay', { date: tomorrow, reason: 'اختبار الضغط' });
  });
  await scenario('attendance.write', 'register a makeup for a missed session', async () => {
    const yesterday = await page.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    });
    const pastSessions = (await ok('sessions.list', { date: yesterday })).data;
    let absent = null;
    let todaySession = null;
    let studentCode = null;
    for (const past of pastSessions) {
      const candidate = sessions.find((row) => row.groupId === past.groupId && row.id !== session.id);
      if (!candidate) continue;
      const detail = await ok('sessions.detail', { id: past.id });
      const row = detail.data.attendances.find((item) => item.status === 'absent' && !item.cancelledAt);
      if (!row) continue;
      const student = await ok('students.get', { id: row.studentId });
      absent = row;
      todaySession = candidate;
      studentCode = student.data.code;
      break;
    }
    if (!absent || !todaySession) throw new Error('no absence with a matching session today');
    const res = await ok('attendance.register', {
      sessionId: todaySession.id,
      code: studentCode,
      makeup: true,
      makesUpSessionId: absent.id,
    });
    assert(res.data.attendanceId > 0, 'makeup not stored');
    return res.data.card.paymentState;
  });
  await scenario('attendance.write', 'late payment blocks attendance when enabled', async () => {
    await ok('settings.update', { values: { 'attendance.blockLatePayment': true } });
    try {
      const lateRow = (await ok('students.list', { payment: 'late', page: 1, pageSize: 5 })).data.items[0];
      if (!lateRow) throw new Error('no late student');
      const lateSession = sessions.find((row) => row.groupId === lateRow.groupId);
      if (!lateSession) throw new Error('no session for the late student group');
      await expectCode('attendance.register', { sessionId: lateSession.id, code: lateRow.code }, 'LATE_PAYMENT_BLOCKED');
    } finally {
      await ok('settings.update', { values: { 'attendance.blockLatePayment': false } });
    }
  });
  await scenario('concurrency', '50 parallel list reads', async () => {
    const calls = Array.from({ length: 50 }, (_, index) => call('students.list', { page: (index % 10) + 1, pageSize: 50 }));
    const responses = await Promise.all(calls);
    const failed = responses.filter((r) => !r.ok);
    assert(failed.length === 0, `${failed.length} parallel reads failed`);
    return Math.max(...responses.map((r) => r.ms));
  });
  await scenario('performance', 'renderer heap after the whole run', async () => {
    const heap = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : null));
    return heap;
  });

  // --------------------------------------------------------------- UI render
  const routes = [
    ['dashboard', 'لوحة'],
    ['students', 'الطلاب'],
    ['groups', 'المجموعات'],
    ['attendance', 'الحضور'],
    ['collection', 'التحصيل'],
    ['payments', 'المدفوعات'],
    ['reports', 'التقارير'],
    ['performance', 'الأداء'],
    ['archive', 'الأرشيف'],
    ['system', 'النظام'],
    ['settings', 'الإعدادات'],
  ];
  for (const [route] of routes) {
    await scenario('ui', `navigate to ${route}`, async () => {
      const started = Date.now();
      await page.evaluate((next) => {
        window.location.hash = `#/${next}`;
      }, route);
      await sleep(700);
      const text = await page.locator('body').innerText();
      assert(!text.includes('تعذر تشغيل البرنامج'), 'renderer error screen');
      assert(text.length > 50, 'blank screen');
      return Date.now() - started;
    });
  }
  await scenario('ui', 'type an Arabic search on the 100k list', async () => {
    await page.evaluate(() => {
      window.location.hash = '#/students';
    });
    await sleep(500);
    const input = page.locator('input[type="search"], input[placeholder*="بحث"]').first();
    if (!(await input.count())) throw new Error('search input not found');
    await input.fill('احمد');
    await sleep(800);
    const text = await page.locator('body').innerText();
    assert(text.includes('احمد') || text.includes('طالب'), 'search produced no list');
  });
  await scenario('ui', 'open a student panel from the list', async () => {
    const row = page.locator('tbody tr').first();
    if (!(await row.count())) throw new Error('no rows rendered');
    await row.click();
    await sleep(500);
    const dialog = page.getByRole('dialog');
    assert((await dialog.count()) > 0, 'panel did not open');
    await page.keyboard.press('Escape');
  });
  await scenario('ui', 'event loop stays responsive after the heavy run', async () => {
    const measure = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const started = performance.now();
          setTimeout(() => resolve(performance.now() - started), 0);
        }),
    );
    assert(measure < 1000, `main thread blocked ${Math.round(measure)} ms`);
    return Math.round(measure);
  });

  await scenario('stability', 'a final bootstrap still succeeds', async () => {
    const res = await ok('app.bootstrap', {});
    assert(res.data.license.status === 'active', 'licence lost');
    return res.data.version;
  });
}

function summarize() {
  const okCount = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const byMs = [...results].sort((a, b) => b.ms - a.ms);
  const groups = {};
  for (const row of results) {
    const entry = (groups[row.group] ??= { total: 0, failed: 0, maxMs: 0, sumMs: 0 });
    entry.total += 1;
    if (!row.ok) entry.failed += 1;
    entry.maxMs = Math.max(entry.maxMs, row.ms);
    entry.sumMs += row.ms;
  }
  const report = {
    generatedAt: new Date().toISOString(),
    app: 'Electron dev build from out/ (real main process, encrypted SQLCipher profile)',
    profile: PROFILE,
    totals: { scenarios: results.length, passed: okCount, failed: failed.length },
    groups,
    slowest: byMs.slice(0, 15).map((row) => ({ name: `${row.group}: ${row.name}`, ms: row.ms, ok: row.ok })),
    failures: failed,
    consoleErrors: [...new Set(consoleErrors)].slice(0, 50),
    log: appLog,
  };
  fs.writeFileSync(path.join(EVIDENCE, 'run.json'), JSON.stringify(report, null, 2));
  const lines = [
    '# Stress run — 100k students / 500 groups',
    '',
    `Generated: ${report.generatedAt}`,
    `Scenarios: ${results.length} — passed ${okCount}, failed ${failed.length}`,
    '',
    '## Groups',
    '| Group | Scenarios | Failed | Max ms | Mean ms |',
    '|---|---|---|---|---|',
    ...Object.entries(groups).map(
      ([name, entry]) => `| ${name} | ${entry.total} | ${entry.failed} | ${entry.maxMs} | ${Math.round(entry.sumMs / entry.total)} |`,
    ),
    '',
    '## Slowest',
    '| Scenario | ms | Result |',
    '|---|---|---|',
    ...report.slowest.map((row) => `| ${row.name} | ${row.ms} | ${row.ok ? 'OK' : 'FAIL'} |`),
    '',
    '## Failures',
    ...(failed.length
      ? failed.map((row) => `- **${row.group}: ${row.name}** — ${row.error}`)
      : ['None.']),
    '',
    '## Console errors',
    ...(report.consoleErrors.length ? report.consoleErrors.map((line) => `- ${line}`) : ['None.']),
  ];
  fs.writeFileSync(path.join(EVIDENCE, 'run.md'), lines.join('\n') + '\n');
  console.log(`\nRESULT ${okCount}/${results.length} passed, ${failed.length} failed`);
  for (const row of failed) console.log(`  FAIL ${row.group}: ${row.name} — ${row.error}`);
}

try {
  await main();
} catch (error) {
  log(`FATAL ${error?.stack ?? error}`);
  results.push({ group: 'run', name: 'fatal', ok: false, ms: 0, error: error?.message ?? String(error) });
} finally {
  await stopApp();
  ensureDirs();
  summarize();
}
