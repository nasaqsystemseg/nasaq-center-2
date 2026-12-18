import ExcelJS from 'exceljs';
import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { nextStudentCode } from './students';
import { normalizeArabic, normalizeDigits } from '@shared/domain/arabic';
import { isValidDateOnly, parseDateOnly, toDateOnly, todayDateOnly, toLocalISO } from '@shared/domain/time';

/**
 * Excel/CSV import of students (SPEC 8.3, F-12).
 *
 * The renderer only forwards the bytes of the file the user picked; parsing,
 * validation and writing happen here so the UI can never bypass a rule. The
 * import is all-or-nothing: one invalid row leaves the database untouched and
 * the preview explains exactly which rows are wrong.
 */

export const IMPORT_ROW_LIMIT = 5000;
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;

export const IMPORT_FIELDS = ['name', 'phone', 'grade', 'group', 'notes', 'registeredAt'] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportMapping = Partial<Record<ImportField, string>>;

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  name: 'الاسم',
  phone: 'الموبايل',
  grade: 'الصف',
  group: 'المجموعة',
  notes: 'ملاحظات',
  registeredAt: 'تاريخ التسجيل',
};

export interface ImportIssue {
  code: string;
  field: ImportField | 'row';
}

export interface ImportPreviewRow {
  rowNumber: number;
  name: string;
  /** Null when the caller may not view phones, even if the file had one. */
  phone: string | null;
  phoneHidden: boolean;
  grade: string;
  group: string;
  notes: string;
  registeredAt: string | null;
  errors: ImportIssue[];
}

export interface StudentImportPreview {
  fileName: string;
  headers: string[];
  mapping: ImportMapping;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: ImportPreviewRow[];
}

export interface StudentImportPayload {
  fileName: string;
  /** Base64 of the whole file, sent from the renderer picker. */
  data: string;
  mapping: ImportMapping;
}

export interface StudentImportResult {
  imported: number;
  firstCode: number;
  lastCode: number;
}

/* ------------------------------------------------------------------ parsing */

/** Normalizes a header/alias for matching: diacritics, alef forms, spacing. */
function headerKey(value: string): string {
  return normalizeArabic(value.replace(/[*:]/g, ' ').replace(/\s+/g, ' ').trim());
}

const HEADER_ALIASES: Record<ImportField, string[]> = {
  name: ['الاسم', 'اسم الطالب', 'اسم', 'name', 'student name'],
  phone: ['الموبايل', 'الهاتف', 'التليفون', 'رقم الموبايل', 'رقم الهاتف', 'phone', 'mobile', 'telephone'],
  grade: ['الصف', 'الصف الدراسي', 'المرحلة', 'grade', 'class'],
  group: ['المجموعة', 'الجروب', 'group'],
  notes: ['ملاحظات', 'الملاحظات', 'notes', 'note'],
  registeredAt: ['تاريخ التسجيل', 'تاريخ الالتحاق', 'registered at', 'registered', 'date'],
};

export function suggestImportMapping(headers: string[]): ImportMapping {
  const mapping: ImportMapping = {};
  const used = new Set<string>();
  for (const field of IMPORT_FIELDS) {
    const aliases = HEADER_ALIASES[field].map(headerKey);
    const found = headers.find((header) => !used.has(header) && aliases.includes(headerKey(header)));
    if (found) {
      mapping[field] = found;
      used.add(found);
    }
  }
  return mapping;
}

function detectDelimiter(line: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === ',') commas += 1;
    else if (!quoted && ch === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]!;
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

async function parseXlsx(buffer: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: string[][] = [];
  const columns = Math.max(sheet.columnCount, 1);
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    for (let column = 1; column <= columns; column += 1) {
      const cell = row.getCell(column);
      if (cell.value instanceof Date) values.push(toDateOnly(cell.value));
      else values.push(String(cell.text ?? '').trim());
    }
    rows.push(values);
  });
  return rows;
}

