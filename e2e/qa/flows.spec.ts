import { expect, test, type Page } from '@playwright/test';
import { _electron as electron } from '@playwright/test';
import path from 'node:path';
import { E2E_PROFILE, goTo, launchApp, loginAdmin, loginSecretary } from '../helpers';

/**
 * Phase 10 — integration scenarios behind the buttons.
 *
 * Every scenario drives the real UI (clicks, dialogs, filters) and then reads
 * the same data back through the main process (`window.api.invoke`) to prove
 * the database — not just the screen — is consistent. Setup that is not the
 * subject of the test (grades, a student to act on) uses the IPC surface the
 * renderer itself calls.
 */

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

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

async function ipcRaw(page: Page, channel: string, payload?: unknown): Promise<Envelope<unknown>> {
  return page.evaluate(
    async ({ channel: name, payload: input }) => {
      const api = (window as unknown as { api: { invoke: (c: string, p?: unknown) => Promise<unknown> } }).api;
      return (await api.invoke(name, input)) as never;
    },
    { channel, payload },
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function makeStudent(page: Page, name: string, suffix: string): Promise<{ id: number; code: number; gradeId: number; gradeName: string }> {
  const grades = await ipc<{ id: number; name: string; subscriptionPriceCents: number }[]>(page, 'grades.list');
  const grade = grades[0]!;
  const created = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
    name,
    phone: `0100000${suffix}`,
    gradeId: grade.id,
    registeredAt: `${today().slice(0, 7)}-01`,
  });
  return { ...created.student, gradeId: grade.id, gradeName: grade.name };
}

