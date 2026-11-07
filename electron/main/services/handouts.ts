import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { nextReceipt } from './payments';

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
  const row = db
    .prepare(
      `SELECT action, status FROM handout_operations
       WHERE student_id=? AND handout_id=? AND cancelled_at IS NULL
       ORDER BY at DESC, id DESC LIMIT 1`,
    )
    .get(studentId, handoutId) as { action: string; status: string } | undefined;
  if (!row) return 'none';
  if (row.action === 'deliver') return 'delivered';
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

export function reserveHandout(db: DB, settings: SettingsService, actor: SessionUser, studentId: number, handoutId: number, now: Date): number {
  assertHandoutForStudent(db, studentId, handoutId);
  if (!settings.getBool('handouts.allowReserveBeforePay')) throw new Error('RESERVE_NOT_ALLOWED');
  const state = studentHandoutState(db, studentId, handoutId);
  if (state !== 'none') throw new Error('ALREADY_RESERVED');
  const at = now.toISOString();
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
    details: { studentId, handoutId },
    userId: actor.id,
    at,
  });
  return id;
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
  const amount = customAmountCents ?? info.price;
  if (!Number.isInteger(amount) || amount < 0) throw new Error('INVALID_AMOUNT');
  const at = now.toISOString();
  const receipt = nextReceipt(db);
  let operationId = 0;
  let paymentId = 0;
  db.transaction(() => {
    const payment = db
      .prepare(
        `INSERT INTO payments (student_id, receipt_no, kind, unit_price_cents, amount_cents, is_custom, note, created_by, created_at, status)
         VALUES (?,?, 'handout',?,?,?,?,?,?, 'active')`,
      )
      .run(studentId, receipt, info.price, amount, customAmountCents != null ? 1 : 0, info.name, actor.id, at);
    paymentId = Number(payment.lastInsertRowid);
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
  assertHandoutForStudent(db, studentId, handoutId);
  const state = studentHandoutState(db, studentId, handoutId);
  if (state === 'none') throw new Error('NOT_RESERVED');
  if (state === 'delivered') throw new Error('ALREADY_DELIVERED');
  if (settings.getBool('handouts.blockDeliveryWithoutPayment') && state !== 'paid') throw new Error('PAYMENT_REQUIRED');
  const at = now.toISOString();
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
