import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { archiveStudent, createStudent, listStudents, setStudentStatus, updateStudent, groupMemberIds } from './students';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function list(q: Parameters<typeof listStudents>[2]) {
  return listStudents(f.db, f.settings, q, AT, []);
}

describe('students.list — Arabic search', () => {
  it('finds names written with different hamza/alef forms', () => {
    const result = list({ q: 'احمد' });
    expect(result.items.map((s) => s.code)).toEqual([1001]);
  });

  it('normalizes digits so a Latin code search matches', () => {
    expect(list({ q: '1002' }).items.map((s) => s.code)).toEqual([1002]);
    expect(list({ q: '١٠٠٢' }).items.map((s) => s.code)).toEqual([1002]);
  });

  it('filters by grade and group and paginates the result', () => {
    expect(list({ gradeId: 1 }).total).toBe(2);
    expect(list({ groupId: 1 }).total).toBe(2);
    expect(list({ q: '', pageSize: 2, page: 1 }).items).toHaveLength(2);
    expect(list({ q: '', pageSize: 2, page: 2 }).items).toHaveLength(1);
  });

  it('hides archived students from the default view but keeps the row', () => {
    archiveStudent(f.db, f.admin, f.students[0]!.id, 'انتقال لمدرسة أخرى', AT);
    expect(list({ q: 'احمد' }).total).toBe(0);
    expect(list({ q: 'احمد', status: 'all' }).total).toBe(1);
    const row = f.db.prepare('SELECT status FROM students WHERE id=?').get(f.students[0]!.id) as { status: string };
    expect(row.status).toBe('archived');
  });
});

describe('students.list — shortcut and phone edges', () => {
  it('never matches every phone for a text query without digits (B-024)', () => {
    const result = listStudents(f.db, f.settings, { q: 'احمد', canSearchPhone: true }, AT, []);
    expect(result.items.map((s) => s.code)).toEqual([1001]);
  });

  it('matches a grade shortcut that mixes a digit and a letter (B-025)', () => {
    f.db.prepare("UPDATE grades SET short_name='3ث' WHERE id=1").run();
    const grade = [{ id: 1, shortName: '3ث' }];
    expect(listStudents(f.db, f.settings, { q: '3ث' }, AT, grade).items.map((s) => s.code)).toEqual([1001, 1002]);
    expect(listStudents(f.db, f.settings, { q: '3 ث' }, AT, grade).total).toBe(2);
    expect(listStudents(f.db, f.settings, { q: '3ع' }, AT, grade).total).toBe(0);
  });

  it('finds a student by a digits-only phone number (B-033)', () => {
    createStudent(f.db, f.settings, f.admin, { name: 'هاتف رقمي', phone: '01012345678', gradeId: 1 }, AT);
    expect(listStudents(f.db, f.settings, { q: '01012345678', canSearchPhone: true }, AT, []).items.map((s) => s.code)).toContain(1004);
    expect(listStudents(f.db, f.settings, { q: '1234567', canSearchPhone: true }, AT, []).items.map((s) => s.code)).toContain(1004);
    // Without phone-view permission a long number stays a code search and finds nothing.
    expect(listStudents(f.db, f.settings, { q: '01012345678' }, AT, []).total).toBe(0);
  });

  it('matches a group by its number instead of a digit substring (B-026)', () => {
    f.db
      .prepare(
        "INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status) VALUES (11, 'مجموعة 11', 1, '[]', '14:00', '16:00', 10, 'active')",
      )
      .run();
    updateStudent(f.db, f.settings, f.admin, f.students[1]!.id, { groupId: 11 }, AT);
    expect(list({ q: 'مج 1' }).items.map((s) => s.code)).toEqual([1001]);
    expect(list({ q: 'مج 11' }).items.map((s) => s.code)).toEqual([1002]);
  });
});

describe('students.create — codes, capacity and logging', () => {
  it('assigns the next code and normalizes the name', () => {
    const { student, capacityWarning } = createStudent(
      f.db,
      f.settings,
      f.admin,
      { name: 'منى عبد الرحمن', phone: '01012345678', gradeId: 1 },
      AT,
    );
    expect(capacityWarning).toBe(false);
    expect(student.code).toBe(1004);
    const row = f.db.prepare('SELECT name_normalized FROM students WHERE id=?').get(student.id) as { name_normalized: string };
    expect(row.name_normalized).toBe('مني عبد الرحمن');
    expect(list({ q: 'مني' }).items.map((s) => s.code)).toContain(1004);
  });

  it('refuses a full group unless the caller overrides the capacity', () => {
    f.db.prepare('UPDATE groups SET capacity=2 WHERE id=1').run();
    expect(() =>
      createStudent(f.db, f.settings, f.admin, { name: 'طالب زائد', gradeId: 1, groupId: 1 }, AT),
    ).toThrow('CAPACITY_FULL');

    const { student, capacityWarning } = createStudent(
      f.db,
      f.settings,
      f.admin,
      { name: 'طالب زائد', gradeId: 1, groupId: 1 },
      AT,
      true,
    );
    expect(capacityWarning).toBe(true);
    expect(groupMemberIds(f.db, 1)).toContain(student.id);
  });

  it('rejects a group that belongs to another grade', () => {
    expect(() =>
      createStudent(f.db, f.settings, f.admin, { name: 'طالب خاطئ', gradeId: 2, groupId: 1 }, AT),
    ).toThrow('WRONG_GRADE');
  });

  it('writes the creation log in the same transaction', () => {
    const { student } = createStudent(f.db, f.settings, f.admin, { name: 'طالب جديد', gradeId: 1 }, AT);
    const log = f.db.prepare("SELECT entity_id, details_json FROM logs WHERE action='students.create'").get() as {
      entity_id: string;
      details_json: string;
    };
    expect(log.entity_id).toBe(String(student.id));
    expect(JSON.parse(log.details_json)).toMatchObject({ name: 'طالب جديد', gradeId: 1 });
  });
});

