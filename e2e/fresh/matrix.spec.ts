import { _electron as electron, expect, test } from '@playwright/test';
import { completeFirstRun, goTo, launchFresh, PROFILE } from './profile';

/**
 * T-116 — focused UI rows of the feature verification matrix that the main
 * journey does not exercise yet. Each test starts from a brand-new profile and
 * sets up its own data through the IPC surface the renderer uses.
 */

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

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('matrix: exams are created, scored and validated from the empty profile', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page, 'سنتر المصفوفة');

    // A fresh profile has default grades only and no students.
    await goTo(page, 'students');
    await expect(page.getByText('لا يوجد طلاب')).toBeVisible();

    const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list');
    const grade = grades[0]!;
    const group = await ipc<{ id: number }>(page, 'groups.create', {
      name: 'مجموعة المصفوفة',
      gradeId: grade.id,
      days: ['sun', 'mon'],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });
    await ipc(page, 'students.create', {
      name: 'أحمد محمد',
      phone: '01011112222',
      gradeId: grade.id,
      groupId: group.id,
    });

    // J7-01: create an exam and see it in the picker.
    await goTo(page, 'exams');
    // 1.4.5: the empty state repeats the button from the header — pick the one inside it.
    await page.getByTestId('exams-empty').getByRole('button', { name: 'امتحان جديد' }).click();
    await page.getByLabel('اسم الامتحان *').fill('امتحان المصفوفة');
    await page.getByLabel('الصف *').selectOption({ label: grade.name });
    await page.getByLabel('الدرجة الكاملة *').fill('50');
    await page.getByRole('button', { name: 'إنشاء الامتحان' }).click();
    await expect(page.getByText('تم إنشاء الامتحان')).toBeVisible();
    await expect(page.getByLabel('الامتحان')).toContainText('امتحان المصفوفة');

    // J7-02: code → score → saved, fields cleared and focus back on the code.
    const code = page.getByPlaceholder('أدخل كود الطالب');
    await code.fill('1001');
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'أحمد محمد' })).toBeVisible();
    const degree = page.getByPlaceholder('أدخل الدرجة');
    await degree.fill('40');
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة أحمد محمد').last()).toBeVisible();
    await expect(code).toHaveValue('');
    await expect(code).toBeFocused();
    await expect(page.getByText('40', { exact: true }).first()).toBeVisible();

    // J7-03: out-of-range, unknown code and duplicate score each report.
    await code.fill('1001');
    await code.press('Enter');
    await degree.fill('60');
    await degree.press('Enter');
    await expect(page.getByText('الدرجة يجب أن تكون من 0 إلى 50')).toBeVisible();
    await degree.fill('45');
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة أحمد محمد').last()).toBeVisible();

    await code.fill('9999');
    await code.press('Enter');
    await expect(page.getByText('كود غير موجود')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('matrix: special day and cancelled day are reflected in the day view', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page, 'سنتر الأيام');

    const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list');
    const grade = grades[0]!;
    // The regular day must NOT be today: a special session on the same day and
    // start time would be refused as a duplicate of the generated one.
    const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const todayIndex = new Date(`${today()}T00:00:00`).getDay();
    const otherDay = weekdays[(todayIndex + 1) % 7]!;
    await ipc(page, 'groups.create', {
      name: 'مجموعة الأيام',
      gradeId: grade.id,
      days: [otherDay],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });

    // J2-01: an empty groups screen still offers the creation button.
    await goTo(page, 'groups');
    await expect(page.getByTestId('group-new')).toBeVisible();

    await goTo(page, 'settings');
    await page.getByTestId('settings-tab-groups').click();
    await page.getByTestId('settings-special-day').click();
    await page.getByTestId('special-group').selectOption({ label: 'مجموعة الأيام' });
    await page.getByTestId('special-date').fill(today());
    await page.getByRole('button', { name: 'إضافة الحصة' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await goTo(page, 'groups');
    await expect(page.getByTestId('session-card').filter({ hasText: 'مجموعة الأيام' })).toBeVisible();

    // J2-10: cancelling the day marks the session as cancelled.
    await goTo(page, 'settings');
    await page.getByTestId('settings-tab-groups').click();
    await page.getByTestId('settings-cancel-day').click();
    await page.getByTestId('cancel-day-date').fill(today());
    await page.getByTestId('cancel-day-reason').fill('عطلة رسمية');
    await page.getByRole('button', { name: 'إلغاء حصص اليوم' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await goTo(page, 'archive');
    await expect(page.getByTestId('archive-day-' + today())).toBeVisible();
    await page.getByTestId('archive-day-' + today()).click();
    await expect(page.getByText('ملغية').first()).toBeVisible();
  } finally {
    await app.close();
  }
});

test('matrix: collection rejects the wrong grade and a paid month', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page, 'سنتر التحصيل');

    const grades = await ipc<{ id: number; name: string; subscriptionPriceCents: number }[]>(page, 'grades.list');
    const own = grades.find((g) => g.name.includes('الأول')) ?? grades[0]!;
    const other = grades.find((g) => g.id !== own.id)!;
    // Registered at the start of the month so this month's subscription is due.
    await ipc(page, 'students.create', {
      name: 'طالب التحصيل',
      phone: '01099998888',
      gradeId: own.id,
      registeredAt: `${today().slice(0, 7)}-01`,
    });

    await goTo(page, 'collection');
    await page.getByLabel('الصف').selectOption({ label: other.name });
    const code = page.locator('input[inputmode="numeric"]').first();
    await code.fill('1001');
    await code.press('Enter');
    await expect(page.getByText('الطالب مش من الصف المختار')).toBeVisible();

    await page.getByLabel('الصف').selectOption({ label: own.name });
    await code.fill('1001');
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'طالب التحصيل' })).toBeVisible();
    await page.getByRole('button', { name: 'تسجيل دفع' }).click();
    await expect(page.getByText(/آخر إيصال/)).toBeVisible();

    // Look the student up again: the paid month blocks a second payment with
    // the disabled button and the explicit «مسدد» notice.
    await code.fill('1001');
    await code.press('Enter');
    await expect(page.getByText('الاشتراك مسدد — لا يمكن تسجيل دفع جديد لنفس الشهر.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'تسجيل دفع' })).toBeDisabled();
  } finally {
    await app.close();
  }
});

