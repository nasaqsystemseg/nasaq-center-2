import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  analyzeStudentImport,
  buildImportTemplate,
  commitStudentImport,
  inspectStudentImport,
  IMPORT_ROW_LIMIT,
  type StudentImportPayload,
} from './studentImport';
import { createStudent, listStudents } from './students';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

const HEADERS = ['الاسم', 'الموبايل', 'الصف', 'المجموعة', 'ملاحظات', 'تاريخ التسجيل'];

function csv(rows: string[][], fileName = 'students.csv'): StudentImportPayload {
  const text = rows.map((row) => row.map((cell) => (cell.includes(',') ? `"${cell}"` : cell)).join(',')).join('\n');
  return { fileName, data: Buffer.from(`\uFEFF${text}`, 'utf8').toString('base64'), mapping: {} };
}

const FULL_MAPPING = {
  name: 'الاسم',
  phone: 'الموبايل',
  grade: 'الصف',
  group: 'المجموعة',
  notes: 'ملاحظات',
  registeredAt: 'تاريخ التسجيل',
};

function base(rows: string[][]): StudentImportPayload {
  return { ...csv([HEADERS, ...rows]), mapping: FULL_MAPPING };
}

function countStudents(): number {
  return (f.db.prepare('SELECT COUNT(*) AS n FROM students').get() as { n: number }).n;
}

function importLogs(): { details_json: string }[] {
  return f.db.prepare("SELECT details_json FROM logs WHERE action='students.import'").all() as { details_json: string }[];
}

describe('student import — parsing and inspection', () => {
  it('reads the Arabic headers and suggests the full mapping', async () => {
    const result = await inspectStudentImport(base([['طالب جديد', '01011112222', 'الصف الأول الثانوي', 'مجموعة 1', '', '']]));
    expect(result.headers).toEqual(HEADERS);
    expect(result.totalRows).toBe(1);
    expect(result.suggestedMapping).toEqual({
      name: 'الاسم',
      phone: 'الموبايل',
      grade: 'الصف',
      group: 'المجموعة',
      notes: 'ملاحظات',
      registeredAt: 'تاريخ التسجيل',
    });
  });

  it('accepts an xlsx workbook, including the downloaded template', async () => {
    const workbook = buildImportTemplate();
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const result = await inspectStudentImport({ fileName: 'template.xlsx', data: buffer.toString('base64'), mapping: {} });
    expect(result.totalRows).toBe(1);
    expect(result.headers).toEqual(HEADERS);
    const preview = await analyzeStudentImport(
      f.db,
      { fileName: 'template.xlsx', data: buffer.toString('base64'), mapping: result.suggestedMapping },
      { canSeePhone: true, now: AT },
    );
    expect(preview.validRows).toBe(1);
    expect(preview.rows[0]?.grade).toBe('الصف الأول الثانوي');
  });

  it('parses a workbook written by a user with only the required columns', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('بيانات');
    sheet.addRow(['اسم الطالب', 'الصف الدراسي', 'رقم الهاتف']);
    sheet.addRow(['منى سعيد', 'الصف الثاني الثانوي', '01122223333']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const inspection = await inspectStudentImport({ fileName: 'list.xlsx', data: buffer.toString('base64'), mapping: {} });
    expect(inspection.suggestedMapping.name).toBe('اسم الطالب');
    expect(inspection.suggestedMapping.grade).toBe('الصف الدراسي');
    expect(inspection.suggestedMapping.phone).toBe('رقم الهاتف');
    const preview = await analyzeStudentImport(
      f.db,
      { fileName: 'list.xlsx', data: buffer.toString('base64'), mapping: inspection.suggestedMapping },
      { canSeePhone: true, now: AT },
    );
    expect(preview.invalidRows).toBe(0);
    expect(preview.rows[0]?.phone).toBe('01122223333');
  });

  it('refuses a file above the 5000-row limit before any row is examined', async () => {
    const rows = Array.from({ length: IMPORT_ROW_LIMIT + 1 }, (_, index) => [`طالب ${index}`, '', 'الصف الأول الثانوي', '', '', '']);
    await expect(inspectStudentImport(base(rows))).rejects.toThrow('IMPORT_TOO_LARGE');
    await expect(analyzeStudentImport(f.db, base(rows), { canSeePhone: true, now: AT })).rejects.toThrow('IMPORT_TOO_LARGE');
  });

  it('rejects an unsupported extension, an empty file and a missing mapping', async () => {
    await expect(
      inspectStudentImport({ fileName: 'students.pdf', data: Buffer.from('x').toString('base64'), mapping: {} }),
    ).rejects.toThrow('UNSUPPORTED_FILE');
    await expect(inspectStudentImport({ fileName: 'empty.csv', data: Buffer.from('').toString('base64'), mapping: {} })).rejects.toThrow(
      'IMPORT_EMPTY',
    );
    const payload = { ...base([['طالب', '', 'الصف الأول الثانوي', '', '', '']]), mapping: { name: 'الاسم' } };
    await expect(analyzeStudentImport(f.db, payload, { canSeePhone: true, now: AT })).rejects.toThrow('MISSING_MAPPING');
    await expect(
      analyzeStudentImport(
        f.db,
        { ...payload, mapping: { name: 'غير موجود', grade: 'الصف' } },
        { canSeePhone: true, now: AT },
      ),
    ).rejects.toThrow('UNKNOWN_COLUMN');
    await expect(
      analyzeStudentImport(
        f.db,
        { ...payload, mapping: { name: 'الاسم', grade: 'الاسم' } },
        { canSeePhone: true, now: AT },
      ),
    ).rejects.toThrow('DUPLICATE_MAPPING');
  });
});

