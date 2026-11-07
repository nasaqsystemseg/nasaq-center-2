import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, YESTERDAY, insertAbsence, type Fixture } from './test-fixture';
import { cancelSession, endSession, getSessionSummary, startSession } from './sessions';
import { cancelAttendance, getSessionStudentCard, registerAttendance, sessionCounters, undoLastRegistration } from './attendance';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('sessions — state machine', () => {
  it('starts an upcoming session and snapshots the group roster', () => {
    const summary = startSession(f.db, f.admin, f.sessionId, AT);
    expect(summary.status).toBe('running');
    const roster = f.db.prepare('SELECT COUNT(*) AS n FROM session_roster WHERE session_id=?').get(f.sessionId) as { n: number };
    expect(roster.n).toBe(2);
  });

  it('refuses to start a session twice', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    expect(() => startSession(f.db, f.admin, f.sessionId, AT)).toThrow('INVALID_SESSION_TRANSITION:running->running');
  });

  it('ends a running session and generates an absence for every unregistered roster member', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    const summary = endSession(f.db, f.admin, f.sessionId, AT);
    expect(summary.status).toBe('finished');

    const absences = f.db
      .prepare("SELECT student_id, auto_generated FROM attendances WHERE session_id=? AND status='absent'")
      .all(f.sessionId) as { student_id: number; auto_generated: number }[];
    expect(absences).toHaveLength(1);
    expect(absences[0]!.student_id).toBe(f.students[1]!.id);
    expect(absences[0]!.auto_generated).toBe(1);
  });

  it('requires an admin and a reason to cancel, and refuses when attendance exists', () => {
    expect(() => cancelSession(f.db, f.secretary, f.sessionId, 'ظرف طارئ', AT)).toThrow('FORBIDDEN');
    expect(() => cancelSession(f.db, f.admin, f.sessionId, '', AT)).toThrow('REASON_REQUIRED');

    startSession(f.db, f.admin, f.sessionId, AT);
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(() => cancelSession(f.db, f.admin, f.sessionId, 'ظرف طارئ', AT)).toThrow('SESSION_HAS_ATTENDANCE');
  });

  it('cancels an empty session without deleting it', () => {
    const summary = cancelSession(f.db, f.admin, f.sessionId, 'إجازة عارضة', AT);
    expect(summary.status).toBe('cancelled');
    const row = f.db.prepare('SELECT status, cancel_reason FROM sessions WHERE id=?').get(f.sessionId) as {
      status: string;
      cancel_reason: string;
    };
    expect(row).toEqual({ status: 'cancelled', cancel_reason: 'إجازة عارضة' });
  });
});

describe('attendance — fast registration', () => {
  it('auto-starts an upcoming session on the first scan', () => {
    const result = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(result.session.status).toBe('running');
    expect(result.card.alreadyRegistered).toBe(true);
    expect(f.db.prepare('SELECT status FROM sessions WHERE id=?').get(f.sessionId)).toEqual({ status: 'running' });
  });

  it('rejects a duplicate registration in the same session', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(() => registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT)).toThrow(
      'DUPLICATE:attendance',
    );
  });

  it('undoes the last registration without deleting it', () => {
    const first = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    const undone = undoLastRegistration(f.db, f.admin, f.sessionId, AT);
    expect(undone).toBe(first.attendanceId);
    const row = f.db.prepare('SELECT cancelled_at, cancel_reason FROM attendances WHERE id=?').get(first.attendanceId) as {
      cancelled_at: string | null;
      cancel_reason: string;
    };
    expect(row.cancelled_at).toBeTruthy();
    expect(row.cancel_reason).toBe('undo_last');
    expect(sessionCounters(f.db, f.sessionId).present).toBe(0);
  });

  it('does not let a secretary cancel an arbitrary registration', () => {
    const first = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(() => cancelAttendance(f.db, f.secretary, first.attendanceId, 'سبب', AT)).toThrow('FORBIDDEN');
  });

  it('blocks an outside-group student unless makeup is requested', () => {
    const outside = f.students[2]!;
    expect(() =>
      registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: outside.code }, AT),
    ).toThrow('OUTSIDE_GROUP');

    const result = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: outside.code, makeup: true }, AT);
    expect(result.card.inGroup).toBe(false);
    expect(result.card.inSession).toBe(false);
  });

  it('links a makeup registration to a real absence of the same student', () => {
    const past = f.insertSession({ groupId: 1, date: YESTERDAY, status: 'finished' });
    const absenceId = insertAbsence(f, past, f.students[0]!.id);

    const result = registerAttendance(
      f.db,
      f.settings,
      f.admin,
      { sessionId: f.sessionId, code: 1001, makeup: true, makesUpSessionId: absenceId },
      AT,
    );
    const row = f.db.prepare('SELECT type, makes_up_session_id FROM attendances WHERE id=?').get(result.attendanceId) as {
      type: string;
      makes_up_session_id: number;
    };
    expect(row).toEqual({ type: 'makeup', makes_up_session_id: absenceId });
    expect(() =>
      registerAttendance(
        f.db,
        f.settings,
        f.admin,
        { sessionId: f.sessionId, code: 1002, makeup: true, makesUpSessionId: absenceId },
        AT,
      ),
    ).toThrow('NOT_FOUND:attendance');
  });

  it('returns the payment and handout warnings on the preview card', () => {
    const card = getSessionStudentCard(f.db, f.settings, f.sessionId, 1001, AT);
    expect(card).toMatchObject({ code: 1001, inGroup: true, alreadyRegistered: false, paymentState: 'late' });
    expect(card?.warnings).toContain('late_payment');
  });

  it('counts not-yet-registered roster members during a running session', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(sessionCounters(f.db, f.sessionId)).toMatchObject({ present: 1, absent: 0, notYet: 1, total: 2 });
  });

  it('keeps the session summary in sync after a registration', () => {
    const result = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(result.session.presentCount).toBe(1);
    expect(getSessionSummary(f.db, f.sessionId).rosterCount).toBe(2);
  });
});