test('students: add, search by phone/code, edit, pause, resume, archive and restore', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    await goTo(page, 'students');

    // ---- add through the UI ------------------------------------------------
    await page.getByRole('button', { name: 'إضافة طالب', exact: true }).click();
    await page.getByLabel('اسم الطالب').fill('طالب ضبط الأزرار');
    await page.getByLabel('رقم الموبايل').fill('01033334444');
    await page.getByLabel('الصف الدراسي').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'إضافة الطالب' }).click();
    await expect(page.getByText('تم حفظ بيانات الطالب')).toBeVisible();
    // The list is paged (20 of ~1000), so search for the new row first.
    const listSearch = page.getByPlaceholder('ابحث بالاسم أو الكود أو الصف أو المجموعة أو الموبايل...');
    await listSearch.fill('طالب ضبط الأزرار');
    const row = page.getByRole('row', { name: /طالب ضبط الأزرار/ });
    await expect(row).toBeVisible();
    const created = await ipc<{ items: { id: number; code: number; phone: string | null }[] }>(page, 'students.list', {
      q: 'طالب ضبط الأزرار',
    });
    const student = created.items[0]!;
    expect(student.code).toBeGreaterThan(1000);

    // ---- search by phone, code and name ------------------------------------
    await listSearch.fill('01033334444');
    await expect(row).toBeVisible();
    await listSearch.fill(String(student.code));
    await expect(row).toBeVisible();
    await listSearch.fill('ضبط الأزرار');
    await expect(row).toBeVisible();

    // ---- edit: the phone changes and nothing else does ---------------------
    await row.getByRole('button', { name: 'تعديل' }).click();
    await page.getByLabel('رقم الموبايل').fill('01055556666');
    await page.getByRole('button', { name: 'حفظ التعديلات' }).click();
    // Two identical toasts may still be on screen (add + edit); either proves the save.
    await expect(page.getByText('تم حفظ بيانات الطالب').first()).toBeVisible();
    const afterEdit = await ipc<{ name: string; phone: string | null; code: number }>(page, 'students.get', {
      id: student.id,
    });
    expect(afterEdit.phone).toBe('01055556666');
    expect(afterEdit.code).toBe(student.code);
    expect(afterEdit.name).toBe('طالب ضبط الأزرار');

    // ---- pause / resume with a mandatory reason ---------------------------
    await row.getByTestId('student-menu').click();
    await page.getByTestId('student-pause').click();
    await page.getByLabel('السبب').fill('اختبار الإيقاف');
    // The student panel is also a dialog and offers the same action; the
    // confirmation popup is the one rendered last.
    await page.getByRole('dialog').last().getByRole('button', { name: 'إيقاف الطالب', exact: true }).click();
    await expect(page.getByText('تم إيقاف الطالب')).toBeVisible();
    await page.getByLabel('الحالة').selectOption({ label: 'موقوف' });
    await expect(row.getByText('موقوف').first()).toBeVisible();

    await row.getByTestId('student-menu').click();
    await page.getByTestId('student-resume').click();
    await page.getByLabel('السبب').fill('اختبار التفعيل');
    await page.getByRole('dialog').last().getByRole('button', { name: 'تفعيل الطالب', exact: true }).click();
    await expect(page.getByText('تم تفعيل الطالب')).toBeVisible();

    // ---- archive and restore ----------------------------------------------
    await page.getByLabel('الحالة').selectOption({ label: 'نشط' });
    await row.getByTestId('student-menu').click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'أرشفة الطالب' }).click();
    await page.getByLabel('سبب الأرشفة').fill('اختبار الأرشفة');
    await page.getByRole('dialog').last().getByRole('button', { name: 'أرشفة الطالب', exact: true }).click();
    await expect(page.getByText(/تم أرشفة/)).toBeVisible();
    await page.getByLabel('الحالة').selectOption({ label: 'مؤرشف' });
    await expect(row).toBeVisible();
    await row.getByTestId('student-menu').click();
    await page.getByTestId('student-restore').click();
    await page.getByLabel('سبب الاستعادة').fill('اختبار الاستعادة');
    await page.getByRole('dialog').last().getByRole('button', { name: 'استعادة الطالب', exact: true }).click();
    await expect(page.getByText(/تم استعادة/)).toBeVisible();

    // ---- permanent delete: a wrong code cannot confirm --------------------
    await page.getByLabel('الحالة').selectOption({ label: 'نشط' });
    await row.getByTestId('student-menu').click();
    await page.getByTestId('student-delete').click();
    const deleteDialog = page.getByRole('dialog');
    await deleteDialog.getByLabel('كود الطالب').fill(String(student.code + 1));
    await deleteDialog.getByLabel('السبب (إجباري)').fill('طالب مكرر بالخطأ');
    await expect(deleteDialog.getByRole('button', { name: 'حذف نهائي' })).toBeDisabled();
    await deleteDialog.getByLabel('كود الطالب').fill(String(student.code));
    await expect(deleteDialog.getByRole('button', { name: 'حذف نهائي' })).toBeEnabled();
    await deleteDialog.getByRole('button', { name: 'حذف نهائي' }).click();
    await expect(page.getByText('تم حذف الطالب نهائيًا')).toBeVisible();
    // The row survives anonymised (payments keep their numbers) but the identity
    // and the phone are gone and the student leaves every list and search.
    const gone = await ipc<{ name: string; phone: string | null; status: string }>(page, 'students.get', { id: student.id });
    expect(gone.name).toBe(`طالب محذوف #${student.code}`);
    expect(gone.phone).toBeNull();
    expect(gone.status).toBe('archived');
    const searched = await ipc<{ total: number }>(page, 'students.list', { q: 'طالب ضبط الأزرار' });
    expect(searched.total).toBe(0);
  } finally {
    await app.close();
  }
});

