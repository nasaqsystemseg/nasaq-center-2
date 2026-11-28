import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { loadPaymentContext, paymentStatusForStudent, statusForStudent, type StudentPricing } from './paymentStatus';
import { addMonths, isValidMonth, toLocalISO } from '@shared/domain/time';
import { applyPercent } from '@shared/domain/money';
import { exemptionForMonth, nextPaymentMonths, unpaidMonthsFrom } from '@shared/domain/paymentStatus';
import type { Exemption } from '@shared/types';

export interface RegisterPaymentInput {
  studentId: number;
  months?: number;
  sessions?: number;
  customAmountCents?: number;
  note?: string;
  /**
   * N-04: paying while the current month is already paid needs this explicit
   * flag, so a double Enter can never buy the next month silently.
   */
  advance?: boolean;
  /** N-04: idempotency key — the same id never creates a second payment. */
  requestId?: string;
}

export interface RegisterPaymentResult {
  receiptNo: number;
  months: string[];
  sessionsCount: number | null;
  amountCents: number;
  paymentIds: number[];
  /** True when an identical request id was already recorded (nothing written). */
  replayed?: boolean;
}

export function nextReceipt(db: DB): number {
  const row = db.prepare("SELECT value FROM meta WHERE key='payments.nextReceipt'").get() as { value: string } | undefined;
  const next = row ? Math.max(1, Number(row.value)) : 1;
  db.prepare("INSERT INTO meta (key,value) VALUES ('payments.nextReceipt',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(next + 1));
  return next;
}

function studentForPayment(db: DB, id: number): {
  id: number;
  registered_at: string;
  grade_id: number | null;
  name: string;
  code: number;
  grade_name: string | null;
  billing_start_month: string | null;
  first_month_ratio_bp: number | null;
  first_month_method: string | null;
  first_month_locked_at: string | null;
} {
  const row = db
    .prepare(
      `SELECT s.id, s.registered_at, s.grade_id, s.name, s.code, g.name AS grade_name,
              s.billing_start_month, s.first_month_ratio_bp, s.first_month_method, s.first_month_locked_at
       FROM students s LEFT JOIN grades g ON g.id=s.grade_id WHERE s.id=? AND s.status!='archived'`,
    )
    .get(id) as
    | {
        id: number;
        registered_at: string;
        grade_id: number | null;
        name: string;
        code: number;
        grade_name: string | null;
        billing_start_month: string | null;
        first_month_ratio_bp: number | null;
        first_month_method: string | null;
        first_month_locked_at: string | null;
      }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:student');
  return row;
}

/** Distributes a custom receipt total over its months, proportional to the list lines. */
function distributeAmount(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((acc, w) => acc + w, 0);
  if (sum <= 0) {
    const per = Math.floor(total / weights.length);
    return weights.map((_, index) => (index === weights.length - 1 ? total - per * (weights.length - 1) : per));
  }
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  const used = parts.reduce((acc, value) => acc + value, 0);
  parts[parts.length - 1] = (parts[parts.length - 1] ?? 0) + (total - used);
  return parts;
}

/** N-04: replays the result of an already recorded request id instead of paying again. */
function replayRequest(db: DB, requestId: string): RegisterPaymentResult | null {
  const rows = db
    .prepare(
      `SELECT id, receipt_no, period_month, sessions_count, amount_cents FROM payments
       WHERE request_id=? ORDER BY id`,
    )
    .all(requestId) as { id: number; receipt_no: number; period_month: string | null; sessions_count: number | null; amount_cents: number }[];
  if (rows.length === 0) return null;
  return {
    receiptNo: rows[0]!.receipt_no,
    months: rows.map((r) => r.period_month).filter((m): m is string => !!m),
    sessionsCount: rows[0]!.sessions_count,
    amountCents: rows.reduce((acc, r) => acc + r.amount_cents, 0),
    paymentIds: rows.map((r) => r.id),
    replayed: true,
  };
}

/** THE single write path for a subscription payment (monthly or per session). */
export function registerSubscriptionPayment(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  input: RegisterPaymentInput,
  now: Date,
  canCustomAmount: boolean,
): RegisterPaymentResult {
  const student = studentForPayment(db, input.studentId);
  // N-04: the same request id never writes a second payment.
  if (input.requestId) {
    const replay = replayRequest(db, input.requestId);
    if (replay) return replay;
  }
  if (student.grade_id == null) throw new Error('NOT_FOUND:grade');
  const ctx = loadPaymentContext(db, settings, [student.id]);
  const pricing: StudentPricing = {
    id: student.id,
    registeredAt: student.registered_at,
    gradeId: student.grade_id,
    billingStartMonth: student.billing_start_month,
    firstMonthRatioBp: student.first_month_ratio_bp,
    firstMonthMethod: student.first_month_method,
  };
  const status = statusForStudent(ctx, pricing, now);
  const grade = db.prepare('SELECT subscription_price_cents, session_price_cents FROM grades WHERE id=?').get(student.grade_id) as {
    subscription_price_cents: number;
    session_price_cents: number;
  };
  const custom = input.customAmountCents != null;
  if (custom && !canCustomAmount) throw new Error('FORBIDDEN:custom_amount');
  if (custom && input.customAmountCents! < 0) throw new Error('INVALID_INPUT');
  // N-10: a zero amount is only meaningful with a written reason.
  if (custom && input.customAmountCents === 0 && !input.note?.trim()) throw new Error('NOTE_REQUIRED');
  const at = toLocalISO(now);

  if (ctx.mode === 'per_session') {
    const count = Math.max(1, Math.min(60, input.sessions ?? 1));
    // N-03: a percent exemption discounts per-session payments too, so the
    // recorded amount equals what the collection dialog shows.
    const unit = applyPercent(grade.session_price_cents, status.exemptionPercent);
    const amount = custom ? input.customAmountCents! : unit * count;
    const ids: number[] = [];
    let receipt = 0;
    db.transaction(() => {
      receipt = nextReceipt(db);
      const result = db
        .prepare(
          `INSERT INTO payments (student_id, receipt_no, kind, sessions_count, unit_price_cents, list_price_cents, amount_cents, ratio_bp, is_prorated, is_custom, note, created_by, created_at, status, request_id)
           VALUES (?,?, 'subscription', ?,?,?,?, 10000, 0, ?,?,?,?, 'active', ?)`,
        )
        .run(
          student.id,
          receipt,
          count,
          grade.session_price_cents,
          grade.session_price_cents,
          amount,
          custom ? 1 : 0,
          input.note ?? null,
          actor.id,
          at,
          input.requestId ?? null,
        );
      ids.push(Number(result.lastInsertRowid));
      writeLog(db, {
        action: 'payments.register',
        entity: 'payments',
        entityId: ids[0]!,
        details: { studentId: student.id, receipt, sessions: count, amount, mode: 'per_session' },
        userId: actor.id,
        at,
      });
    })();
    return { receiptNo: receipt, months: [], sessionsCount: count, amountCents: amount, paymentIds: ids };
  }

  if (status.state === 'exempt') throw new Error('ALREADY_EXEMPT');
  const months = Math.max(1, Math.min(12, input.months ?? 1));
  const paid = new Set(status.paidMonths);
  const startMonth = status.startMonth;
  // N-06: collection starts from the earliest unpaid month, so a skipped month
  // cannot be left behind while the next one shows «مدفوع».
  const allowArrears = settings.getBool('collection.allowArrears');
  const unpaid = unpaidMonthsFrom(startMonth, status.periodMonth, status.paidMonths);
  let start: string | null = allowArrears ? (unpaid[0] ?? null) : paid.has(status.periodMonth) ? null : status.periodMonth;
  if (start == null) {
    // N-04: the current month is already paid — buying the next one is only
    // allowed through an explicit advance payment.
    if (!input.advance) throw new Error('ALREADY_PAID');
    start = addMonths(status.periodMonth, 1);
  }
  const candidates = nextPaymentMonths(start, months, paid);
  if (candidates.length === 0) throw new Error('ALREADY_PAID');
  for (const month of candidates) {
    const exists = db
      .prepare("SELECT 1 FROM payments WHERE student_id=? AND period_month=? AND kind='subscription' AND status='active'")
      .get(student.id, month);
    if (exists) throw new Error('ALREADY_PAID');
  }

  // N-15: the first (start) month may be prorated; the exemption applies after.
  const firstCharge = ctx.firstMonthFor(pricing, grade.subscription_price_cents);
  const lines = candidates.map((month) => {
    const prorated = firstCharge != null && month === firstCharge.startMonth && !firstCharge.deferred && firstCharge.ratioBp < 10000;
    const base = prorated ? firstCharge!.amountCents : grade.subscription_price_cents;
    const ratioBp = prorated ? firstCharge!.ratioBp : 10000;
    const exemption = exemptionForMonth(ctx.exemptions.get(student.id) ?? [], month);
    if (exemption?.type === 'full') return { month, base, amount: 0, percent: 100, ratioBp };
    const percent = exemption?.type === 'percent' ? (exemption.percent ?? 0) : 0;
    return { month, base, amount: applyPercent(base, percent), percent, ratioBp };
  });
  const total = custom ? input.customAmountCents! : lines.reduce((acc, line) => acc + line.amount, 0);
  // N-05: a custom total is spread over the months of the receipt, not dumped
  // on the first row.
  const parts = custom ? distributeAmount(total, lines.map((line) => line.amount)) : lines.map((line) => line.amount);
  const ids: number[] = [];
  let receipt = 0;
  db.transaction(() => {
    // N-10: the receipt number is consumed inside the same transaction.
    receipt = nextReceipt(db);
    const insert = db.prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, list_price_cents, amount_cents, ratio_bp, is_prorated, is_custom, note, created_by, created_at, status, request_id)
       VALUES (?,?, 'subscription', ?,?,?,?,?,?,?,?,?,?, 'active', ?)`,
    );
    lines.forEach((line, index) => {
      const result = insert.run(
        student.id,
        receipt,
        line.month,
        grade.subscription_price_cents,
        // §5: list_price_cents is the full price; ratio_bp holds the proration.
        grade.subscription_price_cents,
        parts[index] ?? 0,
        line.ratioBp,
        line.ratioBp < 10000 ? 1 : 0,
        custom ? 1 : 0,
        input.note ?? null,
        actor.id,
        at,
        input.requestId ?? null,
      );
      ids.push(Number(result.lastInsertRowid));
    });
    // N-15: the first-month decision locks after the first payment.
    if (student.first_month_locked_at == null) {
      db.prepare('UPDATE students SET first_month_locked_at=? WHERE id=?').run(at, student.id);
    }
    writeLog(db, {
      action: 'payments.register',
      entity: 'payments',
      entityId: ids[0]!,
      details: {
        studentId: student.id,
        receipt,
        months: lines.map((l) => l.month),
        amount: total,
        custom,
        prorated: lines.some((l) => l.ratioBp < 10000),
        mode: 'monthly',
      },
      userId: actor.id,
      at,
    });
  })();
  return { receiptNo: receipt, months: lines.map((l) => l.month), sessionsCount: null, amountCents: total, paymentIds: ids };
}

/**
 * Cancels a whole receipt (every month row of the same receipt number), never a
 * hard delete. N-05: one mandatory reason, all months together.
 */
export function cancelPayment(db: DB, actor: SessionUser, paymentId: number, reason: string, now: Date): void {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const row = db.prepare('SELECT * FROM payments WHERE id=?').get(paymentId) as
    | { id: number; student_id: number; receipt_no: number; amount_cents: number; status: string; kind: string; period_month: string | null }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:payment');
  if (row.status === 'cancelled') throw new Error('ALREADY_CANCELLED');
  const receiptRows = db
    .prepare('SELECT id, amount_cents, period_month, status FROM payments WHERE receipt_no=? AND kind=? ORDER BY id')
    .all(row.receipt_no, row.kind) as { id: number; amount_cents: number; period_month: string | null; status: string }[];
  const active = receiptRows.filter((r) => r.status === 'active');
  const at = toLocalISO(now);
  db.transaction(() => {
    for (const activeRow of active) {
      db.prepare("UPDATE payments SET status='cancelled', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(
        at,
        actor.id,
        reason.trim(),
        activeRow.id,
      );
      // A cancelled handout payment invalidates its linked operation state (money is no longer revenue).
      db.prepare(
        "UPDATE handout_operations SET cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE payment_id=? AND cancelled_at IS NULL",
      ).run(at, actor.id, reason.trim(), activeRow.id);
    }
    writeLog(db, {
      action: 'payments.cancel',
      entity: 'payments',
      entityId: paymentId,
      details: {
        studentId: row.student_id,
        receiptNo: row.receipt_no,
        amount: active.reduce((acc, r) => acc + r.amount_cents, 0),
        months: active.map((r) => r.period_month).filter((m): m is string => !!m),
        kind: row.kind,
        periodMonth: row.period_month,
        cancelledRows: active.map((r) => r.id),
        reason: reason.trim(),
      },
      userId: actor.id,
      at,
    });
  })();
}

export interface PaymentListQuery {
  from?: string;
  to?: string;
  gradeId?: number | null;
  userId?: number | null;
  q?: string;
  kind?: 'all' | 'subscription' | 'handout' | 'handout_reserve';
  status?: 'all' | 'active' | 'cancelled';
  page?: number;
  pageSize?: number;
}

export interface PaymentOperation {
  id: number;
  recordType: 'payment' | 'handout_reserve';
  operationType: 'subscription' | 'handout_payment' | 'handout_reserve';
  status: 'active' | 'cancelled';
  studentId: number;
  studentName: string;
  studentCode: number;
  gradeName: string | null;
  amountCents: number;
  receiptNo: number | null;
  periodMonth: string | null;
  handoutName: string | null;
  note: string | null;
  userName: string | null;
  at: string;
  cancelReason: string | null;
}

export function listPaymentOperations(db: DB, settings: SettingsService, query: PaymentListQuery): { items: PaymentOperation[]; total: number } {
  const pageSize = Math.min(Math.max(query.pageSize ?? 20, 1), 200);
  const page = Math.max(query.page ?? 1, 1);

  const includeReserves = query.kind !== 'subscription' && query.kind !== 'handout';
  const paymentWheres: string[] = [];
  const paymentParams: unknown[] = [];
  if (query.from) {
    paymentWheres.push('p.created_at >= ?');
    paymentParams.push(query.from);
  }
  if (query.to) {
    paymentWheres.push('p.created_at <= ?');
    paymentParams.push(`${query.to}T23:59:59`);
  }
  if (query.gradeId != null) {
    paymentWheres.push('sn.grade_id = ?');
    paymentParams.push(query.gradeId);
  }
  if (query.userId != null) {
    paymentWheres.push('p.created_by = ?');
    paymentParams.push(query.userId);
  }
  if (query.q?.trim()) {
    paymentWheres.push('(sn.name_normalized LIKE ? OR CAST(sn.code AS TEXT) LIKE ?)');
    const like = `%${query.q.trim().toLowerCase()}%`;
    paymentParams.push(like, `%${query.q.trim()}%`);
  }
  if (query.status === 'active') paymentWheres.push("p.status='active'");
  if (query.status === 'cancelled') paymentWheres.push("p.status='cancelled'");
  if (query.kind === 'subscription') paymentWheres.push("p.kind='subscription'");
  if (query.kind === 'handout') paymentWheres.push("p.kind='handout'");

  const reserveWheres: string[] = ["o.action='reserve'", 'o.payment_id IS NULL'];
  const reserveParams: unknown[] = [];
  if (query.from) {
    reserveWheres.push('o.at >= ?');
    reserveParams.push(query.from);
  }
  if (query.to) {
    reserveWheres.push('o.at <= ?');
    reserveParams.push(`${query.to}T23:59:59`);
  }
  if (query.gradeId != null) {
    reserveWheres.push('sn.grade_id = ?');
    reserveParams.push(query.gradeId);
  }
  if (query.userId != null) {
    reserveWheres.push('o.user_id = ?');
    reserveParams.push(query.userId);
  }
  if (query.q?.trim()) {
    reserveWheres.push('(sn.name_normalized LIKE ? OR CAST(sn.code AS TEXT) LIKE ?)');
    const like = `%${query.q.trim().toLowerCase()}%`;
    reserveParams.push(like, `%${query.q.trim()}%`);
  }
  if (query.status === 'active') reserveWheres.push('o.cancelled_at IS NULL');
  if (query.status === 'cancelled') reserveWheres.push('o.cancelled_at IS NOT NULL');
  if (!includeReserves) reserveWheres.push('1=0');

  const paymentSelect = `SELECT p.id, 'payment' AS record_type,
      CASE p.kind WHEN 'subscription' THEN 'subscription' ELSE 'handout_payment' END AS operation_type,
      p.status, p.student_id, sn.name AS student_name, sn.code AS student_code, g.name AS grade_name,
      p.amount_cents, p.receipt_no, p.period_month, NULL AS handout_name, p.note,
      u.display_name AS user_name, p.created_at AS at, p.cancel_reason
    FROM payments p JOIN students sn ON sn.id=p.student_id LEFT JOIN grades g ON g.id=sn.grade_id
    LEFT JOIN users u ON u.id=p.created_by
    ${paymentWheres.length ? `WHERE ${paymentWheres.join(' AND ')}` : ''}`;
  const reserveSelect = `SELECT o.id, 'handout_reserve' AS record_type, 'handout_reserve' AS operation_type,
      CASE WHEN o.cancelled_at IS NULL THEN 'active' ELSE 'cancelled' END AS status,
      o.student_id, sn.name AS student_name, sn.code AS student_code, g.name AS grade_name,
      0 AS amount_cents, NULL AS receipt_no, NULL AS period_month, h.name AS handout_name, NULL AS note,
      u.display_name AS user_name, o.at AS at, o.cancel_reason
    FROM handout_operations o JOIN students sn ON sn.id=o.student_id JOIN handouts h ON h.id=o.handout_id
    LEFT JOIN grades g ON g.id=sn.grade_id LEFT JOIN users u ON u.id=o.user_id
    WHERE ${reserveWheres.join(' AND ')}`;
  const union = `SELECT * FROM (${paymentSelect} UNION ALL ${reserveSelect}) ORDER BY at DESC LIMIT ? OFFSET ?`;
  const allParams = [...paymentParams, ...reserveParams];
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM (${paymentSelect} UNION ALL ${reserveSelect})`).get(...allParams) as { n: number }).n;
  const rows = db.prepare(union).all(...allParams, pageSize, (page - 1) * pageSize) as {
    id: number;
    record_type: 'payment' | 'handout_reserve';
    operation_type: 'subscription' | 'handout_payment' | 'handout_reserve';
    status: 'active' | 'cancelled';
    student_id: number;
    student_name: string;
    student_code: number;
    grade_name: string | null;
    amount_cents: number;
    receipt_no: number | null;
    period_month: string | null;
    handout_name: string | null;
    note: string | null;
    user_name: string | null;
    at: string;
    cancel_reason: string | null;
  }[];
  return {
    items: rows.map((r) => ({
      id: r.id,
      recordType: r.record_type,
      operationType: r.operation_type,
      status: r.status,
      studentId: r.student_id,
      studentName: r.student_name,
      studentCode: r.student_code,
      gradeName: r.grade_name,
      amountCents: r.amount_cents,
      receiptNo: r.receipt_no,
      periodMonth: r.period_month,
      handoutName: r.handout_name,
      note: r.note,
      userName: r.user_name,
      at: r.at,
      cancelReason: r.cancel_reason,
    })),
    total,
  };
}