describe('student import — row validation', () => {
  it('matches grades and groups by their Arabic names, ignoring hamza forms', async () => {
    const result = await analyzeStudentImport(
      f.db,
      base([
        ['يوسف كمال', '01033334444', 'الصف الاول الثانوي', 'مجموعه 1', '', ''],
        ['هدى فؤاد', '', '1ث', '', '', ''],
      ]),
      { canSeePhone: true, now: AT },
    );
    expect(result.invalidRows).toBe(0);
    expect(result.rows.map((row) => row.group)).toEqual(['مجموعة 1', '']);
    expect(result.rows.every((row) => row.errors.length === 0)).toBe(true);
  });

  it('explains each bad row: unknown grade, wrong phone, future date', async () => {
    const result = await analyzeStudentImport(
      f.db,
      base([
        ['طالب بصف خطأ', '', 'صف غير موجود', '', '', ''],
        ['طالب بموبايل خطأ', '12', 'الصف الأول الثانوي', '', '', ''],
        ['طالب بتاريخ مستقبلي', '', 'الصف الأول الثانوي', '', '', '2030-01-01'],
        ['طالب بمجموعة خطأ', '', 'الصف الثاني الثانوي', 'مجموعة 1', '', ''],
      ]),
      { canSeePhone: true, now: AT },
    );
    expect(result.invalidRows).toBe(4);
    expect(result.rows[0]?.errors.map((issue) => issue.code)).toContain('GRADE_NOT_FOUND');
    expect(result.rows[1]?.errors.map((issue) => issue.code)).toContain('INVALID_INPUT');
    expect(result.rows[2]?.errors.map((issue) => issue.code)).toContain('INVALID_DATE');
    expect(result.rows[3]?.errors.map((issue) => issue.code)).toContain('GROUP_NOT_FOUND');
  });

  it('detects duplicates against stored students and inside the same file', async () => {
    const existingPhone = (f.db.prepare('SELECT phone FROM students WHERE code=1001').get() as { phone: string }).phone;
    const result = await analyzeStudentImport(
      f.db,
      base([
        // Same name and phone as fixture student 1001.
        ['أحمد محمد علي', existingPhone, 'الصف الأول الثانوي', '', '', ''],
        ['طالب مكرر', '', 'الصف الأول الثانوي', '', '', ''],
        ['طالب مكرر', '', 'الصف الأول الثانوي', '', '', ''],
      ]),
      { canSeePhone: true, now: AT },
    );
    expect(result.rows[0]?.errors.map((issue) => issue.code)).toContain('DUPLICATE_STUDENT');
    expect(result.rows[1]?.errors).toEqual([]);
    expect(result.rows[2]?.errors.map((issue) => issue.code)).toContain('DUPLICATE_ROW');
  });

  it('hides phones when the caller may not view them', async () => {
    const payload = base([['سلمى ماهر', '01099998888', 'الصف الأول الثانوي', '', '', '']]);
    const result = await analyzeStudentImport(f.db, payload, { canSeePhone: false, now: AT });
    expect(result.rows[0]?.phone).toBeNull();
    expect(result.rows[0]?.phoneHidden).toBe(true);
  });

  it('reports a full group instead of overfilling it', async () => {
    f.db.prepare('UPDATE groups SET capacity=2 WHERE id=1').run();
    const result = await analyzeStudentImport(
      f.db,
      base([['طالب زائد', '', 'الصف الأول الثانوي', 'مجموعة 1', '', '']]),
      { canSeePhone: true, now: AT },
    );
    expect(result.rows[0]?.errors.map((issue) => issue.code)).toContain('CAPACITY_FULL');
  });
});

