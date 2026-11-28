import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { cancelPayment, nextReceipt } from './payments';
import { toLocalISO } from '@shared/domain/time';
import {
  depositFor,
  isValidDeposit,
  remainingFor,
  type DepositType,
  type ReservationMode,
} from '@shared/domain/handoutDeposit';

export interface HandoutRow {
  id: number;
  name: string;
  gradeId: number;
  gradeName: string;
  categoryId: number;
  categoryName: string;
  priceCents: number;
  active: boolean;
  createdAt: string;
}

export interface HandoutInput {
  name: string;
  gradeId: number;
  categoryId: number;
  priceCents: number;
}

export function listHandouts(db: DB, includeInactive = true): HandoutRow[] {
  const rows = db
    .prepare(
      `SELECT h.id, h.name, h.grade_id AS gradeId, g.name AS gradeName, h.category_id AS categoryId,
              c.name AS categoryName, h.price_cents AS priceCents, h.active, h.created_at AS createdAt
       FROM handouts h JOIN grades g ON g.id=h.grade_id JOIN handout_categories c ON c.id=h.category_id
       ${includeInactive ? '' : 'WHERE h.active=1 AND c.active=1'} ORDER BY h.id DESC`,
    )
    .all() as (Omit<HandoutRow, 'active'> & { active: number })[];
  return rows.map((r) => ({ ...r, active: !!r.active }));
}

export function createHandout(db: DB, actor: SessionUser, input: HandoutInput, now: Date): HandoutRow {
  if (!input.name.trim()) throw new Error('INVALID_NAME');
  if (input.priceCents < 0) throw new Error('INVALID_AMOUNT');
  const grade = db.prepare('SELECT id FROM grades WHERE id=?').get(input.gradeId);
  if (!grade) throw new Error('NOT_FOUND:grade');
  const cat = db.prepare('SELECT id, active FROM handout_categories WHERE id=?').get(input.categoryId) as
    | { id: number; active: number }
    | undefined;
  if (!cat) throw new Error('NOT_FOUND:category');
  if (!cat.active) throw new Error('CATEGORY_INACTIVE');
  const result = db
    .prepare('INSERT INTO handouts (name, grade_id, category_id, price_cents, active, created_at) VALUES (?,?,?,?,1,?)')
    .run(input.name.trim(), input.gradeId, input.categoryId, input.priceCents, now.toISOString());
  writeLog(db, {
    action: 'handouts.create',
    entity: 'handouts',
    entityId: Number(result.lastInsertRowid),
    details: { ...input },
    userId: actor.id,
    at: now.toISOString(),
  });
  return listHandouts(db).find((h) => h.id === Number(result.lastInsertRowid))!;
}

