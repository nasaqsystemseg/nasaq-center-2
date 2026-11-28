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
): { items: StudentListItem[]; total: number; page: number; pageSize: number } {
  const status = query.status ?? 'active';
  const where: string[] = [];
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
      return p.state === query.payment;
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

export function findStudentByCode(db: DB, code: number): StudentRow | undefined {
  return db.prepare(`${BASE_SELECT} WHERE s.code=?`).get(code) as StudentRow | undefined;
}

export function getStudentDetail(db: DB, settings: SettingsService, id: number, now: Date): StudentDetail {
  const row = getStudentRow(db, id);
  if (!row) throw new Error('NOT_FOUND:student');
  const paymentCtx = loadPaymentContext(db, settings, [id]);
  const payment = statusForStudent(paymentCtx, pricing(row), now);
  const absences = loadAbsenceMaps(db, settings, now, [id]);

  const attendance = db
    .prepare(
      `SELECT a.id, a.session_id, ss.date, gr.name AS group_name, a.status, a.type, a.recorded_at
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
      `SELECT id, receipt_no, kind, period_month, amount_cents, status, created_at, note
       FROM payments WHERE student_id=? ORDER BY id DESC LIMIT 40`,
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
      `SELECT e.id, e.name, e.date, e.max_degree, sc.degree
       FROM exam_scores sc JOIN exams e ON e.id=sc.exam_id
       WHERE sc.student_id=? ORDER BY e.date ASC`,
    )
    .all(id) as { id: number; name: string; date: string; max_degree: number; degree: number }[];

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

export function nextStudentCode(db: DB, settings: SettingsService): number {
  const start = settings.getNumber('students.codeStart') || 1001;
  const max = (db.prepare('SELECT MAX(code) AS m FROM students').get() as { m: number | null }).m;
  return max == null || max < start ? start : max + 1;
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
  const code = nextStudentCode(db, settings);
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
  const at = now.toISOString();
  db.transaction(() => {
    const nextName = input.name?.trim() ?? before.name;
    db.prepare(
      `UPDATE students SET name=?, name_normalized=?, phone=?, grade_id=?, notes=?, photo_path=? WHERE id=?`,
    ).run(
      nextName,
      normalizeArabic(nextName),
      input.phone === undefined ? before.phone : input.phone,
      input.gradeId ?? before.gradeId,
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
      }
    }
    writeLog(db, {
      action: 'students.update',
      entity: 'students',
      entityId: id,
      details: { before: { name: before.name, phone: before.phone, gradeId: before.gradeId, groupId: before.groupId }, after: input },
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
  const at = now.toISOString();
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
  const at = now.toISOString();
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
  const at = now.toISOString();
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
      at: now.toISOString(),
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
  const at = now.toISOString();
  db.transaction(() => {
    const close = db.prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND to_date IS NULL');
    const insert = db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)');
    for (const id of ids) {
      if (currentMembers.has(id)) continue;
      close.run(today, id);
      insert.run(id, groupId, today);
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