describe('student import — commit', () => {
  it('inserts every row in one transaction with sequential codes and one log row', async () => {
    const payload = base([
      ['ياسمين علي', '01055556666', 'الصف الأول الثانوي', 'مجموعة 1', 'ملاحظة', '2026-01-10'],
      ['كريم سمير', '', '2ث', '', '', ''],
    ]);
    const result = await commitStudentImport(f.db, f.settings, f.admin, payload, AT);
    // Each imported row continues the sequence of its own grade (owner request).
    expect(result).toEqual({ imported: 2, firstCode: 1003, lastCode: 1001 });

    const rows = f.db
      .prepare('SELECT code, name, phone, grade_id, notes, registered_at FROM students WHERE name IN (?, ?)')
      .all('ياسمين علي', 'كريم سمير') as {
      code: number;
      name: string;
      phone: string | null;
      grade_id: number;
      notes: string | null;
      registered_at: string;
    }[];
    const byName = new Map(rows.map((row) => [row.name, row]));
    // Grade 1 already holds 1001 and 1002; grade 2 holds 1003.
    expect(byName.get('ياسمين علي')?.code).toBe(1003);
    expect(byName.get('كريم سمير')?.code).toBe(1001);
    expect(byName.get('ياسمين علي')?.phone).toBe('01055556666');
    expect(byName.get('ياسمين علي')?.notes).toBe('ملاحظة');
    expect(byName.get('ياسمين علي')?.registered_at.startsWith('2026-01-10')).toBe(true);
    expect(byName.get('كريم سمير')?.grade_id).toBe(2);

    const assignment = f.db
      .prepare('SELECT group_id FROM student_group_assignments WHERE student_id=(SELECT id FROM students WHERE code=1003 AND grade_id=1) AND to_date IS NULL')
      .get() as { group_id: number };
    expect(assignment.group_id).toBe(1);

    const logs = importLogs();
    expect(logs).toHaveLength(1);
    expect(JSON.parse(logs[0]!.details_json)).toMatchObject({ fileName: 'students.csv', rows: 2, firstCode: 1003, lastCode: 1001 });

    const all = listStudents(f.db, f.settings, { status: 'all', pageSize: 200 }, AT);
    expect(all.total).toBe(5);
  });

  it('writes nothing when one row is invalid (atomic)', async () => {
    const before = countStudents();
    const payload = base([
      ['طالب سليم', '', 'الصف الأول الثانوي', '', '', ''],
      ['طالب بصف خطأ', '', 'صف غير موجود', '', '', ''],
    ]);
    await expect(commitStudentImport(f.db, f.settings, f.admin, payload, AT)).rejects.toThrow('IMPORT_HAS_ERRORS');
    expect(countStudents()).toBe(before);
    expect(importLogs()).toHaveLength(0);
  });

  it('refuses an empty import and a duplicate-only import', async () => {
    await expect(
      commitStudentImport(f.db, f.settings, f.admin, { fileName: 'empty.csv', data: Buffer.from('').toString('base64'), mapping: {} }, AT),
    ).rejects.toThrow('IMPORT_EMPTY');
    const existingPhone = (f.db.prepare('SELECT phone FROM students WHERE code=1001').get() as { phone: string }).phone;
    await expect(
      commitStudentImport(
        f.db,
        f.settings,
        f.admin,
        base([['أحمد محمد علي', existingPhone, 'الصف الأول الثانوي', '', '', '']]),
        AT,
      ),
    ).rejects.toThrow('IMPORT_HAS_ERRORS');
  });
});

describe('student import — codes are numbered per grade (owner request)', () => {
  it('continues each grade on its own even when the rows interleave', async () => {
    f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
    const payload = base([
      ['صف أول أ', '', 'الصف الأول الثانوي', 'مجموعة 1', '', ''],
      ['صف تاني أ', '', '2ث', '', '', ''],
      ['صف أول ب', '', 'الصف الأول الثانوي', '', '', ''],
      ['صف تاني ب', '', '2ث', '', '', ''],
    ]);
    const result = await commitStudentImport(f.db, f.settings, f.admin, payload, AT);
    expect(result.imported).toBe(4);

    const rows = f.db
      .prepare('SELECT name, code, grade_id FROM students WHERE name LIKE ? ORDER BY name')
      .all('صف %') as { name: string; code: number; grade_id: number }[];
    const byName = new Map(rows.map((row) => [row.name, row]));
    // Grade 1 and grade 2 each start at 1 and continue 2 inside their own grade.
    expect(byName.get('صف أول أ')?.code).toBe(1);
    expect(byName.get('صف أول ب')?.code).toBe(2);
    expect(byName.get('صف تاني أ')?.code).toBe(1);
    expect(byName.get('صف تاني ب')?.code).toBe(2);
    expect(byName.get('صف أول أ')?.grade_id).not.toBe(byName.get('صف تاني أ')?.grade_id);

    // A student created by hand afterwards continues the same sequence.
    const next = createStudent(f.db, f.settings, f.admin, { name: 'طالب بعد الاستيراد', gradeId: 2 }, AT);
    expect(next.student.code).toBe(3);
  });
});
