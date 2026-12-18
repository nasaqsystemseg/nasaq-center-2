import { expect, test } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh } from './profile';

async function ipc<T>(page: import('@playwright/test').Page, channel: string, payload?: unknown): Promise<T> {
  return page.evaluate(
    async ({ channel: name, payload: input }) => {
      const api = (window as unknown as { api: { invoke: (c: string, p?: unknown) => Promise<unknown> } }).api;
      const result = (await api.invoke(name, input)) as { ok: boolean; data?: unknown; error?: { message?: string } };
      if (!result.ok) throw new Error(result.error?.message ?? name);
      return result.data as never;
    },
    { channel, payload },
  );
}

/**
 * FEATURE-FOLLOWUPS (decision 1, 3, 4, 5): the three tabs, the follow-up create
 * dialog, the shared code→score path, no limit on how many follow-ups a day can
 * hold, and the exams tab staying exams-only. Starting from an empty profile.
 */
test('followups: daily and weekly follow-ups are created and scored from an empty profile', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page, 'سنتر المتابعات');

    const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list');
    const grade = grades[0]!;
    const group = await ipc<{ id: number }>(page, 'groups.create', {
      name: 'مجموعة المتابعات',
      gradeId: grade.id,
      days: ['sun', 'mon'],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });
    await ipc(page, 'students.create', {
      name: 'سارة علي',
      phone: '01000001111',
      gradeId: grade.id,
      groupId: group.id,
    });

    await goTo(page, 'exams');
    // The three tabs are visible for an admin.
    await expect(page.getByTestId('kind-tab-exam')).toBeVisible();
    await expect(page.getByTestId('kind-tab-daily')).toBeVisible();
    await expect(page.getByTestId('kind-tab-weekly')).toBeVisible();

    // Daily follow-up: the dialog starts at the configured default max degree.
    await page.getByTestId('kind-tab-daily').click();
    await page.getByTestId('exams-empty').getByRole('button', { name: 'متابعة يومية جديدة' }).click();
    await expect(page.getByLabel('اسم المتابعة *')).toBeVisible();
    await expect(page.getByLabel('الدرجة الكاملة *')).toHaveValue('10');
    await page.getByLabel('اسم المتابعة *').fill('واجب الرياضيات');
    await page.getByLabel('الصف *').selectOption({ label: grade.name });
    await page.getByLabel('المجموعة').selectOption({ label: 'مجموعة المتابعات' });
    await page.getByRole('button', { name: 'إنشاء المتابعة' }).click();
    await expect(page.getByText('تم إنشاء المتابعة').last()).toBeVisible();
    await expect(page.getByLabel('المتابعة', { exact: true })).toContainText('واجب الرياضيات');

    const code = page.getByPlaceholder('أدخل كود الطالب');
    const degree = page.getByPlaceholder('أدخل الدرجة');

    // The keypad lives in the main column beside the entry card (like
    // Collection and Attendance) and still drives the same code field.
    const keypad = page.getByTestId('exams-keypad');
    await expect(keypad).toBeVisible();
    for (const digit of ['1', '0', '0', '1']) {
      await keypad.getByRole('button', { name: digit, exact: true }).click();
    }
    await keypad.getByRole('button', { name: 'تأكيد' }).click();
    await expect(page.getByRole('heading', { name: 'سارة علي' })).toBeVisible();
    await page.getByRole('button', { name: 'مسح', exact: true }).last().click();

    await code.fill('1001');
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'سارة علي' })).toBeVisible();
    await degree.fill('8');
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة سارة علي').last()).toBeVisible();

    // A second daily follow-up on the same day is allowed: the teacher decides.
    await page.getByRole('button', { name: 'متابعة يومية جديدة' }).click();
    await page.getByLabel('اسم المتابعة *').fill('كويز الحصة');
    await page.getByLabel('الصف *').selectOption({ label: grade.name });
    await page.getByRole('button', { name: 'إنشاء المتابعة' }).click();
    await expect(page.getByText('تم إنشاء المتابعة').last()).toBeVisible();
    const daily = await ipc<{ name: string }[]>(page, 'followups.list', { kind: 'daily' });
    expect(daily.map((row) => row.name).sort()).toEqual(['واجب الرياضيات', 'كويز الحصة'].sort());

    // Weekly follow-up on its own tab.
    await page.getByTestId('kind-tab-weekly').click();
    await page.getByTestId('exams-empty').getByRole('button', { name: 'متابعة أسبوعية جديدة' }).click();
    await page.getByLabel('اسم المتابعة *').fill('تقييم الأسبوع');
    await page.getByLabel('الصف *').selectOption({ label: grade.name });
    await page.getByRole('button', { name: 'إنشاء المتابعة' }).click();
    await expect(page.getByText('تم إنشاء المتابعة').last()).toBeVisible();
    await code.fill('1001');
    await code.press('Enter');
    await degree.fill('9');
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة سارة علي').last()).toBeVisible();
    // QA-ADV: the toast can still be the previous one under full-suite load, so
    // wait for the weekly score to exist in the database before leaving.
    const weeklyRows = await ipc<{ id: number; name: string }[]>(page, 'followups.list', { kind: 'weekly' });
    const weeklyId = weeklyRows.find((row) => row.name === 'تقييم الأسبوع')!.id;
    await expect
      .poll(async () => (await ipc<{ code: number }[]>(page, 'followups.recent', { examId: weeklyId })).map((row) => row.code))
      .toContain(1001);

    // Switching tabs must reopen the tab's own record, not an empty screen.
    await page.getByTestId('kind-tab-daily').click();
    await expect(page.getByLabel('المتابعة', { exact: true })).toContainText('واجب الرياضيات');
    await expect(keypad).toBeVisible();

    // The exams tab still holds no follow-up.
    await page.getByTestId('kind-tab-exam').click();
    await expect(page.getByTestId('exams-empty').getByText('لا توجد امتحانات بعد')).toBeVisible();
    expect(await ipc<unknown[]>(page, 'exams.list', {})).toEqual([]);

    // Owner report 2: the student's log shows the follow-ups themselves, not
    // only their averages.
    await goTo(page, 'students');
    await page.getByText('سارة علي').first().click();
    await page.getByRole('tab', { name: 'الدرجات' }).click();
    await expect(page.getByTestId('student-followups-daily')).toContainText('واجب الرياضيات');
    await expect(page.getByTestId('student-followups-weekly')).toContainText('تقييم الأسبوع');
  } finally {
    await app.close();
  }
});