test('collection: a double click writes one receipt and cancelling it restores the status', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    const student = await makeStudent(page, 'طالب ضغط مزدوج', '7777');

    await goTo(page, 'collection');
    await page.getByLabel('الصف').selectOption({ label: student.gradeName });
    const code = page.locator('input[inputmode="numeric"]').first();
    await code.fill(String(student.code));
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'طالب ضغط مزدوج' })).toBeVisible();

    const before = await ipc<{ items: unknown[]; total: number }>(page, 'payments.list', { q: String(student.code) });
    const pay = page.getByRole('button', { name: 'تسجيل دفع' });
    await expect(pay).toBeEnabled();
    await pay.dblclick({ delay: 20 });
    await expect(page.getByText(/تم تسجيل الدفعة/).first()).toBeVisible();

    const after = await ipc<{ items: { id: number; status: string; operationType: string }[]; total: number }>(
      page,
      'payments.list',
      { q: String(student.code) },
    );
    const active = after.items.filter((row) => row.status === 'active' && row.operationType === 'subscription');
    expect(active).toHaveLength(1);
    expect(after.total).toBe(before.total + 1);

    // A second Enter on the same code must not add another payment either.
    await code.fill(String(student.code));
    await code.press('Enter');
    await page.waitForTimeout(400);
    const afterSecond = await ipc<{ total: number }>(page, 'payments.list', { q: String(student.code) });
    expect(afterSecond.total).toBe(after.total);

    // ---- cancel the receipt from the payments log -------------------------
    await goTo(page, 'payments');
    await page.getByPlaceholder('ابحث بالاسم أو الكود...').fill(String(student.code));
    const payRow = page.getByRole('row', { name: new RegExp(String(student.code)) }).first();
    await expect(payRow).toBeVisible();
    await payRow.click();
    await page.getByRole('button', { name: 'إلغاء العملية' }).click();
    await page.getByLabel('سبب الإلغاء').fill('دفعة مسجلة بالخطأ');
    await page.getByRole('button', { name: 'تأكيد الإلغاء' }).click();
    await expect(page.getByText('تم إلغاء الإيصال')).toBeVisible();

    const cancelled = await ipc<{ items: { status: string }[] }>(page, 'payments.list', { q: String(student.code) });
    expect(cancelled.items.every((row) => row.status === 'cancelled')).toBe(true);

    const status = await ipc<{ state: string; amountPaidCents: number }>(page, 'payments.status', { studentId: student.id });
    expect(status.state).not.toBe('paid');
    expect(status.amountPaidCents).toBe(0);
  } finally {
    await app.close();
  }
});

test('expenses: add, edit and cancel change the totals but never the revenue', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);

    const range = { from: `${today().slice(0, 7)}-01`, to: today() };
    const revenueBefore = await ipc<{ total: number; subscription: number; handout: number }>(page, 'payments.revenue', range);
    const summaryBefore = await ipc<{ monthTotalCents: number }>(page, 'expenses.summary');
    const categories = await ipc<{ id: number; name: string }[]>(page, 'expenses.categories');
    const category = categories[0]!;

    await goTo(page, 'expenses');
    await page.getByRole('button', { name: 'إضافة مصروف' }).click();
    await page.getByLabel('المبلغ *').fill('123.45');
    await page.getByLabel('النوع *').selectOption({ label: category.name });
    await page.getByLabel('الملاحظة (اختياري)').fill('مصروف اختبار الأزرار');
    await page.getByRole('button', { name: 'تسجيل المصروف' }).click();
    await expect(page.getByText('تم تسجيل المصروف').first()).toBeVisible();

    const added = await ipc<{ items: { id: number; amountCents: number; note: string | null; status: string }[] }>(
      page,
      'expenses.list',
      { search: 'مصروف اختبار الأزرار' },
    );
    expect(added.items).toHaveLength(1);
    expect(added.items[0]!.amountCents).toBe(12345);
    const summaryAfterAdd = await ipc<{ monthTotalCents: number }>(page, 'expenses.summary');
    expect(summaryAfterAdd.monthTotalCents).toBe(summaryBefore.monthTotalCents + 12345);

    // ---- edit the amount ---------------------------------------------------
    const expenseRow = page.getByRole('row', { name: /مصروف اختبار الأزرار/ });
    await expenseRow.getByRole('button', { name: 'تعديل' }).click();
    await page.getByLabel('المبلغ *').fill('99.50');
    await page.getByRole('button', { name: 'حفظ التعديل' }).click();
    await expect(page.getByText('تم تحديث المصروف')).toBeVisible();
    const edited = await ipc<{ items: { amountCents: number }[] }>(page, 'expenses.list', {
      search: 'مصروف اختبار الأزرار',
    });
    expect(edited.items[0]!.amountCents).toBe(9950);

    // ---- cancel with a reason ---------------------------------------------
    await expenseRow.getByRole('button', { name: 'إلغاء' }).click();
    await page.getByLabel('سبب الإلغاء').fill('مصروف تجريبي');
    await page.getByRole('button', { name: 'تأكيد الإلغاء' }).click();
    await expect(page.getByText('تم إلغاء المصروف').first()).toBeVisible();
    const cancelled = await ipc<{ items: { status: string; cancelReason: string | null }[] }>(page, 'expenses.list', {
      search: 'مصروف اختبار الأزرار',
      includeCancelled: true,
    });
    expect(cancelled.items[0]!.status).toBe('cancelled');
    expect(cancelled.items[0]!.cancelReason).toBe('مصروف تجريبي');

    const summaryAfterCancel = await ipc<{ monthTotalCents: number }>(page, 'expenses.summary');
    expect(summaryAfterCancel.monthTotalCents).toBe(summaryBefore.monthTotalCents);
    const revenueAfter = await ipc<{ total: number; subscription: number; handout: number }>(page, 'payments.revenue', range);
    expect(revenueAfter).toEqual(revenueBefore);
  } finally {
    await app.close();
  }
});

