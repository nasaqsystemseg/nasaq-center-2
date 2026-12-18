import type { DB } from '../db/connection';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import type { Grade } from '@shared/types';
import { toLocalISO } from '@shared/domain/time';

interface GradeRow {
  id: number;
  name: string;
  short_name: string;
  subscription_price_cents: number;
  session_price_cents: number;
  sort: number;
  active: number;
  students_count?: number;
  groups_count?: number;
}

function map(row: GradeRow): Grade {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    subscriptionPriceCents: row.subscription_price_cents,
    sessionPriceCents: row.session_price_cents,
    sort: row.sort,
    active: row.active === 1,
    studentsCount: row.students_count,
    groupsCount: row.groups_count,
  };
}

export type BillingMode = 'monthly' | 'per_session';

export interface GradeUsage {
  students: number;
  groups: number;
}

/** Active students and active groups that depend on a grade (deactivation guard). */
export function gradeUsage(db: DB, id: number): GradeUsage {
  const students = (
    db.prepare("SELECT COUNT(*) AS n FROM students WHERE grade_id=? AND status!='archived'").get(id) as { n: number }
  ).n;
  const groups = (db.prepare("SELECT COUNT(*) AS n FROM groups WHERE grade_id=? AND status='active'").get(id) as { n: number }).n;
  return { students, groups };
}

export function listGrades(db: DB, includeInactive = false): Grade[] {
  const rows = db
    .prepare(
      `SELECT g.*,
        (SELECT COUNT(*) FROM students s WHERE s.grade_id=g.id AND s.status!='archived') AS students_count,
        (SELECT COUNT(*) FROM groups gr WHERE gr.grade_id=g.id AND gr.status='active') AS groups_count
       FROM grades g ${includeInactive ? '' : 'WHERE g.active=1'} ORDER BY g.sort, g.id`,
    )
    .all() as GradeRow[];
  return rows.map(map);
}

export function getGrade(db: DB, id: number): Grade | null {
  const row = db.prepare('SELECT * FROM grades WHERE id=?').get(id) as GradeRow | undefined;
  return row ? map(row) : null;
}

export function gradePrice(db: DB, id: number): { subscription: number; session: number } {
  const row = db.prepare('SELECT subscription_price_cents, session_price_cents FROM grades WHERE id=?').get(id) as
    | { subscription_price_cents: number; session_price_cents: number }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:grade');
  return { subscription: row.subscription_price_cents, session: row.session_price_cents };
}

export interface GradeInput {
  name: string;
  shortName: string;
  subscriptionPriceCents: number;
  sessionPriceCents: number;
  sort?: number;
  active?: boolean;
}

/**
 * Prices are integer piasters. The active billing mode must have a positive
 * price; the other mode may be zero until it is switched on.
 */
function validatePrices(subscription: number, session: number, mode: BillingMode): void {
  if (!Number.isInteger(subscription) || !Number.isInteger(session)) throw new Error('INVALID_INPUT');
  if (subscription < 0 || session < 0) throw new Error('INVALID_INPUT');
  if (mode === 'monthly' && subscription <= 0) throw new Error('INVALID_PRICE');
  if (mode === 'per_session' && session <= 0) throw new Error('INVALID_PRICE');
}

function assertCanDeactivate(db: DB, id: number): void {
  const usage = gradeUsage(db, id);
  if (usage.students > 0 || usage.groups > 0) throw new Error('GRADE_IN_USE');
}

export function createGrade(db: DB, actor: SessionUser, input: GradeInput, now: Date, mode: BillingMode = 'monthly'): Grade {
  if (!input.name.trim() || !input.shortName.trim()) throw new Error('INVALID_INPUT');
  validatePrices(input.subscriptionPriceCents, input.sessionPriceCents, mode);
  const at = toLocalISO(now);
  const id = db.transaction(() => {
    const sort = input.sort ?? Number((db.prepare('SELECT COALESCE(MAX(sort),0)+1 AS n FROM grades').get() as { n: number }).n);
    const result = db
      .prepare(
        `INSERT INTO grades (name, short_name, subscription_price_cents, session_price_cents, sort, active)
         VALUES (?,?,?,?,?,?)`,
      )
      .run(input.name.trim(), input.shortName.trim(), input.subscriptionPriceCents, input.sessionPriceCents, sort, input.active === false ? 0 : 1);
    const gradeId = Number(result.lastInsertRowid);
    writeLog(db, { action: 'grades.create', entity: 'grades', entityId: gradeId, details: { input }, userId: actor.id, at });
    return gradeId;
  })();
  return getGrade(db, id)!;
}

export function updateGrade(
  db: DB,
  actor: SessionUser,
  id: number,
  input: Partial<GradeInput>,
  now: Date,
  mode: BillingMode = 'monthly',
): Grade {
  const before = getGrade(db, id);
  if (!before) throw new Error('NOT_FOUND:grade');
  if (input.name != null && !input.name.trim()) throw new Error('INVALID_INPUT');
  if (input.shortName != null && !input.shortName.trim()) throw new Error('INVALID_INPUT');
  validatePrices(
    input.subscriptionPriceCents ?? before.subscriptionPriceCents,
    input.sessionPriceCents ?? before.sessionPriceCents,
    mode,
  );
  if (input.active === false && before.active) assertCanDeactivate(db, id);
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare(
      `UPDATE grades SET
        name = COALESCE(?, name),
        short_name = COALESCE(?, short_name),
        subscription_price_cents = COALESCE(?, subscription_price_cents),
        session_price_cents = COALESCE(?, session_price_cents),
        sort = COALESCE(?, sort),
        active = COALESCE(?, active)
       WHERE id=?`,
    ).run(
      input.name?.trim() ?? null,
      input.shortName?.trim() ?? null,
      input.subscriptionPriceCents ?? null,
      input.sessionPriceCents ?? null,
      input.sort ?? null,
      input.active == null ? null : input.active ? 1 : 0,
      id,
    );
    writeLog(db, { action: 'grades.update', entity: 'grades', entityId: id, details: { before, after: input }, userId: actor.id, at });
  })();
  return getGrade(db, id)!;
}
