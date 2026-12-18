import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  createExam,
  enterExamScore,
  examRoster,
  examStudentHistory,
  examSummary,
  getExam,
  getFollowup,
  listExams,
  recentExamScores,
} from './exams';

let f: Fixture;
let examId: number;

beforeEach(() => {
  f = createFixture();
  examId = createExam(f.db, f.admin, { name: 'امتحان يناير', gradeId: 1, groupId: 1, maxDegree: 100, passDegree: 50, date: '2026-01-20' }, AT).id;
});

afterEach(() => {
  f.close();
});

describe('exams — creation and roster', () => {
  it('creates an exam and lists it with grade and group names', () => {
    const exam = getExam(f.db, examId);
    expect(exam).toMatchObject({ name: 'امتحان يناير', gradeName: 'الصف الأول الثانوي', groupName: 'مجموعة 1', maxDegree: 100 });
    expect(listExams(f.db, { gradeId: 1 })).toHaveLength(1);
    expect(listExams(f.db, { gradeId: 2 })).toHaveLength(0);
  });

  it('stores an optional time and refuses a malformed one', () => {
    const timed = createExam(
      f.db,
      f.admin,
      { name: 'امتحان بوقت', gradeId: 1, maxDegree: 20, date: '2026-01-21', time: '09:30' },
      AT,
    );
    expect(getExam(f.db, timed.id).time).toBe('09:30');
    // A record without a time stays valid; an empty value is stored as null.
    expect(getExam(f.db, examId).time).toBeNull();
    const blank = createExam(
      f.db,
      f.admin,
      { name: 'بدون وقت', gradeId: 1, maxDegree: 20, date: '2026-01-21', time: '  ' },
      AT,
    );
    expect(blank.time).toBeNull();
    expect(listExams(f.db, { gradeId: 1 }).find((row) => row.id === timed.id)?.time).toBe('09:30');
    expect(() =>
      createExam(f.db, f.admin, { name: 'وقت خطأ', gradeId: 1, maxDegree: 20, date: '2026-01-21', time: '25:99' }, AT),
    ).toThrow('INVALID_TIME');
  });

  it('rejects invalid names, degrees and references', () => {
    expect(() => createExam(f.db, f.admin, { name: ' ', gradeId: 1, maxDegree: 100, date: '2026-01-20' }, AT)).toThrow(
      'INVALID_NAME',
    );
    expect(() => createExam(f.db, f.admin, { name: 'x', gradeId: 1, maxDegree: 0, date: '2026-01-20' }, AT)).toThrow(
      'INVALID_DEGREE',
    );
    expect(() =>
      createExam(f.db, f.admin, { name: 'x', gradeId: 1, maxDegree: 10, passDegree: 20, date: '2026-01-20' }, AT),
    ).toThrow('INVALID_DEGREE');
    expect(() => createExam(f.db, f.admin, { name: 'x', gradeId: 99, maxDegree: 10, date: '2026-01-20' }, AT)).toThrow(
      'NOT_FOUND:grade',
    );
  });

  it('builds the roster from active students of the exam grade and group', () => {
    const roster = examRoster(f.db, examId);
    expect(roster.students.map((s) => s.code)).toEqual([1001, 1002]);
    const gradeOnly = createExam(f.db, f.admin, { name: 'عام', gradeId: 1, maxDegree: 50, date: '2026-01-20' }, AT);
    expect(examRoster(f.db, gradeOnly.id).students).toHaveLength(2);
  });

  it('counts the exam group — not the whole grade — in studentsCount and the entry summary', () => {
    // A third student in the same grade but in no group must not inflate the
    // progress of a group exam (review م-01).
    f.insertStudent(1099, 'طالب بلا مجموعة', 1);
    expect(getExam(f.db, examId).studentsCount).toBe(2);
    expect(examSummary(f.db, examId).total).toBe(2);
    expect(examSummary(f.db, examId).entered).toBe(0);
    const gradeOnly = createExam(f.db, f.admin, { name: 'عام', gradeId: 1, maxDegree: 50, date: '2026-01-20' }, AT);
    expect(getExam(f.db, gradeOnly.id).studentsCount).toBe(3);
  });
});

