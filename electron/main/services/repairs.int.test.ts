import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, TODAY, type Fixture } from './test-fixture';
import {
  createStudent,
  deleteStudent,
  groupRoster,
  listStudents,
  nextStudentCode,
  renumberStudentCodes,
  resetStudentCodeSequence,
} from './students';
import { createGroup, updateGroup } from './groups';
import { listPaymentOperations, monthlyRevenue, registerSubscriptionPayment, revenueBetween } from './payments';
import { archiveDays } from './archive';
import { toLocalISO } from '@shared/domain/time';
import { zonedNow } from '@shared/domain/timezone';
import { reportData } from './reports';
import { paymentStatusForStudent } from './paymentStatus';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function newStudent(name: string, gradeId = 1, groupId: number | null = null) {
  return createStudent(f.db, f.settings, f.admin, { name, gradeId, groupId }, AT).student;
}

describe('student codes — the sequence is independent of hand edits (owner report 4)', () => {
  it('continues at 6 after a code was edited to 1002', () => {
    // The fixture ships 1001..1003, so the seeded counter starts at 1004.
    const created = [newStudent('طالب أول'), newStudent('طالب ثاني'), newStudent('طالب ثالث')];
    // Grade 1 already holds 1001 and 1002, so the sequence starts at 1003.
    expect(created.map((student) => student.code)).toEqual([1003, 1004, 1005]);

    // The admin renames one code by hand (as the owner did: 1002).
    f.db.prepare('UPDATE students SET code=2002 WHERE id=?').run(created[1]!.id);
    const next = newStudent('طالب رابع');
    expect(next.code).not.toBe(2003);
    expect(next.code).toBe(1006);
  });

  it('never issues a code that is already taken', () => {
    const first = newStudent('طالب أول');
    // A student row is hand-edited onto the exact code the sequence will use next.
    f.db.prepare('UPDATE students SET code=1003 WHERE id=?').run(first.id);
    const taken = newStudent('طالب ثاني');
    expect(taken.code).not.toBe(1003);
    expect(taken.code).toBe(1004);
  });

  it('advances the counter inside the same transaction as the student', () => {
    const first = newStudent('طالب أول');
    const counter = f.db.prepare("SELECT value FROM meta WHERE key='students.nextCode.1'").get() as { value: string };
    expect(first.code).toBe(1003);
    expect(Number(counter.value)).toBe(1004);
    expect(nextStudentCode(f.db, f.settings, 1)).toBe(1004);
    expect(nextStudentCode(f.db, f.settings, 1)).toBe(1005);
  });
});

