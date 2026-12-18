import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { addDays, isValidTime, timeToMinutes, todayDateOnly, toLocalISO, weekdayKey } from '@shared/domain/time';
import { findScheduleConflict } from '@shared/domain/groups';
import { fillUpcomingRosters } from './students';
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
  created_at: string;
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
    createdAt: row.created_at,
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

function activeMembers(db: DB, groupId: number): number {
  return (
    db
      .prepare('SELECT COUNT(*) AS n FROM student_group_assignments WHERE group_id=? AND to_date IS NULL')
      .get(groupId) as { n: number }
  ).n;
}

function validateGroupInput(db: DB, input: GroupInput, settings: SettingsService, excludeId?: number): void {
  if (input.name.trim().length < 1 || input.name.trim().length > 80) throw new Error('INVALID_INPUT');
  if (!db.prepare('SELECT id FROM grades WHERE id=?').get(input.gradeId)) throw new Error('NOT_FOUND:grade');
  if (input.days.length === 0) throw new Error('INVALID_INPUT');
  if (!isValidTime(input.startTime) || !isValidTime(input.endTime)) throw new Error('INVALID_INPUT');
  if (timeToMinutes(input.endTime) <= timeToMinutes(input.startTime)) throw new Error('INVALID_INPUT');
  if (input.capacity < 1 || input.capacity > 500) throw new Error('INVALID_INPUT');
  if (excludeId != null && input.capacity < activeMembers(db, excludeId)) throw new Error('CAPACITY_BELOW_STUDENTS');
  if (!settings.getBool('groups.preventTimeConflict')) return;
  const conflict = findScheduleConflict(listGroups(db), input, excludeId);
  if (conflict) throw new Error('GROUP_TIME_CONFLICT');
}

/** Inserts regular sessions for a range. Caller owns the transaction. */
function insertSessionsInRange(
  db: DB,
  settings: SettingsService,
  fromDate: string,
  toDate: string,
  options: { now?: Date; allowPast?: boolean; groupId?: number } = {},
): number {
  const today = todayDateOnly(options.now ?? new Date());
  const startDate = options.allowPast || fromDate >= today ? fromDate : today;
  const offDays = settings.getArray<string>('center.offDays');
  const groups = listGroups(db).filter((group) => options.groupId == null || group.id === options.groupId);
  // N-01: a cancelled session keeps its (group, date) slot. Ignoring cancelled
  // rows here made every list refresh regenerate the session the admin had
  // just cancelled. Manual extra sessions remain possible through
  // createExtraSession, which does not go through this check.
  const exists = db.prepare('SELECT 1 FROM sessions WHERE group_id=? AND date=?');
  const insert = db.prepare(
    `INSERT OR IGNORE INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
     VALUES (?,?,?,?, 'regular', 0, 'upcoming', ?)`,
  );
  let created = 0;
  const at = toLocalISO(options.now ?? new Date());
  for (let cursor = startDate; cursor <= toDate; cursor = addDays(cursor, 1)) {
    const day = weekdayKey(cursor);
    if (offDays.includes(day)) continue;
    for (const group of groups) {
      if (!group.days.includes(day)) continue;
      // Never schedule before the group existed (past dates show only what happened).
      if (!options.allowPast && cursor < group.createdAt) continue;
      // One regular session per group per day, whatever the start time is.
      if (exists.get(group.id, cursor)) continue;
      const result = insert.run(group.id, cursor, group.startTime, group.endTime, at);
      created += result.changes > 0 ? 1 : 0;
    }
  }
  return created;
}

/** Generates regular sessions for every active group over an inclusive range, skipping off days. */
export function generateSessionsForRange(
  db: DB,
  settings: SettingsService,
  fromDate: string,
  toDate: string,
  options: { now?: Date; allowPast?: boolean; groupId?: number } = {},
): number {
  let created = 0;
  db.transaction(() => {
    created = insertSessionsInRange(db, settings, fromDate, toDate, options);
  })();
  return created;
}

/**
 * Deletes future placeholder sessions of a group that never happened: still
 * `upcoming`, regular and without attendance. A roster row on an upcoming
 * session is a pre-filled name list, not a history snapshot (starting the
 * session sets `status='running'`), so it must not keep a removed day alive
 * after the group's days change.
 */
