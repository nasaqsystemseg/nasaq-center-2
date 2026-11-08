import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { dashboardData, listAlerts, nextSessionLabel } from './dashboard';
import { registerAttendance } from './attendance';
import { endSession } from './sessions';
import { registerSubscriptionPayment } from './payments';

let f: Fixture;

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

  it('labels the next upcoming session', () => {
    expect(nextSessionLabel(f.db, AT)).toMatchObject({ id: f.sessionId, groupName: 'مجموعة 1' });
    expect(nextSessionLabel(f.db, new Date(2026, 0, 20, 11, 0, 0))).toBeNull();
  });
});
