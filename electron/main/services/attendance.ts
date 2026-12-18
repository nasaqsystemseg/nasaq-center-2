import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { paymentStatusForStudent } from './paymentStatus';
import { getSessionSummary, startSession } from './sessions';
import { findStudentByCode } from './students';
import { toLocalISO } from '@shared/domain/time';
import type { SessionListItem } from '@shared/types';

export interface StudentCard {
  studentId: number;
  code: number;
  name: string;
  gradeId: number | null;
  gradeName: string | null;
  groupId: number | null;
  groupName: string | null;
  photoPath: string | null;
  inSession: boolean;
  inGroup: boolean;
  paymentState: string;
  paymentStateForSecretary: string;
  amountDueCents: number;
  hasReservedHandout: boolean;
  alreadyRegistered: boolean;
  warnings: string[];
}

/**
 * Codes are unique inside a grade, so a scan resolves the student through the
 * grade of the session's group. An open session has no group; a code that two
 * grades share is refused there (`CODE_AMBIGUOUS`).
 */
function sessionGradeId(db: DB, sessionId: number): number | null {
  const row = db
    .prepare('SELECT g.grade_id AS gradeId FROM sessions ss LEFT JOIN groups g ON g.id=ss.group_id WHERE ss.id=?')
    .get(sessionId) as { gradeId: number | null } | undefined;
  return row?.gradeId ?? null;
}

/**
 * The session grade answers first, so his own student always wins. A makeup
 * visitor from another grade still resolves when that number is unique there;
 * a number two other grades share is refused instead of guessed.
 */
function findStudentForSession(db: DB, code: number, sessionId: number) {
  const gradeId = sessionGradeId(db, sessionId);
  if (gradeId == null) return findStudentByCode(db, code);
  return findStudentByCode(db, code, gradeId) ?? findStudentByCode(db, code, null);
}

export function getSessionStudentCard(
  db: DB,
  settings: SettingsService,
  sessionId: number,
  code: number,
  now: Date,
): StudentCard | null {
  const session = db.prepare('SELECT group_id, kind, no_roster FROM sessions WHERE id=?').get(sessionId) as
    | { group_id: number | null; kind: string; no_roster: number }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  const student = findStudentForSession(db, code, sessionId);
  if (!student) return null;
  if (student.status === 'archived') throw new Error('NOT_FOUND:student');
  const roster = db.prepare('SELECT 1 FROM session_roster WHERE session_id=? AND student_id=?').get(sessionId, student.id);
  const inGroup = session.group_id != null && student.group_id === session.group_id;
  const inSession = session.kind === 'extra_open' ? true : !!roster || inGroup;
  const existing = db.prepare('SELECT id FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL').get(sessionId, student.id);
  const payment = paymentStatusForStudent(db, settings, student.id, now);
  const reserved = !!db.prepare(
    `SELECT 1 FROM handout_operations o WHERE o.student_id=? AND o.cancelled_at IS NULL AND o.status='reserved'
     AND NOT EXISTS (SELECT 1 FROM handout_operations x WHERE x.student_id=o.student_id AND x.handout_id=o.handout_id
       AND x.cancelled_at IS NULL AND x.status IN ('paid','delivered')) LIMIT 1`,
  ).get(student.id);
  const warnings: string[] = [];
  if (payment.state === 'late') warnings.push('late_payment');
  if (!inSession && session.kind !== 'extra_open') warnings.push('outside_group');
  if (reserved) warnings.push('reserved_handout');
  return {
    studentId: student.id,
    code: student.code,
    name: student.name,
    gradeId: student.grade_id,
    gradeName: student.grade_name,
    groupId: student.group_id,
    groupName: student.group_name,
    photoPath: student.photo_path,
    inSession,
    inGroup,
    paymentState: payment.state,
    paymentStateForSecretary: payment.stateForSecretary,
    amountDueCents: payment.amountDueCents,
    hasReservedHandout: reserved,
    alreadyRegistered: !!existing,
    warnings,
  };
}

