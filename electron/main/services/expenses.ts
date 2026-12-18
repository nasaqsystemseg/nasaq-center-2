import type { DB } from '../db/connection';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { endOfMonth, monthKeyOf, startOfMonth, toDateOnly, toLocalISO } from '@shared/domain/time';

export interface ExpenseQuery {
  from?: string;
  to?: string;
  categoryId?: number;
  userId?: number;
  search?: string;
  includeCancelled?: boolean;
  page?: number;
  pageSize?: number;
}

export interface ExpenseRow {
  id: number;
  categoryId: number;
  categoryName: string;
  icon: string;
  amountCents: number;
  note: string | null;
  date: string;
  createdAt: string;
  userName: string | null;
  status: 'active' | 'cancelled';
  editedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface ExpenseInput {
  categoryId: number;
  amountCents: number;
  note?: string;
  date: string;
}

function baseWhere(query: ExpenseQuery): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (query.from) {
    parts.push('e.date >= ?');
    params.push(query.from);
  }
  if (query.to) {
    parts.push('e.date <= ?');
    params.push(query.to);
  }
  if (query.categoryId) {
    parts.push('e.category_id = ?');
    params.push(query.categoryId);
  }
  if (query.userId) {
    parts.push('e.created_by = ?');
    params.push(query.userId);
  }
  if (query.search) {
    parts.push('(COALESCE(e.note, \'\') LIKE ? OR c.name LIKE ?)');
    params.push(`%${query.search}%`, `%${query.search}%`);
  }
  if (!query.includeCancelled) parts.push("e.status = 'active'");
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params };
}

export function listExpenses(db: DB, query: ExpenseQuery): { items: ExpenseRow[]; total: number } {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, query.pageSize ?? 50));
  const where = baseWhere(query);
  const total = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM expenses e JOIN expense_categories c ON c.id=e.category_id ${where.sql}`,
      )
      .get(...where.params) as { n: number }
  ).n;
  const rows = db
    .prepare(
      `SELECT e.id, e.category_id AS categoryId, c.name AS categoryName, c.icon, e.amount_cents AS amountCents,
              e.note, e.date, e.created_at AS createdAt, u.display_name AS userName, e.status,
              e.edited_at AS editedAt, e.cancelled_at AS cancelledAt, e.cancel_reason AS cancelReason
       FROM expenses e
       JOIN expense_categories c ON c.id=e.category_id
       LEFT JOIN users u ON u.id=e.created_by
       ${where.sql}
       ORDER BY e.date DESC, e.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...where.params, pageSize, (page - 1) * pageSize) as ExpenseRow[];
  return { items: rows, total };
}

export interface ExpenseSummary {
  total: number;
  cancelled: number;
  monthTotalCents: number;
  monthCount: number;
  todayTotalCents: number;
  todayCount: number;
}

