import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, TODAY, type Fixture } from './test-fixture';
import { createExam, enterExamScore } from './exams';
import { registerAttendance } from './attendance';
import { endSession, setSessionNotes } from './sessions';
import { groupDetail, performanceStudents } from './analytics';
import { getStudentDetail } from './students';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

const RANGE = { from: '2026-01-01', to: '2026-01-31' };

function addScore(examDate: string, code: number, degree: number, max = 100): void {
  const exam = createExam(
    f.db,
    f.admin,
    { name: `امتحان ${examDate}`, gradeId: 1, groupId: 1, maxDegree: max, date: examDate },
    AT,
  );
  enterExamScore(f.db, f.admin, exam.id, { code }, degree, AT, false);
}

describe('analytics — «أعلى تحسن» and the smart student filters (owner improvement)', () => {
  it('computes improvement as the later half minus the earlier half, in score order', () => {
    addScore('2026-01-10', 1001, 40);
    addScore('2026-01-15', 1001, 80);
    addScore('2026-01-10', 1002, 70);
    addScore('2026-01-15', 1002, 60);
    const rows = performanceStudents(f.db, f.settings, AT, RANGE, { sort: 'improve-desc' }).items;
    // Highest gain first; a decline is still known (-10) so it beats «no scores».
    expect(rows.map((row) => row.code)).toEqual([1001, 1002, 1003]);
    expect(rows.find((row) => row.code === 1001)!.improvement).toBe(40);
    expect(rows.find((row) => row.code === 1002)!.improvement).toBe(-10);
    // No scores: unknown, placed last instead of zero.
    expect(rows.find((row) => row.code === 1003)!.improvement).toBeNull();

    // Three scores: the later two minus the first one.
    addScore('2026-01-18', 1001, 60);
    const after = performanceStudents(f.db, f.settings, AT, RANGE, { sort: 'improve-desc' }).items;
    expect(after.find((row) => row.code === 1001)!.improvement).toBe(30);
  });

  it('filters «غياب أكثر من N» and «درجة أقل من M»', () => {
    addScore('2026-01-10', 1001, 40);
    addScore('2026-01-15', 1001, 80);
    addScore('2026-01-10', 1002, 70);
    addScore('2026-01-15', 1002, 60);
    for (const date of ['2026-01-11', '2026-01-12', '2026-01-13']) {
      const sessionId = f.insertSession({
        groupId: 1,
        date,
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
    const moreThanTwo = performanceStudents(f.db, f.settings, AT, { ...RANGE, minAbsent: 2 });
    expect(moreThanTwo.items.map((row) => row.code)).toEqual([1001]);
    expect(moreThanTwo.items[0]!.absent).toBe(3);
    // «أكثر من» is strict: exactly 3 absences is not more than 3.
    expect(performanceStudents(f.db, f.settings, AT, { ...RANGE, minAbsent: 3 }).total).toBe(0);

    // 1001 average = 60, 1002 average = 65; under 62 only 1001.
    const under62 = performanceStudents(f.db, f.settings, AT, { ...RANGE, maxDegree: 62 });
    expect(under62.items.map((row) => row.code)).toEqual([1001]);
    const under70 = performanceStudents(f.db, f.settings, AT, { ...RANGE, maxDegree: 70 });
    expect(under70.items.map((row) => row.code).sort()).toEqual([1001, 1002]);
    // A student with no scores is never «درجة أقل من» anything.
    expect(under70.items.some((row) => row.code === 1003)).toBe(false);
  });
});

describe('analytics — group details panel (owner improvement)', () => {
  it('returns the group trend, comparison with the other groups and the best time', () => {
    addScore('2026-01-10', 1001, 80);
    // Student 1001 attended the fixture session today (Tuesday).
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    // A Monday session at 16:00 where the only student attended: 100%.
    const monday = f.insertSession({
      groupId: 1,
      date: '2026-01-19',
      start: '16:00',
      end: '18:00',
      status: 'finished',
      roster: [f.students[0]!.id],
    });
    f.db
      .prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
         VALUES (?,?, 'present', 'regular', 1, ?)`,
      )
      .run(f.students[0]!.id, monday, AT.toISOString());
    // A second group so the comparison has another row.
    f.db
      .prepare(
        `INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status)
         VALUES (2, 'مجموعة 2', 1, '["sun"]', '14:00', '16:00', 10, 'active')`,
      )
      .run();

    const detail = groupDetail(f.db, f.settings, AT, 1, RANGE.from, RANGE.to);
    expect(detail).toMatchObject({ groupId: 1, name: 'مجموعة 1', studentsCount: 2 });
    expect(detail.trend).toHaveLength(1);
    expect(detail.trend[0]).toMatchObject({ label: 'يناير 2026' });
    expect(detail.trend[0]!.avgDegree).toBe(80);
    expect(detail.comparison.map((row) => row.groupId)).toEqual(expect.arrayContaining([1, 2]));
    expect(detail.comparison.find((row) => row.groupId === 1)!.current).toBe(true);
    expect(detail.comparison.find((row) => row.groupId === 2)!.current).toBe(false);
    // Monday 2026-01-19 is weekday 1; 16:00 was the best attendance slot.
    expect(detail.bestTime).toEqual({ weekday: 1, startTime: '16:00', rate: 100, sessions: 1 });
  });

  it('reports no best time for a group with no attended sessions and refuses an unknown group', () => {
    const detail = groupDetail(f.db, f.settings, AT, 1, RANGE.from, RANGE.to);
    expect(detail.bestTime).toBeNull();
    expect(() => groupDetail(f.db, f.settings, AT, 999, RANGE.from, RANGE.to)).toThrow('NOT_FOUND:group');
  });
});

describe('sessions — notes (owner improvement)', () => {
  it('saves, trims, clears and logs a session note', () => {
    const saved = setSessionNotes(f.db, f.admin, f.sessionId, '  شرح الوحدة الأولى — واجب صفحة 12  ', AT);
    expect(saved.notes).toBe('شرح الوحدة الأولى — واجب صفحة 12');
    expect(f.db.prepare('SELECT action, details_json FROM logs WHERE action=?').get('sessions.notes')).toBeTruthy();
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='sessions.notes' ORDER BY id DESC").get() as {
      details_json: string;
    };
    expect(JSON.parse(log.details_json)).toMatchObject({ sessionId: f.sessionId, notes: 'شرح الوحدة الأولى — واجب صفحة 12' });

    const cleared = setSessionNotes(f.db, f.admin, f.sessionId, '   ', AT);
    expect(cleared.notes).toBeNull();
    expect(setSessionNotes(f.db, f.admin, f.sessionId, null, AT).notes).toBeNull();
  });

  it('refuses a too-long note and an unknown session', () => {
    expect(() => setSessionNotes(f.db, f.admin, f.sessionId, 'x'.repeat(1001), AT)).toThrow('INVALID_NOTES');
    expect(() => setSessionNotes(f.db, f.admin, 9999, 'ملاحظة', AT)).toThrow('NOT_FOUND:session');
  });

  it('shows the session note on the student attendance history', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    setSessionNotes(f.db, f.admin, f.sessionId, 'واجب صفحة 12', AT);
    const student = getStudentDetail(f.db, f.settings, f.students[0]!.id, AT);
    expect(student.attendance[0]).toMatchObject({ date: TODAY, sessionNote: 'واجب صفحة 12' });
  });
});
