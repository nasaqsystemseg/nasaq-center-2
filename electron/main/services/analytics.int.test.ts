import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { createExam, enterExamScore } from './exams';
import { registerAttendance } from './attendance';
import { endSession } from './sessions';
import { registerSubscriptionPayment } from './payments';
import { compareGroups, performanceData, performanceStudents, recomputeAnalytics } from './analytics';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
  const examId = createExam(
    f.db,
    f.admin,
    { name: 'امتحان يناير', gradeId: 1, groupId: 1, maxDegree: 100, passDegree: 50, date: '2026-01-20' },
    AT,
  ).id;
  enterExamScore(f.db, f.admin, examId, { code: 1001 }, 80, AT, false);
  enterExamScore(f.db, f.admin, examId, { code: 1002 }, 40, AT, false);
  registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
  endSession(f.db, f.admin, f.sessionId, AT);
});

afterEach(() => {
  f.close();
});

const RANGE = { from: '2026-01-01', to: '2026-01-31' };

describe('analytics — performance data', () => {
  it('computes the KPIs from attendance and exam scores', () => {
    const data = performanceData(f.db, f.settings, AT, RANGE, true);
    expect(data.kpis).toMatchObject({
      avgDegree: 60,
      passRate: 50,
      passCount: 1,
      scoreCount: 2,
      attendanceRate: 50,
      present: 1,
      attendanceTotal: 2,
      activeStudents: 3,
      revenueCents: 0,
    });
    expect(data.distribution.find((b) => b.band === 'ضعيف')?.count).toBe(1);
  });

  it('builds the group aggregate and the student metrics', () => {
    const data = performanceData(f.db, f.settings, AT, RANGE, false);
    const group = data.groups.find((g) => g.groupId === 1)!;
    expect(group).toMatchObject({ name: 'مجموعة 1', studentsCount: 2, avgDegree: 60, attendanceRate: 50 });
    expect(group.risk).toBeTruthy();
    expect(data.students.find((s) => s.code === 1001)).toMatchObject({ avgDegree: 80, attendanceRate: 100 });
  });

  it('hides money from users without money_view', () => {
    expect(performanceData(f.db, f.settings, AT, RANGE, false).kpis.revenueCents).toBeNull();
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);
    expect(performanceData(f.db, f.settings, AT, RANGE, true).kpis.revenueCents).toBe(50000);
  });

  it('pages the students table on the server and keeps the total', () => {
    const first = performanceStudents(f.db, f.settings, AT, RANGE, { page: 1, pageSize: 2, sort: 'score-desc' });
    expect(first.total).toBe(3);
    expect(first.items).toHaveLength(2);
    const second = performanceStudents(f.db, f.settings, AT, RANGE, { page: 2, pageSize: 2, sort: 'score-desc' });
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.studentId).not.toBe(first.items[0]!.studentId);
  });

  it('filters the students page by search, risk and group', () => {
    expect(performanceStudents(f.db, f.settings, AT, RANGE, { search: 'سارة' }).total).toBe(1);
    expect(performanceStudents(f.db, f.settings, AT, RANGE, { search: '1001' }).total).toBe(1);
    const group = performanceStudents(f.db, f.settings, AT, { ...RANGE, groupId: 1 });
    expect(group.total).toBe(2);
    const red = performanceStudents(f.db, f.settings, AT, { ...RANGE, risk: 'red' });
    expect(red.items.every((row) => row.risk === 'red')).toBe(true);
  });

  it('can omit the full student list from the dashboard payload', () => {
    expect(performanceData(f.db, f.settings, AT, RANGE, false, { omitStudents: true }).students).toEqual([]);
    expect(performanceData(f.db, f.settings, AT, RANGE, false).students).toHaveLength(3);
  });

  it('compares two groups and their exam averages', () => {
    f.db
      .prepare(
        `INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status)
         VALUES (2, 'مجموعة 2', 2, '["tue"]', '10:00', '12:00', 10, 'active')`,
      )
      .run();
    f.db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (3, 2, ?)').run('2026-01-01');
    const comparison = compareGroups(f.db, f.settings, AT, RANGE.from, RANGE.to, 1, 2);
    expect(comparison.a).toMatchObject({ name: 'مجموعة 1', avgDegree: 60, attendanceRate: 50 });
    expect(comparison.b).toMatchObject({ name: 'مجموعة 2', avgDegree: null, attendanceRate: null });
    expect(comparison.exams[0]).toMatchObject({ name: 'امتحان يناير', aAvg: 60 });
  });
});