describe('phase 10 — code start, renumbering and deleted codes (owner reports 4 and 5)', () => {
  it('starts new students from a changed start number', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    expect(newStudent('طالب بداية جديدة').code).toBe(1);
  });

  it('changing the pattern again only affects new students', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const first = newStudent('طالب النمط الأول');
    expect(first.code).toBe(1);

    f.settings.update({ 'students.codeStart': 500 }, f.admin.id);
    expect(newStudent('طالب النمط الثاني').code).toBe(500);
    // The earlier student keeps the code they were given.
    expect(f.db.prepare('SELECT code FROM students WHERE id=?').get(first.id)).toEqual({ code: 1 });
  });

  it('renumbers the current students on demand and continues after them', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const result = renumberStudentCodes(f.db, f.settings, f.admin, AT);
    expect(result.renumbered).toBe(3);
    expect(result.firstCode).toBe(1);
    // Codes restart inside every grade: the fixture holds two grades.
    const byGrade = (gradeId: number) =>
      (
        f.db.prepare('SELECT code FROM students WHERE grade_id=? ORDER BY code').all(gradeId) as { code: number }[]
      ).map((row) => row.code);
    expect(byGrade(1)).toEqual([1, 2]);
    expect(byGrade(2)).toEqual([1]);
    expect(newStudent('طالب بعد إعادة الترقيم').code).toBe(3);
  });

  it('renumbers around a deleted student and archives the old row', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    newStudent('طالب 1');
    const second = newStudent('طالب 2');
    newStudent('طالب 3');
    deleteStudent(f.db, f.admin, second.id, { reason: 'طالب مكرر بالخطأ', confirmCode: second.code }, AT);

    const result = renumberStudentCodes(f.db, f.settings, f.admin, AT);
    // The fixture also holds codes 1001..1003, so five students stay live.
    expect(result.renumbered).toBe(5);
    expect(result.firstCode).toBe(1);
    const live = (f.db.prepare('SELECT grade_id AS gradeId, code FROM students WHERE deleted_at IS NULL ORDER BY grade_id, code').all() as {
      gradeId: number;
      code: number;
    }[]).map((row) => `${row.gradeId}:${row.code}`);
    // Each grade is numbered 1..n on its own.
    expect(live).toEqual(['1:1', '1:2', '1:3', '1:4', '2:1']);
    const archived = f.db.prepare('SELECT code FROM students WHERE id=?').get(second.id) as { code: number };
    expect(archived.code).toBeLessThan(0);
    expect(newStudent('طالب بعد إعادة الترقيم').code).toBe(5);
  });

  it('refuses renumbering for a non-admin', () => {
    expect(() => renumberStudentCodes(f.db, f.settings, f.secretary, AT)).toThrow('FORBIDDEN');
  });

  it('reuses the freed code of a permanently deleted student', () => {
    // The owner's case: a low student is deleted while the last code is much
    // higher; the next newcomer must take the empty low code, not max+1.
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const first = newStudent('طالب 1');
    const second = newStudent('طالب 2');
    const third = newStudent('طالب 3');
    expect([first.code, second.code, third.code]).toEqual([1, 2, 3]);

    deleteStudent(f.db, f.admin, second.id, { reason: 'طالب مكرر بالخطأ', confirmCode: second.code }, AT);
    expect(newStudent('طالب بديل').code).toBe(2);
    // Once the gap is filled the sequence continues after the highest live code.
    expect(newStudent('طالب بعد البديل').code).toBe(4);

    // The anonymised row keeps its money link under a reserved archive code.
    const archived = f.db
      .prepare('SELECT code, name, deleted_at FROM students WHERE id=?')
      .get(second.id) as { code: number; name: string; deleted_at: string | null };
    expect(archived.code).toBeLessThan(0);
    expect(archived.name).toBe('طالب محذوف #2');
    expect(archived.deleted_at).not.toBeNull();
  });

  it('reuses a freed code right after an explicit sequence reset', () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const student = newStudent('طالب سيُحذف');
    expect(student.code).toBe(1);
    deleteStudent(f.db, f.admin, student.id, { reason: 'طالب مكرر بالخطأ', confirmCode: student.code }, AT);

    resetStudentCodeSequence(f.db, f.settings, f.admin, AT);
    expect(newStudent('طالب بعد الحذف').code).toBe(1);
  });
});

