import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AT, createFixture, TODAY, type Fixture } from './test-fixture';
import {
  createStudent,
  deleteStudent,
  findStudentByCode,
  nextStudentCode,
  renumberStudentCodes,
  resetStudentCodeSequence,
} from './students';
import { registerAttendance } from './attendance';
import { enterExamScore } from './exams';

/**
 * Owner request (2026-12-14): student codes are numbered per grade. «أولى
 * ثانوي» can reach 200 and «ثانية ثانوي» starts again at 1 (or at the number in
 * «رقم بداية الكود»). Attendance, collection and exams resolve the code through
 * the grade they already know, so a number can exist in more than one grade.
 */
let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function newStudent(name: string, gradeId = 1) {
  return createStudent(f.db, f.settings, f.admin, { name, gradeId }, AT).student;
}

describe('per-grade numbering — every grade starts on its own (owner request)', () => {
  it('starts the second grade at 1 after the first grade reached 200', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    // «أولى ثانوي» was numbered before this change: its counter is at 201.
    f.db
      .prepare("INSERT INTO meta (key, value) VALUES ('students.nextCode.1', '201') ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .run();

    expect(newStudent('الطالب الأول في أولى ثانوي', 1).code).toBe(201);
    expect(newStudent('الطالب الأول في تانية ثانوي', 2).code).toBe(1);
    expect(newStudent('الطالب الثاني في تانية ثانوي', 2).code).toBe(2);
    // The two counters never share a value.
    expect(newStudent('الطالب الثاني في أولى ثانوي', 1).code).toBe(202);
  });

  it('numbers each grade from the start and skips only codes used in that grade', () => {
    // The fixture holds 1001, 1002 in grade 1 and 1003 in grade 2, written before
    // this change, so no counter exists yet and each grade starts at 1001.
    expect(newStudent('جديد أولى', 1).code).toBe(1003);
    expect(newStudent('جديد تانية', 2).code).toBe(1001);
    expect(newStudent('جديد ثالثة', 3).code).toBe(1001);
  });

  it('keeps a grade with no students waiting at the configured start', () => {
    f.settings.update({ 'students.codeStart': 7 }, f.admin.id);
    expect(newStudent('طالب أولى', 1).code).toBe(7);
    expect(newStudent('طالب رابعة', 4).code).toBe(7);
    expect(newStudent('طالب خامسة', 5).code).toBe(7);
  });

  it('accepts the same number in two grades and refuses it twice in one grade', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const gradeOne = newStudent('طالب أولى ثانوي', 1);
    const gradeTwo = newStudent('طالب تانية ثانوي', 2);
    expect(gradeOne.code).toBe(1);
    expect(gradeTwo.code).toBe(1);
    expect(() =>
      f.db
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (1, 'مكرر', 'مكرر', 1, 'active', '2026-01-10')`,
        )
        .run(),
    ).toThrow(/UNIQUE/);
    // The same number in another grade is fine.
    expect(() =>
      f.db
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (1, 'مكرر آخر', 'مكرر آخر', 3, 'active', '2026-01-10')`,
        )
        .run(),
    ).not.toThrow();
  });

  it('writes the counter of the student grade only', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    newStudent('طالب أولى', 1);
    const counters = f.db
      .prepare("SELECT key, value FROM meta WHERE key LIKE 'students.nextCode.%' ORDER BY key")
      .all() as { key: string; value: string }[];
    expect(counters).toEqual([{ key: 'students.nextCode.1', value: '2' }]);
  });
});

describe('per-grade numbering — deletion, reset and renumbering', () => {
  it('frees the deleted code in its own grade only', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const first = newStudent('طالب أولى', 1);
    expect(newStudent('طالب تانية', 2).code).toBe(1);

    deleteStudent(f.db, f.admin, first.id, { reason: 'طالب مكرر بالخطأ', confirmCode: first.code }, AT);
    // Grade 1 takes the freed 1 again; grade 2 continues after its own 1.
    expect(newStudent('بديل أولى', 1).code).toBe(1);
    expect(newStudent('ثاني تانية', 2).code).toBe(2);
  });

  it('resets every grade counter from the settings number', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    newStudent('طالب أولى أ', 1);
    newStudent('طالب تانية أ', 2);
    newStudent('طالب ثالثة أ', 3);

    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    resetStudentCodeSequence(f.db, f.settings, f.admin, AT);
    // Code 1 is already used in each of those grades, so the next one skips it.
    expect(newStudent('طالب أولى ب', 1).code).toBe(2);
    expect(newStudent('طالب تانية ب', 2).code).toBe(2);
    expect(newStudent('طالب ثالثة ب', 3).code).toBe(2);
  });

  it('renumbers every grade from 1 independently', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const a = newStudent('أولى أ', 1);
    const b = newStudent('أولى ب', 1);
    const c = newStudent('تانية أ', 2);
    const d = newStudent('ثالثة أ', 3);
    // Hand edits, as an admin could do: gaps and a high number.
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(50, a.id);
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(60, b.id);
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(9, c.id);
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(300, d.id);

    const result = renumberStudentCodes(f.db, f.settings, f.admin, AT);
    expect(result.renumbered).toBe(7); // the fixture's three students + four
    const byGrade = (gradeId: number) =>
      (f.db.prepare('SELECT code FROM students WHERE grade_id=? AND deleted_at IS NULL ORDER BY code').all(gradeId) as {
        code: number;
      }[]).map((row) => row.code);
    expect(byGrade(1)).toEqual([1, 2, 3, 4]);
    expect(byGrade(2)).toEqual([1, 2]);
    expect(byGrade(3)).toEqual([1]);
    // The next newcomer continues after the last code of the grade.
    expect(newStudent('جديد أولى', 1).code).toBe(5);
    expect(newStudent('جديد تانية', 2).code).toBe(3);
    expect(newStudent('جديد رابعة', 4).code).toBe(1);
  });

  it('continues after the highest code when a grade counter is missing', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    newStudent('طالب أولى', 1);
    f.db.prepare("DELETE FROM meta WHERE key LIKE 'students.nextCode.%'").run();
    // A missing counter must not reuse code 1: the sequence skips the taken one.
    expect(nextStudentCode(f.db, f.settings, 1)).toBe(2);
  });
});