export function updateHandout(db: DB, actor: SessionUser, id: number, input: Partial<HandoutInput>, now: Date): void {
  const before = db.prepare('SELECT * FROM handouts WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!before) throw new Error('NOT_FOUND:handout');
  if (input.priceCents != null && input.priceCents < 0) throw new Error('INVALID_AMOUNT');
  if (input.name != null && !input.name.trim()) throw new Error('INVALID_NAME');
  db.prepare(
    `UPDATE handouts SET name=COALESCE(?,name), grade_id=COALESCE(?,grade_id), category_id=COALESCE(?,category_id),
       price_cents=COALESCE(?,price_cents) WHERE id=?`,
  ).run(input.name?.trim() ?? null, input.gradeId ?? null, input.categoryId ?? null, input.priceCents ?? null, id);
  writeLog(db, {
    action: 'handouts.update',
    entity: 'handouts',
    entityId: id,
    details: { before, after: input },
    userId: actor.id,
    at: now.toISOString(),
  });
}

export function setHandoutActive(db: DB, actor: SessionUser, id: number, active: boolean, now: Date): void {
  const row = db.prepare('SELECT id FROM handouts WHERE id=?').get(id);
  if (!row) throw new Error('NOT_FOUND:handout');
  db.prepare('UPDATE handouts SET active=? WHERE id=?').run(active ? 1 : 0, id);
  writeLog(db, {
    action: 'handouts.toggle',
    entity: 'handouts',
    entityId: id,
    details: { active },
    userId: actor.id,
    at: now.toISOString(),
  });
}

export interface HandoutCategory {
  id: number;
  name: string;
  active: boolean;
  handoutsCount: number;
}

export function listHandoutCategories(db: DB): HandoutCategory[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.active, (SELECT COUNT(*) FROM handouts h WHERE h.category_id=c.id) AS handoutsCount
       FROM handout_categories c ORDER BY c.id`,
    )
    .all() as { id: number; name: string; active: number; handoutsCount: number }[];
  return rows.map((r) => ({ ...r, active: !!r.active }));
}

export function createHandoutCategory(db: DB, actor: SessionUser, name: string, now: Date): HandoutCategory {
  if (!name.trim()) throw new Error('INVALID_NAME');
  if (db.prepare('SELECT 1 FROM handout_categories WHERE name=?').get(name.trim())) throw new Error('DUPLICATE_NAME');
  const result = db.prepare('INSERT INTO handout_categories (name, active) VALUES (?,1)').run(name.trim());
  writeLog(db, {
    action: 'handouts.category.create',
    entity: 'handout_categories',
    entityId: Number(result.lastInsertRowid),
    details: { name: name.trim() },
    userId: actor.id,
    at: now.toISOString(),
  });
  return listHandoutCategories(db).find((c) => c.id === Number(result.lastInsertRowid))!;
}

export function setHandoutCategoryActive(db: DB, actor: SessionUser, id: number, active: boolean, now: Date): void {
  const row = db.prepare('SELECT id FROM handout_categories WHERE id=?').get(id);
  if (!row) throw new Error('NOT_FOUND:category');
  db.prepare('UPDATE handout_categories SET active=? WHERE id=?').run(active ? 1 : 0, id);
  if (!active) db.prepare('UPDATE handouts SET active=0 WHERE category_id=?').run(id);
  writeLog(db, {
    action: 'handouts.category.toggle',
    entity: 'handout_categories',
    entityId: id,
    details: { active },
    userId: actor.id,
    at: now.toISOString(),
  });
}

export interface HandoutOperationQuery {
  gradeId?: number;
  action?: 'reserve' | 'pay' | 'deliver';
  status?: 'reserved' | 'paid' | 'delivered' | 'cancelled';
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface HandoutOperationRow {
  id: number;
  studentId: number;
  studentName: string;
  studentCode: number;
  gradeName: string | null;
  handoutId: number;
  handoutName: string;
  categoryName: string;
  action: 'reserve' | 'pay' | 'deliver';
  status: 'reserved' | 'paid' | 'delivered' | 'cancelled';
  amountCents: number;
  at: string;
  userName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lateReserve: boolean;
}

function handoutWhere(query: HandoutOperationQuery): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (query.gradeId) {
    parts.push('s.grade_id=?');
    params.push(query.gradeId);
  }
  if (query.action) {
    parts.push('o.action=?');
    params.push(query.action);
  }
  if (query.status === 'cancelled') parts.push('o.cancelled_at IS NOT NULL');
  else if (query.status) {
    parts.push('o.status=? AND o.cancelled_at IS NULL');
    params.push(query.status);
  }
  if (query.from) {
    parts.push('o.at >= ?');
    params.push(query.from);
  }
  if (query.to) {
    parts.push('o.at <= ?');
    params.push(`${query.to}T23:59:59`);
  }
  if (query.q?.trim()) {
    parts.push('(s.name_normalized LIKE ? OR CAST(s.code AS TEXT) LIKE ?)');
    const like = `%${query.q.trim().toLowerCase()}%`;
    params.push(like, `%${query.q.trim()}%`);
  }
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params };
}

export function listHandoutOperations(
  db: DB,
  settings: SettingsService,
  query: HandoutOperationQuery,
): { items: HandoutOperationRow[]; total: number } {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, query.pageSize ?? 50));
  const where = handoutWhere(query);
  const lateDays = Number(settings.get('handouts.reserveLateDays'));
  const total = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM handout_operations o JOIN students s ON s.id=o.student_id
         JOIN handouts h ON h.id=o.handout_id ${where.sql}`,
      )
      .get(...where.params) as { n: number }
  ).n;
  const rows = db
    .prepare(
      `SELECT o.id, o.student_id AS studentId, s.name AS studentName, s.code AS studentCode,
              g.name AS gradeName, o.handout_id AS handoutId, h.name AS handoutName, c.name AS categoryName,
              o.action, CASE WHEN o.cancelled_at IS NOT NULL THEN 'cancelled' ELSE o.status END AS status,
              o.amount_cents AS amountCents, o.at, u.display_name AS userName,
              o.cancelled_at AS cancelledAt, o.cancel_reason AS cancelReason
       FROM handout_operations o
       JOIN students s ON s.id=o.student_id
       JOIN handouts h ON h.id=o.handout_id
       JOIN handout_categories c ON c.id=h.category_id
       LEFT JOIN grades g ON g.id=s.grade_id
       LEFT JOIN users u ON u.id=o.user_id
       ${where.sql}
       ORDER BY o.at DESC, o.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...where.params, pageSize, (page - 1) * pageSize) as Omit<HandoutOperationRow, 'lateReserve'>[];
  const nowMs = Date.now();
  return {
    items: rows.map((r) => ({
      ...r,
      lateReserve:
        r.action === 'reserve' &&
        r.status === 'reserved' &&
        nowMs - new Date(r.at.replace(' ', 'T')).getTime() > lateDays * 86_400_000,
    })),
    total,
  };
}

export function getHandoutOperation(db: DB, id: number): HandoutOperationRow & { timeline: HandoutOperationRow[] } {
  const rows = listHandoutOperations(db, { get: () => 7 } as unknown as SettingsService, { page: 1, pageSize: 1000 }).items;
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error('NOT_FOUND:operation');
  const timeline = db
    .prepare(
      `SELECT o.id, o.action, CASE WHEN o.cancelled_at IS NOT NULL THEN 'cancelled' ELSE o.status END AS status,
              o.amount_cents AS amountCents, o.at, o.cancelled_at AS cancelledAt
       FROM handout_operations o WHERE o.student_id=? AND o.handout_id=? ORDER BY o.at, o.id`,
    )
    .all(row.studentId, row.handoutId) as { id: number; action: string; status: string; amountCents: number; at: string; cancelledAt: string | null }[];
  return {
    ...row,
    timeline: timeline.map((t) => ({
      ...row,
      id: t.id,
      action: t.action as HandoutOperationRow['action'],
      status: t.status as HandoutOperationRow['status'],
      amountCents: t.amountCents,
      at: t.at,
      cancelledAt: t.cancelledAt,
    })),
  };
}

export function studentHandoutState(db: DB, studentId: number, handoutId: number): 'none' | 'reserved' | 'paid' | 'delivered' {
  // Delivery is terminal: a later payment (allowed when delivery did not require
  // prepayment) must not move a delivered handout back to «مدفوع».
  const delivered = db
    .prepare(
      `SELECT 1 AS ok FROM handout_operations
       WHERE student_id=? AND handout_id=? AND action='deliver' AND cancelled_at IS NULL LIMIT 1`,
    )
    .get(studentId, handoutId);
  if (delivered) return 'delivered';
  const row = db
    .prepare(
      `SELECT action, status FROM handout_operations
       WHERE student_id=? AND handout_id=? AND cancelled_at IS NULL
       ORDER BY at DESC, id DESC LIMIT 1`,
    )
    .get(studentId, handoutId) as { action: string; status: string } | undefined;
  if (!row) return 'none';
  if (row.action === 'pay') return 'paid';
  return 'reserved';
}

function assertHandoutForStudent(db: DB, studentId: number, handoutId: number): { price: number; name: string; gradeId: number } {
  const student = db.prepare('SELECT id, grade_id FROM students WHERE id=? AND status!=\'archived\'').get(studentId) as
    | { id: number; grade_id: number | null }
    | undefined;
  if (!student) throw new Error('NOT_FOUND:student');
  const handout = db.prepare('SELECT id, name, price_cents, grade_id, active FROM handouts WHERE id=?').get(handoutId) as
    | { id: number; name: string; price_cents: number; grade_id: number; active: number }
    | undefined;
  if (!handout) throw new Error('NOT_FOUND:handout');
  if (!handout.active) throw new Error('HANDOUT_INACTIVE');
  if (student.grade_id !== handout.grade_id) throw new Error('GRADE_MISMATCH');
  return { price: handout.price_cents, name: handout.name, gradeId: handout.grade_id };
}

export function reservationMode(settings: SettingsService): ReservationMode {
  return settings.getString('collection.reservationMode') as ReservationMode;
}

/** THE single source of truth for the deposit amount of a handout (SPEC 5.4). */
export function depositAmountCents(settings: SettingsService, priceCents: number): number {
  const type = settings.getString('handouts.depositType') as DepositType;
  return depositFor(
    priceCents,
    type,
    settings.getNumber('handouts.depositPercent'),
    settings.getNumber('handouts.depositFixedCents'),
  );
}

/**
 * Active handout money already collected for this student+handout. A deposit
 * lives on the `reserve` operation, so every linked active payment counts —
 * cancelled operations and cancelled payments never do.
 */
export function handoutPaidCents(db: DB, studentId: number, handoutId: number): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(p.amount_cents),0) AS n
       FROM handout_operations o JOIN payments p ON p.id=o.payment_id
       WHERE o.student_id=? AND o.handout_id=? AND o.payment_id IS NOT NULL
         AND o.cancelled_at IS NULL AND p.status='active'`,
    )
    .get(studentId, handoutId) as { n: number };
  return row.n;
}

