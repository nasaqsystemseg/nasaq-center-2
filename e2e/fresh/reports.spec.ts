import { expect, test, type Page } from '@playwright/test';
import { launchFresh, completeFirstRun, goTo } from './profile';

/**
 * Reachability of the two new reports on an empty profile: the student
 * statement (opened from the Students row menu) and the group monthly
 * attendance sheet (opened from «إدارة المجموعات»). The actual print/PDF step
 * needs a printer or a save dialog, so only the data screen is asserted here.
 */

type Json = Record<string, unknown> & { ok?: boolean; data?: unknown };

async function ipc<T = Json>(page: Page, name: string, input?: unknown): Promise<T | null> {
  const result = (await page.evaluate(
    async ({ channel, payload }) => {
      // @ts-expect-error preload bridge is injected by the app
      const response = (await window.api.invoke(channel, payload)) as { ok: boolean; data?: unknown };
      return response.ok ? response.data : null;
    },
    { channel: name, payload: input },
  )) as T | null;
  return result;
}

test.describe('reports from the UI', () => {
  test('opens the student statement and the group month sheet', async () => {
    const { app, page } = await launchFresh();
    try {
      await completeFirstRun(page);

      const group = await ipc<{ id: number }>(page, 'groups.create', {
        name: 'مجموعة التقارير',
        gradeId: 1,
        days: ['sun', 'tue'],
        startTime: '16:00',
        endTime: '18:00',
        capacity: 20,
      });
      const created = await ipc<{ student: { id: number } }>(page, 'students.create', {
        name: 'طالب كشف الحساب',
        gradeId: 1,
        groupId: group?.id,
      });
      expect(created).not.toBeNull();

      await goTo(page, 'students');
      await page.getByTestId('student-menu').first().click();
      await page.getByTestId('student-report').click();
      await expect(page.getByRole('heading', { name: /كشف حساب/ })).toBeVisible();
      await expect(page.getByLabel('الشهر (YYYY-MM)')).toBeVisible();
      await page.keyboard.press('Escape');

      await goTo(page, 'groups');
      await page.getByRole('button', { name: 'إدارة المجموعات' }).click();
      await page.getByTestId(`group-sheet-${group!.id}`).click();
      await expect(page.getByRole('heading', { name: /كشف حضور/ })).toBeVisible();
      await expect(page.getByText('مجموعة التقارير').first()).toBeVisible();
      await page.keyboard.press('Escape');
    } finally {
      await app.close();
    }
  });
});