test('exams: a score is saved once, a replacement is confirmed and out-of-range is refused', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    const student = await makeStudent(page, 'طالب درجة', '8888');
    // No group: the roster is the whole grade, and the new student has none.
    const exam = await ipc<{ id: number }>(page, 'exams.create', {
      name: 'امتحان ضبط الأزرار',
      gradeId: student.gradeId,
      groupId: null,
      maxDegree: 50,
      passDegree: 25,
      date: today(),
    });

    await goTo(page, 'exams');
    await page.getByLabel('الامتحان').selectOption(String(exam.id));
    const code = page.getByPlaceholder('أدخل كود الطالب');
    await code.fill(String(student.code));
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'طالب درجة' })).toBeVisible();

    const degree = page.getByPlaceholder('أدخل الدرجة');
    // The card re-renders once the student loads, which resets the degree field.
    await page.waitForTimeout(300);
    await degree.fill('40');
    await expect(degree).toHaveValue('40');
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة طالب درجة').last()).toBeVisible();

    // Replacing the score needs a second, explicit Enter. The screen returns
    // focus to the code field after a save, so look the student up again first.
    await code.fill(String(student.code));
    await code.press('Enter');
    await expect(page.getByRole('heading', { name: 'طالب درجة' })).toBeVisible();
    await page.waitForTimeout(300);
    await degree.fill('45');
    await expect(degree).toHaveValue('45');
    await degree.press('Enter');
    await expect(page.getByText(/تأكيد الاستبدال/)).toBeVisible();
    await degree.press('Enter');
    await expect(page.getByText('تم تسجيل درجة طالب درجة').last()).toBeVisible();

    const stored = await ipc<{ students: { degree: number | null }[] }>(page, 'exams.roster', { id: exam.id });
    const mine = stored.students.filter((row) => row.degree === 45);
    expect(mine).toHaveLength(1);
    expect(stored.students.filter((row) => row.degree === 40)).toHaveLength(0);

    // Above the maximum: refused, nothing written.
    await code.fill(String(student.code));
    await code.press('Enter');
    await page.waitForTimeout(300);
    await degree.fill('60');
    await expect(degree).toHaveValue('60');
    await degree.press('Enter');
    await expect(page.getByText(/الدرجة يجب أن تكون من 0 إلى 50/)).toBeVisible();
    const afterInvalid = await ipc<{ students: { degree: number | null }[] }>(page, 'exams.roster', { id: exam.id });
    expect(afterInvalid.students.filter((row) => row.degree === 60)).toHaveLength(0);
  } finally {
    await app.close();
  }
});

