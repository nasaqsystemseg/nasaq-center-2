import { expect, test } from '@playwright/test';
import { collectErrors, goTo, launchApp, loginSecretary, screenshot } from './helpers';

test.describe('secretary permissions', () => {
  test('has no money or phone exposure and no admin pages', async () => {
    const { app, page } = await launchApp();
    const errors = collectErrors(page);
    try {
      await loginSecretary(page);
      await screenshot(page, 'secretary-dashboard');

      // Students: the phone column is removed by the main process.
      await goTo(page, 'students');
      await expect(page.getByRole('heading', { level: 1, name: 'الطلاب' })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: 'الموبايل' })).toHaveCount(0);

      // Collection: price card and amount-due are hidden for secretaries.
      await goTo(page, 'collection');
      await expect(page.getByRole('heading', { level: 1, name: 'التحصيل' })).toBeVisible();
      await expect(page.getByText('سعر الصف', { exact: true })).toHaveCount(0);
      await screenshot(page, 'secretary-collection');

      // Admin-only screens show the no-permission state instead of content.
      await goTo(page, 'reports');
      await expect(page.getByText('لا توجد صلاحية')).toBeVisible();
      await goTo(page, 'settings');
      await expect(page.getByText('لا توجد صلاحية')).toBeVisible();

      expect(errors, `Runtime errors:\n${errors.join('\n')}`).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