test('matrix: restart returns to the login screen and the wrong password is refused', async () => {
  const first = await launchFresh();
  try {
    await completeFirstRun(first.page, 'سنتر إعادة التشغيل');
  } finally {
    await first.app.close();
  }

  const app = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      NASAQ_DATA_DIR: PROFILE,
      NASAQ_DEVICE_ID: '0123456789abcdef01234567',
    },
    timeout: 60_000,
  });
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: 'أهلًا بعودتك' })).toBeVisible();
    await page.getByRole('button', { name: 'أدمن', exact: true }).click();
    await page.getByLabel('اسم المستخدم').fill('freshadmin');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('wrong-2026');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    // Still on the login screen, with an Arabic error and no shell.
    await expect(page.getByRole('heading', { name: 'دخول المدير' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toHaveCount(0);

    await page.getByLabel('كلمة المرور', { exact: true }).fill('fresh-2026');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('matrix: keyboard shortcuts navigate the shell', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page, 'سنتر الاختصارات');

    await page.keyboard.press('F2');
    await expect(page.getByRole('heading', { level: 1, name: 'الحضور' })).toBeVisible();
    await page.keyboard.press('F3');
    await expect(page.getByRole('heading', { level: 1, name: 'التحصيل' })).toBeVisible();
    await page.keyboard.press('F4');
    await expect(page.getByRole('heading', { level: 1, name: 'الطلاب' })).toBeVisible();

    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('ابحث باسم الطالب أو الكود أو الموبايل...')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByPlaceholder('ابحث باسم الطالب أو الكود أو الموبايل...')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