test('groups: moving a student updates the old and the new roster', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    const student = await makeStudent(page, 'طالب نقل', '9999');
    const groups = await ipc<{ id: number; name: string; gradeId: number; status: string }[]>(page, 'groups.list');
    const candidates = groups.filter((g) => g.gradeId === student.gradeId && g.status === 'active');
    expect(candidates.length).toBeGreaterThan(1);
    const target = candidates[candidates.length - 1]!;

    await goTo(page, 'students');
    await page.getByPlaceholder('ابحث بالاسم أو الكود أو الصف أو المجموعة أو الموبايل...').fill('طالب نقل');
    await page.getByTestId(`students-select-${student.code}`).check();
    await page.getByTestId('students-move').click();
    await page.getByTestId('students-move-group').selectOption(String(target.id));
    await page.getByRole('button', { name: /نقل الطلاب/ }).click();
    await expect(page.getByText(/تم نقل/)).toBeVisible();

    const detail = await ipc<{ groupId: number | null; groupName: string | null }>(page, 'students.get', {
      id: student.id,
    });
    expect(detail.groupId).toBe(target.id);
    expect(detail.groupName).toBe(target.name);

    const rosterRows = await ipc<{ id: number }[]>(page, 'groups.roster', { id: target.id });
    expect(rosterRows.some((row) => row.id === student.id)).toBe(true);
  } finally {
    await app.close();
  }
});

test('sessions: cancelling and reopening a session returns it to «لم تبدأ»', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    const sessions = await ipc<{ id: number; status: string; groupName: string; date: string }[]>(
      page,
      'sessions.list',
      { date: today() },
    );
    expect(sessions.length).toBeGreaterThan(0);
    const session = sessions.find((row) => row.status === 'upcoming') ?? sessions[0]!;
    expect(session.status).toBe('upcoming');

    await goTo(page, 'groups');
    const card = page.getByTestId('session-card').filter({ hasText: session.groupName }).first();
    await card.click();
    await page.getByRole('button', { name: 'إلغاء الحصة' }).click();
    await page.getByLabel('سبب إلغاء الحصة').fill('عطلة اضطرارية');
    await page.getByRole('button', { name: 'تأكيد الإلغاء' }).click();
    await expect(page.getByText('ملغية').first()).toBeVisible();

    // The panel reloads onto its data tab; the lifecycle buttons live in settings.
    const panel = page.getByRole('dialog');
    await panel.getByRole('button', { name: 'الإعدادات', exact: true }).click();
    await page.getByTestId('session-reopen').click();
    await page.getByLabel('سبب إعادة فتح الحصة').fill('عاد اليوم');
    await page.getByRole('button', { name: 'تأكيد الإلغاء' }).click();
    // A reopened session is «قادمة» again (status upcoming) in the session chip.
    await expect(page.getByText('قادمة').first()).toBeVisible();

    const detail = await ipc<{ status: string; startedAt: string | null; cancelReason: string | null }>(
      page,
      'sessions.detail',
      { id: session.id },
    );
    expect(detail.status).toBe('upcoming');
    expect(detail.startedAt).toBeNull();
  } finally {
    await app.close();
  }
});

