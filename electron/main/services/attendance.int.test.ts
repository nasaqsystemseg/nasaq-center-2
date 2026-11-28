import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  addAttendanceToFinished,
  cancelAttendance,
  getSessionStudentCard,
  listMakeupCandidates,
  registerAttendance,
  sessionCounters,
  undoLastRegistration,
  updateAttendance,
} from './attendance';
import { endSession, getSessionDetail, getSessionSummary } from './sessions';
import { startSession } from './sessions';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function register(code: number, extra: { makeup?: boolean; makesUpSessionId?: number | null; late?: boolean } = {}) {
  return registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code, ...extra }, AT);
}

describe('attendance — registration', () => {
  it('starts an upcoming session on the first scan and snapshots the roster', () => {
    expect(getSessionSummary(f.db, f.sessionId).status).toBe('upcoming');
    const result = register(1001);
    expect(result.session.status).toBe('running');
    expect(result.session.rosterCount).toBe(2);
    expect(result.card.alreadyRegistered).toBe(true);
    expect(result.card.paymentState).toBe('late');
    expect(result.card.warnings).toContain('late_payment');
  });

  it('rejects duplicate registration in the same session', () => {
    register(1001);
    expect(() => register(1001)).toThrow('DUPLICATE:attendance');
  });

  it('rejects an unknown code and a missing session', () => {
    expect(() => register(9999)).toThrow('INVALID_STUDENT');
    expect(() =>
      registerAttendance(f.db, f.settings, f.admin, { sessionId: 999, code: 1001 }, AT),
    ).toThrow('NOT_FOUND:session');
  });

  it('warns about a student outside the group and blocks regular registration', () => {
    const card = getSessionStudentCard(f.db, f.settings, f.sessionId, 1003, AT);
    expect(card).toMatchObject({ inSession: false, inGroup: false });
    expect(card!.warnings).toContain('outside_group');
    expect(() => register(1003)).toThrow('OUTSIDE_GROUP');
  });

  it('accepts a makeup registration for an outside student', () => {
    const result = register(1003, { makeup: true });
    expect(result.card.alreadyRegistered).toBe(true);
    const row = f.db.prepare('SELECT type, status FROM attendances WHERE id=?').get(result.attendanceId) as {
      type: string;
      status: string;
    };
    expect(row).toEqual({ type: 'makeup', status: 'present' });
  });

  it('links a makeup to the missed session of an absence of the same student', () => {
    const past = f.insertSession({ groupId: 1, date: '2026-01-19', status: 'finished', roster: [f.students[0]!.id] });
    f.db
      .prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
         VALUES (?,?, 'absent', 'regular', 1, ?)`,
      )
      .run(f.students[0]!.id, past, AT.toISOString());
    // N-02: the link stores the missed SESSION id (a FK to sessions), not the
    // attendance row id.
    const result = register(1001, { makeup: true, makesUpSessionId: past });
    const row = f.db.prepare('SELECT makes_up_session_id FROM attendances WHERE id=?').get(result.attendanceId) as {
      makes_up_session_id: number;
    };
    expect(row.makes_up_session_id).toBe(past);
  });

  it('accepts any code in an open extra session and records a late status', () => {
    f.settings.update({ 'attendance.allowLate': true }, f.admin.id);
    const open = f.insertSession({ groupId: null, date: '2026-01-20', status: 'upcoming', kind: 'extra_open' });
    const result = registerAttendance(f.db, f.settings, f.admin, { sessionId: open, code: 1003, late: true }, AT);
    expect(result.card.inSession).toBe(true);
    expect(result.card.warnings).not.toContain('outside_group');
    const row = f.db.prepare('SELECT status FROM attendances WHERE id=?').get(result.attendanceId) as { status: string };
    expect(row.status).toBe('late');
  });

  it('rejects registration on a finished session', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(() => register(1001)).toThrow('SESSION_FINISHED');
  });
});

describe('attendance — undo, edit and cancel', () => {
  it('undoes only the last registration while the session runs', () => {
    const first = register(1001);
    const second = register(1002);
    const undone = undoLastRegistration(f.db, f.admin, f.sessionId, AT);
    expect(undone).toBe(second.attendanceId);
    const row = f.db.prepare('SELECT cancelled_at, cancel_reason FROM attendances WHERE id=?').get(second.attendanceId) as {
      cancelled_at: string | null;
      cancel_reason: string | null;
    };
    expect(row.cancelled_at).toBeTruthy();
    expect(row.cancel_reason).toBe('undo_last');
    expect(f.db.prepare('SELECT 1 FROM attendances WHERE id=?').get(first.attendanceId)).toBeTruthy();
  });

  it('requires an admin and a reason to cancel a registration', () => {
    const { attendanceId } = register(1001);
    expect(() => cancelAttendance(f.db, f.secretary, attendanceId, 'خطأ', AT)).toThrow('FORBIDDEN');
    expect(() => cancelAttendance(f.db, f.admin, attendanceId, '  ', AT)).toThrow('REASON_REQUIRED');
    cancelAttendance(f.db, f.admin, attendanceId, 'مسجل بالخطأ', AT);
    const row = f.db.prepare('SELECT cancel_reason FROM attendances WHERE id=?').get(attendanceId) as {
      cancel_reason: string;
    };
    expect(row.cancel_reason).toBe('مسجل بالخطأ');
    expect(() => cancelAttendance(f.db, f.admin, attendanceId, 'مرة أخرى', AT)).toThrow('NOT_FOUND:attendance');
  });

  it('edits a registration after the session ended and logs before/after', () => {
    const { attendanceId } = register(1001);
    endSession(f.db, f.admin, f.sessionId, AT);
    updateAttendance(f.db, f.settings, f.admin, attendanceId, { status: 'absent', reason: 'تأخر' }, AT);
    const row = f.db.prepare('SELECT status FROM attendances WHERE id=?').get(attendanceId) as { status: string };
    expect(row.status).toBe('absent');
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='attendance.update'").get() as {
      details_json: string;
    };
    expect(JSON.parse(log.details_json)).toMatchObject({ before: { status: 'present' }, after: { status: 'absent' }, reason: 'تأخر' });
  });

  it('counts present, makeup and not-yet-attended students', () => {
    register(1001);
    register(1003, { makeup: true });
    const counters = sessionCounters(f.db, f.sessionId);
    expect(counters).toMatchObject({ present: 1, absent: 0, makeup: 1, notYet: 1, total: 2 });
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 1, absent: 1, notYet: 0, total: 2 });
  });
});

describe('attendance — edits on a finished session', () => {
  it('adds a missing registration after the end and recomputes the counters', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 0, absent: 2, notYet: 0 });

    const id = addAttendanceToFinished(
      f.db,
      f.settings,
      f.admin,
      { sessionId: f.sessionId, code: 1001, status: 'present', reason: 'إضافة بعد الإنهاء' },
      AT,
    );

    const row = f.db.prepare('SELECT status, type, cancelled_at FROM attendances WHERE id=?').get(id) as {
      status: string;
      type: string;
      cancelled_at: string | null;
    };
    expect(row).toEqual({ status: 'present', type: 'regular', cancelled_at: null });
    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 1, absent: 1, notYet: 0 });
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='attendance.add'").get() as {
      details_json: string;
    };
    expect(JSON.parse(log.details_json)).toMatchObject({
      sessionId: f.sessionId,
      studentId: f.students[0]!.id,
      reason: 'إضافة بعد الإنهاء',
      after: { status: 'present', type: 'regular' },
    });
  });

  it('adds a makeup registration after the end', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    addAttendanceToFinished(
      f.db,
      f.settings,
      f.admin,
      { sessionId: f.sessionId, code: 1003, type: 'makeup', status: 'present' },
      AT,
    );
    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 0, absent: 2, makeup: 1 });
  });

  it('rejects an upcoming session, an unknown code and a duplicate registration', () => {
    expect(() =>
      addAttendanceToFinished(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT),
    ).toThrow('SESSION_NOT_RUNNING');

    startSession(f.db, f.admin, f.sessionId, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(() =>
      addAttendanceToFinished(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 9999 }, AT),
    ).toThrow('INVALID_STUDENT');

    addAttendanceToFinished(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(() =>
      addAttendanceToFinished(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT),
    ).toThrow('DUPLICATE:attendance');
  });

  it('returns a student to «لم يسجل» when their registration is cancelled', () => {
    const { attendanceId } = register(1001);
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 1, absent: 1, notYet: 0 });

    cancelAttendance(f.db, f.admin, attendanceId, 'سُجل بالخطأ', AT);

    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 0, absent: 1, notYet: 1, total: 2 });
    const detail = getSessionDetail(f.db, f.settings, f.sessionId, AT);
    const cancelled = detail.attendances.find((a) => a.id === attendanceId)!;
    expect(cancelled).toMatchObject({ cancelReason: 'سُجل بالخطأ', cancelledByName: 'مدير النظام' });
    expect(detail.roster.find((r) => r.code === 1001)?.attendance).toBeNull();
  });

  it('lets the admin edit an auto-generated absence', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    const absence = f.db
      .prepare("SELECT id FROM attendances WHERE session_id=? AND student_id=? AND status='absent'")
      .get(f.sessionId, f.students[1]!.id) as { id: number };

    updateAttendance(f.db, f.settings, f.admin, absence.id, { status: 'present', reason: 'حضر متأخرًا وسُجل غياب' }, AT);

    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 1, absent: 1, notYet: 0 });
    const row = f.db.prepare('SELECT status FROM attendances WHERE id=?').get(absence.id) as { status: string };
    expect(row.status).toBe('present');
  });
});

describe('attendance — settings enforcement (T-107)', () => {
  it('rejects late when attendance.allowLate is OFF and accepts it when ON', () => {
    f.settings.update({ 'attendance.allowLate': false }, f.admin.id);
    expect(() => register(1001, { late: true })).toThrow('LATE_NOT_ALLOWED');
    f.settings.update({ 'attendance.allowLate': true }, f.admin.id);
    const result = register(1001, { late: true });
    const row = f.db.prepare('SELECT status FROM attendances WHERE id=?').get(result.attendanceId) as { status: string };
    expect(row.status).toBe('late');
  });

  it('rejects makeup when attendance.makeupEnabled is OFF', () => {
    f.settings.update({ 'attendance.makeupEnabled': false }, f.admin.id);
    expect(() => register(1003, { makeup: true })).toThrow('MAKEUP_DISABLED');
  });

  it('registers an outsider as makeup automatically when the warning is OFF', () => {
    expect(() => register(1003)).toThrow('OUTSIDE_GROUP');
    f.settings.update({ 'attendance.outsideGroupWarning': false }, f.admin.id);
    const result = register(1003);
    const row = f.db.prepare('SELECT type, status FROM attendances WHERE id=?').get(result.attendanceId) as {
      type: string;
      status: string;
    };
    expect(row).toEqual({ type: 'makeup', status: 'present' });
  });

  it('blocks a late-paying student only when attendance.blockLatePayment is ON', () => {
    f.settings.update({ 'attendance.blockLatePayment': true }, f.admin.id);
    expect(() => register(1002)).toThrow('LATE_PAYMENT_BLOCKED');
    const result = registerAttendance(
      f.db,
      f.settings,
      f.admin,
      { sessionId: f.sessionId, code: 1002, overrideLatePayment: true },
      AT,
    );
    expect(result.attendanceId).toBeGreaterThan(0);
  });

  it('refuses late and makeup edits while the matching setting is OFF', () => {
    f.settings.update({ 'attendance.allowLate': false }, f.admin.id);
    const result = register(1001);
    expect(() =>
      updateAttendance(f.db, f.settings, f.admin, result.attendanceId, { status: 'late', reason: 'تعديل' }, AT),
    ).toThrow('LATE_NOT_ALLOWED');
    f.settings.update({ 'attendance.makeupEnabled': false }, f.admin.id);
    expect(() =>
      updateAttendance(f.db, f.settings, f.admin, result.attendanceId, { type: 'makeup', reason: 'تعديل' }, AT),
    ).toThrow('MAKEUP_DISABLED');
  });

  it('refuses late and makeup additions after the session ends while the setting is OFF', () => {
    f.settings.update({ 'attendance.allowLate': false }, f.admin.id);
    startSession(f.db, f.admin, f.sessionId, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(() =>
      addAttendanceToFinished(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001, status: 'late' }, AT),
    ).toThrow('LATE_NOT_ALLOWED');
    f.settings.update({ 'attendance.makeupEnabled': false }, f.admin.id);
    expect(() =>
      addAttendanceToFinished(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001, type: 'makeup' }, AT),
    ).toThrow('MAKEUP_DISABLED');
  });
});

describe('attendance — makeup candidates (T-115, N-02)', () => {
  function absenceFor(studentId: number, date: string): { attendanceId: number; sessionId: number } {
    const sessionId = f.insertSession({ groupId: 1, date, status: 'finished', roster: [studentId] });
    const attendanceId = Number(
      f.db
        .prepare(
          `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
           VALUES (?,?, 'absent', 'regular', 1, ?)`,
        )
        .run(studentId, sessionId, AT.toISOString()).lastInsertRowid,
    );
    return { attendanceId, sessionId };
  }

  it('lists only this student’s active, unlinked absences, newest first', () => {
    const older = absenceFor(f.students[0]!.id, '2026-01-10');
    const newer = absenceFor(f.students[0]!.id, '2026-01-15');
    absenceFor(f.students[1]!.id, '2026-01-16');

    let rows = listMakeupCandidates(f.db, f.students[0]!.id);
    expect(rows.map((row) => row.sessionId)).toEqual([newer.sessionId, older.sessionId]);
    expect(rows[0]).toMatchObject({ date: '2026-01-15', groupName: 'مجموعة 1', startTime: '10:00' });

    // A linked makeup (or a cancelled absence) removes the candidate.
    const candidate = rows[0]!;
    registerAttendance(
      f.db,
      f.settings,
      f.admin,
      { sessionId: f.sessionId, code: 1001, makeup: true, makesUpSessionId: candidate.sessionId },
      AT,
    );
    // N-02: the stored value is the missed SESSION, never the attendance row id.
    const stored = f.db
      .prepare('SELECT makes_up_session_id AS made FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL')
      .get(f.sessionId, f.students[0]!.id) as { made: number };
    expect(stored.made).toBe(newer.sessionId);
    rows = listMakeupCandidates(f.db, f.students[0]!.id);
    expect(rows.map((row) => row.sessionId)).toEqual([older.sessionId]);

    cancelAttendance(f.db, f.admin, older.attendanceId, 'غياب مسجل بالخطأ', AT);
    expect(listMakeupCandidates(f.db, f.students[0]!.id)).toEqual([]);
  });

  it('links the right session when attendance ids are far larger than session ids (N-02)', () => {
    const missed = absenceFor(f.students[0]!.id, '2026-01-12');
    // A realistic archive grows attendance ids far beyond the session ids.
    f.db.prepare('UPDATE attendances SET id=? WHERE id=?').run(10050, missed.attendanceId);

    registerAttendance(
      f.db,
      f.settings,
      f.admin,
      { sessionId: f.sessionId, code: 1001, makeup: true, makesUpSessionId: missed.sessionId },
      AT,
    );

    const stored = f.db
      .prepare('SELECT makes_up_session_id AS made FROM attendances WHERE session_id=? AND student_id=? AND cancelled_at IS NULL')
      .get(f.sessionId, f.students[0]!.id) as { made: number };
    expect(stored.made).toBe(missed.sessionId);
    // The foreign key holds: every makes_up_session_id points at a real session.
    expect(f.db.pragma('foreign_key_check')).toEqual([]);
    const archived = f.db
      .prepare('SELECT se.date FROM attendances m JOIN sessions se ON se.id=m.makes_up_session_id WHERE m.id > 10000')
      .get() as { date: string };
    expect(archived.date).toBe('2026-01-12');
  });
});