describe('per-grade codes — the code is resolved through the grade', () => {
  function twoStudentsSameNumber(): { gradeOneId: number; gradeTwoId: number } {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    return { gradeOneId: newStudent('طالب أولى ثانوي', 1).id, gradeTwoId: newStudent('طالب تانية ثانوي', 2).id };
  }

  it('registers attendance for the student of the session grade', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const groupTwo = Number(
      f.db
        .prepare(
          `INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status)
           VALUES ('مجموعة تانية', 2, '["tue"]', '12:00', '14:00', 20, 'active')`,
        )
        .run().lastInsertRowid,
    );
    const gradeTwo = createStudent(f.db, f.settings, f.admin, { name: 'طالب تانية ثانوي', gradeId: 2, groupId: groupTwo }, AT).student;
    createStudent(f.db, f.settings, f.admin, { name: 'طالب أولى ثانوي', gradeId: 1, groupId: f.groupId }, AT);
    expect(gradeTwo.code).toBe(1);

    const sessionId = f.insertSession({ groupId: groupTwo, date: TODAY, start: '12:00', end: '14:00', roster: [gradeTwo.id] });
    const result = registerAttendance(f.db, f.settings, f.admin, { sessionId, code: 1 }, AT);
    expect(result.card.studentId).toBe(gradeTwo.id);
    expect(result.card.gradeId).toBe(2);
  });

  it('registers the first-grade student in the first-grade session', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const gradeOne = createStudent(f.db, f.settings, f.admin, { name: 'طالب أولى ثانوي', gradeId: 1, groupId: f.groupId }, AT).student;
    createStudent(f.db, f.settings, f.admin, { name: 'طالب تانية ثانوي', gradeId: 2 }, AT);
    expect(gradeOne.code).toBe(1);

    const sessionId = f.insertSession({ groupId: f.groupId, date: '2026-01-21', roster: [gradeOne.id] });
    const result = registerAttendance(f.db, f.settings, f.admin, { sessionId, code: 1 }, AT);
    expect(result.card.studentId).toBe(gradeOne.id);
    expect(result.card.gradeId).toBe(1);
  });

  it('refuses a shared code in an open session instead of picking one', () => {
    twoStudentsSameNumber();
    const openSession = f.insertSession({ groupId: null, date: TODAY, kind: 'extra_open' });
    expect(() => registerAttendance(f.db, f.settings, f.admin, { sessionId: openSession, code: 1 }, AT)).toThrow(
      'CODE_AMBIGUOUS',
    );
  });

  it('enters an exam score for the student of the exam grade', () => {
    const { gradeOneId, gradeTwoId } = twoStudentsSameNumber();
    const insertExam = (gradeId: number) =>
      Number(
        f.db
          .prepare("INSERT INTO exams (name, grade_id, date, max_degree, created_at) VALUES ('امتحان', ?, ?, 20, ?)")
          .run(gradeId, TODAY, AT.toISOString()).lastInsertRowid,
      );
    const gradeTwoExam = insertExam(2);
    const gradeOneExam = insertExam(1);

    const two = enterExamScore(f.db, f.admin, gradeTwoExam, { code: 1 }, 18, AT, true);
    expect(two.studentId).toBe(gradeTwoId);
    const one = enterExamScore(f.db, f.admin, gradeOneExam, { code: 1 }, 15, AT, true);
    expect(one.studentId).toBe(gradeOneId);
  });

  it('refuses a grade-less lookup of a shared code and answers a graded one', () => {
    const { gradeOneId, gradeTwoId } = twoStudentsSameNumber();
    expect(() => findStudentByCode(f.db, 1)).toThrow('CODE_AMBIGUOUS');
    expect(findStudentByCode(f.db, 1, 1)?.id).toBe(gradeOneId);
    expect(findStudentByCode(f.db, 1, 2)?.id).toBe(gradeTwoId);
    expect(findStudentByCode(f.db, 1, 3)).toBeUndefined();
    // A number only one grade uses still resolves without a grade.
    expect(findStudentByCode(f.db, 1, 2)?.id).toBe(gradeTwoId);
    expect(findStudentByCode(f.db, 1001)?.id).toBe(f.students[0]!.id);
  });
});