describe('phase 10 — a group day change keeps the students already in it (owner report 3)', () => {
  function groupWith(days: string[]) {
    return createGroup(
      f.db,
      f.settings,
      f.admin,
      { name: 'مجموعة أيام', gradeId: 1, days, startTime: '08:00', endTime: '09:00', capacity: 20 },
      AT,
    ).id;
  }

  function nextSessionId(groupId: number, date: string) {
    return (f.db.prepare('SELECT id FROM sessions WHERE group_id=? AND date=?').get(groupId, date) as { id: number } | undefined)?.id;
  }

  it('regenerated sessions start with every current member', () => {
    const groupId = groupWith(['tue']);
    const first = createStudent(f.db, f.settings, f.admin, { name: 'طالب موجود', gradeId: 1, groupId }, AT).student;
    const second = createStudent(f.db, f.settings, f.admin, { name: 'طالبة موجودة', gradeId: 1, groupId }, AT).student;

    updateGroup(f.db, f.settings, f.admin, groupId, { days: ['wed'] }, AT);
    const sessionId = nextSessionId(groupId, '2026-01-21');
    expect(sessionId).toBeTruthy();
    const roster = (f.db.prepare('SELECT student_id FROM session_roster WHERE session_id=?').all(sessionId!) as { student_id: number }[]).map(
      (row) => row.student_id,
    );
    expect(roster.sort()).toEqual([first.id, second.id].sort());
  });

  it('adding a newcomer fills the roster with the members already there', () => {
    const groupId = groupWith(['wed']);
    const first = createStudent(f.db, f.settings, f.admin, { name: 'طالب قديم', gradeId: 1, groupId }, AT).student;
    const second = createStudent(f.db, f.settings, f.admin, { name: 'طالبة قديمة', gradeId: 1, groupId }, AT).student;
    const newcomer = createStudent(f.db, f.settings, f.admin, { name: 'طالب جديد', gradeId: 1, groupId }, AT).student;

    const sessionId = nextSessionId(groupId, '2026-01-21');
    expect(sessionId).toBeTruthy();
    const roster = (f.db.prepare('SELECT student_id FROM session_roster WHERE session_id=?').all(sessionId!) as { student_id: number }[]).map(
      (row) => row.student_id,
    );
    expect(roster.sort()).toEqual([first.id, second.id, newcomer.id].sort());
  });

  it('removes upcoming sessions of a removed day even when their roster was pre-filled', () => {
    const groupId = groupWith(['tue']);
    createStudent(f.db, f.settings, f.admin, { name: 'طالب يملأ القائمة', gradeId: 1, groupId }, AT);
    expect(nextSessionId(groupId, '2026-01-27')).toBeTruthy();

    updateGroup(f.db, f.settings, f.admin, groupId, { days: ['wed'] }, AT);
    expect(nextSessionId(groupId, '2026-01-27')).toBeUndefined();
  });
});

describe('group membership — a student added to a group is visible there (owner report 3)', () => {
  it('lists the new member in the group roster and in upcoming session rosters', () => {
    const student = newStudent('طالب مجموعة جديدة', 1, f.groupId);
    const roster = groupRoster(f.db, f.settings, f.groupId, AT);
    expect(roster.map((row) => row.id)).toContain(student.id);
    expect(roster.find((row) => row.id === student.id)?.code).toBe(student.code);

    const inRoster = f.db
      .prepare('SELECT 1 FROM session_roster WHERE session_id=? AND student_id=?')
      .get(f.sessionId, student.id);
    expect(inRoster).toBeTruthy();
  });

  it('drops the student from the roster when they move to another group', () => {
    const groupB = Number(
      f.db
        .prepare(
          `INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status)
           VALUES ('مجموعة 2', 1, '["wed"]', '12:00', '14:00', 10, 'active')`,
        )
        .run().lastInsertRowid,
    );
    const student = newStudent('طالب متنقل', 1, f.groupId);
    expect(groupRoster(f.db, f.settings, f.groupId, AT).map((row) => row.id)).toContain(student.id);

    f.db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND to_date IS NULL').run(TODAY, student.id);
    f.db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)').run(student.id, groupB, TODAY);

    expect(groupRoster(f.db, f.settings, f.groupId, AT).map((row) => row.id)).not.toContain(student.id);
    expect(groupRoster(f.db, f.settings, groupB, AT).map((row) => row.id)).toContain(student.id);
    // The student still exists: moving never deletes.
    expect(listStudents(f.db, f.settings, { status: 'active' }, AT).items.map((row) => row.id)).toContain(student.id);
  });
});