function decodePayload(payload: StudentImportPayload): Buffer {
  const name = payload.fileName.toLowerCase();
  if (!name.endsWith('.xlsx') && !name.endsWith('.csv')) throw new Error('UNSUPPORTED_FILE');
  const buffer = Buffer.from(payload.data, 'base64');
  if (buffer.length === 0) throw new Error('IMPORT_EMPTY');
  if (buffer.length > IMPORT_MAX_BYTES) throw new Error('IMPORT_TOO_LARGE');
  return buffer;
}

interface ParsedTable {
  headers: string[];
  /** Data rows with the 1-based spreadsheet row number they came from. */
  rows: { rowNumber: number; cells: string[] }[];
}

async function readTable(payload: StudentImportPayload): Promise<ParsedTable> {
  const buffer = decodePayload(payload);
  const raw = payload.fileName.toLowerCase().endsWith('.csv')
    ? parseCsv(buffer.toString('utf8'))
    : await parseXlsx(buffer);
  const headerIndex = raw.findIndex((row) => row.filter((cell) => cell.trim() !== '').length >= 2);
  if (headerIndex < 0) throw new Error('IMPORT_EMPTY');
  const headers = (raw[headerIndex] ?? []).map((cell) => cell.trim());
  const rows = raw
    .slice(headerIndex + 1)
    .map((cells, index) => ({ rowNumber: headerIndex + 2 + index, cells }))
    .filter((row) => row.cells.some((cell) => cell.trim() !== ''));
  if (rows.length === 0) throw new Error('IMPORT_EMPTY');
  if (rows.length > IMPORT_ROW_LIMIT) throw new Error('IMPORT_TOO_LARGE');
  return { headers, rows };
}

function validateMapping(headers: string[], mapping: ImportMapping): void {
  const mapped = IMPORT_FIELDS.map((field) => mapping[field]).filter((header): header is string => !!header);
  if (mapped.length !== new Set(mapped).size) throw new Error('DUPLICATE_MAPPING');
  for (const header of mapped) {
    if (!headers.includes(header)) throw new Error('UNKNOWN_COLUMN');
  }
  if (!mapping.name || !mapping.grade) throw new Error('MISSING_MAPPING');
}

/* ---------------------------------------------------------------- analysis */

interface GradeLookup {
  byName: Map<string, number>;
}

interface GroupLookup {
  byGradeAndName: Map<string, { id: number; name: string; capacity: number }>;
  byName: Map<string, { id: number; name: string; capacity: number }[]>;
}

function gradeLookup(db: DB): GradeLookup {
  const rows = db.prepare('SELECT id, name, short_name, active FROM grades').all() as {
    id: number;
    name: string;
    short_name: string;
    active: number;
  }[];
  const byName = new Map<string, number>();
  for (const row of rows) {
    if (row.active !== 1) continue;
    byName.set(headerKey(row.name), row.id);
    byName.set(headerKey(row.short_name), row.id);
  }
  return { byName };
}

function groupLookup(db: DB): GroupLookup {
  const rows = db.prepare("SELECT id, name, grade_id, capacity FROM groups WHERE status='active'").all() as {
    id: number;
    name: string;
    grade_id: number;
    capacity: number;
  }[];
  const byGradeAndName = new Map<string, { id: number; name: string; capacity: number }>();
  const byName = new Map<string, { id: number; name: string; capacity: number }[]>();
  for (const row of rows) {
    const entry = { id: row.id, name: row.name, capacity: row.capacity };
    byGradeAndName.set(`${row.grade_id}|${headerKey(row.name)}`, entry);
    const list = byName.get(headerKey(row.name)) ?? [];
    list.push(entry);
    byName.set(headerKey(row.name), list);
  }
  return { byGradeAndName, byName };
}

function phoneDigits(value: string | null): string {
  return normalizeDigits(value ?? '').replace(/\D/g, '');
}

function duplicateKey(name: string, phone: string | null): string {
  return `${headerKey(name)}|${phoneDigits(phone)}`;
}

function parseRegisteredAt(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (isValidDateOnly(value.slice(0, 10))) return value.slice(0, 10);
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (match) {
    const [, d, m, y] = match;
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (isValidDateOnly(date)) return date;
  }
  return null;
}

