import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { reportDrilldown } from './reports';
import { registerSubscriptionPayment } from './payments';
import { createExpense } from './expenses';
import { registerAttendance } from './attendance';
import { endSession } from './sessions';
import { createExam, enterExamScore } from './exams';

let f: Fixture;
let examId: number;
let followupId: number;

beforeEach(() => {
  f = createFixture();
  registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);
  createExpense(f.db, f.admin, { categoryId: 1, amountCents: 15000, note: 'إيجار', date: '2026-01-10' }, AT);
  registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
  endSession(f.db, f.admin, f.sessionId, AT);
  examId = createExam(
    f.db,
    f.admin,
    { name: 'امتحان يناير', gradeId: 1, groupId: 1, maxDegree: 100, passDegree: 50, date: '2026-01-20' },
    AT,
  ).id;
  enterExamScore(f.db, f.admin, examId, { code: 1001 }, 80, AT, false);
  followupId = createExam(
    f.db,
    f.admin,
    { name: 'متابعة يومية', kind: 'daily', gradeId: 1, groupId: 1, maxDegree: 10, passDegree: 5, date: '2026-01-22' },
    AT,
  ).id;
  enterExamScore(f.db, f.admin, followupId, { code: 1001 }, 8, AT, false);
});

afterEach(() => {
  f.close();
});

const MONTH = { month: '2026-01' };

describe('reports drill-down — every headline number opens its records (SPEC 8.12)', () => {
  it('opens revenue, expenses and profit with the records behind each number', () => {
    const revenue = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'revenue' }, AT);
    expect(revenue).toMatchObject({ title: 'الإيرادات', total: 1 });
    expect(revenue.rows[0]).toMatchObject({ name: 'أحمد محمد علي', code: 1001, label: 'اشتراك', amountCents: 50000 });

    const expenses = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'expenses' }, AT);
    expect(expenses).toMatchObject({ title: 'المصروفات', total: 1 });
    expect(expenses.rows[0]).toMatchObject({ label: 'مصروف', amountCents: 15000, note: 'إيجار' });

    const profit = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'profit' }, AT);
    expect(profit).toMatchObject({ total: 2 });
    expect(profit.rows.map((row) => row.label).sort()).toEqual(['اشتراك', 'مصروف']);

    // The grade filter reaches the same rows the report card uses.
    expect(reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'revenue', gradeId: 2 }, AT).total).toBe(0);
    expect(reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'revenue', gradeId: 1 }, AT).total).toBe(1);
  });

  it('opens attendance, students and receivables', () => {
    const present = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'attendance-present' }, AT);
    expect(present).toMatchObject({ title: 'طلاب لهم حضور', total: 1 });
    expect(present.rows[0]).toMatchObject({ name: 'أحمد محمد علي', code: 1001, count: 1 });

    const absent = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'attendance-absent' }, AT);
    expect(absent.total).toBe(1);
    expect(absent.rows[0]).toMatchObject({ name: 'محمد حسن محمود', count: 1 });

    const all = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'students-all' }, AT);
    expect(all.total).toBe(3);
    expect(reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'students-new' }, AT).total).toBe(3);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-02', kind: 'students-new' }, AT).total).toBe(0);
    f.db.prepare("UPDATE students SET status='paused' WHERE id=?").run(f.students[2]!.id);
    const paused = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'students-paused' }, AT);
    expect(paused.total).toBe(1);
    expect(paused.rows[0]).toMatchObject({ name: 'سارة عبدالله', label: 'موقوف' });

    const due = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'receivables' }, AT);
    expect(due.title).toBe('المستحقات والمتبقي');
    expect(due.total).toBeGreaterThanOrEqual(1);
    expect(due.rows.every((row) => (row.amountCents ?? 0) > 0)).toBe(true);
  });

  it('opens handout operations by action', () => {
    f.db
      .prepare(
        `INSERT INTO handouts (id, name, grade_id, category_id, price_cents, active, created_at)
         VALUES (1, 'مذكرة الرياضيات', 1, 1, 2000, 1, '2026-01-01T09:00:00')`,
      )
      .run();
    const insert = f.db.prepare(
      `INSERT INTO handout_operations (student_id, handout_id, action, status, amount_cents, user_id, at)
       VALUES (?, 1, ?, ?, ?, 1, ?)`,
    );
    insert.run(f.students[0]!.id, 'reserve', 'reserved', 0, '2026-01-12T10:00:00');
    insert.run(f.students[0]!.id, 'pay', 'paid', 2000, '2026-01-12T10:05:00');
    insert.run(f.students[0]!.id, 'deliver', 'delivered', 0, '2026-01-12T10:10:00');
    // A cancelled row never appears in any number.
    insert.run(f.students[1]!.id, 'reserve', 'reserved', 0, '2026-01-12T11:00:00');
    f.db.prepare("UPDATE handout_operations SET cancelled_at='2026-01-12T12:00:00' WHERE student_id=?").run(f.students[1]!.id);

    const reserved = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'handouts-reserved' }, AT);
    expect(reserved.total).toBe(1);
    expect(reserved.rows[0]).toMatchObject({ name: 'أحمد محمد علي', label: 'حجز — مذكرة الرياضيات' });
    expect(reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'handouts-paid' }, AT).rows[0]).toMatchObject({
      label: 'دفع — مذكرة الرياضيات',
      amountCents: 2000,
    });
    expect(reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'handouts-delivered' }, AT).total).toBe(1);
    expect(reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'handouts-operations' }, AT).total).toBe(3);
  });

  it('opens the scores of one exam and of one follow-up, and refuses a wrong kind', () => {
    const exam = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'exam-scores', examId }, AT);
    expect(exam).toMatchObject({ title: 'امتحان يناير — 2026-01-20', total: 1 });
    expect(exam.rows[0]).toMatchObject({ name: 'أحمد محمد علي', degree: 80, maxDegree: 100, percent: 80 });

    const followup = reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'followup-scores', examId: followupId }, AT);
    expect(followup.total).toBe(1);
    expect(followup.rows[0]).toMatchObject({ degree: 8, maxDegree: 10, percent: 80 });

    expect(() =>
      reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'exam-scores', examId: followupId }, AT),
    ).toThrow('NOT_FOUND:exam');
    expect(() =>
      reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'followup-scores', examId }, AT),
    ).toThrow('NOT_FOUND:followup');
    expect(() => reportDrilldown(f.db, f.settings, { ...MONTH, kind: 'exam-scores' }, AT)).toThrow('INVALID_INPUT');
  });
});