describe('students.update and archive — history is preserved', () => {
  it('moves a student between groups by closing the old assignment', () => {
    const student = f.students[0]!;
    f.db.prepare("INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status) VALUES (2, 'مجموعة 2', 1, '[]', '14:00', '16:00', 10, 'active')").run();

    const detail = updateStudent(f.db, f.settings, f.admin, student.id, { groupId: 2 }, AT);
    expect(detail.groupId).toBe(2);

    const rows = f.db
      .prepare('SELECT group_id, to_date FROM student_group_assignments WHERE student_id=? ORDER BY id')
      .all(student.id) as { group_id: number; to_date: string | null }[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ group_id: 1, to_date: '2026-01-20' });
    expect(rows[1]).toEqual({ group_id: 2, to_date: null });
  });

  it('requires a reason to archive and never deletes the row', () => {
    const student = f.students[1]!;
    expect(() => archiveStudent(f.db, f.admin, student.id, '', AT)).toThrow('REASON_REQUIRED');
    archiveStudent(f.db, f.admin, student.id, 'طلب ولي الأمر', AT);
    const row = f.db
      .prepare('SELECT status, archived_at, archived_by FROM students WHERE id=?')
      .get(student.id) as { status: string; archived_at: string | null; archived_by: number | null };
    expect(row.status).toBe('archived');
    expect(row.archived_at).toBeTruthy();
    expect(row.archived_by).toBe(1);
    const assignment = f.db
      .prepare('SELECT to_date FROM student_group_assignments WHERE student_id=?')
      .get(student.id) as { to_date: string | null };
    expect(assignment.to_date).toBe('2026-01-20');
  });

  it('refuses to update an archived student', () => {
    archiveStudent(f.db, f.admin, f.students[0]!.id, 'أرشفة', AT);
    expect(() => updateStudent(f.db, f.settings, f.admin, f.students[0]!.id, { name: 'اسم' }, AT)).toThrow('NOT_FOUND:student');
  });
});

describe('students.setStatus — pause and resume with a reason', () => {
  it('pauses and resumes an active student, logging before/after and the reason', () => {
    const student = f.students[0]!;
    setStudentStatus(f.db, f.admin, student.id, 'paused', 'سفر مؤقت', AT);
    const paused = f.db.prepare('SELECT status FROM students WHERE id=?').get(student.id) as { status: string };
    expect(paused.status).toBe('paused');

    const pauseLog = f.db
      .prepare("SELECT details_json FROM logs WHERE action='students.status' AND entity_id=? ORDER BY id DESC")
      .get(String(student.id)) as { details_json: string };
    expect(JSON.parse(pauseLog.details_json)).toEqual({ before: 'active', after: 'paused', reason: 'سفر مؤقت' });

    setStudentStatus(f.db, f.admin, student.id, 'active', 'عاد من السفر', AT);
    const active = f.db.prepare('SELECT status FROM students WHERE id=?').get(student.id) as { status: string };
    expect(active.status).toBe('active');
    const resumeLog = f.db
      .prepare("SELECT details_json FROM logs WHERE action='students.status' AND entity_id=? ORDER BY id DESC")
      .get(String(student.id)) as { details_json: string };
    expect(JSON.parse(resumeLog.details_json)).toEqual({ before: 'paused', after: 'active', reason: 'عاد من السفر' });
  });

  it('requires a reason and rejects a no-op transition', () => {
    const student = f.students[1]!;
    expect(() => setStudentStatus(f.db, f.admin, student.id, 'paused', '   ', AT)).toThrow('REASON_REQUIRED');
    expect(() => setStudentStatus(f.db, f.admin, student.id, 'active', 'نفس الحالة', AT)).toThrow('ALREADY_ACTIVE');
    setStudentStatus(f.db, f.admin, student.id, 'paused', 'إيقاف', AT);
    expect(() => setStudentStatus(f.db, f.admin, student.id, 'paused', 'مرة أخرى', AT)).toThrow('ALREADY_PAUSED');
  });

  it('never touches an archived student', () => {
    const student = f.students[1]!;
    archiveStudent(f.db, f.admin, student.id, 'أرشفة', AT);
    expect(() => setStudentStatus(f.db, f.admin, student.id, 'paused', 'إيقاف', AT)).toThrow('NOT_FOUND:student');
  });
});