describe('permanent delete — admin only, money rows kept (owner report 5)', () => {
  it('refuses a secretary and a wrong confirmation code', () => {
    const student = newStudent('طالب للحذف');
    expect(() => deleteStudent(f.db, f.secretary, student.id, { reason: 'طالب مكرر' }, AT)).toThrow('FORBIDDEN');
    expect(() => deleteStudent(f.db, f.admin, student.id, { reason: '  ' }, AT)).toThrow('REASON_REQUIRED');
    expect(() => deleteStudent(f.db, f.admin, student.id, { reason: 'طالب مكرر', confirmCode: 9999 }, AT)).toThrow('CODE_MISMATCH');
  });

  it('anonymises the student, removes attendance/scores and keeps the revenue intact', () => {
    const student = newStudent('طالب له سجلات', 1, f.groupId);
    f.db
      .prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, recorded_at)
         VALUES (?,?, 'present', 'regular', ?)`,
      )
      .run(student.id, f.sessionId, `${TODAY}T10:00:00`);
    const exam = Number(
      f.db.prepare("INSERT INTO exams (name, grade_id, date, max_degree, created_at) VALUES ('امتحان', 1, ?, 20, ?)").run(TODAY, AT.toISOString()).lastInsertRowid,
    );
    f.db
      .prepare('INSERT INTO exam_scores (exam_id, student_id, degree, entered_at, entered_by) VALUES (?,?,?,?,?)')
      .run(exam, student.id, 18, `${TODAY}T10:00:00`, f.admin.id);
    const payment = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id }, AT, true);
    const revenueBefore = revenueBetween(f.db, '2026-01-01', '2026-01-31').total;
    expect(revenueBefore).toBeGreaterThan(0);

    const result = deleteStudent(f.db, f.admin, student.id, { reason: 'طالب مكرر بالخطأ', confirmCode: student.code }, AT);
    expect(result.code).toBe(student.code);
    expect(result.deletedAttendance).toBe(1);
    expect(result.deletedScores).toBe(1);
    expect(result.keptPayments).toBe(1);

    // Gone from every list and from the group.
    const listed = listStudents(f.db, f.settings, { status: 'all' }, AT).items;
    expect(listed.map((row) => row.id)).not.toContain(student.id);
    expect(groupRoster(f.db, f.settings, f.groupId, AT).map((row) => row.id)).not.toContain(student.id);

    // Child rows gone, money rows kept, no orphans.
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM attendances WHERE student_id=?').get(student.id)).toEqual({ n: 0 });
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM exam_scores WHERE student_id=?').get(student.id)).toEqual({ n: 0 });
    const row = f.db.prepare('SELECT name, phone, notes, status, deleted_at FROM students WHERE id=?').get(student.id) as {
      name: string;
      phone: string | null;
      notes: string | null;
      status: string;
      deleted_at: string | null;
    };
    expect(row.name).toBe(`طالب محذوف #${student.code}`);
    expect(row.phone).toBeNull();
    expect(row.notes).toBeNull();
    expect(row.status).toBe('archived');
    expect(row.deleted_at).not.toBeNull();
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM payments WHERE id=? AND student_id=?').get(payment.paymentIds[0], student.id)).toEqual({ n: 1 });
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(revenueBefore);

    // Every reference still points at a real student row.
    const orphans = f.db
      .prepare('SELECT COUNT(*) AS n FROM payments p LEFT JOIN students s ON s.id=p.student_id WHERE s.id IS NULL')
      .get() as { n: number };
    expect(orphans.n).toBe(0);

    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='students.delete'").get() as { details_json: string };
    expect(JSON.parse(log.details_json)).toMatchObject({ code: student.code, reason: 'طالب مكرر بالخطأ' });
  });

  it('leaves no trace of the deleted name or phone anywhere in the database (B-B, phase 9)', () => {
    const student = newStudent('طالب سرى الحذف', 1, f.groupId);
    f.db.prepare("UPDATE students SET phone='01099887766' WHERE id=?").run(student.id);
    // Earlier audit rows (as the old code wrote them) carried the identity.
    f.db
      .prepare(
        `INSERT INTO logs (action, entity, entity_id, details_json, user_id, at)
         VALUES ('students.update','students',?, ?, ?, ?)`,
      )
      .run(String(student.id), JSON.stringify({ name: 'طالب سرى الحذف', phone: '01099887766', changes: ['name'] }), f.admin.id, `${TODAY}T09:00:00`);
    f.db
      .prepare(
        `INSERT INTO logs (action, entity, entity_id, details_json, user_id, at)
         VALUES ('attendance.register','attendances',?, ?, ?, ?)`,
      )
      .run('1', JSON.stringify({ student: 'طالب سرى الحذف', phone: '01099887766', code: student.code }), f.admin.id, `${TODAY}T10:00:00`);

    deleteStudent(f.db, f.admin, student.id, { reason: 'تسجيل مكرر', confirmCode: student.code }, AT);

    // Search every text column of every table — the database holds no trace.
    const tables = f.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as {
      name: string;
    }[];
    const chunks: string[] = [];
    for (const table of tables) {
      const columns = f.db.prepare('SELECT name FROM pragma_table_info(?)').all(table.name) as { name: string }[];
      for (const column of columns) {
        const values = f.db
          .prepare(`SELECT CAST("${column.name}" AS TEXT) AS value FROM "${table.name}"`)
          .all() as { value: string | null }[];
        for (const entry of values) if (entry.value) chunks.push(entry.value);
      }
    }
    const text = chunks.join('\n');
    expect(text).not.toContain('طالب سرى الحذف');
    expect(text).not.toContain('01099887766');
    expect(text).not.toContain('99887766');
    // The money and the code stay, and the delete is logged without the name.
    expect(f.db.prepare('SELECT code FROM students WHERE id=?').get(student.id)).toEqual({ code: student.code });
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='students.delete'").get() as { details_json: string };
    expect(JSON.parse(log.details_json)).toMatchObject({ code: student.code });
    expect(log.details_json).not.toContain('name');
  });
});

