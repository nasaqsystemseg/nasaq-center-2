import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { addDays, isValidTime, timeToMinutes, todayDateOnly, weekdayKey } from '@shared/domain/time';
import type { Group } from '@shared/types';

interface GroupRow {
  id: number;
  name: string;
  grade_id: number;
  days_json: string;
  start_time: string;
  end_time: string;
  capacity: number;
  status: 'active' | 'archived';
  grade_name: string;
  grade_short_name: string;
  students_count: number;
}

function mapGroup(row: GroupRow): Group {
  let days: string[] = [];
  try {
    const parsed = JSON.parse(row.days_json);
    days = Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === 'string') : [];
  } catch {
    days = [];
  }
  return {
    id: row.id,
    name: row.name,
    gradeId: row.grade_id,
    gradeName: row.grade_name,
    gradeShortName: row.grade_short_name,
    days,
    startTime: row.start_time,
    endTime: row.end_time,
    capacity: row.capacity,
    status: row.status,
    studentsCount: row.students_count,
  };
}

const GROUP_SELECT = `
  SELECT gr.*, g.name AS grade_name, g.short_name AS grade_short_name,
    (SELECT COUNT(*) FROM student_group_assignments a JOIN students s ON s.id=a.student_id
     WHERE a.group_id=gr.id AND a.to_date IS NULL AND s.status='active') AS students_count
  FROM groups gr JOIN grades g ON g.id=gr.grade_id`;

export function listGroups(db: DB, includeArchived = false): Group[] {
  const rows = db
    .prepare(`${GROUP_SELECT} ${includeArchived ? '' : "WHERE gr.status='active'"} ORDER BY g.sort, gr.name`)
    .all() as GroupRow[];
  return rows.map(mapGroup);
}

export function getGroup(db: DB, id: number): Group | null {
  const row = db.prepare(`${GROUP_SELECT} WHERE gr.id=?`).get(id) as GroupRow | undefined;
  return row ? mapGroup(row) : null;
}

export interface GroupInput {
  name: string;
  gradeId: number;
  days: string[];
  startTime: string;
  endTime: string;
  capacity: number;
}

function validateGroupInput(db: DB, input: GroupInput, settings: SettingsService, excludeId?: number): void {
  if (input.name.trim().length < 1 || input.name.trim().length > 80) throw new Error('INVALID_INPUT');
  if (!db.prepare('SELECT id FROM grades WHERE id=?').get(input.gradeId)) throw new Error('NOT_FOUND:grade');
  if (input.days.length === 0) throw new Error('INVALID_INPUT');
  if (!isValidTime(input.startTime) || !isValidTime(input.endTime)) throw new Error('INVALID_INPUT');
  if (timeToMinutes(input.endTime) <= timeToMinutes(input.startTime)) throw new Error('INVALID_INPUT');
  if (input.capacity < 1 || input.capacity > 500) throw new Error('INVALID_INPUT');
  if (!settings.getBool('groups.preventTimeConflict')) return;
  const existing = listGroups(db).filter((g) => g.id !== excludeId);
  for (const g of existing) {
    const sharedDays = g.days.filter((d) => input.days.includes(d));
    if (sharedDays.length === 0) continue;
    const overlaps = timeToMinutes(input.startTime) < timeToMinutes(g.endTime) && timeToMinutes(input.endTime) > timeToMinutes(g.startTime);
    if (overlaps) throw new Error('GROUP_TIME_CONFLICT');
  }
}

export function createGroup(db: DB, settings: SettingsService, actor: SessionUser, input: GroupInput, now: Date): Group {
  validateGroupInput(db, input, settings);
  const at = now.toISOString();
  const id = db.transaction(() => {
    const result = db
      .prepare('INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status) VALUES (?,?,?,?,?,?,?)')
      .run(input.name.trim(), input.gradeId, JSON.stringify(input.days), input.startTime, input.endTime, input.capacity, 'active');
    const groupId = Number(result.lastInsertRowid);
    writeLog(db, { action: 'groups.create', entity: 'groups', entityId: groupId, details: { input }, userId: actor.id, at });
    return groupId;
  })();
  generateSessionsForRange(db, settings, todayDateOnly(now), addDays(todayDateOnly(now), 28));
  return getGroup(db, id)!;
}

export function updateGroup(db: DB, settings: SettingsService, actor: SessionUser, id: number, input: Partial<GroupInput>, now: Date): Group {
  const before = getGroup(db, id);
  if (!before) throw new Error('NOT_FOUND:group');
  const merged: GroupInput = {
    name: input.name ?? before.name,
    gradeId: input.gradeId ?? before.gradeId,
    days: input.days ?? before.days,
    startTime: input.startTime ?? before.startTime,
    endTime: input.endTime ?? before.endTime,
    capacity: input.capacity ?? before.capacity,
  };
  validateGroupInput(db, merged, settings, id);
  db.transaction(() => {
    db.prepare(
      'UPDATE groups SET name=?, grade_id=?, days_json=?, start_time=?, end_time=?, capacity=? WHERE id=?',
    ).run(merged.name.trim(), merged.gradeId, JSON.stringify(merged.days), merged.startTime, merged.endTime, merged.capacity, id);
    writeLog(db, { action: 'groups.update', entity: 'groups', entityId: id, details: { before, after: merged }, userId: actor.id, at: now.toISOString() });
  })();
  return getGroup(db, id)!;
}

export function archiveGroup(db: DB, actor: SessionUser, id: number, now: Date): void {
  const group = getGroup(db, id);
  if (!group) throw new Error('NOT_FOUND:group');
  db.transaction(() => {
    db.prepare("UPDATE groups SET status='archived' WHERE id=?").run(id);
    writeLog(db, { action: 'groups.archive', entity: 'groups', entityId: id, details: {}, userId: actor.id, at: now.toISOString() });
  })();
}

/** Generates regular sessions for every active group over an inclusive range, skipping off days. */
export function generateSessionsForRange(db: DB, settings: SettingsService, fromDate: string, toDate: string): number {
  const offDays = settings.getArray<string>('center.offDays');
  const groups = listGroups(db);
  const insert = db.prepare(
    `INSERT OR IGNORE INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
     VALUES (?,?,?,?, 'regular', 0, 'upcoming', ?)`,
  );
  let created = 0;
  const at = new Date().toISOString();
  db.transaction(() => {
    for (let cursor = fromDate; cursor <= toDate; cursor = addDays(cursor, 1)) {
      const day = weekdayKey(cursor);
      if (offDays.includes(day)) continue;
      for (const group of groups) {
        if (!group.days.includes(day)) continue;
        const result = insert.run(group.id, cursor, group.startTime, group.endTime, at);
        created += result.changes > 0 ? 1 : 0;
      }
    }
  })();
  return created;
}

export function ensureSessionsForDate(db: DB, settings: SettingsService, date: string): void {
  generateSessionsForRange(db, settings, date, date);
}
