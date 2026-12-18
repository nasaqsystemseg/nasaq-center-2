import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { launchFresh, completeFirstRun, goTo, PROFILE } from './profile';

/**
 * Alerts end to end on a real profile: the student misses a session, comes back
 * the next one, and both accounts read the same feed. The read state must stay
 * private to the account that dismissed it.
 *
 * The setup uses the production channels (a group on Saturday, one student, two
 * sessions a week apart); the assertions read the rendered screens.
 */

async function ipc<T = unknown>(page: Page, name: string, input?: unknown): Promise<{ ok: boolean; code?: string; data: T }> {
  return page.evaluate(
    async ({ channel, payload }) => {
      // @ts-expect-error preload bridge is injected by the app
      const result = (await window.api.invoke(channel, payload)) as { ok: boolean; data?: unknown; error?: { code?: string } };
      return { ok: result.ok, code: result.error?.code, data: result.data as never };
    },
    { channel: name, payload: input },
  ) as Promise<{ ok: boolean; code?: string; data: T }>;
}

function daysAgo(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00`);
  value.setDate(value.getDate() - days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

test('a returned student without a makeup reaches both accounts, and the read state stays private', async () => {
  const { app, page } = await launchFresh();
  try {
    await completeFirstRun(page, 'سنتر التنبيهات');

    const today = (await ipc<{ date: string }>(page, 'dashboard.get')).data.date;
    const previous = daysAgo(today, 7);

    // The group must meet TODAY, otherwise no session exists for the return.
    const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const todayWeekday = weekdays[new Date(`${today}T00:00:00`).getDay()]!;
    const group = await ipc<{ id: number; name: string }>(page, 'groups.create', {
      name: 'مجموعة السبت',
      gradeId: 1,
      days: [todayWeekday],
      startTime: '09:00',
      endTime: '11:00',
      capacity: 20,
    });
    expect(group.ok).toBe(true);
    const groupId = group.data.id;

    const created = await ipc<{ student: { id: number; code: number } }>(page, 'students.create', {
      name: 'أحمد محمد علي',
      gradeId: 1,
      groupId,
    });
    expect(created.ok).toBe(true);
    const code = created.data.student.code;

    // Previous Saturday: the group's session runs and nobody registers → the
    // student is absent. The group was created today, so the past session is
    // added explicitly (a calendar day cannot be generated before the group).
    const missedSession = await ipc<{ id: number }>(page, 'sessions.extra', {
      kind: 'extra_linked',
      groupId,
      date: previous,
    });
    expect(missedSession.ok, JSON.stringify(missedSession)).toBe(true);
    expect((await ipc(page, 'sessions.start', { id: missedSession.data.id })).ok).toBe(true);
    expect((await ipc(page, 'sessions.end', { id: missedSession.data.id })).ok).toBe(true);
    const absences = await ipc<{ id: number }[]>(page, 'sessions.list', { date: previous });
    expect(absences.ok).toBe(true);

    // Today: the student attends, with no makeup for the missed session.
    const todaySessions = await ipc<{ id: number; groupName: string }[]>(page, 'sessions.list', { date: today });
    const current = todaySessions.data.find((s) => s.groupName === 'مجموعة السبت')!;
    const registered = await ipc(page, 'attendance.register', { sessionId: current.id, code });
    expect(registered.ok, JSON.stringify(registered)).toBe(true);

    const feed = await ipc<{ items: { id: string; message: string; read: boolean }[]; unread: number; total: number }>(
      page,
      'alerts.list',
      { limit: 100 },
    );
    const returned = feed.data.items.find((a) => a.id.startsWith('returned-'));
    expect(returned).toBeTruthy();
    expect(returned!.message).toContain('مجموعة السبت');
    expect(returned!.message).toContain('تعويض');

    // The screen shows it, and the bell counts it as unread.
    await goTo(page, 'alerts');
    await expect(page.getByText('حضر بعد غياب', { exact: false })).toBeVisible();
    await expect(page.getByText(/غير مقروء/)).toBeVisible();

    // Dismiss everything as the admin.
    await page.getByTestId('alerts-mark-all').click();
    await expect(page.getByTestId('alerts-mark-all')).toBeDisabled();
    const adminFeed = await ipc<{ unread: number }>(page, 'alerts.list', { limit: 100 });
    expect(adminFeed.data.unread).toBe(0);

    // The secretary is created the way the owner does it, then signs in.
    await goTo(page, 'settings');
    await page.getByTestId('settings-tab-accounts').click();
    await page.getByRole('button', { name: 'إضافة سكرتير' }).click();
    await page.getByLabel('اسم المستخدم *').fill('secretary2');
    await page.getByLabel('الاسم المعروض *').fill('سكرتير التنبيهات');
    await page.getByLabel('رمز الدخول (4-6 أرقام) *').fill('1234');
    await page.getByRole('button', { name: 'إنشاء المستخدم' }).click();
    await expect(page.getByRole('cell', { name: 'سكرتير التنبيهات' })).toBeVisible();

    await page.getByRole('button', { name: 'تسجيل خروج' }).click();
    await page.getByRole('button', { name: 'سكرتير', exact: true }).click();
    for (const digit of ['1', '2', '3', '4']) await page.getByRole('button', { name: digit, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();

    // The same alert is still unread for the secretary: the admin's dismissal
    // never touches another account, and the message text is identical.
    const secretaryFeed = await ipc<{ items: { id: string; message: string; read: boolean }[]; unread: number }>(
      page,
      'alerts.list',
      { limit: 100 },
    );
    const secretaryReturned = secretaryFeed.data.items.find((a) => a.id.startsWith('returned-'));
    expect(secretaryReturned?.message).toBe(returned!.message);
    expect(secretaryReturned?.read).toBe(false);
    expect(secretaryFeed.data.unread).toBeGreaterThan(0);

    await goTo(page, 'alerts');
    await expect(page.getByText('حضر بعد غياب', { exact: false })).toBeVisible();

    // Back to the admin: his dismissal is still there, so the bell shows no
    // unread badge, and the alert row itself is still in the feed.
    await page.getByRole('button', { name: 'تسجيل خروج' }).click();
    await expect(page.getByRole('heading', { name: 'أهلًا بعودتك' })).toBeVisible();
    await page.getByRole('button', { name: 'أدمن', exact: true }).click();
    await page.getByLabel('اسم المستخدم').fill('freshadmin');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('fresh-2026');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();

    const adminAgain = await ipc<{ items: { id: string; read: boolean }[]; unread: number }>(page, 'alerts.list', {
      limit: 200,
    });
    expect(adminAgain.data.unread).toBe(0);
    expect(adminAgain.data.items.find((a) => a.id === returned!.id)!.read).toBe(true);

    // The bell says «لا جديد»: the badge only counts unread alerts.
    await page.getByLabel('التنبيهات').click();
    await expect(page.getByText('لا جديد')).toBeVisible();
    await expect(page.getByText('غير مقروء')).toHaveCount(0);
    await page.locator('div.fixed.inset-0').first().click();

    // Repeating the operation never duplicates the alert.
    await goTo(page, 'alerts');
    const ids = await page.evaluate(async () => {
      // @ts-expect-error preload bridge is injected by the app
      const res = (await window.api.invoke('alerts.list', { limit: 200 })) as { data: { items: { id: string }[] } };
      return res.data.items.map((row) => row.id);
    });
    expect(new Set(ids).size).toBe(ids.length);
  } finally {
    await app.close();
  }

  // Restart on the same profile: the dismissal and the alert must both survive.
  const restarted = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: { ...process.env, NASAQ_DATA_DIR: PROFILE, NASAQ_DEVICE_ID: '0123456789abcdef01234567' },
    timeout: 60_000,
  });
  try {
    const page = await restarted.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: 'أهلًا بعودتك' })).toBeVisible();
    await page.getByRole('button', { name: 'أدمن', exact: true }).click();
    await page.getByLabel('اسم المستخدم').fill('freshadmin');
    await page.getByLabel('كلمة المرور', { exact: true }).fill('fresh-2026');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'الرئيسية' })).toBeVisible();

    const afterRestart = await ipc<{ items: { id: string; read: boolean }[]; unread: number }>(page, 'alerts.list', {
      limit: 200,
    });
    expect(afterRestart.data.unread).toBe(0);
    const row = afterRestart.data.items.find((a) => a.id.startsWith('returned-'));
    expect(row).toBeTruthy();
    expect(row!.read).toBe(true);
  } finally {
    await restarted.close();
  }
});
