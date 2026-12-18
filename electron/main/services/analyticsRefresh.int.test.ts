import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, toLocalISO, todayDateOnly } from '@shared/domain/time';
import { createFixture, AT, type Fixture } from './test-fixture';
import { registerAttendance, cancelAttendance } from './attendance';
import { endSession } from './sessions';
import { createExam, enterExamScore } from './exams';
import { registerSubscriptionPayment } from './payments';
import { performanceData, recomputeAnalytics, refreshAnalytics } from './analytics';
import { ANALYTICS_REFRESH_DELAY_MS, AnalyticsRefreshScheduler, resolveAnalyticsScope } from './analyticsRefresh';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
  vi.useRealTimers();
});

function liveData() {
  return performanceData(f.db, f.settings, AT, { from: addDays(todayDateOnly(AT), -90) }, false);
}

function storedStudent(id: number): { avg_degree_pct: number | null; attendance_rate: number | null; score: number | null; risk: string; updated_at: string } {
  return f.db
    .prepare('SELECT avg_degree_pct, attendance_rate, score, risk, updated_at FROM analytics_students WHERE student_id=?')
    .get(id) as { avg_degree_pct: number | null; attendance_rate: number | null; score: number | null; risk: string; updated_at: string };
}

function activeAttendanceId(studentId: number): number | null {
  const row = f.db
    .prepare('SELECT id FROM attendances WHERE student_id=? AND cancelled_at IS NULL ORDER BY id DESC LIMIT 1')
    .get(studentId) as { id: number } | undefined;
  return row?.id ?? null;
}

describe('analytics refresh — scope resolution', () => {
  it('maps attendance, exam, session and settings writes to the affected students', () => {
    expect(resolveAnalyticsScope(f.db, 'attendance.register', { sessionId: f.sessionId, code: 1001 })).toEqual({
      studentIds: [f.students[0]!.id, f.students[1]!.id],
    });
    expect(resolveAnalyticsScope(f.db, 'exams.enterScore', { examId: 1, code: 1002 })).toEqual({ studentIds: [f.students[1]!.id] });
    expect(resolveAnalyticsScope(f.db, 'attendance.cancel', { id: 9, reason: 'x' })).toEqual({ all: true });
    expect(resolveAnalyticsScope(f.db, 'sessions.end', { id: f.sessionId })).toEqual({
      studentIds: [f.students[0]!.id, f.students[1]!.id],
    });
    expect(resolveAnalyticsScope(f.db, 'settings.update', { values: { 'analytics.degreeWeight': 50 } })).toEqual({ all: true });
    expect(resolveAnalyticsScope(f.db, 'performance.data', {})).toBeNull();
    expect(resolveAnalyticsScope(f.db, 'dashboard.get', {})).toBeNull();
  });

  it('resolves an attendance edit through the attendance row', () => {
    const { attendanceId: id } = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    // The edit names one attendance row, so only that student is dirty; the
    // refresh still recomputes the whole group that contains them.
    const scope = resolveAnalyticsScope(f.db, 'attendance.update', { id, status: 'absent' });
    expect(scope).toEqual({ studentIds: [f.students[0]!.id] });
  });
});