export function paymentOperationCounts(db: DB, query: PaymentListQuery): { total: number; paidStudents: number; cancelled: number } {
  const base = listPaymentOperations(db, {} as SettingsService, { ...query, page: 1, pageSize: 200 }).total;
  const from = query.from ?? '0000-01-01';
  const to = query.to ?? '9999-12-31';
  const paidStudents = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT student_id) AS n FROM payments
         WHERE status='active' AND substr(created_at,1,10) BETWEEN ? AND ?`,
      )
      .get(from, to) as { n: number }
  ).n;
  const cancelled = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM payments WHERE status='cancelled' AND substr(created_at,1,10) BETWEEN ? AND ?
         UNION ALL SELECT COUNT(*) FROM handout_operations WHERE cancelled_at IS NOT NULL AND substr(cancelled_at,1,10) BETWEEN ? AND ?`,
      )
      .get(from, to, from, to) as { n: number }
  ).n;
  return { total: base, paidStudents, cancelled };
}

export function getPaymentDetail(db: DB, recordType: 'payment' | 'handout_reserve', id: number): Record<string, unknown> {
  if (recordType === 'handout_reserve') {
    const row = db
      .prepare(
        `SELECT o.*, s.name AS student_name, s.code AS student_code, g.name AS grade_name, h.name AS handout_name,
          u.display_name AS user_name, cu.display_name AS cancelled_by_name
         FROM handout_operations o JOIN students s ON s.id=o.student_id LEFT JOIN grades g ON g.id=s.grade_id
         JOIN handouts h ON h.id=o.handout_id LEFT JOIN users u ON u.id=o.user_id LEFT JOIN users cu ON cu.id=o.cancelled_by
         WHERE o.id=?`,
      )
      .get(id);
    if (!row) throw new Error('NOT_FOUND');
    return row as Record<string, unknown>;
  }
  const row = db
    .prepare(
      `SELECT p.*, s.name AS student_name, s.code AS student_code, g.name AS grade_name,
        u.display_name AS user_name, cu.display_name AS cancelled_by_name
       FROM payments p JOIN students s ON s.id=p.student_id LEFT JOIN grades g ON g.id=s.grade_id
       LEFT JOIN users u ON u.id=p.created_by LEFT JOIN users cu ON cu.id=p.cancelled_by
       WHERE p.id=?`,
    )
    .get(id);
  if (!row) throw new Error('NOT_FOUND');
  return row as Record<string, unknown>;
}

