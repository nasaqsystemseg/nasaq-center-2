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
// NASAQ_EXE / NASAQ_PROFILE let the release gate run the same checks against an
// INSTALLED copy (the NSIS target) instead of the unpacked build folder.
const EXE = process.env.NASAQ_EXE
  ? path.resolve(process.env.NASAQ_EXE)
  : path.join(ROOT, 'release', 'win-unpacked', 'Nasaq Center.exe');
const PROFILE = process.env.NASAQ_PROFILE
  ? path.resolve(process.env.NASAQ_PROFILE)
  : path.join(ROOT, 'artifacts', 'packaged-profile');
const LICENSE = path.join(ROOT, 'docs', 'dev', 'test-license.txt');
const PORT = 9333;

function fail(message) {
  console.error('PACKAGED_SMOKE_FAIL: ' + message);
  process.exit(1);
}

function daysAgo(dateOnly, days) {
  const value = new Date(`${dateOnly}T00:00:00`);
  value.setDate(value.getDate() - days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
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

// NASAQ_RESUME=1 opens an EXISTING profile (the upgrade check): it signs the
// packaged admin in and verifies the version and the alert feed, without
// recreating first-run state.
const RESUME = process.env.NASAQ_RESUME === '1';
// NASAQ_RESTART_CHECK=1 quits the app the way the user does (title-bar close)
// and starts it again on the same profile. Chromium writes the OS key that wraps
// `nasaq.key` during a normal shutdown, so this is the check that a second start
// does NOT ask for the recovery key again (B-052).
const RESTART_CHECK = process.env.NASAQ_RESTART_CHECK === '1';

if (!fs.existsSync(EXE)) fail(`missing ${EXE} — run "npm run package" first`);
if (!fs.existsSync(LICENSE)) fail(`missing ${LICENSE}`);
if (!RESUME) {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
} else if (!fs.existsSync(path.join(PROFILE, 'nasaq.db'))) {
  fail(`no database in ${PROFILE} — run the first smoke on this profile first`);
}

const key = fs.readFileSync(LICENSE, 'utf8').trim();
let child;
let browser;
const steps = [];

async function launchApp() {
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
  return { context, page };
}

/** Calls an IPC channel from the renderer and keeps the envelope. */
async function callIpc(page, channel, payload) {
  return page.evaluate(
    async ({ channel: name, payload: input }) => {
      const result = await window.api.invoke(name, input);
      return { ok: result.ok, code: result.error?.code, data: result.data };
    },
    { channel, payload },
  );
}

/** Quits through the title-bar close button, then starts the app again. */
async function restartWithoutUnlock(page, label) {
  const exited = new Promise((resolve) => {
    child.once('exit', () => resolve(true));
    setTimeout(() => resolve(false), 60_000);
  });
  await page
    .evaluate(() => {
      const button = document.querySelector('button[aria-label="إغلاق البرنامج"]');
      if (button) button.click();
      else window.close();
    })
    .catch(() => {});
  if (!(await exited)) fail(`the app did not quit from the title-bar close button (${label})`);
  child = null;
  await browser?.close().catch(() => {});
  browser = null;

  const relaunched = await launchApp();
  const unlock = relaunched.page.getByRole('heading', { name: 'افتح قاعدة البيانات' });
  const login = relaunched.page.getByRole('heading', { name: 'أهلًا بعودتك' });
  const firstScreen = await Promise.race([
    unlock.waitFor({ timeout: 90_000 }).then(() => 'unlock'),
    login.waitFor({ timeout: 90_000 }).then(() => 'login'),
  ]).catch(() => 'none');
  if (firstScreen === 'none') fail(`the restarted build showed neither the login nor the recovery-key screen (${label})`);
  if (firstScreen === 'unlock') {
    fail(`after a normal close the app asked for the recovery key again (${label}): the stored key did not survive the restart`);
  }
  steps.push(`restart-${label}-login`);
  return relaunched.page;
}

try {
  let { context, page } = await launchApp();


  if (RESUME) {
    // Upgrade check: same profile, new build. An update replaces the executable,
    // which can invalidate the stored database key (B-052), so the build must
    // ask for the recovery key instead of crashing. Finish that screen first.
    const unlockHeading = page.getByRole('heading', { name: 'افتح قاعدة البيانات' });
    const loginHeading = page.getByRole('heading', { name: 'أهلًا بعودتك' });
    const firstScreen = await Promise.race([
      unlockHeading.waitFor({ timeout: 90_000 }).then(() => 'unlock'),
      loginHeading.waitFor({ timeout: 90_000 }).then(() => 'login'),
    ]).catch(() => 'none');
    if (firstScreen === 'none') fail('the upgraded build showed neither the login nor the recovery-key screen');
    if (firstScreen === 'unlock') {
      const recoveryPath = path.join(PROFILE, 'recovery-key.txt');
      if (!fs.existsSync(recoveryPath)) fail('the stored key needs the recovery key, but none was saved at setup');
      const recoveryKey = fs.readFileSync(recoveryPath, 'utf8').trim();
      await page.locator('#key').waitFor({ timeout: 30_000 });
      await page.locator('#key').fill(recoveryKey);
      await page.locator('#submit').click();
      await page.getByText('تم الفتح، يجري تشغيل البرنامج...').waitFor({ timeout: 30_000 }).catch(() => {});
      steps.push('recovery-unlock');
      const next = await context.waitForEvent('page', { timeout: 90_000 }).catch(() => null);
      page = next ?? context.pages()[context.pages().length - 1];
      if (!page) fail('the app did not open after the recovery key was accepted');
      await page.waitForLoadState('domcontentloaded');
    }
    // Sign in and read the version.
    await page.getByRole('heading', { name: 'أهلًا بعودتك' }).waitFor({ timeout: 90_000 });
    await page.getByRole('button', { name: 'أدمن', exact: true }).click();
    await page.getByLabel('اسم المستخدم').fill('packaged');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('packaged-2026');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'الرئيسية' }).waitFor({ timeout: 60_000 });
    steps.push('resume-login');

    const version = await page.evaluate(async () => {
      const result = await window.api.invoke('system.info');
      return result.ok ? result.data.version.app : null;
    });
    if (version !== JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version) {
      fail(`installed version ${version} does not match package.json`);
    }
    steps.push('version-' + version);

    const feed = await page.evaluate(async () => {
      const result = await window.api.invoke('alerts.list', { limit: 200 });
      return { ok: result.ok, code: result.error?.code, data: result.data };
    });
    if (!feed.ok) fail(`alerts.list on the upgraded profile failed: ${feed.code}`);
    if (!Array.isArray(feed.data.items)) fail('the upgraded profile returned no alert list');
    if (!feed.data.items.some((row) => row.id.startsWith('returned-'))) {
      fail('the returned alert from before the upgrade is missing');
    }
    steps.push('upgraded-alerts-' + feed.data.total);

    // Migration 11 keeps the data and gives every grade its own counter: the same
    // number now lives in two grades, and each grade starts at the setting.
    const startAtOne = await callIpc(page, 'settings.update', { values: { 'students.codeStart': 1 } });
    if (!startAtOne.ok) fail(`settings.update failed on the upgraded profile: ${startAtOne.code}`);
    const gradeOne = await callIpc(page, 'students.create', { name: 'طالب أولى بعد الترقية', gradeId: 1 });
    const gradeTwo = await callIpc(page, 'students.create', { name: 'طالب تانية بعد الترقية', gradeId: 2 });
    if (!gradeOne.ok || !gradeTwo.ok) fail(`students.create after the upgrade failed: ${gradeOne.code ?? gradeTwo.code}`);
    if (gradeOne.data.student.code !== 1 || gradeTwo.data.student.code !== 1) {
      fail(`per-grade numbering is wrong after the upgrade: ${gradeOne.data.student.code}/${gradeTwo.data.student.code}`);
    }
    steps.push('per-grade-codes-1-1');

    if (RESTART_CHECK) page = await restartWithoutUnlock(page, 'resume');
    const windowTitle = await page.title();
    console.log('PACKAGED_SMOKE_OK ' + JSON.stringify({ steps, windowTitle, resumed: true, exe: EXE }));
    if (browser) await browser.close().catch(() => {});
    if (child) child.kill();
    // The module body is one top-level try; exit after the cleanup above.
    process.exit(0);
  }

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
  // Keep the key for the upgrade check: a later build needs it when Windows
  // invalidates the stored key after the installer replaces the executable.
  const recoveryText = (await page.locator('div[dir="ltr"]').first().innerText()).trim();
  if (!/^[A-Z2-9]{5}(-[A-Z2-9]{5}){9}-[A-Z2-9]{2}$/.test(recoveryText)) fail(`recovery key screen shows an unexpected value: ${recoveryText}`);
  fs.writeFileSync(path.join(PROFILE, 'recovery-key.txt'), recoveryText);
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

  // 7) The alert feed on the real build: absence → return without a makeup.
  const ipc = async (channel, payload) =>
    page.evaluate(
      async ({ channel: name, payload: input }) => {
        const result = await window.api.invoke(name, input);
        return { ok: result.ok, code: result.error?.code, data: result.data };
      },
      { channel, payload },
    );

  const today = (await ipc('dashboard.get')).data.date;
  const previous = daysAgo(today, 7);
  // The group must meet TODAY, otherwise no session exists for the return check.
  const weekday = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${today}T00:00:00`).getDay()];
  const group = await ipc('groups.create', {
    name: 'مجموعة التنبيهات',
    gradeId: 1,
    days: [weekday],
    startTime: '09:00',
    endTime: '11:00',
    capacity: 20,
  });
  if (!group.ok) fail(`groups.create failed: ${group.code}`);
  const student = await ipc('students.create', { name: 'طالب التنبيه', gradeId: 1, groupId: group.data.id });
  if (!student.ok) fail(`students.create failed: ${student.code}`);
  const missed = await ipc('sessions.extra', { kind: 'extra_linked', groupId: group.data.id, date: previous });
  if (!missed.ok) fail(`sessions.extra failed: ${missed.code}`);
  for (const step of ['sessions.start', 'sessions.end']) {
    const res = await ipc(step, { id: missed.data.id });
    if (!res.ok) fail(`${step} failed: ${res.code}`);
  }
  // Today already has the group's regular session (one per group per day), so
  // the return is registered there; a second session would break that rule.
  const todaySessions = await ipc('sessions.list', { date: today });
  if (!todaySessions.ok) fail(`sessions.list failed: ${todaySessions.code}`);
  const current = todaySessions.data.find((row) => row.groupId === group.data.id);
  if (!current) fail('today session for the new group was not generated');
  const registered = await ipc('attendance.register', { sessionId: current.id, code: student.data.student.code });
  if (!registered.ok) fail(`attendance.register failed: ${registered.code}`);

  const feed = await ipc('alerts.list', { limit: 200 });
  if (!feed.ok) fail(`alerts.list failed: ${feed.code}`);
  const returned = feed.data.items.find((row) => row.id.startsWith('returned-'));
  if (!returned) fail('the returned-after-absence alert is missing on the installed build');
  if (!returned.message.includes('مجموعة التنبيهات')) fail('the alert message does not name the group');
  if (feed.data.unread !== feed.data.total) fail('a fresh feed must be fully unread');
  steps.push('returned-alert');

  const marked = await ipc('alerts.markRead', { all: true });
  if (!marked.ok || marked.data.unread !== 0) fail('marking every alert read did not clear the unread count');
  steps.push('mark-read');

  const windowTitle = await page.title();
  if (RESTART_CHECK) page = await restartWithoutUnlock(page, 'fresh');
  console.log('PACKAGED_SMOKE_OK ' + JSON.stringify({ steps, windowTitle, dbBytes: fs.statSync(dbFile).size, exe: EXE }));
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
