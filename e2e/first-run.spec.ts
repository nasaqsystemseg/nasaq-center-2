import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILE = path.join(ROOT, 'artifacts', 'e2e-first-run');
const LICENSE = path.join(ROOT, 'docs', 'dev', 'test-license.txt');

/**
 * First-run journey on a brand-new profile: setup -> one-time recovery key ->
 * activation -> login. The recovery screen used to be skipped because an
 * `auth:changed` broadcast refreshed the app and unmounted the setup screen.
 */
test('first run shows the recovery key once, activates and logs in', async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });

  const app = await electron.launch({
    args: ['.'],
    cwd: ROOT,
    env: {
      ...process.env,
      NASAQ_DATA_DIR: PROFILE,
      NASAQ_DEVICE_ID: '0123456789abcdef01234567',
    },
    timeout: 60_000,
  });

  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: 'مرحبًا بك في نسق سنتر' })).toBeVisible();

    await page.getByLabel('اسم السنتر').fill('سنتر البداية');
    await page.getByRole('button', { name: 'متابعة', exact: true }).click();
    await page.getByLabel('اسم المدير المعروض').fill('مدير البداية');
    await page.getByLabel('اسم المستخدم').fill('firstrun');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('firstrun-2026');
    await page.getByLabel('تأكيد كلمة المرور').fill('firstrun-2026');
    await page.getByRole('button', { name: 'إنشاء الحساب وبدء الاستخدام' }).click();

    // The one-time recovery key must be visible before the app moves on.
    await expect(page.getByRole('heading', { name: 'مفتاح الاستعادة — اظهر مرة واحدة فقط' })).toBeVisible();
    const recovery = await page.locator('div.font-mono').first().innerText();
    expect(recovery.replace(/-/g, '')).toHaveLength(52);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'متابعة إلى البرنامج' }).click();

    // Activation follows setup because the license is not active yet.
    await expect(page.getByRole('heading', { name: 'تفعيل نسق سنتر' })).toBeVisible();
    await page.locator('textarea').fill(fs.readFileSync(LICENSE, 'utf8').trim());
    await page.getByRole('button', { name: 'تفعيل البرنامج' }).click();

    // Setup already established the session, so activation lands in the shell.
    await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();

    // Center name chosen during setup must survive (it used to be dropped
    // because settings.update is blocked until activation).
    const centerName = await page.evaluate(async () => {
      const api = (window as unknown as { api: { invoke: (channel: string) => Promise<unknown> } }).api;
      const result = (await api.invoke('app.bootstrap')) as { data?: { settings?: Record<string, unknown> } };
      return result.data?.settings?.['center.name'];
    });
    expect(centerName).toBe('سنتر البداية');

    // A fresh install must store an encrypted database.
    const header = Buffer.alloc(16);
    const fd = fs.openSync(path.join(PROFILE, 'nasaq.db'), 'r');
    fs.readSync(fd, header, 0, 16, 0);
    fs.closeSync(fd);
    expect(header.subarray(0, 15).toString('latin1')).not.toBe('SQLite format 3');
  } finally {
    await app.close();
  }
});