describe('time bucketing — local day and month (B-H, phase 9)', () => {
  it('buckets a payment made at 00:30 Cairo into the local day, month and year', () => {
    const student = f.students[0]!;
    // The same instant, whatever the host clock says: 2026-01-01 00:30 in Cairo.
    const now = zonedNow('Africa/Cairo', new Date(Date.UTC(2025, 11, 31, 22, 30, 0)));
    expect(toLocalISO(now)).toBe('2026-01-01T00:30:00');

    const result = registerSubscriptionPayment(
      f.db,
      f.settings,
      f.admin,
      { studentId: student.id, months: 1, requestId: 'req-midnight-boundary' },
      now,
      true,
    );
    const row = f.db.prepare('SELECT created_at FROM payments WHERE id=?').get(result.paymentIds[0]) as {
      created_at: string;
    };
    expect(row.created_at).toBe('2026-01-01T00:30:00');

    // The day and month buckets follow the stored local stamp, never the host.
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-01').total).toBe(result.amountCents);
    expect(revenueBetween(f.db, '2025-12-31', '2025-12-31').total).toBe(0);
    expect(monthlyRevenue(f.db, '2026-01').total).toBe(result.amountCents);
    expect(monthlyRevenue(f.db, '2025-12').total).toBe(0);

    const log = listPaymentOperations(f.db, f.settings, { from: '2026-01-01', to: '2026-01-01' });
    expect(log.items.map((item) => item.id)).toContain(result.paymentIds[0]);
    expect(listPaymentOperations(f.db, f.settings, { from: '2025-12-31', to: '2025-12-31' }).items).toHaveLength(0);

    const report = reportData(f.db, f.settings, { month: '2026-01' }, true, now);
    expect(report.financial.current.revenue).toBeGreaterThanOrEqual(result.amountCents);
    expect(reportData(f.db, f.settings, { month: '2025-12' }, true, now).financial.current.revenue).toBe(0);

    const days = archiveDays(f.db, '2026-01', now);
    expect(days.map((day) => day.date)).toContain('2026-01-01');
  });
});

describe('reports — receivables come from the same payment rule (owner report 6)', () => {
  it('reports the uncovered amount of late students and never counts cancelled money', () => {
    const student = f.students[0]!;
    const data = reportData(f.db, f.settings, { month: '2026-01' }, true, AT);
    expect(data.receivables.dueStudents).toBeGreaterThanOrEqual(1);
    expect(data.receivables.totalDueCents).toBeGreaterThan(0);
    const debtor = data.receivables.topDebtors.find((row) => row.studentId === student.id);
    expect(debtor?.amountCents).toBe(paymentStatusForStudent(f.db, f.settings, student.id, AT).amountDueCents);

    const paid = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id }, AT, true);
    const after = reportData(f.db, f.settings, { month: '2026-01' }, true, AT);
    const afterDebtor = after.receivables.topDebtors.find((row) => row.studentId === student.id);
    expect(afterDebtor).toBeUndefined();
    expect(after.receivables.totalDueCents).toBeLessThan(data.receivables.totalDueCents);
    expect(after.financial.current.revenue).toBe(paid.amountCents);
  });
});