export function recentPaymentOperations(db: DB, limit = 8): PaymentOperation[] {
  return listPaymentOperations(db, {} as SettingsService, { pageSize: limit }).items;
}

/** Revenue = active subscription + active handout payments. Expenses never enter revenue. */
export function revenueBetween(db: DB, from: string, to: string): { subscription: number; handout: number; total: number } {
  const rows = db
    .prepare(
      `SELECT kind, COALESCE(SUM(amount_cents),0) AS total FROM payments
       WHERE status='active' AND substr(created_at,1,10) BETWEEN ? AND ? GROUP BY kind`,
    )
    .all(from, to) as { kind: 'subscription' | 'handout'; total: number }[];
  const subscription = rows.find((r) => r.kind === 'subscription')?.total ?? 0;
  const handout = rows.find((r) => r.kind === 'handout')?.total ?? 0;
  return { subscription, handout, total: subscription + handout };
}

export function monthlyRevenue(db: DB, month: string): { subscription: number; handout: number; total: number } {
  return revenueBetween(db, `${month}-01`, `${month}-31`);
}

export function studentPaidMonths(db: DB, studentId: number): string[] {
  return (
    db
      .prepare("SELECT period_month FROM payments WHERE student_id=? AND kind='subscription' AND status='active' AND period_month IS NOT NULL")
      .all(studentId) as { period_month: string }[]
  ).map((r) => r.period_month);
}

