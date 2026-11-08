import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { reportData } from './reports';
import { cancelPayment, registerSubscriptionPayment } from './payments';
import { createExpense } from './expenses';
import { registerAttendance } from './attendance';
import { endSession } from './sessions';

let f: Fixture;
let paymentId: number;

beforeEach(() => {
  f = createFixture();
  const payment = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);
  paymentId = payment.paymentIds[0]!;
  createExpense(f.db, f.admin, { categoryId: 1, amountCents: 15000, note: 'إيجار', date: '2026-01-10' }, AT);
  registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
  endSession(f.db, f.admin, f.sessionId, AT);
});

afterEach(() => {
  f.close();
});

describe('reports — financial reconciliation', () => {
  it('matches the raw active payments and expenses', () => {
    const report = reportData(f.db, f.settings, { month: '2026-01' }, true);
    const rawPayments = (
      f.db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status='active'").get() as { n: number }
    ).n;
    const rawExpenses = (
      f.db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS n FROM expenses WHERE status='active'").get() as { n: number }
    ).n;

    expect(report.financial.current).toMatchObject({
      revenue: rawPayments,
      subscriptionRevenue: 50000,
      handoutRevenue: 0,
      expenses: rawExpenses,
      profit: rawPayments - rawExpenses,
      operationCount: 1,
    });
    expect(report.summary).toMatchObject({ revenue: 50000, expenses: 15000, net: 35000 });
    expect(report.financial.distribution).toEqual({ subscriptions: 50000, handouts: 0 });
  });

  it('excludes cancelled payments from revenue', () => {
    cancelPayment(f.db, f.admin, paymentId, 'خطأ في التحصيل', AT);
    const report = reportData(f.db, f.settings, { month: '2026-01' }, true);
    expect(report.financial.current.revenue).toBe(0);
    expect(report.summary.net).toBe(-15000);
  });

  it('computes attendance and student sections for the month', () => {
    const report = reportData(f.db, f.settings, { month: '2026-01' }, true);
    expect(report.attendance.current).toEqual({ present: 1, absent: 1, rate: 50 });
    expect(report.attendance.byGroup[0]).toMatchObject({ groupId: 1, present: 1, absent: 1, rate: 50 });
    expect(report.students.total).toBe(3);
    expect(report.students.newCount).toBe(3);
    expect(report.students.byGrade.reduce((sum, g) => sum + g.count, 0)).toBe(3);
  });

  it('compares against a previous month and reports growth', () => {
    const report = reportData(f.db, f.settings, { month: '2026-02', compare: true, compareMonth: '2026-01' }, true);
    expect(report.compareMonth).toBe('2026-01');
    expect(report.financial.current.revenue).toBe(0);
    expect(report.financial.previous?.revenue).toBe(50000);
    expect(report.financial.growth).toBe(-100);
  });

  it('filters by grade', () => {
    const gradeTwo = reportData(f.db, f.settings, { month: '2026-01', gradeId: 2 }, true);
    expect(gradeTwo.financial.current.revenue).toBe(0);
    const gradeOne = reportData(f.db, f.settings, { month: '2026-01', gradeId: 1 }, true);
    expect(gradeOne.financial.current.revenue).toBe(50000);
  });
});