export interface HandoutStateInfo {
  state: 'none' | 'reserved' | 'paid' | 'delivered';
  mode: ReservationMode;
  priceCents: number;
  paidCents: number;
  remainingCents: number;
  depositCents: number;
}

export function handoutStateInfo(db: DB, settings: SettingsService, studentId: number, handoutId: number): HandoutStateInfo {
  const handout = db.prepare('SELECT price_cents FROM handouts WHERE id=?').get(handoutId) as
    | { price_cents: number }
    | undefined;
  if (!handout) throw new Error('NOT_FOUND:handout');
  const priceCents = handout.price_cents;
  const paidCents = handoutPaidCents(db, studentId, handoutId);
  return {
    state: studentHandoutState(db, studentId, handoutId),
    mode: reservationMode(settings),
    priceCents,
    paidCents,
    remainingCents: remainingFor(priceCents, paidCents),
    depositCents: depositAmountCents(settings, priceCents),
  };
}

function insertHandoutPayment(
  db: DB,
  actor: SessionUser,
  studentId: number,
  info: { price: number; name: string },
  amountCents: number,
  isCustom: boolean,
  at: string,
): { paymentId: number; receipt: number } {
  const receipt = nextReceipt(db);
  const payment = db
    .prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, unit_price_cents, amount_cents, is_custom, note, created_by, created_at, status)
       VALUES (?,?, 'handout',?,?,?,?,?,?, 'active')`,
    )
    .run(studentId, receipt, info.price, amountCents, isCustom ? 1 : 0, info.name, actor.id, at);
  return { paymentId: Number(payment.lastInsertRowid), receipt };
}

export interface ReserveResult {
  operationId: number;
  paymentId: number | null;
  receiptNo: number | null;
  amountCents: number;
}

/**
 * Reserves a handout according to `collection.reservationMode` (SPEC 5.4):
 * none = intention only, deposit = a partial payment is collected, full = the
 * price must be paid before the reservation exists.
 */
export function reserveHandout(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  studentId: number,
  handoutId: number,
  now: Date,
): ReserveResult {
  const info = assertHandoutForStudent(db, studentId, handoutId);
  const state = studentHandoutState(db, studentId, handoutId);
  if (state !== 'none') throw new Error('ALREADY_RESERVED');
  const mode = reservationMode(settings);

  if (mode === 'full') {
    const paid = payHandout(db, actor, studentId, handoutId, now);
    return { operationId: paid.operationId, paymentId: paid.paymentId, receiptNo: paid.receiptNo, amountCents: paid.amountCents };
  }

  if (mode === 'deposit') {
    const deposit = depositAmountCents(settings, info.price);
    if (!isValidDeposit(deposit, info.price)) throw new Error('INVALID_DEPOSIT');
    const at = toLocalISO(now);
    let operationId = 0;
    let paymentId = 0;
    let receipt = 0;
    db.transaction(() => {
      const payment = insertHandoutPayment(db, actor, studentId, info, deposit, false, at);
      paymentId = payment.paymentId;
      receipt = payment.receipt;
      const op = db
        .prepare(
          `INSERT INTO handout_operations (student_id, handout_id, action, payment_id, status, amount_cents, user_id, at)
           VALUES (?,?, 'reserve', ?, 'reserved', ?, ?, ?)`,
        )
        .run(studentId, handoutId, paymentId, deposit, actor.id, at);
      operationId = Number(op.lastInsertRowid);
      writeLog(db, {
        action: 'handouts.reserve',
        entity: 'handout_operations',
        entityId: operationId,
        details: { studentId, handoutId, mode, amount: deposit, paymentId, receipt },
        userId: actor.id,
        at,
      });
    })();
    return { operationId, paymentId, receiptNo: receipt, amountCents: deposit };
  }

  if (!settings.getBool('handouts.allowReserveBeforePay')) throw new Error('RESERVE_NOT_ALLOWED');
  const at = toLocalISO(now);
  const result = db
    .prepare(
      `INSERT INTO handout_operations (student_id, handout_id, action, status, amount_cents, user_id, at)
       VALUES (?,?, 'reserve', 'reserved', 0, ?, ?)`,
    )
    .run(studentId, handoutId, actor.id, at);
  const id = Number(result.lastInsertRowid);
  writeLog(db, {
    action: 'handouts.reserve',
    entity: 'handout_operations',
    entityId: id,
    details: { studentId, handoutId, mode: 'none' },
    userId: actor.id,
    at,
  });
  return { operationId: id, paymentId: null, receiptNo: null, amountCents: 0 };
}

export function payHandout(
  db: DB,
  actor: SessionUser,
  studentId: number,
  handoutId: number,
  now: Date,
  customAmountCents?: number,
): { operationId: number; paymentId: number; receiptNo: number; amountCents: number } {
  const info = assertHandoutForStudent(db, studentId, handoutId);
  const remaining = remainingFor(info.price, handoutPaidCents(db, studentId, handoutId));
  if (remaining === 0) throw new Error('ALREADY_PAID');
  const amount = customAmountCents ?? remaining;
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('INVALID_AMOUNT');
  if (amount > remaining) throw new Error('AMOUNT_EXCEEDS_REMAINING');
  const at = toLocalISO(now);
  let operationId = 0;
  let paymentId = 0;
  let receipt = 0;
  db.transaction(() => {
    const payment = insertHandoutPayment(db, actor, studentId, info, amount, customAmountCents != null, at);
    paymentId = payment.paymentId;
    receipt = payment.receipt;
    const op = db
      .prepare(
        `INSERT INTO handout_operations (student_id, handout_id, action, payment_id, status, amount_cents, user_id, at)
         VALUES (?,?, 'pay', ?, 'paid', ?, ?, ?)`,
      )
      .run(studentId, handoutId, paymentId, amount, actor.id, at);
    operationId = Number(op.lastInsertRowid);
    // A reservation that is now paid is closed as paid so no stale "reserved" badge remains.
    db.prepare(
      `UPDATE handout_operations SET status='paid'
       WHERE student_id=? AND handout_id=? AND action='reserve' AND status='reserved' AND cancelled_at IS NULL`,
    ).run(studentId, handoutId);
    writeLog(db, {
      action: 'handouts.pay',
      entity: 'handout_operations',
      entityId: operationId,
      details: { studentId, handoutId, amount, paymentId, receipt },
      userId: actor.id,
      at,
    });
  })();
  return { operationId, paymentId, receiptNo: receipt, amountCents: amount };
}

export function deliverHandout(db: DB, settings: SettingsService, actor: SessionUser, studentId: number, handoutId: number, now: Date): number {
  const info = assertHandoutForStudent(db, studentId, handoutId);
  const state = studentHandoutState(db, studentId, handoutId);
  if (state === 'none') throw new Error('NOT_RESERVED');
  if (state === 'delivered') throw new Error('ALREADY_DELIVERED');
  // A deposit is a partial payment: delivery without payment means the FULL price
  // must be collected, not merely that a payment operation exists.
  const remaining = remainingFor(info.price, handoutPaidCents(db, studentId, handoutId));
  if (settings.getBool('handouts.blockDeliveryWithoutPayment') && remaining > 0) throw new Error('PAYMENT_REQUIRED');
  const at = toLocalISO(now);
  const result = db
    .prepare(
      `INSERT INTO handout_operations (student_id, handout_id, action, status, amount_cents, user_id, at)
       VALUES (?,?, 'deliver', 'delivered', 0, ?, ?)`,
    )
    .run(studentId, handoutId, actor.id, at);
  const id = Number(result.lastInsertRowid);
  writeLog(db, {
    action: 'handouts.deliver',
    entity: 'handout_operations',
    entityId: id,
    details: { studentId, handoutId },
    userId: actor.id,
    at,
  });
  return id;
}

/**
 * Cancels a reservation (admin only, mandatory reason). Any deposit already
 * collected is cancelled through `cancelPayment`, so it stops counting as
 * revenue and the student returns to «لم يحجز» (SPEC 5.5).
 */
export function cancelHandoutReservation(
  db: DB,
  actor: SessionUser,
  studentId: number,
  handoutId: number,
  reason: string,
  now: Date,
): { cancelledPayments: number } {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  const trimmed = reason.trim();
  if (trimmed.length < 3) throw new Error('REASON_REQUIRED');
  if (studentHandoutState(db, studentId, handoutId) === 'delivered') throw new Error('ALREADY_DELIVERED');
  const ops = db
    .prepare(
      `SELECT id, payment_id AS paymentId FROM handout_operations
       WHERE student_id=? AND handout_id=? AND cancelled_at IS NULL AND action IN ('reserve','pay')`,
    )
    .all(studentId, handoutId) as { id: number; paymentId: number | null }[];
  if (ops.length === 0) throw new Error('NOT_FOUND:reservation');
  const at = toLocalISO(now);
  let cancelledPayments = 0;
  db.transaction(() => {
    for (const op of ops) {
      if (!op.paymentId) continue;
      const payment = db.prepare('SELECT status FROM payments WHERE id=?').get(op.paymentId) as
        | { status: string }
        | undefined;
      if (payment?.status === 'active') {
        cancelPayment(db, actor, op.paymentId, trimmed, now);
        cancelledPayments += 1;
      }
    }
    db.prepare(
      `UPDATE handout_operations SET cancelled_at=?, cancelled_by=?, cancel_reason=?
       WHERE student_id=? AND handout_id=? AND cancelled_at IS NULL AND action IN ('reserve','pay')`,
    ).run(at, actor.id, trimmed, studentId, handoutId);
    writeLog(db, {
      action: 'handouts.cancel',
      entity: 'handout_operations',
      entityId: null,
      details: { studentId, handoutId, reason: trimmed, cancelledPayments },
      userId: actor.id,
      at,
    });
  })();
  return { cancelledPayments };
}

export function handoutStats(db: DB): { reserved: number; paid: number; delivered: number } {
  const rows = db
    .prepare(
      `SELECT status, COUNT(*) AS n FROM handout_operations
       WHERE cancelled_at IS NULL AND action IN ('reserve','pay','deliver') GROUP BY status`,
    )
    .all() as { status: string; n: number }[];
  const map = new Map(rows.map((r) => [r.status, r.n]));
  return { reserved: map.get('reserved') ?? 0, paid: map.get('paid') ?? 0, delivered: map.get('delivered') ?? 0 };
}