describe('analytics refresh — incremental writes', () => {
  it('updates only the affected student and their group', () => {
    recomputeAnalytics(f.db, f.settings, f.admin, AT);
    const other = storedStudent(f.students[1]!.id);
    const groupBefore = f.db.prepare('SELECT updated_at FROM analytics_groups WHERE group_id=?').get(f.groupId) as {
      updated_at: string;
    };

    const later = new Date(AT.getTime() + 5_000);
    const examId = createExam(
      f.db,
      f.admin,
      { name: 'امتحان سريع', gradeId: 1, groupId: f.groupId, maxDegree: 50, passDegree: 25, date: '2026-01-20' },
      later,
    ).id;
    enterExamScore(f.db, f.admin, examId, { code: 1001 }, 45, later, false);
    expect(storedStudent(f.students[0]!.id).avg_degree_pct).toBeNull();

    const result = refreshAnalytics(f.db, f.settings, later, { studentIds: [f.students[0]!.id] }, f.admin.id);
    expect(result).toMatchObject({ mode: 'incremental', students: 1, groups: 1 });

    expect(storedStudent(f.students[0]!.id).avg_degree_pct).toBe(90);
    expect(storedStudent(f.students[1]!.id)).toEqual(other);
    const groupAfter = f.db.prepare('SELECT updated_at, avg_degree_pct FROM analytics_groups WHERE group_id=?').get(f.groupId) as {
      updated_at: string;
      avg_degree_pct: number | null;
    };
    expect(groupAfter.updated_at).not.toBe(groupBefore.updated_at);
    expect(groupAfter.avg_degree_pct).toBe(90);
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='analytics.refresh' AND details_json LIKE '%incremental%'").get()).toBeTruthy();
  });

  it('falls back to the full recompute when the scope is unknown', () => {
    const result = refreshAnalytics(f.db, f.settings, AT, { all: true });
    expect(result.mode).toBe('full');
    expect(result.students).toBe(3);
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM analytics_students').get()).toEqual({ n: 3 });
  });

  it('exposes the stored refresh time through performance.data', () => {
    expect(performanceData(f.db, f.settings, AT, {}, false).analytics).toEqual({ updatedAt: null, students: 0, groups: 0 });
    const later = new Date(AT.getTime() + 10_000);
    refreshAnalytics(f.db, f.settings, later, { studentIds: [f.students[0]!.id] });
    const stored = performanceData(f.db, f.settings, later, {}, false).analytics;
    // Owner report 10: stored as the centre's local wall clock, not UTC.
    expect(stored.updatedAt).toBe(toLocalISO(later));
    expect(stored.students).toBe(1);
    expect(stored.groups).toBe(1);
  });
});