export interface StudentImportInspection {
  fileName: string;
  headers: string[];
  suggestedMapping: ImportMapping;
  totalRows: number;
}

/** Reads the headers and row count so the UI can offer a mapping before validating rows. */
export async function inspectStudentImport(payload: StudentImportPayload): Promise<StudentImportInspection> {
  const table = await readTable(payload);
  return {
    fileName: payload.fileName,
    headers: table.headers,
    suggestedMapping: suggestImportMapping(table.headers),
    totalRows: table.rows.length,
  };
}

export interface AnalyzeOptions {
  canSeePhone: boolean;
  now: Date;
}

export async function analyzeStudentImport(
  db: DB,
  payload: StudentImportPayload,
  options: AnalyzeOptions,
): Promise<StudentImportPreview> {
  const table = await readTable(payload);
  const mapping: ImportMapping = {};
  for (const field of IMPORT_FIELDS) {
    const header = payload.mapping[field];
    if (header) mapping[field] = header;
  }
  validateMapping(table.headers, mapping);

  const grades = gradeLookup(db);
  const groups = groupLookup(db);
  const existing = db.prepare('SELECT code, name_normalized, phone FROM students').all() as {
    code: number;
    name_normalized: string;
    phone: string | null;
  }[];
  const existingKeys = new Map<string, number>();
  for (const row of existing) existingKeys.set(`${row.name_normalized}|${phoneDigits(row.phone)}`, row.code);

  const groupCounts = new Map<number, number>();
  (db.prepare('SELECT group_id, COUNT(*) AS n FROM student_group_assignments WHERE to_date IS NULL GROUP BY group_id').all() as {
    group_id: number;
    n: number;
  }[]).forEach((row) => groupCounts.set(row.group_id, row.n));

  const today = todayDateOnly(options.now);
  const seen = new Set<string>();
  const rows: ImportPreviewRow[] = [];

  const cell = (source: string[], header: string | undefined): string => {
    if (!header) return '';
    const index = table.headers.indexOf(header);
    return index < 0 ? '' : String(source[index] ?? '').trim();
  };

  for (const row of table.rows) {
    const name = cell(row.cells, mapping.name);
    const rawPhone = cell(row.cells, mapping.phone);
    const gradeText = cell(row.cells, mapping.grade);
    const groupText = cell(row.cells, mapping.group);
    const notes = cell(row.cells, mapping.notes);
    const registeredRaw = cell(row.cells, mapping.registeredAt);
    const errors: ImportIssue[] = [];

    if (name.length < 2 || name.length > 120) errors.push({ code: 'INVALID_DISPLAY_NAME', field: 'name' });
    if (rawPhone && !/^[+\d\s-]{7,20}$/.test(rawPhone)) errors.push({ code: 'INVALID_INPUT', field: 'phone' });
    if (notes.length > 2000) errors.push({ code: 'INVALID_INPUT', field: 'notes' });

    const gradeId = gradeText ? grades.byName.get(headerKey(gradeText)) : undefined;
    if (!gradeText || gradeId == null) errors.push({ code: 'GRADE_NOT_FOUND', field: 'grade' });

    let group: { id: number; name: string; capacity: number } | undefined;
    if (groupText) {
      if (gradeId != null) {
        group = groups.byGradeAndName.get(`${gradeId}|${headerKey(groupText)}`);
      } else {
        const matches = groups.byName.get(headerKey(groupText)) ?? [];
        group = matches.length === 1 ? matches[0] : undefined;
      }
      if (!group) errors.push({ code: 'GROUP_NOT_FOUND', field: 'group' });
      else {
        const used = groupCounts.get(group.id) ?? 0;
        if (used >= group.capacity) errors.push({ code: 'CAPACITY_FULL', field: 'group' });
        else groupCounts.set(group.id, used + 1);
      }
    }

    let registeredAt: string | null = null;
    if (registeredRaw) {
      const parsed = parseRegisteredAt(registeredRaw);
      if (!parsed || parsed > today) errors.push({ code: 'INVALID_DATE', field: 'registeredAt' });
      else registeredAt = parsed;
    }

    if (name.length >= 2) {
      const key = duplicateKey(name, rawPhone || null);
      if (seen.has(key)) errors.push({ code: 'DUPLICATE_ROW', field: 'row' });
      else if (existingKeys.has(key)) errors.push({ code: 'DUPLICATE_STUDENT', field: 'row' });
      seen.add(key);
    }

    rows.push({
      rowNumber: row.rowNumber,
      name,
      phone: options.canSeePhone && rawPhone ? rawPhone : null,
      phoneHidden: !options.canSeePhone && !!rawPhone,
      grade: gradeText,
      group: group?.name ?? groupText,
      notes,
      registeredAt,
      errors,
    });
  }

  const invalidRows = rows.filter((row) => row.errors.length > 0).length;
  return {
    fileName: payload.fileName,
    headers: table.headers,
    mapping,
    totalRows: rows.length,
    validRows: rows.length - invalidRows,
    invalidRows,
    rows,
  };
}

