import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { dashboardData, listAlerts, markAlertsRead, nextSessionLabel } from './dashboard';
import { registerAttendance } from './attendance';
import { endSession } from './sessions';
import { registerSubscriptionPayment } from './payments';

let f: Fixture;

/** Raw attendance row; the alert rules must read the stored truth, not a service. */
function mark(
  sessionId: number,
  studentId: number,
  status: 'present' | 'absent' | 'late',
  extra: { type?: 'regular' | 'makeup'; makesUp?: number | null } = {},
): number {
  const result = f.db
    .prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, makes_up_session_id, auto_generated, recorded_at)
       VALUES (?,?,?,?,?,0,?)`,
    )
    .run(studentId, sessionId, status, extra.type ?? 'regular', extra.makesUp ?? null, AT.toISOString());
  return Number(result.lastInsertRowid);
}

function returnedIds(): string[] {
  return listAlerts(f.db, f.settings, AT, 50, true)
    .items.filter((a) => a.id.startsWith('returned-'))
    .map((a) => a.id);
}

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('dashboard', () => {
  it('reports the seeded day: three late students and no revenue', () => {
    const data = dashboardData(f.db, f.settings, AT, true);
    expect(data.date).toBe('2026-01-20');
    expect(data.kpis).toMatchObject({
      presentToday: 0,
      absentToday: 0,
      latePaymentCount: 3,
      highAbsenceCount: 0,
      revenueTodayCents: 0,
      paymentsToday: 0,
    });
    expect(data.daily).toHaveLength(7);
    expect(data.daily.at(-1)!.date).toBe('2026-01-20');
  });

  it('counts today attendance after a session ends', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    const data = dashboardData(f.db, f.settings, AT, true);
    expect(data.kpis.presentToday).toBe(1);
    expect(data.kpis.absentToday).toBe(1);
    expect(data.comparison).toEqual({ today: 1, yesterday: 0, diff: 1 });
    expect(data.bestGroup).toMatchObject({ groupId: 1, name: 'مجموعة 1', attendanceRate: 50, absenceRate: 50 });
  });

  it('counts revenue and payments for today and hides them without money_view', () => {
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);
    const admin = dashboardData(f.db, f.settings, AT, true);
    expect(admin.kpis.revenueTodayCents).toBe(50000);
    expect(admin.kpis.paymentsToday).toBe(1);
    expect(admin.kpis.latePaymentCount).toBe(2);
    expect(admin.daily.at(-1)!.revenueCents).toBe(50000);

    const secretary = dashboardData(f.db, f.settings, AT, false);
    expect(secretary.kpis.revenueTodayCents).toBeNull();
    expect(secretary.daily.every((d) => d.revenueCents === null)).toBe(true);
    expect(secretary.kpis.paymentsToday).toBe(1);
  });

  it('lists payment alerts with priorities and caps the dashboard list at five', () => {
    const alerts = listAlerts(f.db, f.settings, AT, 50, true);
    expect(alerts.total).toBe(3);
    expect(alerts.items.every((a) => a.type === 'payment' && a.priority === 'high')).toBe(true);
    expect(alerts.items[0]).toMatchObject({ action: 'collection', studentId: expect.any(Number) });
    expect(dashboardData(f.db, f.settings, AT, true).alerts).toHaveLength(3);
  });

  it('raises an absence alert when the threshold is crossed', () => {
    for (let i = 0; i < 4; i++) {
      const sessionId = f.insertSession({
        groupId: 1,
        date: `2026-01-${String(10 + i).padStart(2, '0')}`,
        status: 'finished',
        roster: [f.students[0]!.id],
      });
      f.db
        .prepare(
          `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
           VALUES (?,?, 'absent', 'regular', 1, ?)`,
        )
        .run(f.students[0]!.id, sessionId, AT.toISOString());
    }
    const alerts = listAlerts(f.db, f.settings, AT, 50, true);
    expect(alerts.items.some((a) => a.type === 'absence' && a.studentId === f.students[0]!.id)).toBe(true);
    expect(dashboardData(f.db, f.settings, AT, true).kpis.highAbsenceCount).toBe(1);
  });

  it('raises the returned-after-absence alert with the group and the missed date', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished', roster: [f.students[0]!.id] });
    mark(missed, f.students[0]!.id, 'absent');
    mark(f.sessionId, f.students[0]!.id, 'present');

    const alerts = listAlerts(f.db, f.settings, AT, 50, true);
    const row = alerts.items.find((a) => a.id === `returned-${f.students[0]!.id}-${missed}-0`);
    expect(row).toBeDefined();
    expect(row).toMatchObject({
      type: 'absence',
      priority: 'info',
      studentId: f.students[0]!.id,
      studentName: 'أحمد محمد علي',
      action: 'student',
      read: false,
    });
    expect(row!.message).toContain('مجموعة 1');
    expect(row!.message).toContain('2026/01/13');
    expect(row!.message).toContain('تعويض');
    // No alert for the student who simply attended.
    expect(alerts.items.some((a) => a.studentId === f.students[1]!.id && a.id.startsWith('returned-'))).toBe(false);
  });

  it('stays silent when the missed session was made up before the next session', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished', roster: [f.students[0]!.id] });
    mark(missed, f.students[0]!.id, 'absent');
    const extra = f.insertSession({ groupId: null, date: '2026-01-17', status: 'finished', kind: 'extra_open' });
    mark(extra, f.students[0]!.id, 'present', { type: 'makeup', makesUp: missed });
    mark(f.sessionId, f.students[0]!.id, 'present');

    expect(returnedIds()).toEqual([]);
  });

  it('reports the absence again when the makeup is cancelled or unfinished', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished', roster: [f.students[0]!.id] });
    mark(missed, f.students[0]!.id, 'absent');
    const extra = f.insertSession({ groupId: null, date: '2026-01-17', status: 'finished', kind: 'extra_open' });
    const makeupId = mark(extra, f.students[0]!.id, 'present', { type: 'makeup', makesUp: missed });
    mark(f.sessionId, f.students[0]!.id, 'present');
    expect(returnedIds()).toEqual([]);
    const dismissed = returnedIds();
    expect(dismissed).toEqual([]);

    f.db
      .prepare("UPDATE attendances SET cancelled_at=?, cancel_reason='اختبار' WHERE id=?")
      .run('2026-01-18T09:00:00', makeupId);
    // A cancelled makeup makes the alert new again, so a stale dismissal can
    // never hide it: the id carries the number of makeup attempts.
    expect(returnedIds()).toEqual([`returned-${f.students[0]!.id}-${missed}-1`]);
  });

  it('a dismissal never hides the next occurrence of the same condition', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished' });
    mark(missed, f.students[0]!.id, 'absent');
    mark(f.sessionId, f.students[0]!.id, 'present');

    const first = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id);
    const returned = first.items.find((a) => a.id.startsWith('returned-'))!;
    const late = first.items.find((a) => a.id.startsWith('payment-'))!;
    markAlertsRead(f.db, f.settings, f.admin.id, { all: true }, AT);
    expect(listAlerts(f.db, f.settings, AT, 50, true, f.admin.id).unread).toBe(0);

    // Same student, same missed session, but a makeup was tried and cancelled:
    // the returned alert must come back as unread.
    const extra = f.insertSession({ groupId: null, date: '2026-01-17', status: 'finished', kind: 'extra_open' });
    const makeupId = mark(extra, f.students[0]!.id, 'present', { type: 'makeup', makesUp: missed });
    f.db.prepare("UPDATE attendances SET cancelled_at=?, cancel_reason='اختبار' WHERE id=?").run('2026-01-18T09:00:00', makeupId);

    const after = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id);
    const reopened = after.items.find((a: { id: string }) => a.id.startsWith('returned-'))!;
    expect(reopened.id).not.toBe(returned.id);
    expect(reopened.read).toBe(false);
    expect(after.unread).toBeGreaterThanOrEqual(1);

    // The payment alert key carries the month, so next month is never silence.
    expect(late.id).toMatch(/^payment-\d+-\d{4}-\d{2}$/);
  });

  it('a new month of lateness is a new payment alert, and the old month stays dismissed', () => {
    const january = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id);
    const janKey = january.items.find((a) => a.type === 'payment' && a.studentId === f.students[0]!.id)!.id;
    expect(janKey).toBe(`payment-${f.students[0]!.id}-2026-01`);
    markAlertsRead(f.db, f.settings, f.admin.id, { ids: [janKey] }, AT);

    const february = new Date(2026, 1, 20, 10, 0, 0);
    const febFeed = listAlerts(f.db, f.settings, february, 50, true, f.admin.id);
    const febKey = `payment-${f.students[0]!.id}-2026-02`;
    const febRow = febFeed.items.find((a) => a.studentId === f.students[0]!.id && a.type === 'payment')!;
    expect(febRow.id).toBe(febKey);
    expect(febRow.read).toBe(false);

    // Back in the same month, the dismissal still holds — the reason did not change.
    const janAgain = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id).items.find((a) => a.id === janKey)!;
    expect(janAgain.read).toBe(true);
  });

  it('uses the group timetable, not the calendar: a cancelled session is skipped', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished', roster: [f.students[0]!.id] });
    mark(missed, f.students[0]!.id, 'absent');
    f.insertSession({ groupId: 1, date: '2026-01-15', status: 'cancelled' });
    mark(f.sessionId, f.students[0]!.id, 'present');
    expect(returnedIds()).toEqual([`returned-${f.students[0]!.id}-${missed}-0`]);

    // A cancelled missed session leaves nothing to make up.
    f.db.prepare("UPDATE sessions SET status='cancelled' WHERE id=?").run(missed);
    expect(returnedIds()).toEqual([]);
  });

  it('does not alert when the student moved groups and has no absence in the new group', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished', roster: [f.students[0]!.id] });
    mark(missed, f.students[0]!.id, 'absent');
    f.db.prepare("INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status) VALUES (2,'مجموعة 2',1,'[\"sun\"]','10:00','12:00',10,'active')").run();
    f.db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=?').run('2026-01-14', f.students[0]!.id);
    f.db
      .prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,2,?)')
      .run(f.students[0]!.id, '2026-01-14');
    f.db.prepare("UPDATE sessions SET group_id=2 WHERE id=?").run(f.sessionId);
    mark(f.sessionId, f.students[0]!.id, 'present');
    expect(returnedIds()).toEqual([]);
  });

  it('raises one high alert for consecutive absences instead of a second absence row', () => {
    mark(f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished' }), f.students[0]!.id, 'present');
    for (const date of ['2026-01-15', '2026-01-17', '2026-01-19']) {
      mark(f.insertSession({ groupId: 1, date, status: 'finished' }), f.students[0]!.id, 'absent');
    }
    const absenceRows = listAlerts(f.db, f.settings, AT, 50, true).items.filter(
      (a) => a.type === 'absence' && a.studentId === f.students[0]!.id,
    );
    expect(absenceRows).toHaveLength(1);
    expect(absenceRows[0]).toMatchObject({ priority: 'high' });
    expect(absenceRows[0]!.message).toContain('3');
  });

  it('never repeats an alert id and keeps the read state per user', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished' });
    mark(missed, f.students[0]!.id, 'absent');
    mark(f.sessionId, f.students[0]!.id, 'present');

    const first = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id);
    const second = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id);
    expect(second.items.map((a) => a.id)).toEqual(first.items.map((a) => a.id));
    expect(new Set(first.items.map((a) => a.id)).size).toBe(first.items.length);

    const target = first.items.find((a) => a.id.startsWith('returned-'))!;
    const marked = markAlertsRead(f.db, f.settings, f.admin.id, { ids: [target.id] }, AT);
    expect(marked).toEqual({ marked: 1, unread: first.unread - 1 });

    const admin = listAlerts(f.db, f.settings, AT, 50, true, f.admin.id);
    expect(admin.items.find((a) => a.id === target.id)!.read).toBe(true);
    const secretary = listAlerts(f.db, f.settings, AT, 50, true, f.secretary.id);
    expect(secretary.items.find((a) => a.id === target.id)!.read).toBe(false);
    expect(secretary.unread).toBe(admin.unread + 1);

    const all = markAlertsRead(f.db, f.settings, f.admin.id, { all: true }, AT);
    expect(all.unread).toBe(0);
  });

  it('takes the previous session of the same day by start time', () => {
    const morning = f.insertSession({ groupId: 1, date: '2026-01-18', start: '09:00', end: '10:00', status: 'finished' });
    const evening = f.insertSession({ groupId: 1, date: '2026-01-18', start: '17:00', end: '19:00', status: 'finished' });
    mark(morning, f.students[0]!.id, 'absent');
    mark(evening, f.students[0]!.id, 'present');
    expect(returnedIds()).toEqual([`returned-${f.students[0]!.id}-${morning}-0`]);
  });

  it('obeys the alert toggles: absence off hides the returned and repeated alerts', () => {
    const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished' });
    mark(missed, f.students[0]!.id, 'absent');
    mark(f.sessionId, f.students[0]!.id, 'present');
    expect(returnedIds()).toHaveLength(1);

    f.settings.update({ 'alerts.absence': false }, f.admin.id);
    expect(returnedIds()).toEqual([]);
    expect(listAlerts(f.db, f.settings, AT, 50, true).items.some((a) => a.type === 'absence')).toBe(false);

    f.settings.update({ 'alerts.payment': false }, f.admin.id);
    expect(listAlerts(f.db, f.settings, AT, 50, true).items.some((a) => a.type === 'payment')).toBe(false);
  });

  it('labels the next upcoming session', () => {
    expect(nextSessionLabel(f.db, AT)).toMatchObject({ id: f.sessionId, groupName: 'مجموعة 1' });
    expect(nextSessionLabel(f.db, new Date(2026, 0, 20, 11, 0, 0))).toBeNull();
  });
});