describe('analytics refresh — scheduler', () => {
  it('debounces a burst of writes into one refresh', () => {
    vi.useFakeTimers();
    const scheduler = new AnalyticsRefreshScheduler({ db: f.db, settings: f.settings, now: () => AT });
    scheduler.notify({ studentIds: [f.students[0]!.id] });
    scheduler.notify({ studentIds: [f.students[1]!.id] });
    scheduler.notify({ studentIds: [f.students[0]!.id, f.students[2]!.id] });
    expect(scheduler.pendingCount).toBe(3);

    vi.advanceTimersByTime(ANALYTICS_REFRESH_DELAY_MS - 1);
    expect(scheduler.result).toBeNull();
    vi.advanceTimersByTime(1);
    expect(scheduler.result).toMatchObject({ mode: 'incremental', students: 3, groups: 1 });
    expect(scheduler.pendingCount).toBe(0);

    // A new write after the run starts a fresh window.
    scheduler.notify({ studentIds: [f.students[0]!.id] });
    expect(scheduler.pendingCount).toBe(1);
    vi.advanceTimersByTime(ANALYTICS_REFRESH_DELAY_MS);
    expect(scheduler.result?.students).toBe(1);
    scheduler.dispose();
  });

  it('flushes pending work on demand and stays silent when nothing is pending', () => {
    const scheduler = new AnalyticsRefreshScheduler({ db: f.db, settings: f.settings, now: () => AT, delayMs: 60_000 });
    expect(scheduler.flush()).toBeNull();
    scheduler.notifyFromWrite('attendance.register', { sessionId: f.sessionId, code: 1001 });
    const result = scheduler.flush();
    expect(result?.mode).toBe('incremental');
    expect(result?.students).toBe(2);
    expect(scheduler.flush()).toBeNull();
    scheduler.dispose();
  });

  it('does not throw or lose the write when a refresh fails', () => {
    const scheduler = new AnalyticsRefreshScheduler({
      db: f.db,
      settings: f.settings,
      now: () => AT,
      delayMs: 1,
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    f.db.close(); // force the refresh to fail
    scheduler.notify({ studentIds: [1] });
    expect(() => scheduler.flush()).not.toThrow();
    expect(scheduler.result).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
    f = createFixture(); // afterEach closes this replacement
  });
});

describe('analytics refresh — consistency after random writes', () => {
  it('matches the live domain functions after a mixed write sequence', () => {
    let seed = 20261124;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const pick = <T,>(items: T[]): T => items[Math.floor(random() * items.length)]!;

    const examId = createExam(
      f.db,
      f.admin,
      { name: 'امتحان عشوائي', gradeId: 1, groupId: f.groupId, maxDegree: 100, passDegree: 50, date: '2026-01-20' },
      AT,
    ).id;
    recomputeAnalytics(f.db, f.settings, f.admin, AT);
    const scheduler = new AnalyticsRefreshScheduler({ db: f.db, settings: f.settings, now: () => AT, delayMs: 60_000 });

    for (let step = 0; step < 40; step += 1) {
      const code = pick([1001, 1002, 1003]);
      const student = f.students.find((s) => s.code === code)!;
      const opinion = random();
      try {
        if (opinion < 0.4) {
          const input = { sessionId: f.sessionId, code };
          registerAttendance(f.db, f.settings, f.admin, input, AT);
          scheduler.notifyFromWrite('attendance.register', input);
        } else if (opinion < 0.6) {
          const input = { examId, code };
          enterExamScore(f.db, f.admin, examId, { code }, Math.round(random() * 100), AT, true);
          scheduler.notifyFromWrite('exams.enterScore', input);
        } else if (opinion < 0.75) {
          const input = { studentId: student.id, months: 1 };
          registerSubscriptionPayment(f.db, f.settings, f.admin, input, AT, true);
          scheduler.notifyFromWrite('payments.register', input);
        } else {
          const attendanceId = activeAttendanceId(student.id);
          if (!attendanceId) continue;
          const input = { id: attendanceId, reason: 'تصحيح تجريبي' };
          cancelAttendance(f.db, f.admin, attendanceId, input.reason, AT);
          scheduler.notifyFromWrite('attendance.cancel', input);
        }
      } catch {
        // A random duplicate (same code in one session, same exam) is an
        // expected domain rejection; the next step continues.
      }
    }

    endSession(f.db, f.admin, f.sessionId, AT);
    scheduler.notifyFromWrite('sessions.end', { id: f.sessionId });

    const result = scheduler.flush();
    expect(result).not.toBeNull();
    scheduler.dispose();

    const live = liveData();
    const storedStudents = f.db
      .prepare('SELECT student_id, avg_degree_pct, attendance_rate, score, risk FROM analytics_students')
      .all() as { student_id: number; avg_degree_pct: number | null; attendance_rate: number | null; score: number | null; risk: string }[];
    const storedById = new Map(storedStudents.map((row) => [row.student_id, row]));

    expect(storedStudents.length).toBe(live.students.length);
    for (const metric of live.students) {
      expect(storedById.get(metric.studentId)).toMatchObject({
        avg_degree_pct: metric.avgDegree,
        attendance_rate: metric.attendanceRate,
        score: metric.score,
        risk: metric.risk,
      });
    }

    const storedGroups = f.db
      .prepare('SELECT group_id, avg_degree_pct, attendance_rate, score, risk, students_count, stddev, trend FROM analytics_groups')
      .all() as {
      group_id: number;
      avg_degree_pct: number | null;
      attendance_rate: number | null;
      score: number | null;
      risk: string;
      students_count: number;
      stddev: number;
      trend: string;
    }[];
    const groupById = new Map(storedGroups.map((row) => [row.group_id, row]));
    expect(storedGroups.length).toBe(live.groups.length);
    for (const group of live.groups) {
      expect(groupById.get(group.groupId)).toMatchObject({
        avg_degree_pct: group.avgDegree,
        attendance_rate: group.attendanceRate,
        score: group.score,
        risk: group.risk,
        students_count: group.studentsCount,
        stddev: group.stddev,
        trend: group.trend,
      });
    }
  });
});
