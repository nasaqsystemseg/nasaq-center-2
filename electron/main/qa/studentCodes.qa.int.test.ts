import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AT, createFixture, TODAY, type Fixture } from '../services/test-fixture';
import {
  createStudent,
  deleteStudent,
  findStudentByCode,
  listStudents,
  nextStudentCode,
  renumberStudentCodes,
  resetStudentCodeSequence,
  updateStudent,
} from '../services/students';
import { getSessionStudentCard, registerAttendance, sessionCounters, updateAttendance } from '../services/attendance';
import { enterExamScore } from '../services/exams';
import { monthlyRevenue, registerSubscriptionPayment } from '../services/payments';

/**
 * QA suite for per-grade student numbering (owner request, C-076).
 *
 * Hill-climbing method: every describe block is one climb step. Each step starts
 * from the state the previous step proved and adds only the harder cases, and a
 * step is kept only when it adds assertions that can fail on their own (a new
 * failure mode). The climb stops when a new case no longer targets something
 * the earlier steps do not already cover; the last block is that stopping point.
 *
 *   Hill 1  numbering itself (many grades, interleaved creation, big numbers)
 *   Hill 2  the owner changes the number: start, reset, renumber, hand edit
 *   Hill 3  the same number in two grades, in every lookup path
 *   Hill 4  money, absence, makeup and exams with shared numbers
 *   Hill 5  deletion, students with no grade, and a wider random-ish workload
 */

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function newStudent(name: string, gradeId: number | null = 1) {
  return createStudent(f.db, f.settings, f.admin, { name, gradeId: gradeId ?? 1 }, AT).student;
}

/** Codes used by one grade, in order. */
function codesOf(gradeId: number): number[] {
  return (
    f.db.prepare('SELECT code FROM students WHERE grade_id=? AND deleted_at IS NULL ORDER BY code').all(gradeId) as {
      code: number;
    }[]
  ).map((row) => row.code);
}

function startAt(value: number): void {
  f.settings.update({ 'students.codeStart': value }, f.admin.id);
}

/** A group and a session for a grade that meets today. */
function sessionForGrade(gradeId: number, name: string): number {
  const groupId = Number(
    f.db
      .prepare(
        `INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status)
         VALUES (?, ?, '["tue","wed","thu"]', '12:00', '14:00', 40, 'active')`,
      )
      .run(name, gradeId).lastInsertRowid,
  );
  return f.insertSession({ groupId, date: TODAY, start: '12:00', end: '14:00' });
}

function rosterOf(sessionId: number): number[] {
  return (f.db.prepare('SELECT student_id FROM session_roster WHERE session_id=?').all(sessionId) as {
    student_id: number;
  }[]).map((row) => row.student_id);
}

describe('hill 1 — each grade keeps its own running number', () => {
  it('interleaved creation in six grades keeps six independent sequences', () => {
    startAt(1);
    const created: { grade: number; code: number }[] = [];
    for (let round = 0; round < 3; round += 1) {
      for (let grade = 1; grade <= 6; grade += 1) {
        created.push({ grade, code: newStudent(`طالب ${grade}-${round}`, grade).code });
      }
    }
    for (const grade of [1, 2, 3, 4, 5, 6]) {
      // The new numbers of each grade are exactly its own 1, 2, 3; the fixture's
      // old 1001..1003 numbers stay where they are.
      expect(created.filter((row) => row.grade === grade).map((row) => row.code)).toEqual([1, 2, 3]);
      expect(codesOf(grade).filter((code) => code < 1000)).toEqual([1, 2, 3]);
    }
  });

  it('a big first grade does not move the second grade', () => {
    startAt(1);
    for (let i = 0; i < 60; i += 1) newStudent(`طالب أولى ${i}`, 1);
    const gradeOne = codesOf(1).filter((code) => code < 1000);
    expect(gradeOne).toHaveLength(60);
    expect(gradeOne.at(-1)).toBe(60);
    expect(newStudent('أول طالب تانية', 2).code).toBe(1);
    expect(newStudent('ثاني طالب تانية', 2).code).toBe(2);
    // …and the first grade continues where it stopped.
    expect(newStudent('طالب أولى 61', 1).code).toBe(61);
  });

  it('the number in the settings, not a fixed 1001, is the first number', () => {
    startAt(500);
    expect(newStudent('أولى 500', 1).code).toBe(500);
    expect(newStudent('تانية 500', 2).code).toBe(500);
    startAt(7);
    // Existing numbers stay; the grade counter restarts at 7 and skips 500 only if taken.
    expect(newStudent('أولى بعد التغيير', 1).code).toBe(7);
    expect(newStudent('تانية بعد التغيير', 2).code).toBe(7);
  });
});

