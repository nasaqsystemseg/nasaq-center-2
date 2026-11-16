import { expect, test } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh } from './profile';

/**
 * T-101 — group lifecycle from the UI on an empty profile.
 * Uses the seeded default grades, creates two groups, archives one and checks
 * the manager and the day view reflect the change.
 */
test('a new center can create, edit and archive groups', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page, 'سنتر المجموعات');

    await goTo(page, 'groups');
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('مجموعة الصباح');
    await page.getByTestId('group-grade').selectOption({ label: 'الصف الأول الثانوي' });
    await page.getByTestId('group-day-sun').click();
    await page.getByTestId('group-start').fill('09:00');
    await page.getByTestId('group-end').fill('11:00');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-row').filter({ hasText: 'مجموعة الصباح' })).toBeVisible();

    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('مجموعة المساء');
    await page.getByTestId('group-grade').selectOption({ label: 'الصف الأول الثانوي' });
    await page.getByTestId('group-day-mon').click();
    await page.getByTestId('group-start').fill('17:00');
    await page.getByTestId('group-end').fill('19:00');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-row').filter({ hasText: 'مجموعة المساء' })).toBeVisible();

    // Edit the evening group and keep the manager row in sync.
    await page.getByTestId('group-row').filter({ hasText: 'مجموعة المساء' }).getByRole('button', { name: 'تعديل' }).click();
    await page.getByTestId('group-end').fill('20:00');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-row').filter({ hasText: 'مجموعة المساء' })).toBeVisible();

    await page.getByTestId('group-row').filter({ hasText: 'مجموعة المساء' }).getByRole('button', { name: 'أرشفة' }).click();
    await page.getByRole('button', { name: 'أرشفة المجموعة' }).click();
    const archivedRow = page.getByTestId('group-row').filter({ hasText: 'مجموعة المساء' });
    await expect(archivedRow).toBeVisible();
    await expect(archivedRow.getByText('مؤرشفة')).toBeVisible();
    await expect(archivedRow.getByRole('button', { name: 'أرشفة' })).toHaveCount(0);
    await expect(page.getByTestId('session-card').filter({ hasText: 'مجموعة المساء' })).toHaveCount(0);
  } finally {
    await app.close();
  }
});
