import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { loadPaymentContext, statusForStudent } from './paymentStatus';
import { assertTransition } from '@shared/domain/sessionState';
import { groupMemberIds } from './students';
import { parseLocalISO, toLocalISO, todayDateOnly } from '@shared/domain/time';
import type { AttendanceRow, SessionDetail, SessionListItem } from '@shared/types';

/**
 * Sessions left running from an earlier day are closed at startup after 04:00,
 * absences are generated for their roster, and the action is logged (SPEC 4.2).
 */
export function closeOrphanSessionsOnStartup(db: DB, now: Date): number {
  if (now.getHours() < 4) return 0;
  const today = todayDateOnly(now);
  const orphans = db
    .prepare("SELECT id, date, group_id FROM sessions WHERE status='running' AND date < ?")
    .all(today) as { id: number; date: string; group_id: number | null }[];
  let closed = 0;
  for (const session of orphans) {
    const end = toLocalISO(now);
    db.transaction(() => {
      // N-09: archived/paused students never get an absence generated.
      const roster = db
        .prepare("SELECT r.student_id FROM session_roster r JOIN students s ON s.id=r.student_id WHERE r.session_id=? AND s.status='active'")
        .all(session.id) as { student_id: number }[];
      const insertAbsence = db.prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
         VALUES (?,?, 'absent', 'regular', 1, ?)`,
      );
      const has = db.prepare('SELECT 1 FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL');
      for (const row of roster) {
        if (!has.get(session.id, row.student_id)) insertAbsence.run(row.student_id, session.id, end);
      }
      db.prepare("UPDATE sessions SET status='finished', ended_at=?, ended_by=NULL WHERE id=?").run(end, session.id);
      writeLog(db, {
        action: 'session.autoClose',
        entity: 'sessions',
        entityId: session.id,
        details: { date: session.date, reason: 'orphan_startup' },
        userId: null,
        at: end,
      });
    })();
    closed += 1;
  }
  return closed;
}

export function sessionDurationMinutes(startTime: string, endTime: string): number {
  const s = parseLocalISO(`2000-01-01T${startTime.length > 5 ? startTime : `${startTime}:00`}`);
  const e = parseLocalISO(`2000-01-01T${endTime.length > 5 ? endTime : `${endTime}:00`}`);
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / 60000));
}

interface SessionRow {
  id: number;
  group_id: number | null;
  group_name: string | null;
  grade_name: string | null;
  grade_short_name: string | null;
  date: string;
  start_time: string;
  end_time: string;
  kind: 'regular' | 'extra_linked' | 'extra_open';
  no_roster: number;
  status: 'upcoming' | 'running' | 'finished' | 'cancelled';
  cancel_reason: string | null;
  notes: string | null;
  started_at: string | null;
  ended_at: string | null;
  roster_count: number;
  present_count: number;
  absent_count: number;
  makeup_count: number;
  group_members: number;
}

function baseDate(db: DB, date: string): SessionRow[] {
  return db
    .prepare(
      `SELECT ss.*, gr.name AS group_name, g.name AS grade_name, g.short_name AS grade_short_name,
        (SELECT COUNT(*) FROM session_roster r WHERE r.session_id=ss.id) AS roster_count,
        (SELECT COUNT(*) FROM attendances a WHERE a.session_id=ss.id AND a.cancelled_at IS NULL AND a.type='regular' AND a.status IN ('present','late')) AS present_count,
        (SELECT COUNT(*) FROM attendances a WHERE a.session_id=ss.id AND a.cancelled_at IS NULL AND a.status='absent') AS absent_count,
        (SELECT COUNT(*) FROM attendances a WHERE a.session_id=ss.id AND a.cancelled_at IS NULL AND a.type='makeup') AS makeup_count,
        CASE WHEN ss.group_id IS NULL THEN 0 ELSE
          (SELECT COUNT(*) FROM student_group_assignments ag JOIN students st ON st.id=ag.student_id
           WHERE ag.group_id=ss.group_id AND ag.to_date IS NULL AND st.status='active') END AS group_members
       FROM sessions ss LEFT JOIN groups gr ON gr.id=ss.group_id LEFT JOIN grades g ON g.id=gr.grade_id
       WHERE ss.date=? AND NOT (ss.status='upcoming' AND gr.status='archived') ORDER BY ss.start_time, ss.id`,
    )
    .all(date) as SessionRow[];
}

function mapSession(row: SessionRow): SessionListItem {
  const rosterCount = row.roster_count > 0 ? row.roster_count : row.status === 'upcoming' ? row.group_members : row.roster_count;
  return {
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name ?? 'حصة عشوائية',
    gradeName: row.grade_name ?? '—',
    gradeShortName: row.grade_short_name ?? '',
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    kind: row.kind,
    status: row.status,
    rosterCount: row.kind === 'extra_open' ? row.present_count : rosterCount,
    presentCount: row.present_count,
    absentCount: row.absent_count,
    makeupCount: row.makeup_count,
    cancelReason: row.cancel_reason,
    notes: row.notes ?? null,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  };
}

export function listSessionsForDate(db: DB, date: string): SessionListItem[] {
  return baseDate(db, date).map(mapSession);
}

export function getSessionSummary(db: DB, sessionId: number): SessionListItem {
  const row = db
    .prepare(
      `SELECT ss.*, gr.name AS group_name, g.name AS grade_name, g.short_name AS grade_short_name,
        (SELECT COUNT(*) FROM session_roster r WHERE r.session_id=ss.id) AS roster_count,
        (SELECT COUNT(*) FROM attendances a WHERE a.session_id=ss.id AND a.cancelled_at IS NULL AND a.type='regular' AND a.status IN ('present','late')) AS present_count,
        (SELECT COUNT(*) FROM attendances a WHERE a.session_id=ss.id AND a.cancelled_at IS NULL AND a.status='absent') AS absent_count,
        (SELECT COUNT(*) FROM attendances a WHERE a.session_id=ss.id AND a.cancelled_at IS NULL AND a.type='makeup') AS makeup_count,
        CASE WHEN ss.group_id IS NULL THEN 0 ELSE
          (SELECT COUNT(*) FROM student_group_assignments ag JOIN students st ON st.id=ag.student_id
           WHERE ag.group_id=ss.group_id AND ag.to_date IS NULL AND st.status='active') END AS group_members
       FROM sessions ss LEFT JOIN groups gr ON gr.id=ss.group_id LEFT JOIN grades g ON g.id=gr.grade_id
       WHERE ss.id=?`,
    )
    .get(sessionId) as SessionRow | undefined;
  if (!row) throw new Error('NOT_FOUND:session');
  return mapSession(row);
}

function snapshotRoster(db: DB, sessionId: number, groupId: number | null, kind: string): void {
  if (!groupId || kind === 'extra_open') return;
  const insert = db.prepare('INSERT OR IGNORE INTO session_roster (session_id, student_id) VALUES (?,?)');
  for (const studentId of groupMemberIds(db, groupId)) insert.run(sessionId, studentId);
}

export function startSession(db: DB, actor: SessionUser, sessionId: number, now: Date): SessionListItem {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(sessionId) as
    | { id: number; status: SessionListItem['status']; group_id: number | null; kind: string }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  assertTransition(session.status, 'running');
  const at = toLocalISO(now);
  db.transaction(() => {
    snapshotRoster(db, sessionId, session.group_id, session.kind);
    db.prepare("UPDATE sessions SET status='running', started_at=?, started_by=? WHERE id=?").run(at, actor.id, sessionId);
    writeLog(db, { action: 'session.start', entity: 'sessions', entityId: sessionId, details: {}, userId: actor.id, at });
  })();
  return getSessionSummary(db, sessionId);
}

/** Starts on demand when the first attendance is registered. */
export function ensureRunning(db: DB, actor: SessionUser, sessionId: number, now: Date): void {
  const session = db.prepare('SELECT status FROM sessions WHERE id=?').get(sessionId) as { status: SessionListItem['status'] } | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  if (session.status === 'running') return;
  if (session.status === 'upcoming') startSession(db, actor, sessionId, now);
  else throw new Error('SESSION_FINISHED');
}

export function generateAbsences(db: DB, actorId: number | null, sessionId: number, now: Date): number {
  const at = toLocalISO(now);
  // N-09: only active students (archived/paused are skipped).
  const roster = db
    .prepare("SELECT r.student_id FROM session_roster r JOIN students s ON s.id=r.student_id WHERE r.session_id=? AND s.status='active'")
    .all(sessionId) as { student_id: number }[];
  const has = db.prepare('SELECT 1 FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL');
  const insert = db.prepare(
    `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
     VALUES (?,?, 'absent', 'regular', 1, ?)`,
  );
  let generated = 0;
  for (const row of roster) {
    if (!has.get(sessionId, row.student_id)) {
      insert.run(row.student_id, sessionId, at);
      generated += 1;
    }
  }
  if (actorId != null) {
    writeLog(db, {
      action: 'session.generateAbsences',
      entity: 'sessions',
      entityId: sessionId,
      details: { generated },
      userId: actorId,
      at,
    });
  }
  return generated;
}

export function endSession(db: DB, actor: SessionUser, sessionId: number, now: Date): SessionListItem {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(sessionId) as
    | { id: number; status: SessionListItem['status']; kind: string; no_roster: number }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  assertTransition(session.status, 'finished');
  const at = toLocalISO(now);
  db.transaction(() => {
    if (session.kind !== 'extra_open' && session.no_roster === 0) {
      const roster = db
        .prepare("SELECT r.student_id FROM session_roster r JOIN students s ON s.id=r.student_id WHERE r.session_id=? AND s.status='active'")
        .all(sessionId) as { student_id: number }[];
      // A session that was started has a snapshot; if not, take one now from the group.
      if (roster.length === 0) {
        const groupId = (db.prepare('SELECT group_id FROM sessions WHERE id=?').get(sessionId) as { group_id: number | null }).group_id;
        snapshotRoster(db, sessionId, groupId, session.kind);
      }
    }
    const generated = generateAbsences(db, actor.id, sessionId, now);
    db.prepare("UPDATE sessions SET status='finished', ended_at=?, ended_by=? WHERE id=?").run(at, actor.id, sessionId);
    writeLog(db, { action: 'session.end', entity: 'sessions', entityId: sessionId, details: { generated }, userId: actor.id, at });
  })();
  return getSessionSummary(db, sessionId);
}

export function cancelSession(db: DB, actor: SessionUser, sessionId: number, reason: string, now: Date): SessionListItem {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(sessionId) as
    | { id: number; status: SessionListItem['status'] }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  assertTransition(session.status, 'cancelled');
  const attendance = (
    db.prepare('SELECT COUNT(*) AS n FROM attendances WHERE session_id=? AND cancelled_at IS NULL').get(sessionId) as { n: number }
  ).n;
  if (attendance > 0) throw new Error('SESSION_HAS_ATTENDANCE');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare("UPDATE sessions SET status='cancelled', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(at, actor.id, reason.trim(), sessionId);
    writeLog(db, { action: 'session.cancel', entity: 'sessions', entityId: sessionId, details: { reason }, userId: actor.id, at });
  })();
  return getSessionSummary(db, sessionId);
}

/**
 * B-G (phase 9): an admin brings a cancelled session back to «لم تبدأ» with a
 * mandatory reason. N-01 still guarantees generation never recreates a
 * cancelled slot silently; this is the explicit, logged way back. It refuses
 * when the group already has another active session that day (reopen the day
 * instead), so one group never ends up with two sessions in one slot.
 */
export function reopenSession(db: DB, actor: SessionUser, sessionId: number, reason: string, now: Date): SessionListItem {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(sessionId) as
    | { id: number; status: SessionListItem['status']; group_id: number | null; date: string }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  if (session.status !== 'cancelled') throw new Error('NOT_CANCELLED');
  if (session.group_id != null) {
    const clash = (
      db
        .prepare("SELECT COUNT(*) AS n FROM sessions WHERE group_id=? AND date=? AND status!='cancelled' AND id!=?")
        .get(session.group_id, session.date, sessionId) as { n: number }
    ).n;
    if (clash > 0) throw new Error('DAY_HAS_ACTIVE_SESSION');
  }
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare("UPDATE sessions SET status='upcoming', cancelled_at=NULL, cancelled_by=NULL, cancel_reason=NULL WHERE id=?").run(sessionId);
    writeLog(db, {
      action: 'session.reopen',
      entity: 'sessions',
      entityId: sessionId,
      details: { reason: reason.trim(), before: 'cancelled', after: 'upcoming', date: session.date },
      userId: actor.id,
      at,
    });
  })();
  return getSessionSummary(db, sessionId);
}

/**
 * Cancels every session of a day that has not started yet (e.g. a public
 * holiday). Started/finished sessions and sessions with attendance are never
 * touched; the reason is mandatory and logged per session.
 */
export function cancelSessionsForDate(
  db: DB,
  actor: SessionUser,
  date: string,
  reason: string,
  now: Date,
): { cancelled: number; skipped: number } {
  if (actor.role !== 'admin') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  const rows = db
    .prepare(
      `SELECT id FROM sessions
        WHERE date=? AND status='upcoming'
          AND NOT EXISTS (SELECT 1 FROM attendances a WHERE a.session_id=sessions.id AND a.cancelled_at IS NULL)`,
    )
    .all(date) as { id: number }[];
  const skipped = (
    db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE date=? AND status NOT IN ('upcoming','cancelled')").get(date) as { n: number }
  ).n;
  const at = toLocalISO(now);
  db.transaction(() => {
    for (const row of rows) {
      db.prepare("UPDATE sessions SET status='cancelled', cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(
        at,
        actor.id,
        reason.trim(),
        row.id,
      );
      writeLog(db, {
        action: 'session.cancel',
        entity: 'sessions',
        entityId: row.id,
        details: { reason, scope: 'day', date },
        userId: actor.id,
        at,
      });
    }
  })();
  return { cancelled: rows.length, skipped };
}

export interface ExtraSessionInput {
  kind: 'extra_linked' | 'extra_open';
  groupId?: number | null;
  date?: string;
  startTime?: string;
  endTime?: string;
}

export function createExtraSession(db: DB, actor: SessionUser, input: ExtraSessionInput, now: Date): SessionListItem {
  if (input.kind !== 'extra_linked' && input.kind !== 'extra_open') throw new Error('INVALID_SESSION_KIND');
  const date = input.date ?? todayDateOnly(now);
  let start = input.startTime ?? '00:00';
  let end = input.endTime ?? '00:00';
  if (input.kind === 'extra_linked') {
    if (!input.groupId) throw new Error('NOT_FOUND:group');
    const group = db.prepare('SELECT start_time, end_time FROM groups WHERE id=? AND status=\'active\'').get(input.groupId) as
      | { start_time: string; end_time: string }
      | undefined;
    if (!group) throw new Error('NOT_FOUND:group');
    start = input.startTime ?? group.start_time;
    end = input.endTime ?? group.end_time;
  }
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) throw new Error('INVALID_INPUT');
  const at = toLocalISO(now);
  const id = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
         VALUES (?,?,?,?,?,?, 'upcoming', ?)`,
      )
      .run(input.groupId ?? null, date, start, end, input.kind, input.kind === 'extra_open' ? 1 : 0, at);
    const sessionId = Number(result.lastInsertRowid);
    writeLog(db, { action: 'session.createExtra', entity: 'sessions', entityId: sessionId, details: { ...input, date }, userId: actor.id, at });
    return sessionId;
  })();
  return getSessionSummary(db, id);
}

