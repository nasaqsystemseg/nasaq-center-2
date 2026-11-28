import type { DB } from '../db/connection';
import { toLocalISO } from '@shared/domain/time';

/**
 * N-08: one timestamp format everywhere — the center's local clock. Callers
 * that still pass a UTC ISO string are converted here, so the archive day
 * buckets never mix two clocks.
 */
function localTimestamp(value: string): string {
  if (!value.endsWith('Z')) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : toLocalISO(parsed);
}

export interface LogInput {
  action: string;
  entity: string;
  entityId: string | number | null;
  details?: unknown;
  userId: number | null;
  at: string;
}

export function writeLog(db: DB, entry: LogInput): void {
  db.prepare(
    `INSERT INTO logs (action, entity, entity_id, details_json, user_id, at) VALUES (?,?,?,?,?,?)`,
  ).run(
    entry.action,
    entry.entity,
    entry.entityId == null ? null : String(entry.entityId),
    entry.details == null ? null : JSON.stringify(entry.details),
    entry.userId,
    localTimestamp(entry.at),
  );
}

export interface LogRow {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  details_json: string | null;
  user_id: number | null;
  at: string;
  user_name?: string | null;
}

export function listLogs(
  db: DB,
  options: { limit?: number; offset?: number; entity?: string; entityId?: string; from?: string; to?: string } = {},
): LogRow[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (options.entity) {
    where.push('l.entity = ?');
    params.push(options.entity);
  }
  if (options.entityId) {
    where.push('l.entity_id = ?');
    params.push(options.entityId);
  }
  if (options.from) {
    where.push('l.at >= ?');
    params.push(options.from);
  }
  if (options.to) {
    where.push('l.at <= ?');
    params.push(options.to);
  }
  const sql = `SELECT l.*, u.display_name AS user_name FROM logs l LEFT JOIN users u ON u.id = l.user_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.id DESC LIMIT ? OFFSET ?`;
  params.push(Math.min(options.limit ?? 50, 500), options.offset ?? 0);
  return db.prepare(sql).all(...params) as LogRow[];
}