describe('hill 2 — the owner changes the numbering', () => {
  it('start, reset and renumber act inside every grade', () => {
    startAt(1);
    newStudent('أولى أ', 1);
    newStudent('أولى ب', 1);
    newStudent('تانية أ', 2);

    // «رقم بداية الكود» moves every counter, used numbers are skipped.
    startAt(1);
    expect(newStudent('أولى ج', 1).code).toBe(3);
    expect(newStudent('تانية ب', 2).code).toBe(2);
    expect(newStudent('ثالثة أ', 3).code).toBe(1);

    // The explicit reset button starts every grade again from the setting.
    resetStudentCodeSequence(f.db, f.settings, f.admin, AT);
    expect(newStudent('أولى د', 1).code).toBe(4);
    expect(newStudent('تانية ج', 2).code).toBe(3);

    // Renumbering rewrites the live students of each grade to 1..n, the
    // fixture's old 1001..1003 numbers included.
    const before = (f.db.prepare('SELECT COUNT(*) AS n FROM students WHERE deleted_at IS NULL').get() as { n: number }).n;
    const result = renumberStudentCodes(f.db, f.settings, f.admin, AT);
    expect(result.renumbered).toBe(before);
    const expected = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
    expect(codesOf(1)).toEqual(expected(codesOf(1).length));
    expect(codesOf(2)).toEqual(expected(codesOf(2).length));
    expect(codesOf(3)).toEqual(expected(codesOf(3).length));
    expect(codesOf(1)[0]).toBe(1);
    expect(codesOf(2)[0]).toBe(1);
    expect(newStudent('أولى بعد الترقيم', 1).code).toBe(codesOf(1).length);
    expect(newStudent('تانية بعد الترقيم', 2).code).toBe(codesOf(2).length);
  });

  it('a hand-edited number never drags the sequence of its grade', () => {
    startAt(1);
    const first = newStudent('أولى أ', 1);
    const second = newStudent('أولى ب', 1);
    // The admin fixes a mistyped number in the same grade.
    f.db.prepare('UPDATE students SET code=900 WHERE id=?').run(second.id);
    expect(newStudent('أولى ج', 1).code).toBe(3);
    expect(findStudentByCode(f.db, 900, 1)?.id).toBe(second.id);
    expect(findStudentByCode(f.db, 1, 1)?.id).toBe(first.id);
  });

  it('renumbering clears gaps, mixed numbers and deleted rows without touching other grades', () => {
    startAt(1);
    const a = newStudent('أولى أ', 1);
    const b = newStudent('أولى ب', 1);
    const c = newStudent('تانية أ', 2);
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(70, a.id);
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(71, b.id);
    f.db.prepare('UPDATE students SET code=? WHERE id=?').run(4, c.id);
    deleteStudent(f.db, f.admin, b.id, { reason: 'طالب مكرر بالخطأ', confirmCode: 71 }, AT);

    renumberStudentCodes(f.db, f.settings, f.admin, AT);
    // Grade 1 keeps the two fixture students (1001, 1002) plus the live newcomer.
    expect(codesOf(1)).toEqual([1, 2, 3]);
    expect(codesOf(2)).toEqual([1, 2]);
    const archived = f.db.prepare('SELECT code, name FROM students WHERE id=?').get(b.id) as {
      code: number;
      name: string;
    };
    expect(archived.code).toBeLessThan(0);
    expect(archived.name).toBe('طالب محذوف #71');
  });
});