/**
 * Owner improvement (2026-12-17): one free-text note per session (what was
 * explained / the homework). Empty text removes the note; the change is logged
 * in the same transaction. Any user who can register attendance may write it.
 */
export function setSessionNotes(
  db: DB,
  actor: SessionUser,
  sessionId: number,
  notes: string | null,
  now: Date,
): SessionListItem {
  const session = db.prepare('SELECT id FROM sessions WHERE id=?').get(sessionId) as { id: number } | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  const cleaned = notes?.trim() ? notes.trim() : null;
  if (cleaned && cleaned.length > 1000) throw new Error('INVALID_NOTES');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare('UPDATE sessions SET notes=? WHERE id=?').run(cleaned, sessionId);
    writeLog(db, {
      action: 'sessions.notes',
      entity: 'sessions',
      entityId: sessionId,
      details: { sessionId, notes: cleaned },
      userId: actor.id,
      at,
    });
  })();
  return getSessionSummary(db, sessionId);
}

export function listSessionEdits(db: DB, sessionId: number, limit = 30): {
  id: number;
  action: string;
  at: string;
  userName: string | null;
  details: unknown;
}[] {
  const rows = db
    .prepare(
      `SELECT l.id, l.action, l.at, u.display_name AS user_name, l.details_json
       FROM logs l LEFT JOIN users u ON u.id=l.user_id
       WHERE l.details_json IS NOT NULL AND json_extract(l.details_json,'$.sessionId')=?
       ORDER BY l.id DESC LIMIT ?`,
    )
    .all(sessionId, limit) as { id: number; action: string; at: string; user_name: string | null; details_json: string | null }[];
  return rows.map((r) => {
    let details: unknown = {};
    try {
      details = r.details_json ? JSON.parse(r.details_json) : {};
    } catch {
      details = {};
    }
    return { id: r.id, action: r.action, at: r.at, userName: r.user_name, details };
  });
}

