import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, TODAY, YESTERDAY, type Fixture } from './test-fixture';
import {
  cancelSession,
  closeOrphanSessionsOnStartup,
  reopenSession,
  createExtraSession,
  endSession,
  getSessionSummary,
  listSessionsForDate,
  startSession,
} from './sessions';
import { generateSessionsForRange } from './groups';
import { registerAttendance } from './attendance';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('sessions — state machine', () => {
  it('starts an upcoming session and snapshots the group roster', () => {
    const sessionId = f.insertSession({ groupId: 1, date: TODAY, start: '12:00', end: '14:00' });
    const rosterRows = () =>
      (f.db.prepare('SELECT COUNT(*) AS n FROM session_roster WHERE session_id=?').get(sessionId) as { n: number }).n;
    expect(rosterRows()).toBe(0);
    expect(getSessionSummary(f.db, sessionId).rosterCount).toBe(2);
    const started = startSession(f.db, f.admin, sessionId, AT);
    expect(started.status).toBe('running');
    expect(started.rosterCount).toBe(2);
    expect(rosterRows()).toBe(2);
    expect(started.startedAt).toBeTruthy();
  });

  it('refuses invalid transitions', () => {
    startSession(f.db, f.admin, f.sessionId, AT);
    expect(() => startSession(f.db, f.admin, f.sessionId, AT)).toThrow('INVALID_SESSION_TRANSITION');
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(() => endSession(f.db, f.admin, f.sessionId, AT)).toThrow('INVALID_SESSION_TRANSITION');
  });

  it('generates absences for roster members without a record when ending', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    const finished = endSession(f.db, f.admin, f.sessionId, AT);
    expect(finished.status).toBe('finished');
    expect(finished.presentCount).toBe(1);
    expect(finished.absentCount).toBe(1);
    const absence = f.db
      .prepare("SELECT auto_generated FROM attendances WHERE session_id=? AND student_id=? AND status='absent'")
      .get(f.sessionId, f.students[1]!.id) as { auto_generated: number };
    expect(absence.auto_generated).toBe(1);
  });

  it('never generates an absence for an archived or paused student (N-09)', () => {
    f.db.prepare("UPDATE students SET status='archived' WHERE id=?").run(f.students[1]!.id);
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    const finished = endSession(f.db, f.admin, f.sessionId, AT);
    expect(finished.absentCount).toBe(0);
    const rows = f.db.prepare('SELECT student_id FROM attendances WHERE session_id=?').all(f.sessionId) as {
      student_id: number;
    }[];
    expect(rows.map((r) => r.student_id)).toEqual([f.students[0]!.id]);
  });

  it('does not generate absences for an open extra session', () => {
    const open = f.insertSession({ groupId: null, date: TODAY, kind: 'extra_open' });
    startSession(f.db, f.admin, open, AT);
    const finished = endSession(f.db, f.admin, open, AT);
    expect(finished.absentCount).toBe(0);
  });

  it('cancels an empty session only with an admin reason', () => {
    const sessionId = f.insertSession({ groupId: 1, date: TODAY, start: '12:00', end: '14:00' });
    expect(() => cancelSession(f.db, f.secretary, sessionId, 'ظرف طارئ', AT)).toThrow('FORBIDDEN');
    expect(() => cancelSession(f.db, f.admin, sessionId, '  ', AT)).toThrow('REASON_REQUIRED');
    const cancelled = cancelSession(f.db, f.admin, sessionId, 'ظرف طارئ', AT);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('ظرف طارئ');
  });

  it('refuses to cancel a session that already has attendance', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    expect(() => cancelSession(f.db, f.admin, f.sessionId, 'ظرف طارئ', AT)).toThrow('SESSION_HAS_ATTENDANCE');
  });

  it('reopens a cancelled session and never duplicates it (B-G, phase 9)', () => {
    expect(() => reopenSession(f.db, f.secretary, f.sessionId, 'خطأ', AT)).toThrow('FORBIDDEN');
    cancelSession(f.db, f.admin, f.sessionId, 'إجازة', AT);
    // N-01 still holds: generation leaves the cancelled slot alone.
    expect(generateSessionsForRange(f.db, f.settings, TODAY, TODAY, { now: AT, allowPast: true })).toBe(0);
    expect(listSessionsForDate(f.db, TODAY).filter((session) => session.status !== 'cancelled')).toHaveLength(0);
    expect(() => reopenSession(f.db, f.admin, f.sessionId, '  ', AT)).toThrow('REASON_REQUIRED');

    const reopened = reopenSession(f.db, f.admin, f.sessionId, 'إلغاء بالخطأ', AT);
    expect(reopened.status).toBe('upcoming');
    expect(reopened.cancelReason ?? null).toBeNull();
    generateSessionsForRange(f.db, f.settings, TODAY, TODAY, { now: AT, allowPast: true });
    generateSessionsForRange(f.db, f.settings, TODAY, TODAY, { now: AT, allowPast: true });
    const active = listSessionsForDate(f.db, TODAY).filter((session) => session.status !== 'cancelled');
    expect(active).toHaveLength(1);
    expect(active[0]!.id).toBe(f.sessionId);
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='session.reopen' AND entity_id=?").get(String(f.sessionId))).toBeTruthy();
  });

  it('refuses to reopen a session while another one of the group is that day (B-G)', () => {
    cancelSession(f.db, f.admin, f.sessionId, 'إجازة', AT);
    f.insertSession({ groupId: 1, date: TODAY, start: '12:00', end: '14:00' });
    expect(() => reopenSession(f.db, f.admin, f.sessionId, 'إلغاء بالخطأ', AT)).toThrow('DAY_HAS_ACTIVE_SESSION');
  });

  it('creates linked and open extra sessions with valid times', () => {
    const linked = createExtraSession(
      f.db,
      f.admin,
      { kind: 'extra_linked', groupId: 1, date: TODAY, startTime: '13:00', endTime: '14:00' },
      AT,
    );
    expect(linked).toMatchObject({ kind: 'extra_linked', groupName: 'مجموعة 1', startTime: '13:00' });
    const open = createExtraSession(
      f.db,
      f.admin,
      { kind: 'extra_open', date: TODAY, startTime: '14:00', endTime: '15:00' },
      AT,
    );
    expect(open).toMatchObject({ kind: 'extra_open', groupId: null });
    expect(() =>
      createExtraSession(f.db, f.admin, { kind: 'extra_open', date: TODAY, startTime: '15:00', endTime: '14:00' }, AT),
    ).toThrow('INVALID_INPUT');
  });
});