/**
 * The next `count` unpaid months starting from the student's first due month, so
 * arrears (N-06) appear first and the pay dialog can collect them.
 */
export function unpaidMonthsFor(db: DB, settings: SettingsService, studentId: number, count: number, now: Date): string[] {
  const status = paymentStatusForStudent(db, settings, studentId, now);
  return nextPaymentMonths(status.startMonth, count, status.paidMonths);
}

export function registerExemption(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  input: { studentId: number; type: 'full' | 'percent'; percent?: number | null; fromMonth: string; toMonth?: string | null; reason: string },
  now: Date,
): number {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (!settings.getBool('collection.exemptionEnabled')) throw new Error('EXEMPTION_DISABLED');
  const allowedType = settings.getString('collection.exemptionType');
  if (allowedType !== 'both' && allowedType !== input.type) throw new Error('EXEMPTION_TYPE_DISABLED');
  if (!isValidMonth(input.fromMonth)) throw new Error('INVALID_INPUT');
  if (input.toMonth && (!isValidMonth(input.toMonth) || input.toMonth < input.fromMonth)) throw new Error('INVALID_INPUT');
  if (input.type === 'percent' && (input.percent == null || input.percent <= 0 || input.percent >= 100)) throw new Error('INVALID_INPUT');
  if (input.reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const student = db.prepare("SELECT id FROM students WHERE id=? AND status!='archived'").get(input.studentId);
  if (!student) throw new Error('NOT_FOUND:student');
  const at = now.toISOString();
  const id = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO exemptions (student_id, type, percent, from_month, to_month, reason, created_by, created_at, status)
         VALUES (?,?,?,?,?,?,?,?, 'active')`,
      )
      .run(input.studentId, input.type, input.type === 'percent' ? input.percent ?? null : null, input.fromMonth, input.toMonth ?? null, input.reason.trim(), actor.id, at);
    const exemptionId = Number(result.lastInsertRowid);
    writeLog(db, { action: 'exemptions.create', entity: 'exemptions', entityId: exemptionId, details: { ...input }, userId: actor.id, at });
    return exemptionId;
  })();
  return id;
}

export function cancelExemption(db: DB, actor: SessionUser, id: number, reason: string, now: Date): void {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const row = db.prepare('SELECT * FROM exemptions WHERE id=? AND status=\'active\'').get(id);
  if (!row) throw new Error('NOT_FOUND');
  const at = now.toISOString();
  db.transaction(() => {
    db.prepare("UPDATE exemptions SET status='cancelled', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(
      at,
      actor.id,
      reason.trim(),
      id,
    );
    writeLog(db, { action: 'exemptions.cancel', entity: 'exemptions', entityId: id, details: { reason }, userId: actor.id, at });
  })();
}

export function listExemptions(db: DB, studentId?: number): Exemption[] {
  const rows = db
    .prepare(
      `SELECT e.*, s.name AS student_name, s.code AS student_code, u.display_name AS created_by_name
       FROM exemptions e
       JOIN students s ON s.id=e.student_id
       LEFT JOIN users u ON u.id=e.created_by
       ${studentId ? 'WHERE e.student_id=?' : ''}
       ORDER BY e.id DESC`,
    )
    .all(...(studentId ? [studentId] : [])) as {
    id: number;
    student_id: number;
    student_name: string;
    student_code: number;
    type: 'full' | 'percent';
    percent: number | null;
    from_month: string;
    to_month: string | null;
    reason: string;
    status: 'active' | 'cancelled';
    created_at: string;
    cancelled_at: string | null;
    cancel_reason: string | null;
    created_by_name: string | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: r.student_name,
    studentCode: r.student_code,
    type: r.type,
    percent: r.percent,
    fromMonth: r.from_month,
    toMonth: r.to_month,
    reason: r.reason,
    status: r.status,
    createdAt: r.created_at,
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
    createdByName: r.created_by_name,
  }));
}

export function paymentStatusFor(db: DB, settings: SettingsService, studentId: number, now: Date) {
  return paymentStatusForStudent(db, settings, studentId, now);
}