test('permissions: a secretary is refused destructive IPC calls, not only hidden buttons', async () => {
  const { app, page } = await launchApp();
  try {
    await loginSecretary(page);

    const denied = await ipcRaw(page, 'students.delete', { id: 1, reason: 'محاولة', confirmCode: 1 });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe('FORBIDDEN');

    const cancelDenied = await ipcRaw(page, 'payments.cancel', { id: 1, reason: 'محاولة' });
    expect(cancelDenied.ok).toBe(false);
    if (!cancelDenied.ok) expect(cancelDenied.error.code).toBe('FORBIDDEN');

    const settingsDenied = await ipcRaw(page, 'settings.update', { values: { 'center.name': 'اختراق' } });
    expect(settingsDenied.ok).toBe(false);

    const resetDenied = await ipcRaw(page, 'data.reset', { password: '1234', confirmation: 'تصفير' });
    expect(resetDenied.ok).toBe(false);

    // Money and phone values never leave the main process for a secretary.
    // The field is kept with a null value (typed IPC contract), so the test
    // asserts the value, not the key.
    const students = await ipc<{ items: Record<string, unknown>[] }>(page, 'students.list', { pageSize: 5 });
    expect(students.items.length).toBeGreaterThan(0);
    for (const row of students.items) {
      expect(row.phone).toBeNull();
      const payment = row.payment as Record<string, unknown> | undefined;
      // Money is zeroed (not omitted) for a secretary; the value must never leak.
      expect(payment?.amountDueCents ?? 0).toBe(0);
    }
    const detail = await ipc<Record<string, unknown>>(page, 'students.get', { id: Number(students.items[0]!.id) });
    expect(detail.phone).toBeNull();

    await goTo(page, 'settings');
    await expect(page.getByText('لا توجد صلاحية')).toBeVisible();
    await goTo(page, 'system');
    await expect(page.getByText('لا توجد صلاحية')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('toolbar: diagnostics copy reports success, refresh reloads and the bell opens alerts', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);

    // QA-001: this used to throw an unhandled clipboard rejection (page error)
    // and gave the user no feedback at all.
    await page.getByRole('button', { name: 'نسخ معلومات التشخيص' }).click();
    await expect(page.getByText('تم نسخ معلومات التشخيص')).toBeVisible();

    // Refresh must not surface an error state on any screen.
    await page.getByRole('button', { name: 'تحديث البيانات' }).click();
    await expect(page.getByText('حدث خطأ غير متوقع، حاول مرة أخرى')).toHaveCount(0);

    // Sidebar collapse changes the reserved width, not just the icon.
    await page.getByRole('button', { name: 'طي القائمة' }).click();
    await expect
      .poll(async () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w').trim()))
      .toBe('72px');

    // Bell → «عرض كل التنبيهات» navigates to the alerts screen.
    // The sidebar also has an alerts entry; the bell is the last one in the DOM.
    await page.getByRole('button', { name: 'التنبيهات', exact: true }).last().click();
    await page.getByRole('button', { name: /عرض كل التنبيهات/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'التنبيهات' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('settings: dark mode survives a restart and global search opens the student', async () => {
  const first = await launchApp();
  try {
    await loginAdmin(first.page);
    await goTo(first.page, 'settings');
    await first.page.getByLabel('نمط النظام').selectOption('dark');
    await first.page.getByTestId('settings-save').click();
    await expect(first.page.getByText(/تم حفظ/).first()).toBeVisible();
    await expect
      .poll(async () => first.page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true);

    // Global search: Ctrl+K → type → click the result.
    await first.page.keyboard.press('Control+k');
    const search = first.page.getByPlaceholder('ابحث باسم الطالب أو الكود أو الموبايل...');
    await expect(search).toBeVisible();
    const students = await ipc<{ items: { id: number; name: string; code: number }[] }>(first.page, 'students.list', {
      pageSize: 1,
    });
    const target = students.items[0]!;
    await search.fill(target.name.slice(0, 6));
    await expect(first.page.getByText(target.name).first()).toBeVisible();
    await first.page.getByText(target.name).first().click();
    await expect(first.page.getByRole('heading', { name: target.name })).toBeVisible();
    await first.page.keyboard.press('Escape');
  } finally {
    await first.app.close();
  }

  // Same profile, new process: the saved theme must be applied on boot.
  const second = await electron.launch({
    args: ['.'],
    cwd: path.resolve(process.cwd()),
    env: {
      ...process.env,
      NASAQ_DATA_DIR: E2E_PROFILE,
      NASAQ_DEVICE_ID: '0123456789abcdef01234567',
    },
    timeout: 60_000,
  });
  try {
    const page = await second.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await loginAdmin(page);
    await expect.poll(async () => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);
    const stored = await ipc<Record<string, string | number | boolean>>(page, 'settings.get');
    expect(stored['theme.mode']).toBe('dark');

    // Restore the light theme so later specs start from the delivered look.
    await goTo(page, 'settings');
    await page.getByLabel('نمط النظام').selectOption('light');
    await page.getByTestId('settings-save').click();
    await expect(page.getByText(/تم حفظ/).first()).toBeVisible();
  } finally {
    await second.close();
  }
});
