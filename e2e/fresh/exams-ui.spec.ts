import { expect, test, type Page } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh } from './profile';

async function ipc<T>(page: Page, channel: string, payload?: unknown): Promise<T> {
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

async function seedGradeAndStudent(page: Page): Promise<{ gradeId: number; gradeName: string }> {
  const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list');
  const grade = grades[0]!;
  const group = await ipc<{ id: number }>(page, 'groups.create', {
    name: 'مجموعة شاشة الامتحانات',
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
  return { gradeId: grade.id, gradeName: grade.name };
}

/**
 * Owner report: switching the three tabs used to leave an empty page instead of
 * the tab's entry interface. This walks the real UI from an empty profile.
 */
test('exams-ui: switching tabs always shows the tab interface, never a blank page', async () => {
  const { app, page } = await launchFresh();
  try {
    await completeFirstRun(page, 'سنتر تابات الامتحانات');
    await seedGradeAndStudent(page);
    await goTo(page, 'exams');

    await expect(page.getByTestId('kind-tab-exam')).toBeVisible();
    await expect(page.getByTestId('kind-tab-daily')).toBeVisible();
    await expect(page.getByTestId('kind-tab-weekly')).toBeVisible();

    // The useless alert card is gone from every tab.
    await expect(page.getByRole('heading', { name: 'تنبيهات' })).toHaveCount(0);

    // Daily tab before any record: a real empty panel with an action, not a blank page.
    await page.getByTestId('kind-tab-daily').click();
    await expect(page.getByTestId('exams-empty')).toBeVisible();
    await expect(page.getByTestId('exams-empty').getByText('لا توجد متابعات يومية بعد')).toBeVisible();
    await expect(page.getByRole('button', { name: 'متابعة يومية جديدة' }).last()).toBeVisible();

    // Create the first daily follow-up through the same dialog.
    await page.getByRole('button', { name: 'متابعة يومية جديدة' }).first().click();
    await page.getByLabel('اسم المتابعة *').fill('واجب الرياضيات');
    await page.getByLabel('الصف *').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'إنشاء المتابعة' }).click();
    await expect(page.getByText('تم إنشاء المتابعة').last()).toBeVisible();

    // The full entry interface is on screen after the switch.
    await expect(page.getByLabel('المتابعة', { exact: true })).toContainText('واجب الرياضيات');
    await expect(page.getByPlaceholder('أدخل كود الطالب')).toBeVisible();
    await expect(page.getByPlaceholder('أدخل الدرجة')).toBeVisible();
    await expect(page.getByTestId('exams-keypad')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'طلاب الامتحان' })).toBeVisible();

    // Weekly has no records yet: its own clear empty panel, with the tabs still there.
    await page.getByTestId('kind-tab-weekly').click();
    await expect(page.getByTestId('exams-empty')).toBeVisible();
    await expect(page.getByTestId('exams-empty').getByText('لا توجد متابعات أسبوعية بعد')).toBeVisible();
    // The daily record and its roster must not leak into the empty weekly tab.
    await expect(page.getByLabel('المتابعة', { exact: true })).not.toContainText('واجب الرياضيات');
    await expect(page.getByRole('heading', { name: 'طلاب الامتحان' })).toHaveCount(0);
    await expect(page.getByTestId('kind-tab-exam')).toBeVisible();

    // Back to daily: the remembered follow-up and its interface return.
    await page.getByTestId('kind-tab-daily').click();
    await expect(page.getByLabel('المتابعة', { exact: true })).toContainText('واجب الرياضيات');
    await expect(page.getByTestId('exams-keypad')).toBeVisible();
    await expect(page.getByTestId('exams-empty')).toHaveCount(0);

    // Exams tab stays exams-only and shows its own guided empty state.
    await page.getByTestId('kind-tab-exam').click();
    await expect(page.getByTestId('exams-empty')).toBeVisible();
    await expect(page.getByTestId('exams-empty').getByText('لا توجد امتحانات بعد')).toBeVisible();
    expect(await ipc<unknown[]>(page, 'exams.list', {})).toEqual([]);
    expect(await ipc<{ name: string }[]>(page, 'followups.list', { kind: 'daily' })).toHaveLength(1);
  } finally {
    await app.close();
  }
});

/**
 * Owner report: the exams screen looked bad and the alerts card was useless.
 * This creates an exam and enters a score in the real UI, then checks the new
 * layout: no alert card, no horizontal overflow, every working block visible.
 */
test('exams-ui: the redesigned screen has no alert card and fits its controls', async () => {
  const { app, page } = await launchFresh();
  try {
    await completeFirstRun(page, 'سنتر تصميم الامتحانات');
    const grade = await seedGradeAndStudent(page);
    await goTo(page, 'exams');

    await page.getByRole('button', { name: 'امتحان جديد' }).click();
    await page.getByLabel('اسم الامتحان *').fill('امتحان الشهر');
    await page.getByLabel('الصف *').selectOption({ label: grade.gradeName });
    await page.getByRole('button', { name: 'إنشاء الامتحان' }).click();
    await expect(page.getByText('تم إنشاء الامتحان').last()).toBeVisible();
    await expect(page.getByLabel('الامتحان', { exact: true })).toContainText('امتحان الشهر');

    // Real entry: code → name, degree → saved.
    const code = page.getByPlaceholder('أدخل كود الطالب');
    await code.fill('1001');
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'سارة علي' })).toBeVisible();
    const degree = page.getByPlaceholder('أدخل الدرجة');
    await degree.fill('8');
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة سارة علي').last()).toBeVisible();

    // The card the owner rejected is gone, not just restyled.
    await expect(page.getByRole('heading', { name: 'تنبيهات' })).toHaveCount(0);
    await expect(page.getByText('كود غير مدرج')).toHaveCount(0);

    // Every working block is on screen: entry, keypad, summary, recent scores, roster.
    await expect(code).toBeVisible();
    await expect(degree).toBeVisible();
    await expect(page.getByTestId('exams-keypad')).toBeVisible();
    for (const label of ['آخر تسجيل', 'نسبة الإدخال', 'متوسط الدرجات', 'الدرجة الكاملة']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'آخر التسجيلات' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'طلاب الامتحان' })).toBeVisible();

    // No horizontal scrollbar at the app's default window size.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  } finally {
    await app.close();
  }
});