export interface RegisterInput {
  sessionId: number;
  code: number;
  makeup?: boolean;
  makesUpSessionId?: number | null;
  late?: boolean;
  /**
   * Set by the IPC layer only after an admin password was verified, so
   * `attendance.blockLatePayment` can be overridden for one registration.
   */
  overrideLatePayment?: boolean;
}

export interface RegisterResult {
  card: StudentCard;
  session: SessionListItem;
  attendanceId: number;
}

export function registerAttendance(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  input: RegisterInput,
  now: Date,
): RegisterResult {
  const allowLate = settings.getBool('attendance.allowLate');
  const makeupEnabled = settings.getBool('attendance.makeupEnabled');
  if (input.late && !allowLate) throw new Error('LATE_NOT_ALLOWED');
  if (input.makeup && !makeupEnabled) throw new Error('MAKEUP_DISABLED');
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(input.sessionId) as
    | { id: number; status: SessionListItem['status']; group_id: number | null; kind: string; no_roster: number }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  const student = findStudentForSession(db, input.code, input.sessionId);
  if (!student) throw new Error('INVALID_STUDENT');
  if (student.status === 'archived') throw new Error('NOT_FOUND:student');
  if (session.status === 'finished') throw new Error('SESSION_FINISHED');
  if (session.status === 'cancelled') throw new Error('SESSION_CANCELLED');

  const roster = db.prepare('SELECT 1 FROM session_roster WHERE session_id=? AND student_id=?').get(input.sessionId, student.id);
  const inGroup = session.group_id != null && student.group_id === session.group_id;
  const outside = session.kind !== 'extra_open' && !roster && !inGroup;
  // `attendance.outsideGroupWarning` OFF registers an outsider as a makeup
  // immediately (still type=makeup, still logged). It needs makeupEnabled.
  const autoMakeup = outside && makeupEnabled && !settings.getBool('attendance.outsideGroupWarning');
  const makeup = !!input.makeup || autoMakeup;
  if (outside && !makeup) throw new Error('OUTSIDE_GROUP');

  if (settings.getBool('attendance.blockLatePayment') && !input.overrideLatePayment) {
    const payment = paymentStatusForStudent(db, settings, student.id, now);
    if (payment.state === 'late') throw new Error('LATE_PAYMENT_BLOCKED');
  }

  // First scan on an upcoming session starts it and snapshots the roster (SPEC 5.6).
  if (session.status === 'upcoming') startSession(db, actor, input.sessionId, now);

  // N-02: `makes_up_session_id` references sessions(id). The input is the id of
  // the SESSION the student missed; the absence is found by (session, student).
  const makesUpSessionId = input.makesUpSessionId ?? null;
  if (makesUpSessionId != null) {
    const missed = db
      .prepare("SELECT 1 FROM attendances WHERE session_id=? AND student_id=? AND status='absent' AND cancelled_at IS NULL")
      .get(makesUpSessionId, student.id);
    if (!missed) throw new Error('NOT_FOUND:attendance');
  }

  const at = toLocalISO(now);
  const iso = toLocalISO(now);
  let attendanceId = 0;
  db.transaction(() => {
    const existing = db
      .prepare('SELECT id FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL')
      .get(input.sessionId, student.id);
    if (existing) throw new Error('DUPLICATE:attendance');
    const result = db
      .prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, makes_up_session_id, auto_generated, recorded_by, recorded_at)
         VALUES (?,?,?,?,?,0,?,?)`,
      )
      .run(
        student.id,
        input.sessionId,
        input.late ? 'late' : 'present',
        makeup ? 'makeup' : 'regular',
        makesUpSessionId,
        actor.id,
        at,
      );
    attendanceId = Number(result.lastInsertRowid);
    writeLog(db, {
      action: 'attendance.register',
      entity: 'attendances',
      entityId: attendanceId,
      details: { sessionId: input.sessionId, studentId: student.id, code: student.code, makeup, autoMakeup },
      userId: actor.id,
      at: iso,
    });
  })();

  const card = getSessionStudentCard(db, settings, input.sessionId, student.code, now);
  if (!card) throw new Error('NOT_FOUND:student');
  return { card, session: getSessionSummary(db, input.sessionId), attendanceId };
}

/** Edits a registration after the session ended (or during it). Reason is logged. */
export function updateAttendance(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  attendanceId: number,
  changes: { status?: 'present' | 'absent' | 'late'; type?: 'regular' | 'makeup'; reason?: string },
  now: Date,
): void {
  const row = db
    .prepare(
      `SELECT a.*, ss.status AS session_status FROM attendances a JOIN sessions ss ON ss.id=a.session_id
       WHERE a.id=? AND a.cancelled_at IS NULL`,
    )
    .get(attendanceId) as
    | {
        id: number;
        student_id: number;
        session_id: number;
        status: string;
        type: string;
        session_status: string;
      }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:attendance');
  if (changes.type === 'makeup' && !row.session_id) throw new Error('INVALID_INPUT');
  if (changes.status === 'late' && !settings.getBool('attendance.allowLate')) throw new Error('LATE_NOT_ALLOWED');
  if (changes.type === 'makeup' && !settings.getBool('attendance.makeupEnabled')) throw new Error('MAKEUP_DISABLED');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare('UPDATE attendances SET status=COALESCE(?,status), type=COALESCE(?,type) WHERE id=?').run(
      changes.status ?? null,
      changes.type ?? null,
      attendanceId,
    );
    writeLog(db, {
      action: 'attendance.update',
      entity: 'attendances',
      entityId: attendanceId,
      details: {
        sessionId: row.session_id,
        studentId: row.student_id,
        before: { status: row.status, type: row.type },
        after: changes,
        reason: changes.reason ?? null,
      },
      userId: actor.id,
      at,
    });
  })();
}

/** Adds a registration to a finished session from the archive screen. */
export function addAttendanceToFinished(
  db: DB,
  settings: SettingsService,
  actor: SessionUser,
  input: { sessionId: number; code: number; status?: 'present' | 'absent' | 'late'; type?: 'regular' | 'makeup'; reason?: string },
  now: Date,
): number {
  const session = db.prepare('SELECT status, kind FROM sessions WHERE id=?').get(input.sessionId) as
    | { status: string; kind: string }
    | undefined;
  if (!session) throw new Error('NOT_FOUND:session');
  if (session.status !== 'finished' && session.status !== 'running') throw new Error('SESSION_NOT_RUNNING');
  if (input.status === 'late' && !settings.getBool('attendance.allowLate')) throw new Error('LATE_NOT_ALLOWED');
  if (input.type === 'makeup' && !settings.getBool('attendance.makeupEnabled')) throw new Error('MAKEUP_DISABLED');
  const student = findStudentForSession(db, input.code, input.sessionId);
  if (!student) throw new Error('INVALID_STUDENT');
  const existing = db
    .prepare('SELECT id, auto_generated, status, type FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL')
    .get(input.sessionId, student.id) as
    | { id: number; auto_generated: number; status: string; type: string }
    | undefined;
  // A real registration cannot be added twice. An absence generated when the
  // session ended is only a placeholder, so «إضافة تسجيل» fixes it in place.
  if (existing && existing.auto_generated !== 1) throw new Error('DUPLICATE:attendance');
  const at = toLocalISO(now);
  const iso = toLocalISO(now);
  const status = input.status ?? 'present';
  const type = input.type ?? 'regular';
  let id = 0;
  db.transaction(() => {
    if (existing) {
      db.prepare('UPDATE attendances SET status=?, type=?, auto_generated=0, recorded_by=?, recorded_at=? WHERE id=?').run(
        status,
        type,
        actor.id,
        at,
        existing.id,
      );
      id = existing.id;
    } else {
      const result = db
        .prepare(
          `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_by, recorded_at)
           VALUES (?,?,?,?,0,?,?)`,
        )
        .run(student.id, input.sessionId, status, type, actor.id, at);
      id = Number(result.lastInsertRowid);
    }
    writeLog(db, {
      action: 'attendance.add',
      entity: 'attendances',
      entityId: id,
      details: {
        sessionId: input.sessionId,
        studentId: student.id,
        code: student.code,
        reason: input.reason ?? null,
        before: existing ? { status: existing.status, type: existing.type, autoGenerated: true } : null,
        after: { status, type },
      },
      userId: actor.id,
      at: iso,
    });
  })();
  return id;
}

/** Cancels a registration (never a hard delete). Reason is mandatory for the admin. */
export function cancelAttendance(
  db: DB,
  actor: SessionUser,
  attendanceId: number,
  reason: string,
  now: Date,
): { sessionId: number } {
  if (actor.role !== 'admin' && reason !== 'undo_last') throw new Error('FORBIDDEN');
  if (reason.trim().length < 3 && reason !== 'undo_last') throw new Error('REASON_REQUIRED');
  const row = db.prepare('SELECT * FROM attendances WHERE id=? AND cancelled_at IS NULL').get(attendanceId) as
    | { id: number; session_id: number; student_id: number; status: string; type: string }
    | undefined;
  if (!row) throw new Error('NOT_FOUND:attendance');
  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare('UPDATE attendances SET cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?').run(at, actor.id, reason.trim(), attendanceId);
    writeLog(db, {
      action: 'attendance.cancel',
      entity: 'attendances',
      entityId: attendanceId,
      details: { sessionId: row.session_id, studentId: row.student_id, reason: reason.trim(), before: { status: row.status, type: row.type } },
      userId: actor.id,
      at,
    });
  })();
  return { sessionId: row.session_id };
}

export function undoLastRegistration(db: DB, actor: SessionUser, sessionId: number, now: Date): number | null {
  const last = db
    .prepare('SELECT id FROM attendances WHERE session_id=? AND cancelled_at IS NULL ORDER BY id DESC LIMIT 1')
    .get(sessionId) as { id: number } | undefined;
  if (!last) return null;
  cancelAttendance(db, actor, last.id, 'undo_last', now);
  return last.id;
}

export interface MakeupCandidate {
  /** The session of the absence — exactly what `makesUpSessionId` stores (N-02). */
  sessionId: number;
  date: string;
  groupName: string | null;
  startTime: string;
}

/**
 * Absences a student can still make up: active, absent, not already covered by
 * another makeup registration (SPEC 5.6, 8.5). Most recent first.
 */
export function listMakeupCandidates(db: DB, studentId: number, limit = 20): MakeupCandidate[] {
  return db
    .prepare(
      `SELECT se.id AS sessionId, se.date, gr.name AS groupName, se.start_time AS startTime
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       LEFT JOIN groups gr ON gr.id=se.group_id
       WHERE a.student_id=? AND a.status='absent' AND a.cancelled_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM attendances m WHERE m.makes_up_session_id=se.id AND m.student_id=a.student_id AND m.cancelled_at IS NULL
         )
       ORDER BY se.date DESC, se.start_time DESC LIMIT ?`,
    )
    .all(studentId, limit) as MakeupCandidate[];
}

export function sessionCounters(db: DB, sessionId: number): { present: number; absent: number; makeup: number; notYet: number; total: number } {
  const summary = getSessionSummary(db, sessionId);
  const registered = (
    db
      .prepare("SELECT COUNT(*) AS n FROM attendances WHERE session_id=? AND cancelled_at IS NULL AND type='regular'")
      .get(sessionId) as { n: number }
  ).n;
  return {
    present: summary.presentCount,
    absent: summary.absentCount,
    makeup: summary.makeupCount,
    notYet: Math.max(0, summary.rosterCount - registered),
    total: summary.rosterCount,
  };
}
