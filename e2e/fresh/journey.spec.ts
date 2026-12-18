import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { completeFirstRun, goTo, launchFresh } from './profile';

/**
 * T-100 — the empty-profile journey.
 *
 * This is the safety net for Phase 7: everything a real center does on its
 * first day must be reachable through the UI. It starts from a brand-new
 * profile (no demo data) and is expected to fail until the missing screens of
 * T-101..T-105 exist. It must never import the seeded demo helpers.
 */
test('a new center can operate a full day from an empty profile', async () => {
  const { app, page } = await launchFresh();

  try {
    await completeFirstRun(page);

    // 1. Grades and prices (Settings → Collection).
    await goTo(page, 'settings');
    await page.getByTestId('settings-tab-collection').click();
    await page.getByTestId('grade-add').click();
    await page.getByTestId('grade-name').fill('الأول الثانوي');
    await page.getByTestId('grade-short').fill('أ ث');
    await page.getByTestId('grade-subscription-price').fill('250');
    await page.getByTestId('grade-session-price').fill('40');
    await page.getByTestId('grade-save').click();
    // Anchored so it cannot also match the seeded default «الصف الأول الثانوي».
    await expect(page.getByTestId('grade-row').filter({ hasText: /^الأول الثانوي/ })).toBeVisible();

    // 1b. Collect from the registration month so the first payment is due today.
    await page.getByLabel('بدء الاستحقاق بعد يوم').fill('28');
    await page.getByTestId('settings-save').click();
    await expect(page.getByText(/تم حفظ/)).toBeVisible();

    // 1c. The seeded weekly off-day suppresses today's session when the suite
    // runs on that weekday (Friday by default). The journey needs a session
    // today, so clear every off-day before creating the group.
    await page.getByTestId('settings-tab-general').click();
    for (const day of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
      const chip = page.getByTestId(`off-day-${day}`);
      if ((await chip.getAttribute('aria-pressed')) === 'true') await chip.click();
    }
    await page.getByTestId('settings-save').click();
    await expect(page.getByText(/تم حفظ/).first()).toBeVisible();

    // 2. Create a group that meets every day so today has a session.
    await goTo(page, 'groups');
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('مجموعة الاختبار');
    await page.getByTestId('group-grade').selectOption({ label: 'الأول الثانوي' });
    for (const day of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
      await page.getByTestId(`group-day-${day}`).click();
    }
    await page.getByTestId('group-start').fill('14:00');
    await page.getByTestId('group-end').fill('16:00');
    await page.getByTestId('group-capacity').fill('20');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-row').filter({ hasText: 'مجموعة الاختبار' })).toBeVisible();

    // 2b. Edit the group template from the manager and keep the row in sync.
    await page.getByTestId('group-row').filter({ hasText: 'مجموعة الاختبار' }).getByRole('button', { name: 'تعديل' }).click();
    await page.getByTestId('group-end').fill('17:00');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-row').filter({ hasText: 'مجموعة الاختبار' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 3. Create the secretary account.
    await goTo(page, 'settings');
    await page.getByTestId('settings-tab-accounts').click();
    await page.getByRole('button', { name: 'إضافة سكرتير' }).click();
    await page.getByLabel('اسم المستخدم *').fill('secretary1');
    await page.getByLabel('الاسم المعروض *').fill('سكرتير الاختبار');
    await page.getByLabel('رمز الدخول (4-6 أرقام) *').fill('4321');
    await page.getByRole('button', { name: 'إنشاء المستخدم' }).click();
    await expect(page.getByRole('cell', { name: /سكرتير الاختبار/ })).toBeVisible();

    // 4. Register a student in the group.
    await goTo(page, 'students');
    await page.getByRole('button', { name: 'إضافة طالب', exact: true }).click();
    await page.getByLabel('اسم الطالب').fill('طالب الاختبار');
    await page.getByLabel('الصف الدراسي').selectOption({ label: 'الأول الثانوي' });
    const groupSelect = page.getByRole('dialog').getByLabel('المجموعة');
    const groupValue = await groupSelect.locator('option', { hasText: 'مجموعة الاختبار' }).getAttribute('value');
    await groupSelect.selectOption(groupValue!);
    await page.getByRole('button', { name: 'إضافة الطالب' }).click();
    await expect(page.getByText('طالب الاختبار').first()).toBeVisible();
    await expect(page.getByText('1001').first()).toBeVisible();

    // 4b. Student photo (T-113): a picked 600×400 PNG is decoded in main,
    // downscaled to 512 px and shown on the list, the panel and the attendance
    // card; without a photo the initials avatar stays.
    await page.keyboard.press('Escape');
    const photoPng = new PNG({ width: 600, height: 400 });
    for (let i = 0; i < photoPng.data.length; i += 4) {
      photoPng.data[i] = 40;
      photoPng.data[i + 1] = 120;
      photoPng.data[i + 2] = 200;
      photoPng.data[i + 3] = 255;
    }
    const photoBuffer = PNG.sync.write(photoPng);
    await page
      .getByRole('row', { name: /طالب الاختبار/ })
      .getByRole('button', { name: 'تعديل' })
      .click();
    await page.getByTestId('student-photo-input').setInputFiles({ name: 'student.png', mimeType: 'image/png', buffer: photoBuffer });
    await expect(page.getByTestId('student-photo-preview')).toBeVisible();
    await page.getByRole('button', { name: 'حفظ التعديلات' }).click();
    const listAvatar = page.getByTestId('student-avatar-img').first();
    await expect(listAvatar).toBeVisible();
    expect(await listAvatar.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeLessThanOrEqual(512);
    await page.getByRole('row', { name: /طالب الاختبار/ }).click();
    await expect(page.getByTestId('panel-photo-img')).toBeVisible();
    await page.keyboard.press('Escape');

    // 5. Start today's session from the Groups screen.
    await goTo(page, 'groups');
    await page.getByTestId('session-card').filter({ hasText: 'مجموعة الاختبار' }).first().click();
    await page.getByRole('button', { name: 'بدء الحصة' }).click();
    await expect(page.getByText('شغالة دلوقت').first()).toBeVisible();

    // 6. Register attendance.
    await goTo(page, 'attendance');
    const attendanceCode = page.locator('input[inputmode="numeric"]').first();
    await attendanceCode.fill('1001');
    await attendanceCode.press('Enter');
    await expect(page.getByText('طالب الاختبار').first()).toBeVisible();
    await expect(page.getByTestId('attendance-photo-img')).toBeVisible();
    await page.getByRole('button', { name: 'تسجيل حضور' }).click();
    await expect(page.getByText('آخر تسجيل', { exact: true })).toBeVisible();

    // 6a. A session note (what was explained / homework) saves from the
    // attendance screen and later raises the document icon in the archive.
    await page.getByTestId('session-note-input').fill('شرح الوحدة الأولى — واجب صفحة 12');
    await page.getByTestId('session-note-save').click();
    await expect(page.getByText('تم حفظ ملاحظة الحصة').last()).toBeVisible();

    // 6b. The student panel carries the «حالة الطالب في هذه الحصة» chip (T-115).
    await page.getByTestId('attendance-roster-1001').click();
    await expect(page.getByTestId('panel-session-status')).toContainText('حالة الطالب في هذه الحصة: حضر');
    await page.keyboard.press('Escape');

    // 7. Collect the subscription.
    await goTo(page, 'collection');
    await page.getByLabel('الصف').selectOption({ label: 'الأول الثانوي' });
    const paymentCode = page.locator('input[inputmode="numeric"]').first();
    await paymentCode.fill('1001');
    await paymentCode.press('Enter');
    await expect(page.getByText('طالب الاختبار').first()).toBeVisible();
    await page.getByRole('button', { name: 'تسجيل دفع' }).click();
    await expect(page.getByText(/آخر إيصال/)).toBeVisible();
    // The grade price entered in step 1 (250 ج.م) is the amount charged.
    await expect(page.getByText('250 ج.م').first()).toBeVisible();


    // 8. End the session.
    await goTo(page, 'groups');
    await page.getByTestId('session-card').filter({ hasText: 'مجموعة الاختبار' }).first().click();
    await page.getByRole('button', { name: 'إنهاء الحصة' }).click();
    await page.getByRole('button', { name: 'إنهاء الحصة', exact: true }).last().click();
    await expect(page.getByText('منتهية').first()).toBeVisible();

    // 9. The finished session is visible in the archive; earlier days of the
    // month appear with the grey «0 حصص» dot (T-115).
    await goTo(page, 'archive');
    await expect(page.getByText('مجموعة الاختبار').first()).toBeVisible();
    // The session note is shown in the day details and marks the day in the list.
    await expect(page.getByTestId('archive-session-note')).toContainText('شرح الوحدة الأولى — واجب صفحة 12');
    await expect(page.getByTestId('archive-day-notes').first()).toBeVisible();
    // A day without sessions gets the faded grey dot. On the 1st of a month the
    // current month has no earlier day, so look at the newest earlier month and
    // then return — the check holds on every run date instead of only mid-month.
    const monthSelect = page.getByTestId('archive-month');
    const currentMonth = await monthSelect.inputValue();
    const earlierMonth = await monthSelect
      .locator('option')
      .evaluateAll(
        (options, current) => options.map((option) => (option as HTMLOptionElement).value).find((value) => value !== current) ?? null,
        currentMonth,
      );
    expect(earlierMonth).not.toBeNull();
    await monthSelect.selectOption(earlierMonth!);
    await expect(page.locator('[data-testid^="archive-day-"][data-empty="true"]').first()).toBeVisible();
    await monthSelect.selectOption(currentMonth);
    // Selecting a month opens its first day, not today, so pick today's cell
    // back before expecting today's finished session.
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await page.getByTestId(`archive-day-${todayKey}`).click();
    await expect(page.getByText('مجموعة الاختبار').first()).toBeVisible();

    // 10. Edit mode on the finished session: change a status.
    await page.getByTestId('archive-edit-toggle').click();
    await expect(page.getByText(/وضع التعديل — جميع التعديلات مسجلة/)).toBeVisible();
    await page.getByRole('button', { name: 'إجراءات طالب الاختبار' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'غائب', exact: true }).click();
    await expect(page.getByText('غاب', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'إجراءات طالب الاختبار' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'حاضر', exact: true }).click();
    await expect(page.getByText('حضر', { exact: true }).first()).toBeVisible();
    // The edited day turns orange in the archive list (T-115).
    await expect(page.locator('[data-testid^="archive-day-"][data-status="edited"]').first()).toBeVisible();

    // 11. Cancel the registration with a mandatory reason (admin only).
    await page.getByRole('button', { name: 'إجراءات طالب الاختبار' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'إلغاء التسجيل', exact: true }).click();
    await page.getByTestId('attendance-cancel-reason').fill('سُجل بالخطأ');
    await page.getByTestId('attendance-cancel-confirm').click();
    await expect(page.getByText('ملغي', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/ألغاه/)).toBeVisible();
    // A cancellation is an edit, not a note: the document icon came from the
    // session note written in step 6a, not from the cancellation reason.
    await expect(page.getByTestId('archive-session-note')).toContainText('شرح الوحدة الأولى');

    // 12. Add the registration back and see the edit trail.
    await page.getByTestId('archive-add-open').click();
    await page.getByTestId('attendance-add-search').fill('طالب الاختبار');
    await page.getByRole('dialog').getByText('طالب الاختبار').first().click();
    await page.getByTestId('attendance-add-confirm').click();
    await expect(page.getByText('حضر', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/تم تسجيل \d+ تعديلًا/)).toBeVisible();

    // 13. Register a full exemption from the student panel (admin only).
    await goTo(page, 'students');
    await page.getByRole('row', { name: /طالب الاختبار/ }).click();
    await page.getByRole('dialog').getByRole('tab', { name: 'المدفوعات', exact: true }).click();
    await page.getByTestId('exemption-open').click();
    await page.getByTestId('exemption-reason').fill('حالة اجتماعية');
    await page.getByTestId('exemption-save').click();
    await expect(page.getByText('تم تسجيل الإعفاء')).toBeVisible();
    await expect(page.getByText(/الطالب معفي من الاشتراك حاليًا/)).toBeVisible();
    await expect(page.getByText('إعفاء كامل', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('row', { name: /طالب الاختبار/ }).getByText('معفي')).toBeVisible();

    // 14. The secretary never sees exemptions anywhere; the student reads as paid.
    await page.getByRole('button', { name: 'تسجيل خروج' }).click();
    for (const digit of ['4', '3', '2', '1']) {
      await page.getByRole('button', { name: digit, exact: true }).click();
    }
    // The shell restores the last route, so wait for the secretary identity instead.
    await expect(page.getByText('سكرتير الاختبار').first()).toBeVisible();
    await goTo(page, 'students');
    await expect(page.getByRole('row', { name: /طالب الاختبار/ }).getByText('مدفوع')).toBeVisible();
    await page.getByRole('row', { name: /طالب الاختبار/ }).click();
    await page.getByRole('dialog').getByRole('tab', { name: 'المدفوعات', exact: true }).click();
    await expect(page.getByTestId('exemption-open')).toHaveCount(0);
    await expect(page.getByText('الإعفاءات', { exact: true })).toHaveCount(0);

    // 15. Back as admin: cancel the exemption with a mandatory reason.
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'تسجيل خروج' }).click();
    await page.getByRole('button', { name: 'أدمن' }).click();
    await page.getByLabel('اسم المستخدم').fill('freshadmin');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('fresh-2026');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(page.getByText('مدير الاختبار').first()).toBeVisible();
    await goTo(page, 'students');
    await page.getByRole('row', { name: /طالب الاختبار/ }).click();
    await page.getByRole('dialog').getByRole('tab', { name: 'المدفوعات', exact: true }).click();
    await page.getByTestId('exemption-cancel').click();
    await page.getByLabel('سبب الإلغاء').fill('تحسنت الحالة');
    await page.getByRole('button', { name: 'تأكيد الإلغاء' }).click();
    await expect(page.getByText('تم إلغاء الإعفاء')).toBeVisible();
    await expect(page.getByText('ملغي', { exact: true })).toBeVisible();

    // 16. Manage expense categories: add, rename, reorder and deactivate.
    await goTo(page, 'expenses');
    await page.getByTestId('expense-cat-open').click();
    await page.getByTestId('expense-cat-name').fill('صيانة');
    await page.getByTestId('expense-cat-add').click();
    const newCategory = page.getByTestId('expense-cat-row').filter({ hasText: 'صيانة' });
    await expect(newCategory).toBeVisible();
    const categoryCount = await page.getByTestId('expense-cat-row').count();
    await newCategory.getByRole('button', { name: 'رفع صيانة' }).click();
    // One step up from the last position.
    await expect(page.getByTestId('expense-cat-row').nth(categoryCount - 2)).toContainText('صيانة');
    await newCategory.getByRole('button', { name: 'تعديل صيانة' }).click();
    await page.getByTestId('expense-cat-rename-input').fill('صيانة دورية');
    await page.getByTestId('expense-cat-save').click();
    const renamedCategory = page.getByTestId('expense-cat-row').filter({ hasText: 'صيانة دورية' });
    await expect(renamedCategory).toBeVisible();
    await renamedCategory.getByTestId('expense-cat-toggle').click();
    await expect(renamedCategory.getByRole('button', { name: 'تفعيل صيانة دورية' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 17. Pause and resume a student with a mandatory reason.
    await goTo(page, 'students');
    const studentRow = page.getByRole('row', { name: /طالب الاختبار/ });
    await studentRow.getByTestId('student-menu').click();
    await page.getByTestId('student-pause').click();
    await page.getByLabel('السبب').fill('سفر مؤقت');
    await page.getByRole('button', { name: 'إيقاف الطالب', exact: true }).click();
    await expect(page.getByText('تم إيقاف الطالب')).toBeVisible();
    // The default filter hides paused students, so switch to the paused list.
    await page.getByLabel('الحالة').selectOption({ label: 'موقوف' });
    await expect(studentRow.getByText('موقوف').first()).toBeVisible();
    await studentRow.getByTestId('student-menu').click();
    await page.getByTestId('student-resume').click();
    await page.getByLabel('السبب').fill('عاد من السفر');
    await page.getByRole('button', { name: 'تفعيل الطالب', exact: true }).click();
    await expect(page.getByText('تم تفعيل الطالب')).toBeVisible();
    await page.getByLabel('الحالة').selectOption({ label: 'نشط' });

    // 18. Deactivate a handout category and cascade back to active.
    await goTo(page, 'handouts');
    await page.getByRole('tab', { name: 'إدارة المذكرات' }).click();
    await page.getByTestId('handout-cat-toggle').first().click();
    await expect(page.getByText('تم إيقاف التصنيف ومذكراته')).toBeVisible();
    await page.getByTestId('handout-cat-toggle').first().click();
    await expect(page.getByText('تم تفعيل التصنيف')).toBeVisible();

    // 19. Reserve a handout with a 20% deposit, see the remaining balance and cancel the reservation.
    await goTo(page, 'settings');
    await page.getByTestId('settings-tab-collection').click();
    await page.getByLabel('نمط حجز المذكرة').selectOption('deposit');
    await page.getByTestId('settings-save').click();
    await expect(page.getByText(/تم حفظ/)).toBeVisible();
    await page.getByTestId('settings-tab-handouts').click();
    await page.getByTestId('handout-deposit-type').selectOption('percent');
    await page.getByTestId('handout-deposit-percent').fill('20');
    await page.getByTestId('settings-save').click();
    await expect(page.getByText(/تم حفظ/).first()).toBeVisible();

    await goTo(page, 'handouts');
    await page.getByRole('button', { name: 'إضافة مذكرة' }).click();
    await page.getByLabel('اسم المذكرة *').fill('ملزمة الاختبار');
    await page.getByLabel('الصف *').selectOption({ label: 'الأول الثانوي' });
    await page.getByLabel('السعر *').fill('100');
    await page.getByLabel('التصنيف *').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'تسجيل', exact: true }).click();
    await expect(page.getByText('تمت إضافة المذكرة')).toBeVisible();
    await page.getByRole('tab', { name: 'إدارة المذكرات' }).click();
    await expect(page.getByText('ملزمة الاختبار').first()).toBeVisible();

    await goTo(page, 'collection');
    await page.getByLabel('الصف').selectOption({ label: 'الأول الثانوي' });
    const depositCode = page.locator('input[inputmode="numeric"]').first();
    await depositCode.fill('1001');
    await depositCode.press('Enter');
    await expect(page.getByText('طالب الاختبار').first()).toBeVisible();
    // The operation buttons live beside the keypad by default (owner report 7),
    // so they are pressed directly instead of the old «عمليات أخرى» dropdown.
    const ops = page.getByTestId('collection-operation-buttons');
    await ops.getByRole('button', { name: 'حجز مذكرة' }).click();
    const handoutDialog = page.getByRole('dialog').filter({ hasText: 'حجز بعربون' });
    const handoutSelect = handoutDialog.getByLabel('المذكرة');
    const handoutValue = await handoutSelect.locator('option', { hasText: 'ملزمة الاختبار' }).getAttribute('value');
    await handoutSelect.selectOption(handoutValue!);
    await expect(handoutDialog.getByText(/يُحصَّل عربون/)).toBeVisible();
    await expect(handoutDialog.getByText('20 ج.م').first()).toBeVisible();
    await handoutDialog.getByRole('button', { name: 'حجز بعربون' }).click();
    await expect(page.getByText('تم حجز المذكرة').first()).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'تم', exact: true }).click();

    // The deposit is paid, so the pay dialog shows the remaining 80 ج.م and the admin can cancel.
    await ops.getByRole('button', { name: 'دفع مذكرة' }).click();
    const payDialog = page.getByRole('dialog').filter({ hasText: 'دفع مذكرة' });
    const paySelect = payDialog.getByLabel('المذكرة');
    const payValue = await paySelect.locator('option', { hasText: 'ملزمة الاختبار' }).getAttribute('value');
    await paySelect.selectOption(payValue!);
    await expect(payDialog.getByText('80 ج.م').first()).toBeVisible();
    await payDialog.getByTestId('handout-cancel').click();
    await page.getByLabel('سبب الإلغاء').fill('الطالب لم يعد يحتاجها');
    await page.getByRole('dialog').last().getByRole('button', { name: 'إلغاء الحجز' }).click();
    await expect(page.getByText('تم إلغاء الحجز')).toBeVisible();

    // 20. Backups: create two snapshots and delete the older one from the list.
    await goTo(page, 'system');
    await page.getByRole('button', { name: 'إنشاء نسخة احتياطية الآن' }).click();
    await expect(page.getByText('تم إنشاء نسخة احتياطية')).toBeVisible();
    await page.getByRole('button', { name: 'إنشاء نسخة احتياطية الآن' }).click();
    await page.getByTestId('backups-open').click();
    const backupRows = await page.getByTestId('backup-row').count();
    expect(backupRows).toBeGreaterThanOrEqual(2);
    await page.getByTestId('backup-delete').first().click();
    await page.getByRole('button', { name: 'حذف النسخة' }).click();
    await expect(page.getByText('تم حذف النسخة الاحتياطية')).toBeVisible();
    await expect(page.getByTestId('backup-row')).toHaveCount(backupRows - 1);

    // 21. Excel import (T-066): the menu item is live and the preview validates
    // every row before anything is written. The imported student can then be
    // registered in today's (already finished) session, so the import produces
    // real students and not just rows in a table.
    await goTo(page, 'students');
    await page.getByRole('button', { name: 'خيارات الإضافة' }).click();
    await page.getByTestId('students-import-open').click();
    const importCsv = [
      'الاسم,الموبايل,الصف,المجموعة,ملاحظات,تاريخ التسجيل',
      'طالب مستورد الأول,01011112222,الأول الثانوي,مجموعة الاختبار,,',
      'طالب مستورد الثاني,,الأول الثانوي,,,',
    ].join(String.fromCharCode(10));
    await page.getByTestId('students-import-file').setInputFiles({
      name: 'students.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(importCsv, 'utf8'),
    });
    await expect(page.getByTestId('students-import-preview')).toContainText('طالب مستورد الأول');
    await expect(page.getByTestId('students-import-preview')).toContainText('طالب مستورد الثاني');
    await page.getByTestId('students-import-commit').click();
    await expect(page.getByText(/تم استيراد 2 طالب/)).toBeVisible();
    await page.getByPlaceholder(/ابحث بالاسم/).fill('طالب مستورد');
    await expect(page.getByRole('cell', { name: 'طالب مستورد الأول', exact: true })).toBeVisible();

    // 21b. Two months in ONE receipt from the payment dialog (B-A, phase 9):
    // the imported student has paid nothing, so the receipt covers the current
    // and the next month. The 1.3.0 code wrote the request id on every row with
    // a unique index, so the second row aborted the whole receipt.
    await page.getByRole('row', { name: /طالب مستورد الأول/ }).click();
    await page.getByRole('dialog').getByRole('tab', { name: 'المدفوعات', exact: true }).click();
    await page.getByRole('button', { name: 'تسجيل دفعة جديدة' }).click();
    const monthPay = page.getByRole('dialog').filter({ hasText: 'تسجيل دفعة اشتراك' });
    await expect(monthPay).toBeVisible();
    await monthPay.getByTestId('payment-months').getByRole('button', { name: '+' }).click();
    await monthPay.getByRole('button', { name: 'تسجيل الدفع' }).click();
    // The dialog title changes to «تم تسجيل الدفع» on success, so assert on the
    // page: the success card carries the receipt number and the months of the
    // receipt, which only exists when BOTH rows were written together.
    await expect(page.getByText('تم تسجيل الدفعة بنجاح')).toBeVisible();
    await expect(page.getByText(/رقم الإيصال #\d+/)).toBeVisible();
    await expect(page.getByText(/الأشهر:/)).toBeVisible();
    const paidDialog = page.getByRole('dialog').filter({ hasText: 'تم تسجيل الدفع' });
    // The footer confirm is disabled once the receipt exists; close from the card
    // (the panel also has an aria-label «إغلاق» close button).
    await paidDialog.getByRole('button', { name: 'إغلاق', exact: true }).last().click();
    await expect(page.getByText('تم تسجيل الدفعة')).toBeVisible();
    await page.keyboard.press('Escape');

    await goTo(page, 'attendance');
    await page.getByTestId('attendance-add-open').click();
    const addDialog = page.getByRole('dialog').filter({ hasText: 'إضافة تسجيل' });
    await expect(addDialog).toBeVisible();
    await addDialog.getByTestId('attendance-add-search').fill('1002');
    // The confirm button enables once the typed code is valid; waiting on it
    // avoids racing the dialog's first render after the screen reload.
    await expect(page.getByTestId('attendance-add-confirm')).toBeEnabled();
    await page.getByTestId('attendance-add-confirm').click();
    await expect(page.getByText(/تمت إضافة تسجيل/)).toBeVisible();

    // 22. Analytics (T-111): the debounced refresh has already written the
    // stored tables after this day's writes, so the screen shows its automatic
    // update stamp without pressing «إعادة حساب».
    await goTo(page, 'performance');
    await expect(page.getByRole('heading', { name: 'الأداء', exact: true })).toBeVisible();
    await expect(page.getByTestId('analytics-updated-at')).toContainText('تحديث تلقائي للتحليلات');

    // 23. Settings export/import (T-114): export writes a JSON file, a file from
    // another installation is previewed as a diff, applied with the admin
    // password, and lands in the change log as one operation.
    await goTo(page, 'settings');
    await page.getByTestId('settings-export').click();
    await expect(page.getByText(/تم حفظ \d+ إعداد في: nasaq-settings-/)).toBeVisible();

    const settingsFile = JSON.stringify({
      format: 'nasaq-settings',
      version: 1,
      exportedAt: '2026-01-20T10:00:00.000Z',
      centerName: 'سنتر آخر',
      settings: { 'center.name': 'سنتر مستورد', 'collection.graceDays': 10 },
    });
    await page.getByTestId('settings-import').click();
    await page.getByTestId('settings-import-file').setInputFiles({
      name: 'nasaq-settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(settingsFile, 'utf8'),
    });
    const preview = page.getByTestId('settings-import-preview');
    await expect(preview).toContainText('اسم السنتر');
    await expect(preview).toContainText('سنتر مستورد');
    await expect(preview).toContainText('فترة السماح');
    await page.getByTestId('settings-import-password').fill('fresh-2026');
    await page.getByTestId('settings-import-commit').click();
    await expect(page.getByText('تم تطبيق 2 إعداد من الملف')).toBeVisible();
    await expect(page.getByTestId('settings-last-change')).toContainText('استيراد إعدادات');
    await page.getByTestId('settings-changelog').click();
    await expect(page.getByTestId('settings-changelog-list')).toContainText('استيراد إعدادات');
    await page.keyboard.press('Escape');
  } finally {
    await app.close();
  }
});