describe('analytics — follow-ups count towards the score (decision 2)', () => {
  function addDaily(degrees: Record<number, number>): number {
    const id = createExam(
      f.db,
      f.admin,
      { name: 'متابعة الحصة', kind: 'daily', gradeId: 1, groupId: 1, maxDegree: 10, passDegree: 5, date: '2026-01-19' },
      AT,
    ).id;
    for (const [code, degree] of Object.entries(degrees)) {
      enterExamScore(f.db, f.admin, id, { code: Number(code) }, degree, AT, false);
    }
    return id;
  }

  it('blends follow-ups into the student average and exposes them', () => {
    addDaily({ 1001: 10, 1002: 5 });
    const data = performanceData(f.db, f.settings, AT, RANGE, false);
    const first = data.students.find((s) => s.code === 1001)!;
    // exam 80 at 60% and a 100% daily follow-up at 40% -> 88.
    expect(first).toMatchObject({ avgDegree: 88, followupAvg: 100, followupCount: 1 });
    expect(first.score).toBeCloseTo(91.6, 1);
    expect(data.students.find((s) => s.code === 1002)).toMatchObject({ avgDegree: 44, followupAvg: 50 });
    expect(data.kpis).toMatchObject({ avgDegree: 66, followupAvg: 75, followupCount: 2 });
    expect(data.followups).toMatchObject([{ name: 'متابعة الحصة', kind: 'daily', avgPercent: 75 }]);
  });

  it('keeps the exam table exam-only', () => {
    addDaily({ 1001: 10 });
    const data = performanceData(f.db, f.settings, AT, RANGE, false);
    expect(data.exams.map((e) => e.name)).toEqual(['امتحان يناير']);
    expect(data.followups).toHaveLength(1);
  });

  it('writes the follow-up average beside the student score row', () => {
    addDaily({ 1001: 10 });
    recomputeAnalytics(f.db, f.settings, f.admin, AT);
    const row = f.db
      .prepare('SELECT avg_degree_pct, followup_avg_pct, score FROM analytics_students WHERE student_id=?')
      .get(f.students[0]!.id) as { avg_degree_pct: number; followup_avg_pct: number; score: number };
    expect(row.avg_degree_pct).toBe(88);
    expect(row.followup_avg_pct).toBe(100);
    expect(row.score).toBeCloseTo(91.6, 1);
  });

  it('lets a low daily follow-up turn a student at risk', () => {
    const id = createExam(
      f.db,
      f.admin,
      { name: 'متابعات ضعيفة', kind: 'daily', gradeId: 1, groupId: 1, maxDegree: 10, passDegree: 5, date: '2026-01-23' },
      AT,
    ).id;
    for (const code of [1001, 1002]) enterExamScore(f.db, f.admin, id, { code }, 0, AT, false);
    const data = performanceData(f.db, f.settings, AT, RANGE, false);
    expect(data.students.find((s) => s.code === 1001)!.risk).not.toBe('green');
    expect(data.students.find((s) => s.code === 1001)!.riskReasons).toContain('low_grades');
  });
});

describe('analytics — recompute', () => {
  it('persists per-student and per-group rows and is idempotent', () => {
    expect(recomputeAnalytics(f.db, f.settings, f.admin, AT)).toEqual({ students: 3, groups: 1 });
    const student = f.db
      .prepare('SELECT avg_degree_pct, attendance_rate, risk FROM analytics_students WHERE student_id=?')
      .get(f.students[0]!.id) as { avg_degree_pct: number; attendance_rate: number; risk: string };
    expect(student).toMatchObject({ avg_degree_pct: 80, attendance_rate: 100 });
    expect(student.risk).toBeTruthy();
    const group = f.db.prepare('SELECT students_count, stddev FROM analytics_groups WHERE group_id=1').get() as {
      students_count: number;
      stddev: number;
    };
    expect(group.students_count).toBe(2);

    recomputeAnalytics(f.db, f.settings, f.admin, AT);
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM analytics_students').get() as { n: number }).n).toBe(3);
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='analytics.recompute'").get()).toBeTruthy();
  });
});