describe('hill 3 — one number, two grades, every lookup path', () => {
  function sharedNumber(): { gradeOne: number; gradeTwo: number } {
    startAt(1);
    const gradeOne = newStudent('طالب أولى', 1);
    const gradeTwo = newStudent('طالب تانية', 2);
    expect([gradeOne.code, gradeTwo.code]).toEqual([1, 1]);
    return { gradeOne: gradeOne.id, gradeTwo: gradeTwo.id };
  }

  it('the students list finds both rows and shows each grade', () => {
    const { gradeOne, gradeTwo } = sharedNumber();
    const found = listStudents(f.db, f.settings, { q: '1' }, AT, []);
    const ids = found.items.map((row) => row.id);
    expect(ids).toContain(gradeOne);
    expect(ids).toContain(gradeTwo);
    const byId = new Map(found.items.map((row) => [row.id, row]));
    expect(byId.get(gradeOne)?.gradeName).not.toBe(byId.get(gradeTwo)?.gradeName);
  });

  it('a graded lookup never returns the other grade and a bare one refuses', () => {
    const { gradeOne, gradeTwo } = sharedNumber();
    expect(findStudentByCode(f.db, 1, 1)?.id).toBe(gradeOne);
    expect(findStudentByCode(f.db, 1, 2)?.id).toBe(gradeTwo);
    expect(findStudentByCode(f.db, 1, 3)).toBeUndefined();
    expect(() => findStudentByCode(f.db, 1)).toThrow('CODE_AMBIGUOUS');
  });

  it('each grade session registers its own student and counts stay separate', () => {
    const { gradeOne, gradeTwo } = sharedNumber();
    const sessionOne = f.insertSession({ groupId: f.groupId, date: '2026-01-21', roster: [gradeOne] });
    const sessionTwo = sessionForGrade(2, 'مجموعة تانية');
    f.db.prepare('INSERT INTO session_roster (session_id, student_id) VALUES (?,?)').run(sessionTwo, gradeTwo);

    const one = registerAttendance(f.db, f.settings, f.admin, { sessionId: sessionOne, code: 1 }, AT);
    const two = registerAttendance(f.db, f.settings, f.admin, { sessionId: sessionTwo, code: 1, late: true }, AT);
    expect(one.card.studentId).toBe(gradeOne);
    expect(two.card.studentId).toBe(gradeTwo);
    expect(two.card.gradeId).toBe(2);

    expect(sessionCounters(f.db, sessionOne).present).toBe(1);
    expect(sessionCounters(f.db, sessionTwo).present).toBe(1);
    expect(sessionCounters(f.db, sessionTwo).absent).toBe(0);
    const rows = f.db
      .prepare('SELECT student_id, status FROM attendances ORDER BY student_id')
      .all() as { student_id: number; status: string }[];
    expect(rows).toEqual([
      { student_id: gradeOne, status: 'present' },
      { student_id: gradeTwo, status: 'late' },
    ]);
  });

  it('an open session with no group refuses a shared number instead of guessing', () => {
    sharedNumber();
    const open = f.insertSession({ groupId: null, date: TODAY, kind: 'extra_open' });
    expect(() => registerAttendance(f.db, f.settings, f.admin, { sessionId: open, code: 1 }, AT)).toThrow('CODE_AMBIGUOUS');
  });
});