describe('exams — score entry', () => {
  it('enters a score by code and computes the percentage', () => {
    const result = enterExamScore(f.db, f.admin, examId, { code: 1001 }, 80, AT, false);
    expect(result).toMatchObject({ code: 1001, degree: 80, percent: 80, updated: false });
    expect(recentExamScores(f.db, examId)[0]).toMatchObject({ code: 1001, percent: 80 });
  });

  it('rejects out-of-range degrees, unknown students and wrong grades', () => {
    expect(() => enterExamScore(f.db, f.admin, examId, { code: 1001 }, 101, AT, false)).toThrow('DEGREE_OUT_OF_RANGE');
    expect(() => enterExamScore(f.db, f.admin, examId, { code: 1001 }, -1, AT, false)).toThrow('DEGREE_OUT_OF_RANGE');
    expect(() => enterExamScore(f.db, f.admin, examId, { code: 9999 }, 50, AT, false)).toThrow('STUDENT_NOT_FOUND');
    expect(() => enterExamScore(f.db, f.admin, examId, { code: 1003 }, 50, AT, false)).toThrow('GRADE_MISMATCH');
  });

  it('requires the edit permission to overwrite an existing score', () => {
    enterExamScore(f.db, f.admin, examId, { code: 1001 }, 60, AT, false);
    expect(() => enterExamScore(f.db, f.admin, examId, { code: 1001 }, 70, AT, false)).toThrow('DUPLICATE_SCORE');
    const updated = enterExamScore(f.db, f.admin, examId, { code: 1001 }, 70, AT, true);
    expect(updated).toMatchObject({ degree: 70, updated: true });
    const log = f.db.prepare("SELECT action FROM logs WHERE action='exams.score.update'").get();
    expect(log).toBeTruthy();
  });

  it('enforces one score per exam and student in the database', () => {
    enterExamScore(f.db, f.admin, examId, { code: 1001 }, 60, AT, false);
    expect(() =>
      f.db
        .prepare('INSERT INTO exam_scores (exam_id, student_id, degree, entered_at) VALUES (?,?,?,?)')
        .run(examId, f.students[0]!.id, 70, AT.toISOString()),
    ).toThrow();
  });

  it('summarises entered scores and pass rate', () => {
    enterExamScore(f.db, f.admin, examId, { code: 1001 }, 80, AT, false);
    enterExamScore(f.db, f.admin, examId, { code: 1002 }, 40, AT, false);
    const summary = examSummary(f.db, examId);
    expect(summary).toMatchObject({ entered: 2, total: 2, average: 60, averagePercent: 60, passRate: 50 });
    expect(examStudentHistory(f.db, f.students[0]!.id)[0]).toMatchObject({ name: 'امتحان يناير', percent: 80 });
  });
});

describe('follow-ups — the same record shape as an exam', () => {
  function createFollowup(name: string, kind: 'daily' | 'weekly', date = '2026-01-21') {
    return createExam(
      f.db,
      f.admin,
      { name, kind, gradeId: 1, groupId: 1, maxDegree: 10, passDegree: 5, date },
      AT,
    );
  }

  it('stores the kind, defaults to an exam and logs the right action', () => {
    expect(getExam(f.db, examId).kind).toBe('exam');
    const daily = createFollowup('متابعة الحصة', 'daily');
    expect(daily).toMatchObject({ kind: 'daily', maxDegree: 10, studentsCount: 2 });
    expect(f.db.prepare("SELECT action, entity FROM logs WHERE action='followups.create'").get()).toEqual({
      action: 'followups.create',
      entity: 'exams',
    });
    expect(f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='exams.create'").get()).toEqual({ n: 1 });
  });

  it('filters every list by its kind', () => {
    createFollowup('يومية 1', 'daily');
    createFollowup('أسبوعية 1', 'weekly');
    expect(listExams(f.db, { kind: 'exam' }).map((row) => row.name)).toEqual(['امتحان يناير']);
    expect(listExams(f.db, { kind: 'daily' }).map((row) => row.name)).toEqual(['يومية 1']);
    expect(listExams(f.db, { kind: 'weekly' }).map((row) => row.name)).toEqual(['أسبوعية 1']);
    expect(listExams(f.db)).toHaveLength(3);
  });

  it('accepts as many follow-ups in one day as the teacher creates', () => {
    for (const name of ['واجب', 'كويز', 'متابعة الحصة']) createFollowup(name, 'daily');
    expect(listExams(f.db, { kind: 'daily' })).toHaveLength(3);
    // Same grade, group and date: no uniqueness rule may refuse the third one.
    expect(
      f.db.prepare("SELECT COUNT(*) AS n FROM exams WHERE kind='daily' AND grade_id=1 AND group_id=1 AND date='2026-01-21'").get(),
    ).toEqual({ n: 3 });
  });

  it('refuses a kind outside the three known values', () => {
    expect(() =>
      createExam(
        f.db,
        f.admin,
        { name: 'واجب', kind: 'homework' as never, gradeId: 1, maxDegree: 10, date: '2026-01-21' },
        AT,
      ),
    ).toThrow('INVALID_KIND');
  });

  it('never exposes an exam through a follow-up read', () => {
    expect(() => getFollowup(f.db, examId)).toThrow('NOT_FOUND:followup');
    const daily = createFollowup('يومية', 'daily');
    expect(getFollowup(f.db, daily.id).kind).toBe('daily');
  });

  it('keeps the student history per kind and logs follow-up entry', () => {
    const daily = createFollowup('متابعة الحصة', 'daily');
    enterExamScore(f.db, f.admin, daily.id, { code: 1001 }, 8, AT, false);
    // The default history stays the exams only.
    expect(examStudentHistory(f.db, f.students[0]!.id)).toHaveLength(0);
    expect(examStudentHistory(f.db, f.students[0]!.id, 12, 'daily')[0]).toMatchObject({
      kind: 'daily',
      name: 'متابعة الحصة',
      percent: 80,
    });
    expect(f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='followups.score.enter'").get()).toEqual({ n: 1 });
    expect(
      examStudentHistory(f.db, f.students[0]!.id, 12, 'weekly'),
    ).toHaveLength(0);
  });
});
