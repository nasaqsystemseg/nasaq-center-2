import { expect, test } from '@playwright/test';
import { collectErrors, goTo, launchApp, loginAdmin, screenshot } from './helpers';

interface Screen {
  route: string;
  title: string;
}

/**
 * Every screen the admin can open. Titles come from ROUTE_TITLES so a renamed
 * screen breaks this list on purpose.
 */
const SCREENS: Screen[] = [
  { route: 'dashboard', title: 'الرئيسية' },
  { route: 'students', title: 'الطلاب' },
  { route: 'groups', title: 'المجموعات' },
  { route: 'attendance', title: 'الحضور' },
  { route: 'collection', title: 'التحصيل' },
  { route: 'payments', title: 'المدفوعات' },
  { route: 'expenses', title: 'المصروفات' },
  { route: 'handouts', title: 'المذكرات' },
  { route: 'exams', title: 'الامتحانات' },
  { route: 'archive', title: 'الأرشيف' },
  { route: 'barcode', title: 'الباركود' },
  { route: 'performance', title: 'الأداء' },
  { route: 'reports', title: 'التقارير' },
  { route: 'settings', title: 'الإعدادات' },
  { route: 'system', title: 'معلومات النظام' },
  { route: 'alerts', title: 'التنبيهات' },
];

test.describe('admin smoke', () => {
  test('logs in and opens every screen without runtime errors', async () => {
    const { app, page } = await launchApp();
    const errors = collectErrors(page);

    try {
      await loginAdmin(page);

      // Dashboard must show real data, not an error or an empty shell.
      await expect(page.getByText('حضور اليوم', { exact: true })).toBeVisible();
      await expect(page.getByText('المتأخرين في الدفع')).toBeVisible();
      await screenshot(page, 'dashboard');

      for (const screen of SCREENS.slice(1)) {
        await goTo(page, screen.route);
        await expect(page.getByRole('heading', { level: 1, name: screen.title })).toBeVisible();
        // Give queries a beat to settle so error states would appear.
        await page.waitForTimeout(350);
        await expect(page.getByText('حدث خطأ غير متوقع، حاول مرة أخرى')).toHaveCount(0);
        await expect(page.getByText('تعذر الاتصال بالتطبيق')).toHaveCount(0);
        await screenshot(page, screen.route);
      }

      expect(errors, `Runtime errors:\n${errors.join('\n')}`).toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('gallery is unavailable in production builds', async () => {
    const { app, page } = await launchApp();
    try {
      await loginAdmin(page);
      await goTo(page, 'gallery');
      await expect(page.getByText('لا توجد صلاحية')).toBeVisible();
    } finally {
      await app.close();
    }
  });

  test('fast keys navigate to attendance, collection and students', async () => {
    const { app, page } = await launchApp();
    try {
      await loginAdmin(page);
      await page.keyboard.press('F2');
      await expect(page.getByRole('heading', { level: 1, name: 'الحضور' })).toBeVisible();
      await page.keyboard.press('F3');
      await expect(page.getByRole('heading', { level: 1, name: 'التحصيل' })).toBeVisible();
      await page.keyboard.press('F4');
      await expect(page.getByRole('heading', { level: 1, name: 'الطلاب' })).toBeVisible();
    } finally {
      await app.close();
    }
  });
});
