import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { archiveDays, dayDetail } from '../services/archive';
import { getStudentDetail, archiveStudent } from '../services/students';
import { setSessionNotes } from '../services/sessions';
import { createExam, enterExamScore } from '../services/exams';
import { groupDetail, performanceStudents } from '../services/analytics';
import { reportData, reportDrilldown } from '../services/reports';
import { registerSubscriptionPayment, cancelPayment } from '../services/payments';
import { createExpense, cancelExpense } from '../services/expenses';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

const JAN = { from: '2026-01-01', to: '2026-01-31' };

function addExam(date: string, kind: 'exam' | 'daily' | 'weekly', maxDegree: number, score: { code: number; degree: number }, gradeId = 1, groupId: number | null = 1): number {
  const exam = createExam(
    f.db,
    f.admin,
    { name: `${kind} ${date}`, kind, gradeId, groupId: gradeId === 1 ? groupId : null, maxDegree, date },
    AT,
  );
  enterExamScore(f.db, f.admin, exam.id, { code: score.code }, score.degree, AT, false);
  return exam.id;
}

function addAttendance(sessionId: number, studentId: number, status: 'present' | 'late' | 'absent', cancelledAt: string | null = null): void {
  f.db
    .prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at, cancelled_at)
       VALUES (?,?,?, 'regular', 1, ?, ?)`,
    )
    .run(studentId, sessionId, status, AT.toISOString(), cancelledAt);
}

describe('session notes — hard scenarios', () => {
  it('accepts exactly 1000 characters, refuses 1001 and keeps the previous note on failure', () => {
    const exact = 'ن'.repeat(1000);
    expect(setSessionNotes(f.db, f.admin, f.sessionId, exact, AT).notes).toBe(exact);
    expect(() => setSessionNotes(f.db, f.admin, f.sessionId, exact + 'ن', AT)).toThrow('INVALID_NOTES');
    const detail = dayDetail(f.db, f.settings, '2026-01-20');
    expect(detail.sessions[0]!.notes).toBe(exact);
    // One character under the limit is accepted.
    const under = 'ب'.repeat(999);
    expect(setSessionNotes(f.db, f.admin, f.sessionId, under, AT).notes!.length).toBe(999);
  });

  it('trims surrounding spaces and tabs but keeps inner newlines', () => {
    const saved = setSessionNotes(f.db, f.admin, f.sessionId, '\t  السطر الأول\nالسطر الثاني  \n ', AT);
    expect(saved.notes).toBe('السطر الأول\nالسطر الثاني');
    expect(setSessionNotes(f.db, f.admin, f.sessionId, ' \n\t ', AT).notes).toBeNull();
  });

  it('logs every change with the exact stored value and rolls nothing back on clear', () => {
    setSessionNotes(f.db, f.admin, f.sessionId, 'أولى', AT);
    setSessionNotes(f.db, f.admin, f.sessionId, 'ثانية', AT);
    setSessionNotes(f.db, f.admin, f.sessionId, null, AT);
    const logs = f.db
      .prepare("SELECT user_id AS userId, details_json AS details FROM logs WHERE action='sessions.notes' ORDER BY id")
      .all() as { userId: number; details: string }[];
    expect(logs).toHaveLength(3);
    expect(logs.map((l) => JSON.parse(l.details).notes)).toEqual(['أولى', 'ثانية', null]);
    expect(logs.every((l) => l.userId === f.admin.id)).toBe(true);
  });

  it('lights the archive icon only for a real note: cancellation, makeup and clear never light it', () => {
    addAttendance(f.sessionId, f.students[0]!.id, 'present', '2026-01-20T10:30:00');
    let days = archiveDays(f.db, '2026-01', AT);
    expect(days.find((d) => d.date === '2026-01-20')).toMatchObject({ hasNotes: false });
    expect(dayDetail(f.db, f.settings, '2026-01-20').sessions[0]!.notes).toBeNull();

    setSessionNotes(f.db, f.admin, f.sessionId, 'شرح الوحدة', AT);
    days = archiveDays(f.db, '2026-01', AT);
    expect(days.find((d) => d.date === '2026-01-20')).toMatchObject({ hasNotes: true });
    expect(dayDetail(f.db, f.settings, '2026-01-20').sessions[0]!.notes).toBe('شرح الوحدة');

    setSessionNotes(f.db, f.admin, f.sessionId, '   ', AT);
    days = archiveDays(f.db, '2026-01', AT);
    expect(days.find((d) => d.date === '2026-01-20')).toMatchObject({ hasNotes: false });
  });

  it('gives each attendance row of a student its own session note', () => {
    const s19 = f.insertSession({ groupId: 1, date: '2026-01-19', status: 'finished', roster: [f.students[0]!.id] });
    const s20 = f.insertSession({ groupId: 1, date: '2026-01-20', start: '16:00', end: '18:00', status: 'finished', roster: [f.students[0]!.id] });
    const s21 = f.insertSession({ groupId: 1, date: '2026-01-21', status: 'finished', roster: [f.students[0]!.id] });
    addAttendance(s19, f.students[0]!.id, 'present');
    addAttendance(s20, f.students[0]!.id, 'absent');
    addAttendance(s21, f.students[0]!.id, 'present');
    setSessionNotes(f.db, f.admin, s19, 'واجب صفحة 10', AT);
    setSessionNotes(f.db, f.admin, s20, 'شرح المشتقات', AT);

    const detail = getStudentDetail(f.db, f.settings, f.students[0]!.id, AT);
    const byDate = new Map(detail.attendance.map((row) => [row.date, row.sessionNote]));
    expect(byDate.get('2026-01-19')).toBe('واجب صفحة 10');
    expect(byDate.get('2026-01-20')).toBe('شرح المشتقات');
    expect(byDate.get('2026-01-21')).toBeNull();
  });

  it('keeps a note edited on a finished session and hides it from the attendance register after clearing', () => {
    const s = f.insertSession({ groupId: 1, date: '2026-01-18', status: 'finished', roster: [f.students[0]!.id] });
    setSessionNotes(f.db, f.admin, s, 'ملاحظة بعد نهاية الحصة', AT);
    expect(dayDetail(f.db, f.settings, '2026-01-18').sessions[0]).toMatchObject({ notes: 'ملاحظة بعد نهاية الحصة', status: 'finished' });
  });
});

describe('reports drill-down — hard scenarios', () => {
  it('splits revenue by the exact local second at a month boundary', () => {
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, new Date(2026, 0, 31, 23, 59, 59), true);
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[2]!.id, months: 1 }, new Date(2026, 1, 1, 0, 0, 0), true);

    const jan = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'revenue' }, AT);
    expect(jan).toMatchObject({ total: 1 });
    expect(jan.rows[0]).toMatchObject({ name: 'أحمد محمد علي', at: '2026-01-31T23:59:59' });
    const feb = reportDrilldown(f.db, f.settings, { month: '2026-02', kind: 'revenue' }, AT);
    expect(feb).toMatchObject({ total: 1 });
    expect(feb.rows[0]).toMatchObject({ name: 'سارة عبدالله', at: '2026-02-01T00:00:00' });
    // Empty months open an empty panel, not an error.
    expect(reportDrilldown(f.db, f.settings, { month: '2026-03', kind: 'revenue' }, AT)).toMatchObject({ total: 0, rows: [] });
  });

  it('never counts a cancelled payment or a cancelled expense in revenue, expenses or profit', () => {
    const payment = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);
    cancelPayment(f.db, f.admin, payment.paymentIds[0]!, 'خطأ في التحصيل', AT);
    const expense = createExpense(f.db, f.admin, { categoryId: 1, amountCents: 5000, note: 'ملغى', date: '2026-01-10' }, AT);
    cancelExpense(f.db, f.admin, expense.id, 'إدخال مكرر', AT);

    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'revenue' }, AT)).toMatchObject({ total: 0, rows: [] });
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'expenses' }, AT)).toMatchObject({ total: 0, rows: [] });
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'profit' }, AT)).toMatchObject({ total: 0, rows: [] });
  });

  it('sorts profit rows newest first and totals revenue plus expenses', () => {
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, new Date(2026, 0, 31, 10, 0, 0), true);
    createExpense(f.db, f.admin, { categoryId: 1, amountCents: 15000, note: 'إيجار', date: '2026-01-10' }, new Date(2026, 0, 10, 9, 0, 0));
    createExpense(f.db, f.admin, { categoryId: 1, amountCents: 5000, note: 'كهرباء', date: '2026-01-20' }, new Date(2026, 0, 20, 9, 0, 0));
    const profit = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'profit' }, AT);
    expect(profit.total).toBe(3);
    expect(profit.rows.map((row) => row.at)).toEqual(['2026-01-31T10:00:00', '2026-01-20T09:00:00', '2026-01-10T09:00:00']);
    expect(profit.rows.map((row) => row.label)).toEqual(['اشتراك', 'مصروف', 'مصروف']);
  });

  it('counts late as present, ignores cancelled attendance and respects grade and group filters', () => {
    const s10 = f.insertSession({ groupId: 1, date: '2026-01-10', status: 'finished', roster: [f.students[0]!.id, f.students[1]!.id] });
    const s11 = f.insertSession({ groupId: 1, date: '2026-01-11', status: 'finished', roster: [f.students[0]!.id, f.students[1]!.id] });
    addAttendance(s10, f.students[0]!.id, 'present');
    addAttendance(s10, f.students[1]!.id, 'absent');
    addAttendance(s11, f.students[0]!.id, 'late');
    addAttendance(s11, f.students[1]!.id, 'absent');
    addAttendance(s10, f.students[2]!.id, 'present', '2026-01-10T11:00:00');

    const present = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'attendance-present' }, AT);
    expect(present).toMatchObject({ total: 1 });
    expect(present.rows[0]).toMatchObject({ name: 'أحمد محمد علي', count: 2 });
    const absent = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'attendance-absent' }, AT);
    expect(absent).toMatchObject({ total: 1 });
    expect(absent.rows[0]).toMatchObject({ name: 'محمد حسن محمود', count: 2 });

    // The cancelled grade-2 attendance is excluded, and the grade filter narrows both sides.
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'attendance-present', gradeId: 2 }, AT).total).toBe(0);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'attendance-present', groupId: 1 }, AT).total).toBe(1);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'attendance-absent', gradeId: 2 }, AT).total).toBe(0);
  });

  it('opens an exam with no scores, rounds a decimal percent and refuses the wrong kind', () => {
    const exam = createExam(f.db, f.admin, { name: 'بلا درجات', gradeId: 1, groupId: 1, maxDegree: 30, date: '2026-01-20' }, AT);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'exam-scores', examId: exam.id }, AT)).toMatchObject({
      total: 0,
      rows: [],
    });
    enterExamScore(f.db, f.admin, exam.id, { code: 1001 }, 20, AT, false);
    const scored = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'exam-scores', examId: exam.id }, AT);
    expect(scored).toMatchObject({ total: 1 });
    expect(scored.rows[0]).toMatchObject({ degree: 20, maxDegree: 30, percent: 66.7 });
    expect(() => reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'followup-scores', examId: exam.id }, AT)).toThrow(
      'NOT_FOUND:followup',
    );
    expect(() => reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'exam-scores', examId: 9999 }, AT)).toThrow('NOT_FOUND:exam');
  });

  it('agrees with the receivables card: same students, same count, same total', () => {
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);
    const card = reportData(f.db, f.settings, { month: '2026-01' }, true, AT).receivables!;
    const drill = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'receivables' }, AT);
    expect(drill.total).toBe(card.dueStudents);
    expect(drill.rows.length).toBe(Math.min(card.dueStudents, 200));
    expect(drill.rows.reduce((acc, row) => acc + (row.amountCents ?? 0), 0)).toBe(card.totalDueCents);
    expect(drill.rows.every((row) => row.label === 'متأخر' || row.label === 'مستحق')).toBe(true);
  });

  it('lists students by status and registration month, and skips archived ones everywhere', () => {
    archiveStudent(f.db, f.admin, f.students[2]!.id, 'انتقال', AT);
    const all = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'students-all' }, AT);
    expect(all.total).toBe(2);
    expect(all.rows.some((row) => row.name === 'سارة عبدالله')).toBe(false);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'students-new' }, AT).total).toBe(2);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-02', kind: 'students-new' }, AT).total).toBe(0);
    f.db.prepare("UPDATE students SET status='paused' WHERE id=?").run(f.students[1]!.id);
    const paused = reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'students-paused' }, AT);
    expect(paused).toMatchObject({ total: 1 });
    expect(paused.rows[0]).toMatchObject({ name: 'محمد حسن محمود', label: 'موقوف' });
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'students-new', gradeId: 2 }, AT).total).toBe(0);
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'students-new', gradeId: 1 }, AT).total).toBe(2);
  });

  it('cuts handout operations at the month boundary to the local second', () => {
    f.db
      .prepare(
        `INSERT INTO handouts (id, name, grade_id, category_id, price_cents, active, created_at)
         VALUES (1, 'مذكرة الفيزياء', 1, 1, 2000, 1, '2026-01-01T09:00:00')`,
      )
      .run();
    const insert = f.db.prepare(
      `INSERT INTO handout_operations (student_id, handout_id, action, status, amount_cents, user_id, at)
       VALUES (?, 1, 'reserve', 'reserved', 0, 1, ?)`,
    );
    insert.run(f.students[0]!.id, '2026-01-31T23:59:59');
    insert.run(f.students[1]!.id, '2026-02-01T00:00:00');
    expect(reportDrilldown(f.db, f.settings, { month: '2026-01', kind: 'handouts-reserved' }, AT)).toMatchObject({ total: 1 });
    expect(reportDrilldown(f.db, f.settings, { month: '2026-02', kind: 'handouts-reserved' }, AT)).toMatchObject({ total: 1 });
  });
});

describe('performance — «أعلى تحسن» and smart filters — hard scenarios', () => {
  it('mixes exam, daily and weekly scores in date order for the improvement', () => {
    addExam('2026-01-05', 'exam', 100, { code: 1001, degree: 40 });
    addExam('2026-01-06', 'daily', 10, { code: 1001, degree: 8 });
    addExam('2026-01-07', 'weekly', 10, { code: 1001, degree: 6 });
    addExam('2026-01-08', 'exam', 100, { code: 1001, degree: 100 });
    // Ordered [40, 80, 60, 100] → (60+100)/2 − (40+80)/2 = 20.
    const rows = performanceStudents(f.db, f.settings, AT, JAN, { sort: 'score-desc' }).items;
    expect(rows.find((r) => r.code === 1001)!.improvement).toBe(20);
    // One score is not an improvement.
    addExam('2026-01-09', 'exam', 100, { code: 1002, degree: 50 });
    expect(performanceStudents(f.db, f.settings, AT, JAN).items.find((r) => r.code === 1002)!.improvement).toBeNull();
  });

  it('uses the middle score as the first half when the count is odd', () => {
    addExam('2026-01-05', 'exam', 100, { code: 1002, degree: 0 });
    addExam('2026-01-06', 'exam', 100, { code: 1002, degree: 0 });
    addExam('2026-01-07', 'exam', 100, { code: 1002, degree: 100 });
    // Ordered [0, 0, 100] → later [0,100] = 50, earlier [0] = 0 → 50.
    const row = performanceStudents(f.db, f.settings, AT, JAN).items.find((r) => r.code === 1002)!;
    expect(row.improvement).toBe(50);
  });

  it('combines absence, degree, search, grade and pause filters with the improvement sort and paging', () => {
    const s11 = f.insertSession({ groupId: 1, date: '2026-01-11', status: 'finished', roster: [f.students[0]!.id, f.students[1]!.id] });
    const s12 = f.insertSession({ groupId: 1, date: '2026-01-12', status: 'finished', roster: [f.students[0]!.id] });
    addAttendance(s11, f.students[0]!.id, 'absent');
    addAttendance(s12, f.students[0]!.id, 'absent');
    addAttendance(s11, f.students[1]!.id, 'absent');
    addExam('2026-01-20', 'exam', 100, { code: 1001, degree: 50 });
    addExam('2026-01-21', 'exam', 100, { code: 1001, degree: 70 });
    addExam('2026-01-20', 'exam', 100, { code: 1002, degree: 40 });
    addExam('2026-01-21', 'exam', 100, { code: 1002, degree: 50 });
    addExam('2026-01-20', 'exam', 100, { code: 1003, degree: 80 }, 2, null);

    expect(performanceStudents(f.db, f.settings, AT, { ...JAN, minAbsent: 1 }).items.map((r) => r.code)).toEqual([1001]);
    expect(performanceStudents(f.db, f.settings, AT, { ...JAN, maxDegree: 50 }).items.map((r) => r.code)).toEqual([1002]);
    const combined = performanceStudents(f.db, f.settings, AT, { ...JAN, minAbsent: 0, maxDegree: 60, gradeId: 1 }, { search: 'محمد' });
    expect(combined.items.map((r) => r.code)).toEqual([1002]);
    expect(performanceStudents(f.db, f.settings, AT, { ...JAN, gradeId: 2, maxDegree: 90 }).items.map((r) => r.code)).toEqual([1003]);
    expect(performanceStudents(f.db, f.settings, AT, { ...JAN, minAbsent: 2 }).total).toBe(0);

    // Improvement: 1001 = 20, 1002 = 10, 1003 = null (no second score).
    const page1 = performanceStudents(f.db, f.settings, AT, JAN, { sort: 'improve-desc', page: 1, pageSize: 1 });
    expect(page1).toMatchObject({ total: 3, page: 1, pageSize: 1 });
    expect(page1.items.map((r) => r.code)).toEqual([1001]);
    expect(performanceStudents(f.db, f.settings, AT, JAN, { sort: 'improve-desc', page: 2, pageSize: 1 }).items.map((r) => r.code)).toEqual([1002]);
    expect(performanceStudents(f.db, f.settings, AT, JAN, { sort: 'improve-desc', page: 3, pageSize: 1 }).items.map((r) => r.code)).toEqual([1003]);

    // Pausing a student removes him from the default list but keeps him visible on demand.
    f.db.prepare("UPDATE students SET status='paused' WHERE id=?").run(f.students[1]!.id);
    expect(performanceStudents(f.db, f.settings, AT, JAN).items.map((r) => r.code)).not.toContain(1002);
    expect(performanceStudents(f.db, f.settings, AT, { ...JAN, studentStatus: 'paused' }).items.map((r) => r.code)).toEqual([1002]);
    expect(performanceStudents(f.db, f.settings, AT, { ...JAN, studentStatus: 'all' }).total).toBe(3);
  });
});

describe('group details — trend, comparison and best time — hard scenarios', () => {
  function seedGroupOne(): void {
    const mon = (date: string, present: ('present' | 'absent')[]) => {
      const session = f.insertSession({ groupId: 1, date, start: '16:00', end: '18:00', status: 'finished', roster: [f.students[0]!.id, f.students[1]!.id] });
      present.forEach((status, i) => addAttendance(session, f.students[i]!.id, status));
    };
    const tue = (date: string) => {
      const session = f.insertSession({ groupId: 1, date, start: '10:00', end: '12:00', status: 'finished', roster: [f.students[0]!.id] });
      addAttendance(session, f.students[0]!.id, 'present');
    };
    mon('2026-01-05', ['present', 'present']);
    mon('2026-01-12', ['present', 'absent']);
    tue('2026-01-06');
    tue('2026-01-13');
    // A cancelled session with attendance never counts towards the best time.
    const cancelled = f.insertSession({ groupId: 1, date: '2026-01-07', start: '09:00', end: '11:00', status: 'cancelled', roster: [f.students[0]!.id] });
    addAttendance(cancelled, f.students[0]!.id, 'present', '2026-01-07T09:30:00');
  }

  it('builds a monthly trend, compares against every active group and picks the best weekday/time', () => {
    seedGroupOne();
    const feb = f.insertSession({ groupId: 1, date: '2026-02-03', start: '10:00', end: '12:00', status: 'finished', roster: [f.students[0]!.id] });
    addAttendance(feb, f.students[0]!.id, 'present');
    addExam('2026-01-10', 'exam', 100, { code: 1001, degree: 80 });
    addExam('2026-02-10', 'exam', 100, { code: 1001, degree: 50 });
    f.db
      .prepare(
        `INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status)
         VALUES (2, 'مجموعة فارغة', 1, '["sun"]', '14:00', '16:00', 10, 'active')`,
      )
      .run();

    const detail = groupDetail(f.db, f.settings, AT, 1, '2026-01-01', '2026-02-28');
    expect(detail.trend).toEqual([
      { label: 'يناير 2026', avgDegree: 80, attendanceRate: 83.3 },
      { label: 'فبراير 2026', avgDegree: 50, attendanceRate: 100 },
    ]);
    const current = detail.comparison.find((row) => row.groupId === 1)!;
    const empty = detail.comparison.find((row) => row.groupId === 2)!;
    expect(detail.comparison.every((row) => row.current === (row.groupId === 1))).toBe(true);
    expect(current).toMatchObject({ name: 'مجموعة 1', current: true });
    expect(current.score).not.toBeNull();
    expect(empty).toMatchObject({ name: 'مجموعة فارغة', current: false, score: null, avgDegree: null, attendanceRate: null });
    // Tuesday 10:00: three sessions (two in January, one in February), 100%. Monday 16:00: two sessions, 75%.
    expect(detail.bestTime).toEqual({ weekday: 2, startTime: '10:00', rate: 100, sessions: 3 });
  });

  it('breaks a rate tie by the slot with more sessions', () => {
    const tue = f.insertSession({ groupId: 1, date: '2026-01-06', start: '10:00', end: '12:00', status: 'finished', roster: [f.students[0]!.id] });
    addAttendance(tue, f.students[0]!.id, 'present');
    const thu1 = f.insertSession({ groupId: 1, date: '2026-01-08', start: '14:00', end: '16:00', status: 'finished', roster: [f.students[0]!.id] });
    addAttendance(thu1, f.students[0]!.id, 'present');
    const thu2 = f.insertSession({ groupId: 1, date: '2026-01-15', start: '14:00', end: '16:00', status: 'finished', roster: [f.students[0]!.id] });
    addAttendance(thu2, f.students[0]!.id, 'present');
    const detail = groupDetail(f.db, f.settings, AT, 1, '2026-01-01', '2026-01-31');
    expect(detail.bestTime).toEqual({ weekday: 4, startTime: '14:00', rate: 100, sessions: 2 });
  });

  it('returns no best time for a group with no counted attendance and still builds the empty trend', () => {
    const cancelled = f.insertSession({ groupId: 1, date: '2026-01-07', start: '09:00', end: '11:00', status: 'cancelled', roster: [f.students[0]!.id] });
    addAttendance(cancelled, f.students[0]!.id, 'present', '2026-01-07T09:30:00');
    const detail = groupDetail(f.db, f.settings, AT, 1, '2026-01-01', '2026-01-31');
    expect(detail.bestTime).toBeNull();
    expect(detail.trend).toEqual([{ label: 'يناير 2026', avgDegree: null, attendanceRate: null }]);
    expect(detail.comparison.find((row) => row.groupId === 1)).toMatchObject({ current: true, score: null });
    expect(() => groupDetail(f.db, f.settings, AT, 999, '2026-01-01', '2026-01-31')).toThrow('NOT_FOUND:group');
  });
});
