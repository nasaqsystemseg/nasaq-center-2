import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const E2E_PROFILE = path.join(ROOT, 'artifacts', 'e2e-profile');
export const SHOTS = path.join(ROOT, 'artifacts', 'e2e');

/** Launch the built application against the seeded demo profile. */
export async function launchApp(): Promise<{ app: ElectronApplication; page: Page }> {
  fs.mkdirSync(SHOTS, { recursive: true });
  const app = await electron.launch({
    args: ['.'],
    cwd: ROOT,
    env: {
      ...process.env,
      NASAQ_DATA_DIR: E2E_PROFILE,
      NASAQ_DEVICE_ID: '0123456789abcdef01234567',
    },
    timeout: 60_000,
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // The bootstrap call decides between login / setup / activation.
  await expect(page.getByRole('button', { name: 'أدمن' }).or(page.getByRole('button', { name: 'دخول' }))).toBeVisible();
  return { app, page };
}

export async function loginAdmin(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'أدمن' }).click();
  await page.getByLabel('اسم المستخدم').fill('admin');
  await page.getByLabel('كلمة المرور', { exact: true }).fill('admin123');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();
}

export async function loginSecretary(page: Page): Promise<void> {
  // PIN keypad: 1 2 3 4; the screen auto-submits once the only known length is reached.
  for (const digit of ['1', '2', '3', '4']) {
    await page.getByRole('button', { name: digit, exact: true }).click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();
}

export async function goTo(page: Page, route: string): Promise<void> {
  await page.evaluate((next) => {
    window.location.hash = `#/${next}`;
  }, route);
}

/** Collect uncaught page errors and console errors so specs can assert a clean run. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

export async function screenshot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}
