import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { loadPaymentContext, statusForStudent } from './paymentStatus';
import { normalizeArabic, normalizeDigits, normalizeShortcut, parseSearchShortcut } from '@shared/domain/arabic';
import { addDays, isValidMonth, monthKey, toLocalISO, todayDateOnly } from '@shared/domain/time';
import type { PaymentState } from '@shared/domain/paymentStatus';
import { firstMonthCharge, type FirstMonthCharge } from '@shared/domain/firstMonth';
import { readFirstMonthSettings } from './paymentStatus';
import type { StudentDetail, StudentListItem } from '@shared/types';

interface StudentRow {
  id: number;
  code: number;
  name: string;
  name_normalized: string;
  phone: string | null;
  grade_id: number | null;
  status: 'active' | 'paused' | 'archived';
  photo_path: string | null;
  notes: string | null;
  registered_at: string;
  archived_at: string | null;
  archived_by: number | null;
  grade_name: string | null;
  grade_short_name: string | null;
  group_id: number | null;
  group_name: string | null;
  assignment_from: string | null;
  billing_start_month: string | null;
  first_month_ratio_bp: number | null;
  first_month_method: string | null;
  first_month_locked_at: string | null;
  deleted_at: string | null;
}

const BASE_SELECT = `
  SELECT s.*, g.name AS grade_name, g.short_name AS grade_short_name,
    (SELECT a.group_id FROM student_group_assignments a WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS group_id,
    (SELECT gr.name FROM student_group_assignments a JOIN groups gr ON gr.id=a.group_id
      WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS group_name,
    (SELECT a.from_date FROM student_group_assignments a WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS assignment_from
  FROM students s LEFT JOIN grades g ON g.id=s.grade_id`;

export interface StudentQuery {
  q?: string;
  gradeId?: number | null;
  groupId?: number | null;
  status?: 'active' | 'paused' | 'archived' | 'all';
  payment?: PaymentState | 'all';
  page?: number;
  pageSize?: number;
  sort?: 'code' | 'name' | 'registered';
  direction?: 'asc' | 'desc';
  canSearchPhone?: boolean;
  highAbsenceOnly?: boolean;
}

interface StatusMaps {
  absence30: Map<number, number>;
  highAbsence: Set<number>;
}

function loadAbsenceMaps(db: DB, settings: SettingsService, now: Date, studentIds?: number[]): StatusMaps {
  const since = addDays(todayDateOnly(now), -30);
  const scoped = studentIds != null && studentIds.length > 0;
  const filter = scoped ? ` AND student_id IN (${studentIds.map(() => '?').join(',')})` : '';
  const rows = db
    .prepare(
      `SELECT student_id, COUNT(*) AS n FROM attendances
       WHERE cancelled_at IS NULL AND status='absent' AND recorded_at >= ?${filter}
       GROUP BY student_id`,
    )
    .all(since, ...(scoped ? studentIds : [])) as { student_id: number; n: number }[];
  const threshold = Math.max(1, settings.getNumber('attendance.absenceThreshold'));
  const absence30 = new Map(rows.map((r) => [r.student_id, r.n]));
  const highAbsence = new Set(rows.filter((r) => r.n >= threshold).map((r) => r.student_id));
  return { absence30, highAbsence };
}

function pricing(row: StudentRow) {
  return {
    id: row.id,
    registeredAt: row.registered_at,
    gradeId: row.grade_id,
    billingStartMonth: row.billing_start_month,
    firstMonthRatioBp: row.first_month_ratio_bp,
    firstMonthMethod: row.first_month_method,
  };
}

/** N-15: freezes the first-month decision on the student at registration. */
function freezeFirstMonth(
  db: DB,
  settings: SettingsService,
  registeredAt: string,
  gradeId: number,
  groupId: number | null,
): FirstMonthCharge {
  const price =
    (db.prepare('SELECT subscription_price_cents AS p FROM grades WHERE id=?').get(gradeId) as { p: number } | undefined)?.p ?? 0;
  let days: string[] = [];
  if (groupId != null) {
    const row = db.prepare('SELECT days_json FROM groups WHERE id=?').get(groupId) as { days_json: string } | undefined;
    try {
      const parsed = row?.days_json ? JSON.parse(row.days_json) : [];
      days = Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === 'string') : [];
    } catch {
      days = [];
    }
  }
  const month = registeredAt.slice(0, 7);
  const cancelledDates =
    groupId == null
      ? []
      : (db
          .prepare("SELECT date FROM sessions WHERE group_id=? AND status='cancelled' AND substr(date,1,7)=?")
          .all(groupId, month) as { date: string }[]).map((r) => r.date);
  return firstMonthCharge({
    registeredAt,
    monthPriceCents: price,
    settings: readFirstMonthSettings(settings),
    groupDays: days,
    offDays: settings.getArray<string>('center.offDays'),
    cancelledDates,
  });
}

function summary(row: StudentRow, payment: ReturnType<typeof statusForStudent>, absence30: number, highAbsence: boolean): StudentListItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    phone: row.phone,
    gradeId: row.grade_id,
    gradeName: row.grade_name,
    gradeShortName: row.grade_short_name,
    groupId: row.group_id,
    groupName: row.group_name,
    status: row.status,
    registeredAt: row.registered_at,
    notes: row.notes,
    photoPath: row.photo_path,
    payment: {
      state: payment.state,
      stateForSecretary: payment.stateForSecretary,
      amountDueCents: payment.amountDueCents,
      exemptionPercent: payment.exemptionPercent,
    },
    highAbsence,
    absenceCount30: absence30,
  };
}

function groupNumberOfName(name: string): number | null {
  const found = /(\d+)/.exec(normalizeArabic(name));
  return found ? Number(found[1]) : null;
}

/**
 * The list is built and paginated in SQL. Loading every active row into memory
 * and filtering it in JavaScript cost 0.6–2.2 s per page at 100k students
 * (stress run, B-033 follow-up). Only the payment filter still needs a full
 * pass, because payment state is computed by the shared domain rule.
 */