describe('sessions — generation and orphan cleanup', () => {
  it('generates sessions on group days and skips the weekly off day', () => {
    f.db.prepare("UPDATE groups SET days_json='[\"fri\",\"sat\"]' WHERE id=1").run();
    const created = generateSessionsForRange(f.db, f.settings, '2026-01-23', '2026-01-24', { now: AT });
    expect(created).toBe(1);
    const dates = (f.db.prepare('SELECT date FROM sessions ORDER BY date').all() as { date: string }[]).map((r) => r.date);
    expect(dates).toContain('2026-01-24');
    expect(dates).not.toContain('2026-01-23');
    expect(generateSessionsForRange(f.db, f.settings, '2026-01-24', '2026-01-24', { now: AT })).toBe(0);
  });

  it('closes sessions left running from a previous day and generates absences', () => {
    const old = f.insertSession({ groupId: 1, date: YESTERDAY, status: 'running', roster: [f.students[0]!.id] });
    expect(closeOrphanSessionsOnStartup(f.db, AT)).toBe(1);
    const summary = getSessionSummary(f.db, old);
    expect(summary.status).toBe('finished');
    expect(summary.absentCount).toBe(1);
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='session.autoClose' AND entity_id=?").get(String(old))).toBeTruthy();
  });

  it('does not close orphans before 04:00', () => {
    f.insertSession({ groupId: 1, date: YESTERDAY, status: 'running' });
    expect(closeOrphanSessionsOnStartup(f.db, new Date(2026, 0, 20, 3, 0, 0))).toBe(0);
  });

  it('lists the sessions of a date with their counters', () => {
    const list = listSessionsForDate(f.db, TODAY);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: f.sessionId, groupName: 'مجموعة 1', status: 'upcoming' });
  });
});
