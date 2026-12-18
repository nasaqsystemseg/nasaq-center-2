import { expect, test, type Page } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh } from './profile';

/**
 * Owner request (2026-12-14): every grade numbers its students on its own, and
 * the app resolves a number through the grade it already knows (groups,
 * collection, exams). This walks the real build from an empty profile.
 */
async function ipc<T>(page: Page, channel: string, payload?: unknown): Promise<T> {
  return page.evaluate(
    async ({ channel: name, payload: input }) => {
      const api = (window as unknown as { api: { invoke: (c: string, p?: unknown) => Promise<unknown> } }).api;
      const result = (await api.invoke(name, input)) as { ok: boolean; data?: unknown; error?: { message?: string; code?: string } };
      if (!result.ok) throw new Error(result.error?.message ?? name);
      return result.data as never;
    },
    { channel, payload },
  );
}

async function ipcError(page: Page, channel: string, payload?: unknown): Promise<{ code?: string; message?: string }> {
  return page.evaluate(
    async ({ channel: name, payload: input }) => {
      const api = (window as unknown as { api: { invoke: (c: string, p?: unknown) => Promise<unknown> } }).api;
      const result = (await api.invoke(name, input)) as { ok: boolean; error?: { code?: string; message?: string } };
      if (result.ok) throw new Error(`${name} should have failed`);
      return result.error ?? {};
    },
    { channel, payload },
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('student-codes: each grade starts at the settings number and lookups use the grade', async () => {
  const { app, page } = await launchFresh();
  try {
    await completeFirstRun(page, 'سنتر أكواد الصفوف');

    // «رقم بداية الكود» = 1, as the owner does before a new year.
    await ipc(page, 'settings.update', { values: { 'students.codeStart': 1 } });
    const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list');
    const gradeOne = grades[0]!;
    const gradeTwo = grades[1]!;

    const groupOne = await ipc<{ id: number }>(page, 'groups.create', {
      name: 'مجموعة أولى',
      gradeId: gradeOne.id,
      days: ['sun', 'mon', 'tue', 'wed', 'thu'],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });
    const groupTwo = await ipc<{ id: number }>(page, 'groups.create', {
      name: 'مجموعة تانية',
      gradeId: gradeTwo.id,
      days: ['sun', 'mon', 'tue', 'wed', 'thu'],
      startTime: '12:00',
      endTime: '14:00',
      capacity: 20,
    });

    const firstOne = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
      name: 'طالب أولى أول',
      gradeId: gradeOne.id,
      groupId: groupOne.id,
    });
    const secondOne = await ipc<{ student: { code: number } }>(page, 'students.create', {
      name: 'طالب أولى ثاني',
      gradeId: gradeOne.id,
      groupId: groupOne.id,
    });
    const firstTwo = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
      name: 'طالب تانية أول',
      gradeId: gradeTwo.id,
      groupId: groupTwo.id,
    });

    expect(firstOne.student.code).toBe(1);
    expect(secondOne.student.code).toBe(2);
    // The second grade starts again at 1 instead of 3.
    expect(firstTwo.student.code).toBe(1);

    // A bare code is refused when two grades hold it, with an Arabic message.
    const ambiguous = await ipcError(page, 'students.get', { code: 1 });
    expect(ambiguous.code).toBe('CODE_AMBIGUOUS');
    expect(ambiguous.message).toContain('أكثر من صف');

    // The same code resolves through the grade.
    const inGradeTwo = await ipc<{ id: number; gradeId: number }>(page, 'students.get', { code: 1, gradeId: gradeTwo.id });
    expect(inGradeTwo.id).toBe(firstTwo.student.id);
    expect(inGradeTwo.gradeId).toBe(gradeTwo.id);

    // Attendance of a grade-2 session reads the grade-2 student, not the other one.
    const sessions = await ipc<{ id: number; groupId: number | null }[]>(page, 'sessions.list', { date: today() });
    const gradeTwoSession = sessions.find((row) => row.groupId === groupTwo.id);
    if (!gradeTwoSession) throw new Error('the grade-2 session was not generated');
    const card = await ipc<{ studentId: number; gradeId: number }>(page, 'attendance.card', {
      sessionId: gradeTwoSession.id,
      code: 1,
    });
    expect(card.studentId).toBe(firstTwo.student.id);
    expect(card.gradeId).toBe(gradeTwo.id);

    // The collection screen resolves the code of the selected grade through the UI.
    await goTo(page, 'collection');
    const gradeSelect = page.getByLabel('الصف');
    await gradeSelect.selectOption({ label: gradeTwo.name });
    await page.getByPlaceholder('اكتب كود الطالب...').fill('1');
    await page.getByPlaceholder('اكتب كود الطالب...').press('Enter');
    await expect(page.getByText('طالب تانية أول')).toBeVisible({ timeout: 15_000 });
  } finally {
    await app.close();
  }
});