export function listStudents(
  db: DB,
  settings: SettingsService,
  query: StudentQuery,
  now: Date,
  grades: { id: number; shortName: string }[] = [],
  /**
   * QA-ADV SEC-02/SEC-03: a caller without `money_view` may filter by the state
   * it is shown, never by the hidden one. `exempt` then matches nothing and
   * `paid` includes the exempt students — otherwise the filter itself tells the
   * secretary exactly which students are exempt.
   */
  options: { maskExempt?: boolean } = {},
): { items: StudentListItem[]; total: number; page: number; pageSize: number } {
  const status = query.status ?? 'active';
  // A permanently deleted student is anonymised, never listed again.
  const where: string[] = ['s.deleted_at IS NULL'];
  const params: unknown[] = [];
  if (status !== 'all') {
    where.push('s.status=?');
    params.push(status);
  }
  if (query.gradeId != null) {
    where.push('s.grade_id=?');
    params.push(query.gradeId);
  }
  if (query.groupId != null) {
    where.push('EXISTS (SELECT 1 FROM student_group_assignments a WHERE a.student_id=s.id AND a.to_date IS NULL AND a.group_id=?)');
    params.push(query.groupId);
  }

  const rawQuery = (query.q ?? '').trim();
  const shortcut = parseSearchShortcut(rawQuery, grades.map((g) => g.shortName));
  const normalizedQuery = normalizeArabic(rawQuery);
  const digits = normalizeDigits(rawQuery).replace(/\D/g, '');
  // A text query carries no digits, and `includes('')` would be true for every
  // phone; a phone search needs at least 3 digits to be meaningful (B-024).
  const phoneDigits = digits.length >= 3 ? digits : null;
  const wantsPhone = query.canSearchPhone === true && phoneDigits != null;
  const codePrefix = (extra: unknown[]) => {
    extra.push(digits.length, digits);
    return 'substr(CAST(s.code AS TEXT),1,?)=?';
  };

  if (rawQuery) {
    if (shortcut.kind === 'code') {
      const codeArgs: unknown[] = [];
      const code = codePrefix(codeArgs);
      // A long numeric query is also a plausible phone number; without this an
      // 11-digit phone number is read as a student code and finds nothing
      // (B-033). Short numeric queries stay code-only.
      if (wantsPhone && digits.length >= 7) {
        where.push(`(${code} OR instr(COALESCE(s.phone,''), ?) > 0)`);
        params.push(...codeArgs, phoneDigits);
      } else {
        where.push(code);
        params.push(...codeArgs);
      }
    } else if (shortcut.kind === 'grade') {
      const ids = grades.filter((g) => normalizeShortcut(g.shortName) === shortcut.value).map((g) => g.id);
      if (ids.length === 0) {
        where.push('0');
      } else {
        where.push(`s.grade_id IN (${ids.map(() => '?').join(',')})`);
        params.push(...ids);
      }
    } else if (shortcut.kind === 'group') {
      const groupNumber = Number(shortcut.value);
      const ids = (db.prepare('SELECT id, name FROM groups').all() as { id: number; name: string }[])
        .filter((g) => groupNumberOfName(g.name) === groupNumber)
        .map((g) => g.id);
      if (ids.length === 0) {
        where.push('0');
      } else {
        where.push(
          `EXISTS (SELECT 1 FROM student_group_assignments a WHERE a.student_id=s.id AND a.to_date IS NULL AND a.group_id IN (${ids.map(() => '?').join(',')}))`,
        );
        params.push(...ids);
      }
    } else {
      const matches = [`instr(s.name_normalized, ?) > 0`];
      params.push(normalizedQuery);
      if (digits.length > 0) {
        const codeArgs: unknown[] = [];
        matches.push(codePrefix(codeArgs));
        params.push(...codeArgs);
      }
      if (wantsPhone) {
        matches.push(`instr(COALESCE(s.phone,''), ?) > 0`);
        params.push(phoneDigits);
      }
      where.push(`(${matches.join(' OR ')})`);
    }
  }

  const filterByPayment = query.payment != null && query.payment !== 'all';
  if (query.highAbsenceOnly) {
    const since = addDays(todayDateOnly(now), -30);
    const threshold = Math.max(1, settings.getNumber('attendance.absenceThreshold'));
    where.push(
      `(SELECT COUNT(*) FROM attendances a WHERE a.student_id=s.id AND a.cancelled_at IS NULL AND a.status='absent' AND a.recorded_at >= ?) >= ?`,
    );
    params.push(since, threshold);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const direction = query.direction === 'desc' ? 'DESC' : 'ASC';
  const sortColumn = query.sort === 'name' ? 's.name_normalized' : query.sort === 'registered' ? 's.registered_at' : 's.code';
  const orderSql = `ORDER BY ${sortColumn} ${direction}, s.id ${direction}`;
  const pageSize = Math.min(Math.max(query.pageSize ?? 50, 1), 200);
  const page = Math.max(query.page ?? 1, 1);

  let paged: StudentRow[];
  let total: number;
  let paymentCtx: ReturnType<typeof loadPaymentContext> | null = null;
  if (filterByPayment) {
    paymentCtx = loadPaymentContext(db, settings);
    const rows = db.prepare(`${BASE_SELECT} ${whereSql} ${orderSql}`).all(...params) as StudentRow[];
    const filtered = rows.filter((row) => {
      const p = statusForStudent(paymentCtx!, pricing(row), now);
      const state = options.maskExempt && p.state === 'exempt' ? p.stateForSecretary : p.state;
      return state === query.payment;
    });
    total = filtered.length;
    paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  } else {
    total = (
      db.prepare(`SELECT COUNT(*) AS n FROM students s ${whereSql}`).get(...params) as { n: number }
    ).n;
    paged = db
      .prepare(`${BASE_SELECT} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .all(...params, pageSize, (page - 1) * pageSize) as StudentRow[];
  }

  const pageIds = paged.map((row) => row.id);
  const pagePayments = paymentCtx ?? loadPaymentContext(db, settings, pageIds);
  const pageAbsences = loadAbsenceMaps(db, settings, now, pageIds);

  return {
    items: paged.map((row) => {
      const p = statusForStudent(pagePayments, pricing(row), now);
      return summary(row, p, pageAbsences.absence30.get(row.id) ?? 0, pageAbsences.highAbsence.has(row.id));
    }),
    total,
    page,
    pageSize,
  };
}

export function getStudentRow(db: DB, id: number): StudentRow | undefined {
  return db.prepare(`${BASE_SELECT} WHERE s.id=?`).get(id) as StudentRow | undefined;
}

/**
 * Resolves a student code. Codes are unique inside a grade, so a lookup with a
 * grade resolves exactly one row. Without a grade a code that two grades share
 * is refused (`CODE_AMBIGUOUS`) instead of returning the wrong student.
 */
export function findStudentByCode(db: DB, code: number, gradeId: number | null = null): StudentRow | undefined {
  if (gradeId != null) {
    return db.prepare(`${BASE_SELECT} WHERE s.code=? AND s.grade_id=?`).get(code, gradeId) as StudentRow | undefined;
  }
  const rows = db.prepare(`${BASE_SELECT} WHERE s.code=? ORDER BY s.id`).all(code) as StudentRow[];
  if (rows.length === 0) return undefined;
  if (rows.length > 1) throw new Error('CODE_AMBIGUOUS');
  return rows[0];
}

/** Marks that a code is shared by more than one grade (the app has no single answer). */
export function isCodeAmbiguous(db: DB, code: number): boolean {
  const row = db.prepare('SELECT COUNT(*) AS n FROM students WHERE code=?').get(code) as { n: number };
  return row.n > 1;
}

export function getStudentDetail(db: DB, settings: SettingsService, id: number, now: Date): StudentDetail {
  const row = getStudentRow(db, id);
  if (!row) throw new Error('NOT_FOUND:student');
  const paymentCtx = loadPaymentContext(db, settings, [id]);
  const payment = statusForStudent(paymentCtx, pricing(row), now);
  const absences = loadAbsenceMaps(db, settings, now, [id]);

  const attendance = db
    .prepare(
      `SELECT a.id, a.session_id, ss.date, gr.name AS group_name, a.status, a.type, a.recorded_at, ss.notes AS session_note
       FROM attendances a JOIN sessions ss ON ss.id=a.session_id LEFT JOIN groups gr ON gr.id=ss.group_id
       WHERE a.student_id=? AND a.cancelled_at IS NULL
       ORDER BY ss.date DESC, a.id DESC LIMIT 60`,
    )
    .all(id) as {
    id: number;
    session_id: number;
    date: string;
    group_name: string | null;
    status: 'present' | 'absent' | 'late';
    type: 'regular' | 'makeup';
    recorded_at: string | null;
    session_note: string | null;
  }[];

  const totals = db
    .prepare(
      `SELECT
        SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS attended,
        SUM(CASE WHEN status='absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN type='makeup' THEN 1 ELSE 0 END) AS makeup
       FROM attendances WHERE student_id=? AND cancelled_at IS NULL`,
    )
    .get(id) as { attended: number | null; absent: number | null; makeup: number | null };
  const attendedCount = totals.attended ?? 0;
  const absentCount = totals.absent ?? 0;
  const totalRecords = attendedCount + absentCount;

  const payments = db
    .prepare(
      `SELECT p.id, p.receipt_no, p.kind, p.period_month, p.amount_cents, p.status, p.created_at, p.note,
              (SELECT h.name FROM handout_operations o JOIN handouts h ON h.id=o.handout_id
                WHERE o.payment_id=p.id ORDER BY o.id LIMIT 1) AS handout_name
       FROM payments p WHERE p.student_id=? ORDER BY p.id DESC LIMIT 40`,
    )
    .all(id) as {
    id: number;
    receipt_no: number;
    kind: 'subscription' | 'handout';
    period_month: string | null;
    amount_cents: number;
    status: 'active' | 'cancelled';
    created_at: string;
    note: string | null;
    handout_name: string | null;
  }[];

  const handoutOperations = db
    .prepare(
      `SELECT o.id, h.name AS handout_name, o.action, o.status, o.amount_cents, o.at, o.cancelled_at
       FROM handout_operations o JOIN handouts h ON h.id=o.handout_id
       WHERE o.student_id=? ORDER BY o.id DESC LIMIT 40`,
    )
    .all(id) as {
    id: number;
    handout_name: string;
    action: 'reserve' | 'pay' | 'deliver';
    status: 'reserved' | 'paid' | 'delivered';
    amount_cents: number;
    at: string;
    cancelled_at: string | null;
  }[];

  const exams = db
    .prepare(
      `SELECT e.id, e.name, e.kind, e.date, e.max_degree, sc.degree
       FROM exam_scores sc JOIN exams e ON e.id=sc.exam_id
       WHERE sc.student_id=? ORDER BY e.date ASC`,
    )
    .all(id) as { id: number; name: string; kind: 'exam' | 'daily' | 'weekly'; date: string; max_degree: number; degree: number }[];

  const monthlyRows = db
    .prepare(
      `SELECT substr(COALESCE(a.recorded_at, ss.date),1,7) AS month,
        SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS attended,
        COUNT(*) AS total
       FROM attendances a JOIN sessions ss ON ss.id=a.session_id
       WHERE a.student_id=? AND a.cancelled_at IS NULL
       GROUP BY month ORDER BY month DESC LIMIT 6`,
    )
    .all(id) as { month: string; attended: number; total: number }[];

  return {
    ...summary(row, payment, absences.absence30.get(row.id) ?? 0, absences.highAbsence.has(row.id)),
    archivedAt: row.archived_at,
    assignmentFrom: row.assignment_from,
    attendance: attendance.map((a) => ({
      id: a.id,
      sessionId: a.session_id,
      date: a.date,
      groupName: a.group_name,
      status: a.status,
      type: a.type,
      recordedAt: a.recorded_at,
      sessionNote: a.session_note,
    })),
    attendanceRate: totalRecords > 0 ? Math.round((attendedCount / totalRecords) * 100) : null,
    attendedCount,
    absentCount,
    makeupCount: totals.makeup ?? 0,
    payments: payments.map((p) => ({
      id: p.id,
      receiptNo: p.receipt_no,
      kind: p.kind,
      periodMonth: p.period_month,
      amountCents: p.amount_cents,
      status: p.status,
      createdAt: p.created_at,
      note: p.note,
      handoutName: p.handout_name,
    })),
    handoutOperations: handoutOperations.map((o) => ({
      id: o.id,
      handoutName: o.handout_name,
      action: o.action,
      status: o.status,
      amountCents: o.amount_cents,
      at: o.at,
      cancelledAt: o.cancelled_at,
    })),
    exams: exams.map((e) => ({
      id: e.id,
      name: e.name,
      kind: e.kind,
      date: e.date,
      degree: e.degree,
      maxDegree: e.max_degree,
      percent: e.max_degree > 0 ? Math.round((e.degree / e.max_degree) * 1000) / 10 : 0,
    })),
    monthlyAttendance: monthlyRows
      .map((m) => ({ month: m.month, rate: m.total > 0 ? Math.round((m.attended / m.total) * 100) : 0 }))
      .reverse(),
  };
}

export interface StudentInput {
  name: string;
  phone?: string | null;
  gradeId: number;
  groupId?: number | null;
  notes?: string | null;
  photoPath?: string | null;
  registeredAt?: string;
}

function validateStudentInput(db: DB, input: StudentInput): void {
  if (input.name.trim().length < 2 || input.name.trim().length > 120) throw new Error('INVALID_DISPLAY_NAME');
  if (input.phone != null && input.phone !== '' && !/^[+\d\s-]{7,20}$/.test(input.phone)) throw new Error('INVALID_INPUT');
  if (!db.prepare('SELECT id FROM grades WHERE id=?').get(input.gradeId)) throw new Error('NOT_FOUND:grade');
  if (input.groupId != null) {
    const group = db.prepare('SELECT grade_id, capacity, status FROM groups WHERE id=?').get(input.groupId) as
      | { grade_id: number; capacity: number; status: string }
      | undefined;
    if (!group || group.status !== 'active') throw new Error('NOT_FOUND:group');
    if (group.grade_id !== input.gradeId) throw new Error('WRONG_GRADE');
  }
}

/**
 * Owner report 4: the sequence lives in `meta['students.nextCode']` and only
 * automatic creation advances it. Editing a code by hand (1..5 then 1002) no
 * longer drags the next code to 1003 — the sequence continues at 6, skipping
 * any code that is already taken.
 */
function metaValue(db: DB, key: string): number | null {
  const row = db.prepare('SELECT value FROM meta WHERE key=?').get(key) as { value: string } | undefined;
  if (!row) return null;
  const value = Number(row.value);
  return Number.isFinite(value) ? value : null;
}

function writeMeta(db: DB, key: string, value: number | string): void {
  db.prepare("INSERT INTO meta (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, String(value));
}

/**
 * Owner request (2026-12-14): every grade numbers its students on its own, so
 * «أولى ثانوي» can end at 200 while «ثانية ثانوي» starts again at 1 (or at the
 * number in «رقم بداية الكود»). The counter key carries the grade; a student
 * without a grade keeps the legacy key.
 */
export function codeCounterKey(gradeId: number | null): string {
  return gradeId == null ? 'students.nextCode' : `students.nextCode.${gradeId}`;
}

/**
 * Codes are assigned from the lowest free number at or above the configured
 * start, inside the student's own grade. A permanently deleted student's code
 * becomes free again in that grade and is handed to the next newcomer there
 * (owner clarification, 2026-12-04) — only when it is actually reused is the
 * anonymised row moved to a negative archive code, so its payments keep their
 * link and no UNIQUE constraint is broken.
 */
export function nextStudentCode(db: DB, settings: SettingsService, gradeId: number | null = null): number {
  const start = settings.getNumber('students.codeStart') || 1001;
  const counter = metaValue(db, codeCounterKey(gradeId));
  let next = Math.max(counter ?? start, start);

  const live =
    gradeId == null
      ? db.prepare('SELECT id FROM students WHERE code=? AND grade_id IS NULL AND deleted_at IS NULL')
      : db.prepare('SELECT id FROM students WHERE code=? AND grade_id=? AND deleted_at IS NULL');
  const archived =
    gradeId == null
      ? db.prepare('SELECT id FROM students WHERE code=? AND grade_id IS NULL AND deleted_at IS NOT NULL')
      : db.prepare('SELECT id FROM students WHERE code=? AND grade_id=? AND deleted_at IS NOT NULL');
  const archiveCode = db.prepare('UPDATE students SET code=? WHERE id=?');
  const isTaken = (code: number): boolean => (gradeId == null ? live.get(code) : live.get(code, gradeId)) != null;
  const archivedId = (code: number): number | null => {
    const row = (gradeId == null ? archived.get(code) : archived.get(code, gradeId)) as { id: number } | undefined;
    return row ? row.id : null;
  };
  let guard = 0;
  while (guard < 200_000) {
    if (isTaken(next)) {
      next += 1;
      guard += 1;
      continue;
    }
    const recycled = archivedId(next);
    if (recycled != null) {
      // The deleted student keeps their history under a reserved negative code.
      archiveCode.run(-(1_000_000_000 + recycled), recycled);
    }
    break;
  }
  writeMeta(db, codeCounterKey(gradeId), next + 1);
  return next;
}

/** A permanent delete puts the freed code back at the front of that grade's queue. */
function rewindCodeSequence(db: DB, freedCode: number, gradeId: number | null): void {
  const key = codeCounterKey(gradeId);
  const counter = metaValue(db, key);
  if (counter == null || freedCode >= counter) return;
  writeMeta(db, key, Math.max(1, freedCode));
}

/** Every per-grade counter that exists right now (used by reset and renumber). */
function counterKeys(db: DB): string[] {
  const rows = db
    .prepare("SELECT key FROM meta WHERE key='students.nextCode' OR key LIKE 'students.nextCode.%'")
    .all() as { key: string }[];
  return rows.map((row) => row.key);
}

/**
 * Owner report 4: changing «رقم بداية الكود» starts a new pattern for students
 * created from now on. Existing codes are untouched and every code already in
 * use (including a permanently deleted student's reserved code) is skipped.
 * Existing students can be moved to the new pattern only by the explicit
 * `renumberStudentCodes` action.
 */
export function applyStudentCodeStart(
  db: DB,
  start: number,
  userId: number | null,
  at: string,
  reason: 'setting' | 'reset' = 'setting',
): { before: number; nextCode: number } {
  const keys = counterKeys(db);
  const before = metaValue(db, keys[0] ?? 'students.nextCode') ?? start;
  // Every grade starts again from the new number; a grade that gets its first
  // student later starts from it too, because the key is created on demand.
  for (const key of keys.length > 0 ? keys : ['students.nextCode']) writeMeta(db, key, start);
  writeLog(db, {
    action: 'students.codeStartChanged',
    entity: 'settings',
    entityId: 'students.codeStart',
    details: { before, start, nextCode: start, counters: keys.length, reason },
    userId,
    at,
  });
  return { before, nextCode: start };
}

/**
 * The explicit «بدء الترقيم من الرقم المحدد» action: keeps every stored code
 * and only moves the counter for future students. Covers a start value that
 * was saved before this repair, when a change cannot be detected any more.
 */
export function resetStudentCodeSequence(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  now: Date,
): { start: number; nextCode: number } {
  const start = settings.getNumber('students.codeStart') || 1;
  const result = applyStudentCodeStart(db, start, actor.id, toLocalISO(now), 'reset');
  return { start, nextCode: result.nextCode };
}

/** Temporary codes used while renumbering so UNIQUE never sees two rows share
 * a code mid-transaction; ids are unique so the negatives cannot collide. */
const RENUMBER_TEMP_BASE = 1_000_000_000;

/**
 * Owner report 4 (second half): renumbers every non-deleted student on the
 * current pattern (start, then consecutive), preserving a deleted student's
 * reserved code. Admin only, logged with before/after, and the next automatic
 * code continues after the last assigned one.
 */
export function renumberStudentCodes(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  now: Date,
): { renumbered: number; firstCode: number | null; lastCode: number | null; nextCode: number } {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  const start = settings.getNumber('students.codeStart') || 1;
  // Per grade: each group of students is numbered from `start` again.
  const rows = db
    .prepare('SELECT id, code, grade_id FROM students WHERE deleted_at IS NULL ORDER BY grade_id IS NULL, grade_id, code, id')
    .all() as { id: number; code: number; grade_id: number | null }[];
  const at = toLocalISO(now);
  let firstCode: number | null = null;
  let lastCode: number | null = null;
  db.transaction(() => {
    const update = db.prepare('UPDATE students SET code=? WHERE id=?');
    // Archived rows no longer hold a usable code: move them to their negative
    // archive codes so the live students can be numbered 1..n without gaps and
    // without breaking UNIQUE (owner clarification, C-061).
    db.prepare('UPDATE students SET code = -(?+id) WHERE deleted_at IS NOT NULL').run(RENUMBER_TEMP_BASE);
    // Move every renumbered row out of the way first: assigning in place could
    // hit an old code that belongs to a later row.
    for (const row of rows) update.run(-(RENUMBER_TEMP_BASE + row.id), row.id);
    for (const key of counterKeys(db)) writeMeta(db, key, start);
    const counters = new Map<string, number>();
    for (const row of rows) {
      const key = codeCounterKey(row.grade_id);
      const candidate = counters.get(key) ?? start;
      update.run(candidate, row.id);
      counters.set(key, candidate + 1);
      if (firstCode == null) firstCode = candidate;
      lastCode = candidate;
    }
    for (const [key, next] of counters) writeMeta(db, key, next);
    const nextCode = counters.values().next().value ?? start;
    writeLog(db, {
      action: 'students.renumberCodes',
      entity: 'students',
      entityId: null,
      details: { start, renumbered: rows.length, firstCode, lastCode, nextCode, grades: counters.size },
      userId: actor.id,
      at,
    });
    return { nextCode };
  })();
  return { renumbered: rows.length, firstCode, lastCode, nextCode: start };
}

/**
 * Owner reports 3 and 8: a coming session's saved roster is the WHOLE group at
 * that moment, not only the students added after the session was generated.
 * Writing the newcomer alone made the roster non-empty, so the session detail
 * stopped falling back to the group and showed the newcomer only.
 */
export function fillUpcomingRosters(db: DB, groupId: number, today: string): number {
  return db
    .prepare(
      `INSERT OR IGNORE INTO session_roster (session_id, student_id)
       SELECT ss.id, a.student_id
       FROM sessions ss
       JOIN student_group_assignments a ON a.group_id=ss.group_id AND a.to_date IS NULL
       JOIN students s ON s.id=a.student_id AND s.status='active' AND s.deleted_at IS NULL
       WHERE ss.group_id=? AND ss.date >= ? AND ss.status='upcoming' AND ss.kind <> 'extra_open'`,
    )
    .run(groupId, today).changes;
}

function attachToUpcomingRosters(db: DB, groupId: number, studentId: number, today: string): void {
  fillUpcomingRosters(db, groupId, today);
  // A session already running keeps its snapshot, except for the newcomer.
  db.prepare(
    `INSERT OR IGNORE INTO session_roster (session_id, student_id)
     SELECT id, ? FROM sessions WHERE group_id=? AND date >= ? AND status='running'`,
  ).run(studentId, groupId, today);
}

export function createStudent(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  input: StudentInput,
  now: Date,
  overrideCapacity = false,
): { student: StudentDetail; capacityWarning: boolean } {
  validateStudentInput(db, input);
  // N-08: stored on the center's local clock so the registration day (used by
  // the first-month rule) and the day buckets agree.
  const at = toLocalISO(now);
  const registeredAt = input.registeredAt ?? at;
  // Codes are per grade: the newcomer continues HIS grade's sequence only.
  const code = nextStudentCode(db, settings, input.gradeId);
  let capacityWarning = false;
  const id = db.transaction(() => {
    if (input.groupId != null) {
      const group = db.prepare('SELECT capacity FROM groups WHERE id=?').get(input.groupId) as { capacity: number };
      const count = (
        db.prepare("SELECT COUNT(*) AS n FROM student_group_assignments WHERE group_id=? AND to_date IS NULL").get(input.groupId) as { n: number }
      ).n;
      if (count >= group.capacity) {
        if (!overrideCapacity) throw new Error('CAPACITY_FULL');
        capacityWarning = true;
      }
    }
    // N-15: the first-month decision is computed once and frozen on the student.
    const firstMonth = freezeFirstMonth(db, settings, registeredAt, input.gradeId, input.groupId ?? null);
    const result = db
      .prepare(
        `INSERT INTO students (code, name, name_normalized, phone, grade_id, status, photo_path, notes, registered_at,
           billing_start_month, first_month_method, first_month_ratio_bp)
         VALUES (?,?,?,?,?, 'active', ?,?,?,?,?,?)`,
      )
      .run(
        code,
        input.name.trim(),
        normalizeArabic(input.name),
        input.phone || null,
        input.gradeId,
        input.photoPath ?? null,
        input.notes ?? null,
        registeredAt,
        firstMonth.startMonth,
        firstMonth.method,
        firstMonth.ratioBp,
      );
    const studentId = Number(result.lastInsertRowid);
    if (input.groupId != null) {
      db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)').run(
        studentId,
        input.groupId,
        todayDateOnly(now),
      );
      attachToUpcomingRosters(db, input.groupId, studentId, todayDateOnly(now));
    }
    writeLog(db, {
      action: 'students.create',
      entity: 'students',
      entityId: studentId,
      details: { code, name: input.name, gradeId: input.gradeId, groupId: input.groupId ?? null },
      userId: actor.id,
      at,
    });
    return studentId;
  })();
  return { student: getStudentDetail(db, settings, id, now), capacityWarning };
}

export function updateStudent(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  id: number,
  input: Partial<StudentInput>,
  now: Date,
  overrideCapacity = false,
): StudentDetail {
  const before = getStudentDetail(db, settings, id, now);
  if (before.status === 'archived') throw new Error('NOT_FOUND:student');
  const gradeId = input.gradeId ?? before.gradeId;
  if (gradeId == null) throw new Error('NOT_FOUND:grade');
  validateStudentInput(db, {
    name: input.name ?? before.name,
    phone: input.phone ?? before.phone,
    gradeId,
    groupId: input.groupId === undefined ? before.groupId : input.groupId,
  });
  const at = toLocalISO(now);
  // A number belongs to its grade, so a move to another grade takes a new
  // number from that grade. Keeping the old one could collide with a student
  // who already holds it there, and the grade counters would drift.
  const gradeChanged = input.gradeId != null && input.gradeId !== before.gradeId;
  db.transaction(() => {
    const nextName = input.name?.trim() ?? before.name;
    const code = gradeChanged ? nextStudentCode(db, settings, gradeId) : before.code;
    db.prepare(
      `UPDATE students SET name=?, name_normalized=?, phone=?, grade_id=?, code=?, notes=?, photo_path=? WHERE id=?`,
    ).run(
      nextName,
      normalizeArabic(nextName),
      input.phone === undefined ? before.phone : input.phone,
      input.gradeId ?? before.gradeId,
      code,
      input.notes === undefined ? before.notes : input.notes,
      input.photoPath === undefined ? before.photoPath : input.photoPath,
      id,
    );
    if (input.groupId !== undefined && input.groupId !== before.groupId) {
      const today = todayDateOnly(now);
      db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND to_date IS NULL').run(today, id);
      if (input.groupId != null) {
        const group = db.prepare('SELECT capacity FROM groups WHERE id=?').get(input.groupId) as { capacity: number };
        const count = (
          db.prepare('SELECT COUNT(*) AS n FROM student_group_assignments WHERE group_id=? AND to_date IS NULL').get(input.groupId) as { n: number }
        ).n;
        if (count >= group.capacity && !overrideCapacity) throw new Error('CAPACITY_FULL');
        db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)').run(id, input.groupId, today);
        attachToUpcomingRosters(db, input.groupId, id, today);
      }
    }
    writeLog(db, {
      action: 'students.update',
      entity: 'students',
      entityId: id,
      details: {
        before: { name: before.name, phone: before.phone, gradeId: before.gradeId, groupId: before.groupId, code: before.code },
        after: input,
        codeBefore: before.code,
        codeAfter: code,
      },
      userId: actor.id,
      at,
    });
  })();
  return getStudentDetail(db, settings, id, now);
}

export function archiveStudent(db: DB, actor: SessionUser, id: number, reason: string, now: Date): void {
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const row = getStudentRow(db, id);
  if (!row) throw new Error('NOT_FOUND:student');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare("UPDATE students SET status='archived', archived_at=?, archived_by=? WHERE id=?").run(at, actor.id, id);
    db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND to_date IS NULL').run(todayDateOnly(now), id);
    writeLog(db, { action: 'students.archive', entity: 'students', entityId: id, details: { reason }, userId: actor.id, at });
  })();
}

/**
 * N-07: restores a student archived by mistake — active again, same code, and
 * without a group (the admin re-assigns one deliberately).
 */
export function restoreStudent(db: DB, actor: SessionUser, id: number, reason: string, now: Date): void {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const row = getStudentRow(db, id);
  if (!row) throw new Error('NOT_FOUND:student');
  if (row.status !== 'archived') throw new Error('NOT_ARCHIVED');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare("UPDATE students SET status='active', archived_at=NULL, archived_by=NULL WHERE id=?").run(id);
    writeLog(db, {
      action: 'students.restore',
      entity: 'students',
      entityId: id,
      details: { reason: reason.trim(), code: row.code, before: { status: 'archived', archivedAt: row.archived_at } },
      userId: actor.id,
      at,
    });
  })();
}

/**
 * N-15 (§5): the admin can move the start of the subscription before the first
 * payment (mandatory reason, logged before/after). After the first payment the
 * decision is locked — cancel that payment first.
 */
export function setStudentBillingStart(
  db: DB,
  actor: SessionUser,
  id: number,
  input: { startMonth: string; ratioBp?: number; method?: 'full' | 'half' | 'daily' | 'sessions' },
  reason: string,
  now: Date,
): void {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  if (!isValidMonth(input.startMonth)) throw new Error('INVALID_INPUT');
  const ratioBp = Math.round(input.ratioBp ?? 10000);
  if (!Number.isFinite(ratioBp) || ratioBp < 0 || ratioBp > 10000) throw new Error('INVALID_INPUT');
  const row = getStudentRow(db, id);
  if (!row) throw new Error('NOT_FOUND:student');
  if (row.status === 'archived') throw new Error('NOT_FOUND:student');
  if (row.first_month_locked_at) throw new Error('BILLING_START_LOCKED');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare('UPDATE students SET billing_start_month=?, first_month_ratio_bp=?, first_month_method=? WHERE id=?').run(
      input.startMonth,
      ratioBp,
      input.method ?? (ratioBp >= 10000 ? 'full' : 'half'),
      id,
    );
    writeLog(db, {
      action: 'students.billingStart',
      entity: 'students',
      entityId: id,
      details: {
        reason: reason.trim(),
        before: { startMonth: row.billing_start_month, ratioBp: row.first_month_ratio_bp, method: row.first_month_method },
        after: { startMonth: input.startMonth, ratioBp, method: input.method ?? null },
      },
      userId: actor.id,
      at,
    });
  })();
}

export function setStudentStatus(
  db: DB,
  actor: SessionUser,
  id: number,
  status: 'active' | 'paused',
  reason: string,
  now: Date,
): void {
  const row = getStudentRow(db, id);
  if (!row || row.status === 'archived') throw new Error('NOT_FOUND:student');
  if (!reason.trim()) throw new Error('REASON_REQUIRED');
  if (row.status === status) throw new Error(status === 'paused' ? 'ALREADY_PAUSED' : 'ALREADY_ACTIVE');
  db.transaction(() => {
    db.prepare('UPDATE students SET status=? WHERE id=?').run(status, id);
    writeLog(db, {
      action: 'students.status',
      entity: 'students',
      entityId: id,
      details: { before: row.status, after: status, reason: reason.trim() },
      userId: actor.id,
      at: toLocalISO(now),
    });
  })();
}

/**
 * Moves many students to a group in one transaction, keeping the previous
 * assignment as history (`to_date`). Refuses archived groups and a capacity
 * overflow unless the admin overrides it.
 */
export function moveStudentsToGroup(
  db: DB,
  actor: SessionUser,
  studentIds: number[],
  groupId: number,
  now: Date,
  overrideCapacity = false,
): { moved: number; capacityWarning: boolean } {
  const ids = [...new Set(studentIds)];
  if (ids.length === 0) throw new Error('INVALID_INPUT');
  const group = db.prepare('SELECT grade_id, capacity, status FROM groups WHERE id=?').get(groupId) as
    | { grade_id: number; capacity: number; status: string }
    | undefined;
  if (!group || group.status !== 'active') throw new Error('NOT_FOUND:group');
  const rows = db
    .prepare(`SELECT id, grade_id, status FROM students WHERE id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids) as { id: number; grade_id: number; status: string }[];
  if (rows.length !== ids.length) throw new Error('NOT_FOUND:student');
  if (rows.some((row) => row.status === 'archived')) throw new Error('NOT_FOUND:student');
  if (rows.some((row) => row.grade_id !== group.grade_id)) throw new Error('WRONG_GRADE');

  const currentMembers = new Set(groupMemberIds(db, groupId));
  const incoming = ids.filter((id) => !currentMembers.has(id)).length;
  let capacityWarning = false;
  if (currentMembers.size + incoming > group.capacity) {
    if (!overrideCapacity) throw new Error('CAPACITY_FULL');
    capacityWarning = true;
  }

  const today = todayDateOnly(now);
  const at = toLocalISO(now);
  db.transaction(() => {
    const close = db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND to_date IS NULL');
    const insert = db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)');
    for (const id of ids) {
      if (currentMembers.has(id)) continue;
      close.run(today, id);
      insert.run(id, groupId, today);
      attachToUpcomingRosters(db, groupId, id, today);
    }
    writeLog(db, {
      action: 'students.moveGroup',
      entity: 'groups',
      entityId: groupId,
      details: { students: ids, moved: incoming, overrideCapacity },
      userId: actor.id,
      at,
    });
  })();
  return { moved: incoming, capacityWarning };
}

/** Group members used for rosters and group filters. */
export function groupMemberIds(db: DB, groupId: number): number[] {
  return (
    db
      .prepare(
        `SELECT s.id FROM students s JOIN student_group_assignments a ON a.student_id=s.id
         WHERE a.group_id=? AND a.to_date IS NULL AND s.status='active'`,
      )
      .all(groupId) as { id: number }[]
  ).map((r) => r.id);
}

export function studentsMissingFromGroup(db: DB, groupId: number, studentIds: number[]): number[] {
  if (studentIds.length === 0) return [];
  const members = new Set(groupMemberIds(db, groupId));
  return studentIds.filter((id) => !members.has(id));
}

export function paymentStateOf(db: DB, settings: SettingsService, studentId: number, now: Date): PaymentState {
  const row = db
    .prepare(
      `SELECT id, registered_at, grade_id, billing_start_month, first_month_ratio_bp, first_month_method
       FROM students WHERE id=?`,
    )
    .get(studentId) as
    | {
        id: number;
        registered_at: string;
        grade_id: number | null;
        billing_start_month: string | null;
        first_month_ratio_bp: number | null;
        first_month_method: string | null;
      }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:student');
  const ctx = loadPaymentContext(db, settings, [studentId]);
  return statusForStudent(
    ctx,
    {
      id: row.id,
      registeredAt: row.registered_at,
      gradeId: row.grade_id,
      billingStartMonth: row.billing_start_month,
      firstMonthRatioBp: row.first_month_ratio_bp,
      firstMonthMethod: row.first_month_method,
    },
    now,
  ).state;
}

export function currentMonth(_db: DB): string {
  return monthKey(todayDateOnly(new Date()));
}

/**
 * Owner report 5: a permanent delete the admin can perform. Financial rows
 * (`payments`, `handout_operations`, `exemptions`) are KEPT and stay linked to
 * the anonymised student, so revenue, receipts and reports never change and no
 * orphan rows appear. Attendance, scores, roster entries and the photo go.
 */
export interface DeleteStudentResult {
  code: number;
  deletedAttendance: number;
  deletedScores: number;
  keptPayments: number;
}

/**
 * B-B: a permanent delete must leave no trace of the student's identity in the
 * audit trail. Every earlier log row is walked and the name (raw and
 * normalised) plus the phone (as written and digits only) are replaced with
 * the anonymised label, so a search of the database text finds none of them.
 */
function scrubStudentLogs(db: DB, secrets: string[], replacement: string): number {
  const needles = [...new Set(secrets.map((value) => value.trim()).filter((value) => value.length >= 3))];
  if (needles.length === 0) return 0;
  const rows = db.prepare('SELECT id, details_json FROM logs WHERE details_json IS NOT NULL').all() as {
    id: number;
    details_json: string;
  }[];
  const scrub = (value: unknown): unknown => {
    if (typeof value === 'string') {
      let next = value;
      for (const needle of needles) if (next.includes(needle)) next = next.split(needle).join(replacement);
      return next;
    }
    if (Array.isArray(value)) return value.map((item) => scrub(item));
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = scrub(item);
      return out;
    }
    return value;
  };
  let changed = 0;
  for (const row of rows) {
    if (!needles.some((needle) => row.details_json.includes(needle))) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.details_json);
    } catch {
      continue;
    }
    const next = JSON.stringify(scrub(parsed));
    if (next === row.details_json) continue;
    db.prepare('UPDATE logs SET details_json=? WHERE id=?').run(next, row.id);
    changed += 1;
  }
  return changed;
}