describe('hill 4 — money, absence, makeup and exams with shared numbers', () => {
  it('a subscription payment lands on the student of the selected grade only', () => {
    startAt(1);
    const gradeOne = newStudent('طالب أولى', 1);
    const gradeTwo = newStudent('طالب تانية', 2);
    expect([gradeOne.code, gradeTwo.code]).toEqual([1, 1]);

    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: gradeTwo.id }, AT, true);
    const payments = f.db.prepare('SELECT student_id FROM payments WHERE kind=\'subscription\' AND status=\'active\'').all() as {
      student_id: number;
    }[];
    expect(payments).toEqual([{ student_id: gradeTwo.id }]);
    // The other grade's student is still unpaid and revenue comes from one student.
    expect(monthlyRevenue(f.db, '2026-01').total).toBeGreaterThan(0);
    const unpaid = f.db
      .prepare('SELECT COUNT(*) AS n FROM payments WHERE student_id=?')
      .get(gradeOne.id) as { n: number };
    expect(unpaid.n).toBe(0);
  });

  it('an absence is written for the right student of the right grade', () => {
    startAt(1);
    const gradeOne = newStudent('طالب أولى', 1);
    const gradeTwo = newStudent('طالب تانية', 2);
    const sessionTwo = sessionForGrade(2, 'مجموعة تانية');
    f.db.prepare('INSERT INTO session_roster (session_id, student_id) VALUES (?,?)').run(sessionTwo, gradeTwo.id);

    const registered = registerAttendance(f.db, f.settings, f.admin, { sessionId: sessionTwo, code: 1 }, AT);
    updateAttendance(f.db, f.settings, f.admin, registered.attendanceId, { status: 'absent', reason: 'لم يحضر' }, AT);

    const absences = f.db
      .prepare("SELECT student_id FROM attendances WHERE status='absent'")
      .all() as { student_id: number }[];
    expect(absences).toEqual([{ student_id: gradeTwo.id }]);
    expect(
      f.db.prepare('SELECT COUNT(*) AS n FROM attendances WHERE student_id=?').get(gradeOne.id),
    ).toEqual({ n: 0 });
  });

  it('a makeup visitor from another grade is found, warned and recorded as makeup', () => {
    startAt(1);
    const visitor = newStudent('طالب أولى غائب', 1);
    const host = newStudent('طالب تانية', 2);
    expect([visitor.code, host.code]).toEqual([1, 1]);
    const sessionTwo = sessionForGrade(2, 'مجموعة تانية');
    f.db.prepare('INSERT INTO session_roster (session_id, student_id) VALUES (?,?)').run(sessionTwo, host.id);

    // The host grade has its own code 1, so the visitor's number resolves to the
    // host student first — that is why the visitor is scanned with makeup flag.
    const card = getSessionStudentCard(f.db, f.settings, sessionTwo, 1, AT);
    expect(card?.studentId).toBe(host.id);

    // A visitor whose number is unique in the other grade is found and warned.
    startAt(1);
    const uniqueVisitor = newStudent('زائر رقمه مختلف', 1);
    // Grade 1 gives him 2, and grade 2 does not use 2 yet.
    expect(uniqueVisitor.code).toBe(2);
    const visitorCard = getSessionStudentCard(f.db, f.settings, sessionTwo, 2, AT);
    expect(visitorCard?.studentId).toBe(uniqueVisitor.id);
    expect(visitorCard?.inGroup).toBe(false);
    expect(visitorCard?.warnings).toContain('outside_group');

    const registered = registerAttendance(
      f.db,
      f.settings,
      f.admin,
      { sessionId: sessionTwo, code: 2, makeup: true },
      AT,
    );
    expect(registered.card.studentId).toBe(uniqueVisitor.id);
    expect(
      f.db.prepare('SELECT type, status FROM attendances WHERE student_id=?').get(uniqueVisitor.id),
    ).toEqual({ type: 'makeup', status: 'present' });
  });

  it('an exam scores the student of its own grade', () => {
    startAt(1);
    const gradeOne = newStudent('طالب أولى', 1);
    const gradeTwo = newStudent('طالب تانية', 2);
    const exam = (gradeId: number, name: string) =>
      Number(
        f.db
          .prepare('INSERT INTO exams (name, grade_id, date, max_degree, created_at) VALUES (?,?,?,20,?)')
          .run(name, gradeId, TODAY, AT.toISOString()).lastInsertRowid,
      );
    const examOne = exam(1, 'امتحان أولى');
    const examTwo = exam(2, 'امتحان تانية');

    expect(enterExamScore(f.db, f.admin, examOne, { code: 1 }, 11, AT, true).studentId).toBe(gradeOne.id);
    expect(enterExamScore(f.db, f.admin, examTwo, { code: 1 }, 19, AT, true).studentId).toBe(gradeTwo.id);

    const scores = f.db
      .prepare('SELECT exam_id, student_id, degree FROM exam_scores ORDER BY exam_id')
      .all() as { exam_id: number; student_id: number; degree: number }[];
    expect(scores).toEqual([
      { exam_id: examOne, student_id: gradeOne.id, degree: 11 },
      { exam_id: examTwo, student_id: gradeTwo.id, degree: 19 },
    ]);
  });
});

