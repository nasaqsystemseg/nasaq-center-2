import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, TODAY, type Fixture } from './test-fixture';
import { archiveDays, archiveDefaultDate, archiveMonthSummary, dayDetail, defaultArchiveMonth, sessionEditHistory } from './archive';
import { registerAttendance, updateAttendance } from './attendance';
import { endSession } from './sessions';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('archive', () => {
  it('defaults to the current month and date', () => {
    expect(defaultArchiveMonth(AT)).toBe('2026-01');
    expect(archiveDefaultDate(AT)).toBe(TODAY);
  });

  it('lists only days that have sessions with their counters', () => {
    const days = archiveDays(f.db, '2026-01');
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ date: TODAY, sessions: 1, present: 0, absent: 0, status: 'has-sessions' });
    expect(archiveDays(f.db, '2025-12')).toEqual([]);
  });

  it('marks a day as edited when attendance changed after the session', () => {
    const { attendanceId } = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    updateAttendance(f.db, f.settings, f.admin, attendanceId, { status: 'absent', reason: 'تصحيح' }, AT);
    const day = archiveDays(f.db, '2026-01')[0]!;
    expect(day.edits).toBeGreaterThan(0);
    expect(day.status).toBe('edited');
  });

  it('returns the day summary, sessions and edit log', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    const detail = dayDetail(f.db, f.settings, TODAY);
    expect(detail.summary).toMatchObject({ sessions: 1, present: 1, absent: 1, makeup: 0 });
    expect(detail.sessions).toHaveLength(1);
    expect(detail.sessions[0]!.attendance).toHaveLength(2);
    expect(detail.edits.length).toBeGreaterThan(0);
    expect(detail.edits[0]!.userName).toBe('مدير النظام');
  });

  it('flags repeat absences and makeups in the day alerts', () => {
    for (let i = 0; i < 3; i++) {
      const sessionId = f.insertSession({
        groupId: 1,
        date: `2026-01-${String(10 + i).padStart(2, '0')}`,
        status: 'finished',
        roster: [f.students[0]!.id],
      });
      f.db
        .prepare(
          `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
           VALUES (?,?, 'absent', 'regular', 1, ?)`,
        )
        .run(f.students[0]!.id, sessionId, AT.toISOString());
    }
    const detail = dayDetail(f.db, f.settings, '2026-01-12');
    expect(detail.alerts.some((a) => a.kind === 'repeat')).toBe(true);
  });

  it('summarises the whole month', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    endSession(f.db, f.admin, f.sessionId, AT);
    expect(archiveMonthSummary(f.db, '2026-01')).toMatchObject({ days: 1, sessions: 1, present: 1, absent: 1 });
  });

  it('exposes the per-session edit history', () => {
    registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
    const history = sessionEditHistory(f.db, f.sessionId);
    expect(history.some((row) => row.action === 'attendance.register')).toBe(true);
  });
});