export function deleteStudent(
  db: DB,
  actor: SessionUser,
  id: number,
  input: { reason: string; confirmCode?: number | string | null },
  now: Date,
): DeleteStudentResult {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (input.reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const row = getStudentRow(db, id);
  if (!row || row.deleted_at) throw new Error('NOT_FOUND:student');
  if (input.confirmCode != null && input.confirmCode !== '' && Number(input.confirmCode) !== row.code) {
    throw new Error('CODE_MISMATCH');
  }
  const at = toLocalISO(now);
  const today = todayDateOnly(now);
  const anonymised = `طالب محذوف #${row.code}`;
  return db.transaction(() => {
    const attendance = db.prepare('DELETE FROM attendances WHERE student_id=?').run(id).changes;
    const scores = db.prepare('DELETE FROM exam_scores WHERE student_id=?').run(id).changes;
    db.prepare('DELETE FROM session_roster WHERE student_id=?').run(id);
    db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND to_date IS NULL').run(today, id);
    const payments = (
      db.prepare("SELECT COUNT(*) AS n FROM payments WHERE student_id=? AND status='active'").get(id) as { n: number }
    ).n;
    db.prepare(
      `UPDATE students SET name=?, name_normalized=?, phone=NULL, notes=NULL, photo_path=NULL,
         status='archived', archived_at=?, archived_by=?, deleted_at=?, deleted_by=? WHERE id=?`,
    ).run(anonymised, normalizeArabic(anonymised), at, actor.id, at, actor.id, id);
    // Owner clarification: the freed code returns to the queue. The counter
    // rewinds to it, and the row itself moves to a negative archive code only
    // if a newcomer actually takes that number again (`nextStudentCode`).
    rewindCodeSequence(db, row.code, row.grade_id);
    // B-B: the identity goes first — earlier log rows are scrubbed and the new
    // delete row never carries the name, only the code and the counts.
    const secrets = [row.name, normalizeArabic(row.name), row.phone ?? ''];
    if (row.phone) secrets.push(row.phone.replace(/\D+/g, ''));
    const scrubbedLogs = scrubStudentLogs(db, secrets, anonymised);
    writeLog(db, {
      action: 'students.delete',
      entity: 'students',
      entityId: id,
      details: {
        reason: input.reason.trim(),
        code: row.code,
        grade_id: row.grade_id,
        anonymised,
        attendanceDeleted: attendance,
        scoresDeleted: scores,
        paymentsKept: payments,
        scrubbedLogs,
      },
      userId: actor.id,
      at,
    });
    return { code: row.code, deletedAttendance: attendance, deletedScores: scores, keptPayments: payments };
  })();
}

export interface GroupRosterRow {
  id: number;
  code: number;
  name: string;
  phone: string | null;
  paymentState: PaymentState;
  amountDueCents: number;
  attendanceRate: number | null;
}

/** Owner report 3: the members of one group, so a new student is visible there. */
export function groupRoster(
  db: DB,
  settings: SettingsService,
  groupId: number,
  now: Date,
): GroupRosterRow[] {
  const rows = db
    .prepare(
      `SELECT s.*, g.name AS grade_name, g.short_name AS grade_short_name
       FROM students s JOIN student_group_assignments a ON a.student_id=s.id
       LEFT JOIN grades g ON g.id=s.grade_id
       WHERE a.group_id=? AND a.to_date IS NULL AND s.status='active' AND s.deleted_at IS NULL
       ORDER BY s.code`,
    )
    .all(groupId) as StudentRow[];
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const ctx = loadPaymentContext(db, settings, ids);
  const attendance = db
    .prepare(
      `SELECT student_id,
              SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS attended,
              COUNT(*) AS total
       FROM attendances WHERE cancelled_at IS NULL AND student_id IN (${ids.map(() => '?').join(',')})
       GROUP BY student_id`,
    )
    .all(...ids) as { student_id: number; attended: number; total: number }[];
  const rateMap = new Map(attendance.map((row) => [row.student_id, row.total > 0 ? Math.round((row.attended / row.total) * 100) : null]));
  return rows.map((row) => {
    const payment = statusForStudent(ctx, pricing(row), now);
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      phone: row.phone,
      paymentState: payment.state,
      amountDueCents: payment.amountDueCents,
      attendanceRate: rateMap.get(row.id) ?? null,
    };
  });
}
