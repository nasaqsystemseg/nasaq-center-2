import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  cancelAttendance,
  getSessionStudentCard,
  registerAttendance,
  sessionCounters,
  undoLastRegistration,
  updateAttendance,
} from './attendance';
import { endSession, getSessionSummary } from './sessions';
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

  it('links a makeup to an existing absence of the same student', () => {
    const past = f.insertSession({ groupId: 1, date: '2026-01-19', status: 'finished', roster: [f.students[0]!.id] });
    const absenceId = Number(
      f.db
        .prepare(
          `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
           VALUES (?,?, 'absent', 'regular', 1, ?)`,
        )
        .run(f.students[0]!.id, past, AT.toISOString()).lastInsertRowid,
    );
    const result = register(1001, { makeup: true, makesUpSessionId: absenceId });
    const row = f.db.prepare('SELECT makes_up_session_id FROM attendances WHERE id=?').get(result.attendanceId) as {
      makes_up_session_id: number;
    };
    expect(row.makes_up_session_id).toBe(absenceId);
  });

  it('accepts any code in an open extra session and records a late status', () => {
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
