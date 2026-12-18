import { expect, test, type Page } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh } from './profile';

/**
 * Owner improvements round: assessment time and expiry, reports drill-down,
 * performance filters and group details, and the barcode uniqueness note.
 * Every check runs against the real Electron UI from an empty profile.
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

test('improvements: exam time expiry, reports drill-down, performance filters and group details', async () => {
  const { app, page } = await launchFresh();
  try {
    await completeFirstRun(page);
    const grades = await ipc<{ id: number }[]>(page, 'grades.list');
    const gradeId = grades[0]!.id;
    const group = await ipc<{ id: number }>(page, 'groups.create', {
      name: 'مجموعة التحسينات',
      gradeId,
      days: ['sun', 'mon'],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });
    const created = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
      name: 'ياسمين حسن',
      phone: '01000002222',
      gradeId,
      groupId: group.id,
    });
    await ipc(page, 'payments.register', { studentId: created.student.id });

    const today = dateOnly(new Date());
    const tomorrow = dateOnly(new Date(Date.now() + 24 * 60 * 60 * 1000));
    await ipc(page, 'exams.create', { name: 'امتحان اليوم', gradeId, maxDegree: 100, date: today });
    await ipc(page, 'exams.create', { name: 'امتحان قديم', gradeId, maxDegree: 100, date: '2025-01-01' });
    await ipc(page, 'exams.create', { name: 'امتحان الغد', gradeId, maxDegree: 100, date: tomorrow, time: '10:00' });

    // 1) Exam time and expiry: expired records leave the selector until asked for.
    await goTo(page, 'exams');
    const examSelect = page.getByLabel('الامتحان');
    await expect(examSelect).toBeVisible();
    const option = (text: string) => examSelect.locator('option', { hasText: text });
    await expect(option('امتحان اليوم')).toHaveCount(1);
    await expect(option('امتحان الغد')).toContainText('10:00');
    await expect(option('امتحان قديم')).toHaveCount(0);
    const toggle = page.getByTestId('exams-show-expired');
    await expect(toggle).toHaveText('إظهار المنتهية (1)');
    await toggle.click();
    await expect(option('امتحان قديم')).toHaveCount(1);
    await toggle.click();
    await expect(option('امتحان قديم')).toHaveCount(0);

    // 2) Performance: student filters + improvement sort, group detail panel.
    await goTo(page, 'performance');
    await page.getByRole('tab', { name: 'الطلاب' }).click();
    await expect(page.getByRole('columnheader', { name: 'التحسن' })).toBeVisible();
    await expect(page.getByTestId('perf-min-absent')).toBeVisible();
    await expect(page.getByTestId('perf-max-degree')).toBeVisible();
    await page.getByLabel('الترتيب').selectOption('improve-desc');
    await expect(page.getByText('ياسمين حسن')).toBeVisible();

    await page.getByRole('tab', { name: 'المجموعات' }).click();
    await page.locator('tr', { hasText: 'مجموعة التحسينات' }).first().click();
    await expect(page.getByText('أفضل وقت للحضور')).toBeVisible();
    await expect(page.getByText('رسم أداء المجموعة')).toBeVisible();
    await expect(page.getByText('مقارنة ببقية المجموعات')).toBeVisible();
    await page.getByRole('button', { name: 'إغلاق' }).last().click();

    // 3) Reports drill-down: the revenue card opens the records behind the number.
    await goTo(page, 'reports');
    await page.getByRole('button', { name: /^إجمالي الإيرادات/ }).first().click();
    const drill = page.getByTestId('report-drill');
    await expect(drill).toBeVisible();
    await expect(drill).toContainText('ياسمين حسن');
    await expect(drill).toContainText('اشتراك');
    await page.getByRole('button', { name: 'إغلاق' }).last().click();
    await page.getByRole('tab', { name: 'الطلاب' }).click();
    await page.getByRole('button', { name: /^إجمالي الطلاب/ }).first().click();
    await expect(drill).toBeVisible();
    await expect(drill).toContainText('ياسمين حسن');
    await page.getByRole('button', { name: 'إغلاق' }).last().click();

    // 4) Barcode screen states the per-grade uniqueness rule.
    await goTo(page, 'barcode');
    await expect(page.getByText('الأكواد فريدة داخل كل صف وجاهزة للاستخدام')).toBeVisible();
  } finally {
    await app.close();
  }
});