describe('hill 5 — deletion, students without a grade, and the stopping point', () => {
  it('deleting twice in the same grade reuses the freed number without touching the other grade', () => {
    startAt(1);
    const a = newStudent('أولى أ', 1);
    const other = newStudent('تانية أ', 2);
    expect([a.code, other.code]).toEqual([1, 1]);

    deleteStudent(f.db, f.admin, a.id, { reason: 'طالب مكرر بالخطأ', confirmCode: 1 }, AT);
    const replacement = newStudent('أولى بديل', 1);
    expect(replacement.code).toBe(1);
    deleteStudent(f.db, f.admin, replacement.id, { reason: 'طالب مكرر مرة أخرى', confirmCode: 1 }, AT);
    expect(newStudent('أولى بديل ثان', 1).code).toBe(1);
    // The second grade never moved.
    expect(nextStudentCode(f.db, f.settings, 2)).toBe(2);
    expect(
      f.db.prepare('SELECT COUNT(*) AS n FROM students WHERE grade_id=2 AND deleted_at IS NULL').get(),
    ).toEqual({ n: 2 }); // the fixture's grade-2 student + «تانية أ»
  });

  it('an old row with no grade keeps the legacy counter and never clashes with a grade', () => {
    startAt(1);
    // A row written before the grades existed (or imported without one).
    f.db
      .prepare(
        `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
         VALUES (1, 'طالب قديم بلا صف', 'طالب قديم بلا صف', NULL, 'active', '2025-09-01')`,
      )
      .run();
    expect(nextStudentCode(f.db, f.settings, null)).toBe(2);
    // Grade 1 still starts at 1: the old row's number is not inside any grade.
    expect(newStudent('أول طالب صف أول', 1).code).toBe(1);
    expect(newStudent('أول طالب صف ثاني', 2).code).toBe(1);
  });

  it('a student who moves to another grade takes a number of that grade (found by hill climbing)', () => {
    startAt(1);
    const mover = newStudent('طالب ينتقل', 1);
    const stays = newStudent('طالب تانية', 2);
    expect([mover.code, stays.code]).toEqual([1, 1]);

    // Moving to grade 2, where number 1 already belongs to another student.
    const updated = updateStudent(f.db, f.settings, f.admin, mover.id, { gradeId: 2 }, AT);
    expect(updated.gradeId).toBe(2);
    expect(updated.code).toBe(2);
    expect(stays.code).toBe(1);
    // Both students of grade 2 are numbered 1 and 2, without duplicates.
    expect(codesOf(2).filter((code) => code < 1000)).toEqual([1, 2]);
    // Grade 1 continues from its own counter, not from the freed number.
    expect(newStudent('أولى بعد الانتقال', 1).code).toBe(2);
  });

  it('after the move, attendance and payment follow the new grade', () => {
    startAt(1);
    const mover = newStudent('طالب ينتقل', 1);
    createStudent(f.db, f.settings, f.admin, { name: 'طالب أولى آخر', gradeId: 1 }, AT);
    const updated = updateStudent(f.db, f.settings, f.admin, mover.id, { gradeId: 2 }, AT);
    // Grade 2 had no 1 yet (only the fixture's 1003), so he takes 1 there.
    expect(updated.code).toBe(1);
    expect(findStudentByCode(f.db, updated.code, 2)?.id).toBe(mover.id);

    // His old number no longer answers for him in the old grade.
    expect(findStudentByCode(f.db, 1, 1)?.id).not.toBe(mover.id);

    // He is registered in a grade-2 session through his new number.
    const sessionTwo = sessionForGrade(2, 'مجموعة الانتقال');
    expect(rosterOf(sessionTwo)).toEqual([]);
    f.db.prepare('INSERT INTO session_roster (session_id, student_id) VALUES (?,?)').run(sessionTwo, mover.id);
    const card = getSessionStudentCard(f.db, f.settings, sessionTwo, updated.code, AT);
    expect(card?.studentId).toBe(mover.id);
    expect(card?.gradeId).toBe(2);

    // A payment uses the price of his new grade.
    f.db.prepare('UPDATE grades SET subscription_price_cents=90000 WHERE id=2').run();
    const paid = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: mover.id }, AT, true);
    const row = f.db
      .prepare('SELECT amount_cents, list_price_cents, student_id FROM payments WHERE receipt_no=?')
      .get(paid.receiptNo) as { amount_cents: number; list_price_cents: number; student_id: number };
    expect(row.student_id).toBe(mover.id);
    // The price snapshot is the price of his NEW grade (the first month may be prorated).
    expect(row.list_price_cents).toBe(90000);
    expect(row.amount_cents).toBeGreaterThan(0);
  });

  it('a move to a grade keeps a group of the wrong grade refused and changes nothing', () => {
    startAt(1);
    const student = createStudent(f.db, f.settings, f.admin, { name: 'طالب بجروب', gradeId: 1, groupId: f.groupId }, AT).student;
    expect(() => updateStudent(f.db, f.settings, f.admin, student.id, { gradeId: 2 }, AT)).toThrow('WRONG_GRADE');
    const after = findStudentByCode(f.db, student.code, 1);
    expect(after?.id).toBe(student.id);
  });

  it('stops climbing: 90 students over three grades stay exact and unique per grade', () => {
    startAt(1);
    for (let i = 0; i < 30; i += 1) {
      newStudent(`أولى ${i}`, 1);
      newStudent(`تانية ${i}`, 2);
      newStudent(`ثالثة ${i}`, 3);
    }
    for (const grade of [1, 2, 3]) {
      const created = codesOf(grade).filter((code) => code < 1000);
      expect(created).toHaveLength(30);
      expect(created).toEqual(Array.from({ length: 30 }, (_, index) => index + 1));
      expect(new Set(created).size).toBe(30);
      // The next number is exactly 31, not a number borrowed from another grade.
      expect(newStudent(`اختبار ${grade}`, grade).code).toBe(31);
    }
    // The database itself refuses a duplicate inside one grade.
    expect(() =>
      f.db
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (1, 'مكرر', 'مكرر', 1, 'active', '2026-01-10')`,
        )
        .run(),
    ).toThrow(/UNIQUE/);
  });
});