export function expenseSummary(db: DB, now: Date = new Date()): ExpenseSummary {
  const today = toDateOnly(now);
  const month = monthKeyOf(now);
  const row = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS activeCount,
         SUM(CASE WHEN status='active' THEN amount_cents ELSE 0 END) AS activeTotal,
         SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) AS cancelledCount,
         SUM(CASE WHEN status='active' AND date BETWEEN ? AND ? THEN amount_cents ELSE 0 END) AS monthTotal,
         SUM(CASE WHEN status='active' AND date BETWEEN ? AND ? THEN 1 ELSE 0 END) AS monthCount,
         SUM(CASE WHEN status='active' AND date=? THEN amount_cents ELSE 0 END) AS todayTotal,
         SUM(CASE WHEN status='active' AND date=? THEN 1 ELSE 0 END) AS todayCount
       FROM expenses`,
    )
    .get(startOfMonth(month), endOfMonth(month), startOfMonth(month), endOfMonth(month), today, today) as {
    activeCount: number | null;
    activeTotal: number | null;
    cancelledCount: number | null;
    monthTotal: number | null;
    monthCount: number | null;
    todayTotal: number | null;
    todayCount: number | null;
  };
  return {
    total: row.activeCount ?? 0,
    cancelled: row.cancelledCount ?? 0,
    monthTotalCents: row.monthTotal ?? 0,
    monthCount: row.monthCount ?? 0,
    todayTotalCents: row.todayTotal ?? 0,
    todayCount: row.todayCount ?? 0,
  };
}

function assertCategory(db: DB, id: number): { name: string } {
  const row = db.prepare('SELECT name, active FROM expense_categories WHERE id=?').get(id) as
    | { name: string; active: number }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:category');
  if (!row.active) throw new Error('CATEGORY_INACTIVE');
  return row;
}

export function createExpense(db: DB, actor: SessionUser, input: ExpenseInput, now: Date): ExpenseRow {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new Error('INVALID_AMOUNT');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('INVALID_DATE');
  assertCategory(db, input.categoryId);
  const at = toLocalISO(now);
  const result = db
    .prepare(
      `INSERT INTO expenses (category_id, amount_cents, note, date, created_by, created_at, status)
       VALUES (?,?,?,?,?,?, 'active')`,
    )
    .run(input.categoryId, input.amountCents, input.note?.trim() || null, input.date, actor.id, at);
  const id = Number(result.lastInsertRowid);
  writeLog(db, {
    action: 'expenses.create',
    entity: 'expenses',
    entityId: id,
    details: { ...input },
    userId: actor.id,
    at,
  });
  return listExpenses(db, { page: 1, pageSize: 1, includeCancelled: true }).items.find((x) => x.id === id)!;
}

export function updateExpense(
  db: DB,
  actor: SessionUser,
  id: number,
  input: { categoryId?: number; amountCents?: number; note?: string | null; date?: string },
  now: Date,
): ExpenseRow {
  const before = db.prepare('SELECT * FROM expenses WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!before) throw new Error('NOT_FOUND:expense');
  if (before.status !== 'active') throw new Error('ALREADY_CANCELLED');
  if (input.amountCents != null && (!Number.isInteger(input.amountCents) || input.amountCents <= 0)) {
    throw new Error('INVALID_AMOUNT');
  }
  if (input.categoryId != null) assertCategory(db, input.categoryId);
  if (input.date != null && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('INVALID_DATE');
  const at = toLocalISO(now);
  db.prepare(
    `UPDATE expenses SET category_id=COALESCE(?,category_id), amount_cents=COALESCE(?,amount_cents),
       note=COALESCE(?,note), date=COALESCE(?,date), edited_by=?, edited_at=? WHERE id=?`,
  ).run(
    input.categoryId ?? null,
    input.amountCents ?? null,
    input.note === undefined ? null : input.note,
    input.date ?? null,
    actor.id,
    at,
    id,
  );
  writeLog(db, {
    action: 'expenses.update',
    entity: 'expenses',
    entityId: id,
    details: { before, after: input },
    userId: actor.id,
    at,
  });
  return listExpenses(db, { page: 1, pageSize: 1, includeCancelled: true }).items.find((x) => x.id === id)!;
}

export function cancelExpense(db: DB, actor: SessionUser, id: number, reason: string, now: Date): void {
  if (!reason.trim()) throw new Error('REASON_REQUIRED');
  const row = db.prepare("SELECT id, status FROM expenses WHERE id=?").get(id) as { id: number; status: string } | undefined;
  if (!row) throw new Error('NOT_FOUND:expense');
  if (row.status === 'cancelled') throw new Error('ALREADY_CANCELLED');
  const at = toLocalISO(now);
  db.prepare("UPDATE expenses SET status='cancelled', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(
    at,
    actor.id,
    reason.trim(),
    id,
  );
  writeLog(db, {
    action: 'expenses.cancel',
    entity: 'expenses',
    entityId: id,
    details: { reason: reason.trim() },
    userId: actor.id,
    at,
  });
}

export function getExpenseDetail(db: DB, id: number): ExpenseRow & { createdBy: string | null; cancelledBy: string | null } {
  const row = db
    .prepare(
      `SELECT e.id, e.category_id AS categoryId, c.name AS categoryName, c.icon, e.amount_cents AS amountCents,
              e.note, e.date, e.created_at AS createdAt, u.display_name AS createdBy, e.status,
              e.edited_at AS editedAt, e.cancelled_at AS cancelledAt, e.cancel_reason AS cancelReason,
              cu.display_name AS cancelledBy
       FROM expenses e
       JOIN expense_categories c ON c.id=e.category_id
       LEFT JOIN users u ON u.id=e.created_by
       LEFT JOIN users cu ON cu.id=e.cancelled_by
       WHERE e.id=?`,
    )
    .get(id) as (ExpenseRow & { createdBy: string | null; cancelledBy: string | null }) | undefined;
  if (!row) throw new Error('NOT_FOUND:expense');
  return row;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  icon: string;
  active: boolean;
  sort: number;
  expensesCount: number;
}

export function listExpenseCategories(db: DB, includeInactive = true): ExpenseCategory[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.icon, c.active, c.sort,
              (SELECT COUNT(*) FROM expenses e WHERE e.category_id=c.id AND e.status='active') AS expensesCount
       FROM expense_categories c ${includeInactive ? '' : 'WHERE c.active=1'} ORDER BY c.sort, c.id`,
    )
    .all() as { id: number; name: string; icon: string; active: number; sort: number; expensesCount: number }[];
  return rows.map((r) => ({ ...r, active: !!r.active }));
}