export function getSessionDetail(db: DB, settings: SettingsService, sessionId: number, now: Date): SessionDetail {
  const summary = getSessionSummary(db, sessionId);
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(sessionId) as
    | { group_id: number | null; no_roster: number; kind: string }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  const groupDays = session.group_id
    ? ((db.prepare('SELECT days_json FROM groups WHERE id=?').get(session.group_id) as { days_json: string } | undefined)?.days_json ?? '[]')
    : '[]';
  let days: string[] = [];
  try {
    days = JSON.parse(groupDays);
  } catch {
    days = [];
  }

  let rosterIds = (db.prepare('SELECT student_id FROM session_roster WHERE session_id=?').all(sessionId) as { student_id: number }[]).map(
    (r) => r.student_id,
  );
  if (rosterIds.length === 0 && session.group_id && session.kind !== 'extra_open') rosterIds = groupMemberIds(db, session.group_id);

  const attendanceRows = db
    .prepare(
      `SELECT a.*, s.code, s.name, g.name AS grade_name, gr.name AS group_name, u.display_name AS recorded_by_name,
              cu.display_name AS cancelled_by_name
       FROM attendances a JOIN students s ON s.id=a.student_id
       LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN groups gr ON gr.id=(SELECT group_id FROM student_group_assignments WHERE student_id=s.id AND to_date IS NULL ORDER BY id DESC LIMIT 1)
       LEFT JOIN users u ON u.id=a.recorded_by
       LEFT JOIN users cu ON cu.id=a.cancelled_by
       WHERE a.session_id=? ORDER BY a.id ASC`,
    )
    .all(sessionId) as {
    id: number;
    student_id: number;
    code: number;
    name: string;
    grade_name: string | null;
    group_name: string | null;
    status: 'present' | 'absent' | 'late';
    type: 'regular' | 'makeup';
    makes_up_session_id: number | null;
    auto_generated: number;
    recorded_at: string | null;
    recorded_by: number | null;
    recorded_by_name: string | null;
    cancelled_at: string | null;
    cancel_reason: string | null;
    cancelled_by_name: string | null;
  }[];
  // The roster badge shows the active registration only; cancelled rows stay in
  // `attendances` so the edit view can render them struck-through.
  const attendanceByStudent = new Map(attendanceRows.filter((a) => !a.cancelled_at).map((a) => [a.student_id, a]));

  const rosterStudentRows =
    rosterIds.length > 0
      ? (db
          .prepare(
            `SELECT s.id, s.code, s.name FROM students s WHERE s.id IN (${rosterIds.map(() => '?').join(',')}) ORDER BY s.code`,
          )
          .all(...rosterIds) as { id: number; code: number; name: string }[])
      : [];

  const paymentCtx = loadPaymentContext(db, settings);
  const reserved = new Set(
    (db
      .prepare(
        `SELECT DISTINCT o.student_id FROM handout_operations o
         WHERE o.cancelled_at IS NULL AND o.status='reserved'
           AND NOT EXISTS (SELECT 1 FROM handout_operations x WHERE x.student_id=o.student_id AND x.handout_id=o.handout_id
             AND x.cancelled_at IS NULL AND x.status IN ('paid','delivered'))`,
      )
      .all() as { student_id: number }[]).map((r) => r.student_id),
  );

  const roster = rosterStudentRows.map((s) => {
    const row = attendanceByStudent.get(s.id);
    const student = db.prepare('SELECT registered_at, grade_id FROM students WHERE id=?').get(s.id) as { registered_at: string; grade_id: number | null };
    const p = statusForStudent(paymentCtx, { id: s.id, registeredAt: student.registered_at, gradeId: student.grade_id }, now);
    return {
      studentId: s.id,
      code: s.code,
      name: s.name,
      paymentState: p.state,
      attendance: row ? mapAttendance(row) : null,
      hasReservedHandout: reserved.has(s.id),
    };
  });

  return {
    ...summary,
    noRoster: session.no_roster === 1,
    groupDays: days,
    roster,
    attendances: attendanceRows.map(mapAttendance),
  };
}

function mapAttendance(row: {
  id: number;
  student_id: number;
  code: number;
  name: string;
  grade_name: string | null;
  group_name: string | null;
  status: 'present' | 'absent' | 'late';
  type: 'regular' | 'makeup';
  makes_up_session_id: number | null;
  auto_generated: number;
  recorded_at: string | null;
  recorded_by: number | null;
  recorded_by_name: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  cancelled_by_name: string | null;
}): AttendanceRow {
  return {
    id: row.id,
    studentId: row.student_id,
    code: row.code,
    name: row.name,
    gradeName: row.grade_name,
    groupName: row.group_name,
    status: row.status,
    type: row.type,
    makesUpSessionId: row.makes_up_session_id,
    autoGenerated: row.auto_generated === 1,
    recordedAt: row.recorded_at,
    recordedBy: row.recorded_by,
    recordedByName: row.recorded_by_name,
    cancelledAt: row.cancelled_at,
    cancelReason: row.cancel_reason,
    cancelledByName: row.cancelled_by_name,
  };
}
