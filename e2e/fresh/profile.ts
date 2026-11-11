import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Fresh-profile launcher for the functional journey (T-100).
 *
 * This module is intentionally independent of `e2e/helpers.ts` and
 * `e2e/global-setup.ts`: those create and use the seeded demo profile. A fresh
 * journey must start from an empty profile and may never import seed code
 * (enforced by `shared/fresh-isolation.test.ts`).
 */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PROFILE = path.join(ROOT, 'artifacts', 'e2e-fresh');
export const LICENSE = path.join(ROOT, 'docs', 'dev', 'test-license.txt');

export async function launchFresh(): Promise<{ app: ElectronApplication; page: Page }> {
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
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

/** First-run setup → one-time recovery key → activation. Leaves the shell open. */
export async function completeFirstRun(page: Page, centerName = 'سنتر الاختبار'): Promise<void> {
  await expect(page.getByRole('heading', { name: 'مرحبًا بك في نسق سنتر' })).toBeVisible();
  await page.getByLabel('اسم السنتر').fill(centerName);
  await page.getByRole('button', { name: 'متابعة', exact: true }).click();

  await page.getByLabel('اسم المدير المعروض').fill('مدير الاختبار');
  await page.getByLabel('اسم المستخدم').fill('freshadmin');
  await page.getByLabel('كلمة المرور', { exact: true }).fill('fresh-2026');
  await page.getByLabel('تأكيد كلمة المرور').fill('fresh-2026');
  await page.getByRole('button', { name: 'إنشاء الحساب وبدء الاستخدام' }).click();

  await expect(page.getByRole('heading', { name: 'مفتاح الاستعادة — اظهر مرة واحدة فقط' })).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'متابعة إلى البرنامج' }).click();

  await expect(page.getByRole('heading', { name: 'تفعيل نسق سنتر' })).toBeVisible();
  await page.locator('textarea').fill(fs.readFileSync(LICENSE, 'utf8').trim());
  await page.getByRole('button', { name: 'تفعيل البرنامج' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();
}

export async function goTo(page: Page, route: string): Promise<void> {
  await page.evaluate((next) => {
    window.location.hash = `#/${next}`;
  }, route);
}