function removeEmptyUpcomingSessions(db: DB, groupId: number, today: string): number {
  const target = `SELECT id FROM sessions
    WHERE group_id=? AND status='upcoming' AND kind='regular' AND date >= ?
      AND NOT EXISTS (SELECT 1 FROM attendances a WHERE a.session_id=sessions.id)`;
  // `session_roster` has a plain foreign key, so its rows go first: a pre-filled
  // roster on an upcoming session must not block the day/time reconciliation.
  db.prepare(`DELETE FROM session_roster WHERE session_id IN (${target})`).run(groupId, today);
  const result = db.prepare(`DELETE FROM sessions WHERE id IN (${target})`).run(groupId, today);
  return result.changes;
}

export function createGroup(db: DB, settings: SettingsService, actor: SessionUser, input: GroupInput, now: Date): Group {
  validateGroupInput(db, input, settings);
  const at = toLocalISO(now);
  const today = todayDateOnly(now);
  const id = db.transaction(() => {
    const result = db
      .prepare(
        'INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
      )
      .run(input.name.trim(), input.gradeId, JSON.stringify(input.days), input.startTime, input.endTime, input.capacity, 'active', today);
    const groupId = Number(result.lastInsertRowid);
    const created = insertSessionsInRange(db, settings, today, addDays(today, 28), { now, groupId });
    writeLog(db, { action: 'groups.create', entity: 'groups', entityId: groupId, details: { input, sessions: created }, userId: actor.id, at });
    return groupId;
  })();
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
  const today = todayDateOnly(now);
  db.transaction(() => {
    db.prepare(
      'UPDATE groups SET name=?, grade_id=?, days_json=?, start_time=?, end_time=?, capacity=? WHERE id=?',
    ).run(merged.name.trim(), merged.gradeId, JSON.stringify(merged.days), merged.startTime, merged.endTime, merged.capacity, id);
    const removed = removeEmptyUpcomingSessions(db, id, today);
    const created = insertSessionsInRange(db, settings, today, addDays(today, 28), { now, groupId: id });
    // The regenerated sessions must start with the whole current group, not an
    // empty list (owner report 3).
    fillUpcomingRosters(db, id, today);
    writeLog(db, {
      action: 'groups.update',
      entity: 'groups',
      entityId: id,
      details: { before, after: merged, sessionsRemoved: removed, sessionsCreated: created },
      userId: actor.id,
      at: toLocalISO(now),
    });
  })();
  return getGroup(db, id)!;
}

export function archiveGroup(db: DB, actor: SessionUser, id: number, now: Date): void {
  const group = getGroup(db, id);
  if (!group) throw new Error('NOT_FOUND:group');
  const today = todayDateOnly(now);
  db.transaction(() => {
    db.prepare("UPDATE groups SET status='archived' WHERE id=?").run(id);
    // Upcoming placeholder sessions disappear; history and rosters stay intact.
    const removed = removeEmptyUpcomingSessions(db, id, today);
    writeLog(db, {
      action: 'groups.archive',
      entity: 'groups',
      entityId: id,
      details: { sessionsRemoved: removed },
      userId: actor.id,
      at: toLocalISO(now),
    });
  })();
}

/** Past dates only show what really happened; nothing is generated before today. */
export function ensureSessionsForDate(db: DB, settings: SettingsService, date: string, now: Date = new Date()): number {
  if (date < todayDateOnly(now)) return 0;
  return generateSessionsForRange(db, settings, date, date, { now });
}

/** Keeps the schedule filled for the next `days` days (startup and daily use). */
export function ensureSessionsAhead(db: DB, settings: SettingsService, now: Date = new Date(), days = 28): number {
  const today = todayDateOnly(now);
  const created = generateSessionsForRange(db, settings, today, addDays(today, days), { now });
  // Heals databases whose coming sessions hold a partial roster (created by an
  // older build that added only the newcomer).
  for (const group of listGroups(db)) fillUpcomingRosters(db, group.id, today);
  return created;
}
