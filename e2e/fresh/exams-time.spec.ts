import { expect, test, type Page } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh } from './profile';

/**
 * Exam management with time: an expired exam or follow-up leaves the picker,
 * the "show expired" toggle resets when the kind tab changes, and an expired
 * exam can still be opened and scored. Runs on the real Electron UI.
 */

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

function dateOnly(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

test('exams-time: expired records leave the picker, come back on request and stay scoreable', async () => {
  const { app, page } = await launchFresh();
  try {
    await completeFirstRun(page);
    const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list');
    const grade = grades[0]!;
    const group = await ipc<{ id: number }>(page, 'groups.create', {
      name: 'مجموعة الوقت',
      gradeId: grade.id,
      days: ['sun', 'mon'],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });
    const created = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
      name: 'منى عادل',
      phone: '01000003333',
      gradeId: grade.id,
      groupId: group.id,
    });
    const code = created.student.code;

    const today = dateOnly(new Date());
    const yesterday = dateOnly(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const tomorrow = dateOnly(new Date(Date.now() + 24 * 60 * 60 * 1000));
    await ipc(page, 'exams.create', { name: 'امتحان منتهي', gradeId: grade.id, maxDegree: 50, date: yesterday, time: '08:00' });
    await ipc(page, 'exams.create', { name: 'امتحان اليوم', gradeId: grade.id, maxDegree: 50, date: today });
    await ipc(page, 'exams.create', { name: 'امتحان الغد', gradeId: grade.id, maxDegree: 50, date: tomorrow, time: '10:00' });
    await ipc(page, 'followups.create', { kind: 'daily', name: 'متابعة منتهية', gradeId: grade.id, maxDegree: 10, date: yesterday, time: '08:00' });
    await ipc(page, 'followups.create', { kind: 'daily', name: 'متابعة اليوم', gradeId: grade.id, maxDegree: 10, date: today });

    await goTo(page, 'exams');
    const select = page.getByLabel('الامتحان');
    const option = (text: string) => select.locator('option', { hasText: text });
    await expect(option('امتحان اليوم')).toHaveCount(1);
    await expect(option('امتحان الغد')).toContainText('10:00');
    await expect(option('امتحان منتهي')).toHaveCount(0);

    // A new exam created from the form with a time shows the time in the picker.
    await page.getByRole('button', { name: 'امتحان جديد' }).click();
    await page.getByLabel('اسم الامتحان *').fill('امتحان بوقت');
    await page.getByLabel('الصف *').selectOption({ label: grade.name });
    await page.getByLabel('الدرجة الكاملة *').fill('20');
    await page.getByLabel('التاريخ *').fill(tomorrow);
    await page.getByTestId('exam-time-input').fill('09:15');
    await page.getByRole('button', { name: 'إنشاء الامتحان' }).click();
    await expect(page.getByText('تم إنشاء الامتحان')).toBeVisible();
    await expect(option('امتحان بوقت')).toContainText('09:15');

    // Show the expired record, pick it and score it: expiry never locks the exam.
    const toggle = page.getByTestId('exams-show-expired');
    await expect(toggle).toHaveText('إظهار المنتهية (1)');
    await toggle.click();
    await expect(option('امتحان منتهي')).toHaveCount(1);
    await select.selectOption({ label: (await option('امتحان منتهي').textContent())!.trim() });
    const codeInput = page.getByPlaceholder('أدخل كود الطالب');
    await codeInput.fill(String(code));
    await codeInput.press('Enter');
    await expect(page.getByRole('heading', { name: 'منى عادل' })).toBeVisible();
    const degreeInput = page.getByPlaceholder('أدخل الدرجة');
    await degreeInput.fill('45');
    await degreeInput.press('Enter');
    await expect(page.getByText('تم تسجيل درجة منى عادل').last()).toBeVisible();

    // Switching to the daily follow-up tab starts with its own expiry list and resets the toggle.
    await page.getByTestId('kind-tab-daily').click();
    const followSelect = page.getByLabel('المتابعة');
    const followOption = (text: string) => followSelect.locator('option', { hasText: text });
    await expect(followOption('متابعة اليوم')).toHaveCount(1);
    await expect(followOption('متابعة منتهية')).toHaveCount(0);
    const dailyToggle = page.getByTestId('exams-show-expired');
    await expect(dailyToggle).toHaveText('إظهار المنتهية (1)');
    await dailyToggle.click();
    await expect(followOption('متابعة منتهية')).toHaveCount(1);
    // Pick the visible follow-up and score it too.
    await followSelect.selectOption({ label: (await followOption('متابعة اليوم').textContent())!.trim() });
    await codeInput.fill(String(code));
    await codeInput.press('Enter');
    await expect(page.getByRole('heading', { name: 'منى عادل' })).toBeVisible();
    await degreeInput.fill('9');
    await degreeInput.press('Enter');
    await expect(page.getByText('تم تسجيل درجة منى عادل').last()).toBeVisible();

    // Back to exams: the expired exam is hidden again; the earlier toggle did not stick.
    await page.getByTestId('kind-tab-exam').click();
    await expect(option('امتحان منتهي')).toHaveCount(0);
    await expect(page.getByTestId('exams-show-expired')).toHaveText('إظهار المنتهية (1)');
  } finally {
    await app.close();
  }
});