/* ----------------------------------------------------------------- writing */

export async function commitStudentImport(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  payload: StudentImportPayload,
  now: Date,
): Promise<StudentImportResult> {
  const preview = await analyzeStudentImport(db, payload, { canSeePhone: true, now });
  if (preview.totalRows === 0) throw new Error('IMPORT_EMPTY');
  if (preview.invalidRows > 0) throw new Error('IMPORT_HAS_ERRORS');

  const grades = gradeLookup(db);
  const groups = groupLookup(db);
  const at = toLocalISO(now);
  const today = todayDateOnly(now);
  const mapping = preview.mapping;

  const insertStudent = db.prepare(
    `INSERT INTO students (code, name, name_normalized, phone, grade_id, status, photo_path, notes, registered_at)
     VALUES (?,?,?,?,?, 'active', NULL, ?, ?)`,
  );
  const insertAssignment = db.prepare(
    'INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)',
  );

  let firstCode = 0;
  let lastCode = 0;
  const imported = db.transaction(() => {
    const tableRows = preview.rows.map((row) => row);
    for (const row of tableRows) {
      const gradeId = grades.byName.get(headerKey(row.grade));
      if (gradeId == null) throw new Error('GRADE_NOT_FOUND');
      // Codes are numbered per grade, so each row continues its own grade.
      const code = nextStudentCode(db, settings, gradeId);
      if (firstCode === 0) firstCode = code;
      const registeredAt = row.registeredAt
        ? toLocalISO(new Date(parseDateOnly(row.registeredAt).getTime() + 9 * 60 * 60 * 1000))
        : at;
      const result = insertStudent.run(
        code,
        row.name,
        normalizeArabic(row.name),
        row.phone || null,
        gradeId,
        row.notes || null,
        registeredAt,
      );
      const studentId = Number(result.lastInsertRowid);
      if (row.group) {
        const group = groups.byGradeAndName.get(`${gradeId}|${headerKey(row.group)}`);
        if (!group) throw new Error('GROUP_NOT_FOUND');
        insertAssignment.run(studentId, group.id, today);
      }
      lastCode = code;
    }
    writeLog(db, {
      action: 'students.import',
      entity: 'students',
      entityId: null,
      details: {
        fileName: payload.fileName,
        rows: tableRows.length,
        firstCode,
        lastCode,
        mapping,
      },
      userId: actor.id,
      at,
    });
    return tableRows.length;
  })();

  return { imported, firstCode, lastCode };
}

/** Arabic-labelled header row plus one example row; the parser reads this file back unchanged. */
export function buildImportTemplate(): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'نسق سنتر';
  const sheet = workbook.addWorksheet('الطلاب', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  const columns: ImportField[] = ['name', 'phone', 'grade', 'group', 'notes', 'registeredAt'];
  sheet.columns = columns.map((field) => ({
    header: IMPORT_FIELD_LABELS[field],
    key: field,
    width: field === 'notes' ? 34 : 20,
  }));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  sheet.addRow({
    name: 'أحمد محمد',
    phone: '01000000000',
    grade: 'الصف الأول الثانوي',
    group: '',
    notes: '',
    registeredAt: '',
  });
  sheet.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }];
  return workbook;
}