export function createExpenseCategory(db: DB, actor: SessionUser, name: string, icon: string, now: Date): ExpenseCategory {
  if (!name.trim()) throw new Error('INVALID_NAME');
  const exists = db.prepare('SELECT 1 FROM expense_categories WHERE name=?').get(name.trim());
  if (exists) throw new Error('DUPLICATE_NAME');
  const nextSort = (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM expense_categories').get() as { n: number }).n;
  const result = db.prepare('INSERT INTO expense_categories (name, icon, active, sort) VALUES (?,?,1,?)').run(name.trim(), icon || 'other', nextSort);
  writeLog(db, {
    action: 'expenses.category.create',
    entity: 'expense_categories',
    entityId: Number(result.lastInsertRowid),
    details: { name: name.trim(), icon, sort: nextSort },
    userId: actor.id,
    at: toLocalISO(now),
  });
  return listExpenseCategories(db).find((c) => c.id === Number(result.lastInsertRowid))!;
}

/** Renames, re-icons or reorders a category. Money rows are untouched; the change is logged before/after. */
export function updateExpenseCategory(
  db: DB,
  actor: SessionUser,
  id: number,
  input: { name?: string; icon?: string; sort?: number },
  now: Date,
): ExpenseCategory {
  const before = db.prepare('SELECT * FROM expense_categories WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!before) throw new Error('NOT_FOUND:category');
  if (input.name != null) {
    const name = input.name.trim();
    if (!name) throw new Error('INVALID_NAME');
    const duplicate = db.prepare('SELECT 1 FROM expense_categories WHERE name=? AND id<>?').get(name, id);
    if (duplicate) throw new Error('DUPLICATE_NAME');
  }
  if (input.sort != null && (!Number.isInteger(input.sort) || input.sort < 0)) throw new Error('INVALID_SORT');
  db.prepare(
    `UPDATE expense_categories SET name=COALESCE(?,name), icon=COALESCE(?,icon), sort=COALESCE(?,sort) WHERE id=?`,
  ).run(input.name?.trim() ?? null, input.icon ?? null, input.sort ?? null, id);
  writeLog(db, {
    action: 'expenses.category.update',
    entity: 'expense_categories',
    entityId: id,
    details: { before, after: input },
    userId: actor.id,
    at: toLocalISO(now),
  });
  return listExpenseCategories(db).find((c) => c.id === id)!;
}

export function setExpenseCategoryActive(db: DB, actor: SessionUser, id: number, active: boolean, now: Date): void {
  const row = db.prepare('SELECT id FROM expense_categories WHERE id=?').get(id);
  if (!row) throw new Error('NOT_FOUND:category');
  db.prepare('UPDATE expense_categories SET active=? WHERE id=?').run(active ? 1 : 0, id);
  writeLog(db, {
    action: 'expenses.category.toggle',
    entity: 'expense_categories',
    entityId: id,
    details: { active },
    userId: actor.id,
    at: toLocalISO(now),
  });
}
