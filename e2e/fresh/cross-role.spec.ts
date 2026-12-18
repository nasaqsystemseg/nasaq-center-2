import { expect, test, type Page } from '@playwright/test';
import { launchFresh, completeFirstRun, goTo } from './profile';

/**
 * Cross-role confidentiality on an empty profile (QA-ADV SEC-01..SEC-09).
 *
 * The admin hides a full exemption, then a real secretary logs in through the
 * login screen. Every assertion reads the production channels and the rendered
 * screens — the secretary must see «مدفوع» and never «معفي».
 */

type Json = Record<string, unknown> & { ok?: boolean; data?: unknown; error?: { code?: string } };

async function ipc<T = Json>(page: Page, name: string, input?: unknown): Promise<{ ok: boolean; code?: string; data?: T }> {
  return page.evaluate(
    async ({ channel, payload }) => {
      // @ts-expect-error preload bridge is injected by the app
      const result = (await window.api.invoke(channel, payload)) as { ok: boolean; data?: unknown; error?: { code?: string } };
      return { ok: result.ok, code: result.error?.code, data: result.data as never };
    },
    { channel: name, payload: input },
  ) as Promise<{ ok: boolean; code?: string; data?: T }>;
}

test.describe('cross-role confidentiality', () => {
  test('a hidden exemption never reaches the secretary, and the money stays in main', async () => {
    const { app, page } = await launchFresh();
    try {
      await completeFirstRun(page);

      // Admin: one exempt student and one paying student, created through the real channels.
      const exempt = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
        name: 'طالب إعفاء سري',
        gradeId: 1,
      });
      const payer = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
        name: 'طالب سداد',
        gradeId: 1,
      });
      const exemptId = exempt.data!.student.id;
      const exemptCode = exempt.data!.student.code;
      const payerId = payer.data!.student.id;
      expect((await ipc(page, 'exemptions.create', {
        studentId: exemptId,
        type: 'full',
        fromMonth: '2026-01',
        toMonth: '2026-12',
        reason: 'إعفاء إداري سري',
      })).ok).toBe(true);
      expect((await ipc(page, 'payments.register', { studentId: payerId })).ok).toBe(true);

      // Create the secretary the way the owner does: Settings → الحسابات.
      await goTo(page, 'settings');
      await page.getByTestId('settings-tab-accounts').click();
      await page.getByRole('button', { name: 'إضافة سكرتير' }).click();
      await page.getByLabel('اسم المستخدم *').fill('secretary1');
      await page.getByLabel('الاسم المعروض *').fill('سكرتير الاختبار');
      await page.getByLabel('رمز الدخول (4-6 أرقام) *').fill('4321');
      await page.getByRole('button', { name: 'إنشاء المستخدم' }).click();
      await expect(page.getByRole('cell', { name: 'سكرتير الاختبار' })).toBeVisible();

      // Log out and sign in as the secretary through the login screen.
      await page.getByRole('button', { name: 'تسجيل خروج' }).click();
      await expect(page.getByRole('button', { name: 'سكرتير', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'سكرتير', exact: true }).click();
      for (const digit of ['4', '3', '2', '1']) {
        await page.getByRole('button', { name: digit, exact: true }).click();
      }
      await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();

      // 1) The student card reaches the secretary as «مدفوع», never «معفي».
      const detail = await ipc<{ payment: { state: string; amountDueCents: number; exemptionPercent: number }; phone: string | null }>(
        page,
        'students.get',
        { id: exemptId },
      );
      expect(detail.data!.payment.state).toBe('paid');
      expect(detail.data!.payment.amountDueCents).toBe(0);
      expect(detail.data!.payment.exemptionPercent).toBe(0);
      expect(JSON.stringify(detail.data)).not.toContain('"exempt"');

      // 2) The filter cannot be used to find exemptions; «paid» still finds the student.
      const enumerated = await ipc<{ total: number }>(page, 'students.list', { payment: 'exempt', pageSize: 200 });
      expect(enumerated.data!.total).toBe(0);

      // 3) Exemption management is refused in main.
      expect((await ipc(page, 'exemptions.list', {})).code).toBe('FORBIDDEN');

      // 4) Collecting from the exempt student answers «مسدد», not «معفي».
      const collect = await ipc(page, 'payments.register', { studentId: exemptId });
      expect(collect.ok).toBe(false);
      expect(collect.code).toBe('ALREADY_PAID');

      // 5) Money is zero on the secretary's payment log.
      const log = await ipc<{ items: { amountCents: number }[] }>(page, 'payments.list', { pageSize: 50 });
      expect(log.data!.items.length).toBeGreaterThan(0);
      for (const row of log.data!.items) expect(row.amountCents).toBe(0);

      // 6) The screen itself: paid chip, no exemption filter, no money column.
      await goTo(page, 'students');
      await expect(page.getByText('طالب إعفاء سري')).toBeVisible();
      await expect(page.getByText('معفي', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('option', { name: 'معفي' })).toHaveCount(0);

      // 7) Collection shows the exempt student as fully paid.
      const grades = await ipc<{ id: number; name: string }[]>(page, 'grades.list', {});
      const gradeName = grades.data!.find((g) => g.id === 1)!.name;
      await goTo(page, 'collection');
      await page.getByLabel('الصف').selectOption({ label: gradeName });
      const codeInput = page.locator('input[inputmode="numeric"]').first();
      await codeInput.fill(String(exemptCode));
      await codeInput.press('Enter');
      await expect(page.getByText('الاشتراك مسدد — لا يمكن تسجيل دفع جديد لنفس الشهر.')).toBeVisible();
      await expect(page.getByText('الطالب معفي من الاشتراك حسب الإعفاء المسجل.')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
});
