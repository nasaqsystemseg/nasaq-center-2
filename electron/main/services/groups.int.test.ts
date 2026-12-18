import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, TODAY, YESTERDAY, type Fixture } from './test-fixture';
import {
  archiveGroup,
  createGroup,
  ensureSessionsForDate,
  generateSessionsForRange,
  getGroup,
  listGroups,
  updateGroup,
} from './groups';
import { cancelSession, cancelSessionsForDate, listSessionsForDate } from './sessions';
import { createStudent, moveStudentsToGroup } from './students';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function sessionsFor(groupId: number) {
  return f.db
    .prepare('SELECT id, date, start_time, end_time, status FROM sessions WHERE group_id=? ORDER BY date')
    .all(groupId) as { id: number; date: string; start_time: string; end_time: string; status: string }[];
}

function newGroup(overrides: Partial<Parameters<typeof createGroup>[3]> = {}) {
  return createGroup(
    f.db,
    f.settings,
    f.admin,
    {
      name: 'مجموعة جديدة',
      gradeId: 1,
      days: ['tue'],
      startTime: '14:00',
      endTime: '16:00',
      capacity: 20,
      ...overrides,
    },
    AT,
  );
}

describe('groups.create — schedule generation', () => {
  it('creates the group with today as creation date and fills 28 days', () => {
    const group = newGroup();
    expect(group.createdAt).toBe(TODAY);
    const rows = sessionsFor(group.id);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.date).toBe(TODAY);
    expect(rows.at(-1)!.date <= '2026-02-17').toBe(true);
    expect(rows.every((row) => row.start_time === '14:00' && row.end_time === '16:00')).toBe(true);
  });

  it('honors off days', () => {
    f.settings.update({ 'center.offDays': ['tue'] }, f.admin.id);
    const group = newGroup();
    expect(sessionsFor(group.id)).toHaveLength(0);
  });

  it('rejects a conflicting time on a shared day but allows touching ranges', () => {
    expect(() => newGroup({ startTime: '11:00', endTime: '13:00' })).toThrow('GROUP_TIME_CONFLICT');
    expect(() => newGroup({ startTime: '12:00', endTime: '13:00' })).not.toThrow();
    expect(() => newGroup({ days: ['mon'], startTime: '11:00', endTime: '13:00' })).not.toThrow();
  });
});

describe('groups.update — future reconciliation', () => {
  it('regenerates future sessions with the new time without duplicating a day', () => {
    const group = newGroup();
    updateGroup(f.db, f.settings, f.admin, group.id, { startTime: '09:00', endTime: '10:00' }, AT);
    const rows = sessionsFor(group.id);
    const nextWeek = rows.filter((row) => row.date === '2026-01-27');
    expect(nextWeek).toHaveLength(1);
    expect(nextWeek[0]!.start_time).toBe('09:00');
    expect(rows.some((row) => row.start_time === '14:00')).toBe(false);
  });

  it('removes future sessions of a removed day', () => {
    const group = newGroup();
    updateGroup(f.db, f.settings, f.admin, group.id, { days: ['wed'] }, AT);
    const rows = sessionsFor(group.id);
    expect(rows.every((row) => row.date !== '2026-01-27')).toBe(true);
    expect(rows.some((row) => row.date === '2026-01-21')).toBe(true);
  });

  it('reconciles a pre-filled upcoming session but never touches one that started', () => {
    const group = newGroup();
    // Owner report 3: a roster row on an UPCOMING session is only a pre-filled
    // name list, so a removed day must still be reconciled (and its roster rows
    // deleted before the session, or the foreign key blocks the update).
    const prefilled = f.insertSession({ groupId: group.id, date: '2026-01-27', start: '18:00', end: '19:00', roster: [f.students[0]!.id] });
    const started = f.insertSession({ groupId: group.id, date: '2026-02-03', start: '18:00', end: '19:00', status: 'running' });
    updateGroup(f.db, f.settings, f.admin, group.id, { days: ['wed'] }, AT);
    expect(f.db.prepare('SELECT status FROM sessions WHERE id=?').get(prefilled)).toBeUndefined();
    const running = f.db.prepare('SELECT status FROM sessions WHERE id=?').get(started) as { status: string } | undefined;
    expect(running?.status).toBe('running');
  });

  it('refuses a capacity below the current members', () => {
    expect(() => updateGroup(f.db, f.settings, f.admin, f.groupId, { capacity: 1 }, AT)).toThrow('CAPACITY_BELOW_STUDENTS');
  });
});

describe('groups.archive', () => {
  it('hides the group and its upcoming sessions but keeps history and members', () => {
    const group = newGroup();
    const member = createStudent(f.db, f.settings, f.admin, { name: 'طالب المجموعة', gradeId: 1, groupId: group.id }, AT).student;
    const past = f.insertSession({ groupId: group.id, date: YESTERDAY, status: 'finished' });
    archiveGroup(f.db, f.admin, group.id, AT);
    expect(getGroup(f.db, group.id)?.status).toBe('archived');
    expect(listGroups(f.db).some((g) => g.id === group.id)).toBe(false);
    expect(listSessionsForDate(f.db, TODAY).some((s) => s.groupId === group.id)).toBe(false);
    expect(f.db.prepare('SELECT status FROM sessions WHERE id=?').get(past)).toEqual({ status: 'finished' });
    expect(
      (f.db.prepare('SELECT COUNT(*) AS n FROM student_group_assignments WHERE group_id=? AND to_date IS NULL').get(group.id) as { n: number })
        .n,
    ).toBe(1);
    expect(getGroup(f.db, group.id)?.studentsCount).toBe(1);
    expect(member.groupId).toBe(group.id);
  });

  it('rejects assigning a new student to an archived group', () => {
    archiveGroup(f.db, f.admin, f.groupId, AT);
    expect(() =>
      createStudent(f.db, f.settings, f.admin, { name: 'طالب جديد', gradeId: 1, groupId: f.groupId }, AT),
    ).toThrow('NOT_FOUND:group');
  });
});

describe('session generation boundaries', () => {
  it('never generates past dates', () => {
    expect(ensureSessionsForDate(f.db, f.settings, YESTERDAY, AT)).toBe(0);
    expect(listSessionsForDate(f.db, YESTERDAY).filter((s) => s.groupId === f.groupId)).toHaveLength(0);
    expect(generateSessionsForRange(f.db, f.settings, YESTERDAY, TODAY, { now: AT })).toBe(0);
  });

  it('never regenerates a cancelled session (N-01)', () => {
    const today = listSessionsForDate(f.db, TODAY).filter((row) => row.groupId === f.groupId);
    expect(today.length).toBe(1);
    cancelSession(f.db, f.admin, today[0]!.id, 'إجازة عارضة', AT);

    // Every list refresh used to regenerate what the admin had just cancelled.
    for (let i = 0; i < 3; i += 1) {
      ensureSessionsForDate(f.db, f.settings, TODAY, AT);
      listSessionsForDate(f.db, TODAY);
    }

    const after = listSessionsForDate(f.db, TODAY).filter((row) => row.groupId === f.groupId);
    expect(after).toHaveLength(1);
    expect(after[0]!.status).toBe('cancelled');
  });

  it('keeps a cancelled whole day cancelled (N-01)', () => {
    const day = '2026-01-27';
    ensureSessionsForDate(f.db, f.settings, day, AT);
    const cancelled = cancelSessionsForDate(f.db, f.admin, day, 'عطلة رسمية', AT);
    expect(cancelled.cancelled).toBeGreaterThan(0);

    ensureSessionsForDate(f.db, f.settings, day, AT);
    ensureSessionsForDate(f.db, f.settings, day, AT);
    const rows = listSessionsForDate(f.db, day);
    expect(rows.every((row) => row.status === 'cancelled')).toBe(true);
    expect(rows).toHaveLength(cancelled.cancelled);
  });

  it('does not generate before the group creation date', () => {
    const group = newGroup({ days: ['wed'] });
    const created = generateSessionsForRange(f.db, f.settings, '2026-01-01', '2026-01-31', { now: AT, groupId: group.id });
    expect(created).toBe(0);
    expect(sessionsFor(group.id).every((row) => row.date >= TODAY)).toBe(true);
  });
});

describe('sessions.cancelDay', () => {
  it('cancels only upcoming sessions and requires an admin reason', () => {
    const first = f.insertSession({ groupId: f.groupId, date: TODAY, start: '08:00', end: '09:00' });
    const second = f.insertSession({ groupId: f.groupId, date: TODAY, start: '16:00', end: '17:00' });
    const running = f.insertSession({ groupId: f.groupId, date: TODAY, start: '18:00', end: '19:00', status: 'running' });
    expect(() => cancelSessionsForDate(f.db, f.secretary, TODAY, 'عطلة رسمية', AT)).toThrow('FORBIDDEN');
    expect(() => cancelSessionsForDate(f.db, f.admin, TODAY, '  ', AT)).toThrow('REASON_REQUIRED');
    const result = cancelSessionsForDate(f.db, f.admin, TODAY, 'عطلة رسمية', AT);
    expect(result.cancelled).toBeGreaterThanOrEqual(3);
    const statuses = [first, second, running].map(
      (id) => (f.db.prepare('SELECT status, cancel_reason FROM sessions WHERE id=?').get(id) as { status: string; cancel_reason: string | null }),
    );
    expect(statuses[0]!.status).toBe('cancelled');
    expect(statuses[0]!.cancel_reason).toBe('عطلة رسمية');
    expect(statuses[1]!.status).toBe('cancelled');
    expect(statuses[2]!.status).toBe('running');
  });
});

describe('students.moveGroup', () => {
  it('moves students and keeps the previous assignment as history', () => {
    const target = newGroup({ name: 'مجموعة النقل', capacity: 5 });
    const result = moveStudentsToGroup(f.db, f.admin, [f.students[0]!.id, f.students[1]!.id], target.id, AT);
    expect(result.moved).toBe(2);
    const history = f.db
      .prepare('SELECT group_id, to_date FROM student_group_assignments WHERE student_id=? ORDER BY id')
      .all(f.students[0]!.id) as { group_id: number; to_date: string | null }[];
    expect(history).toHaveLength(2);
    expect(history[0]).toEqual({ group_id: f.groupId, to_date: TODAY });
    expect(history[1]).toEqual({ group_id: target.id, to_date: null });
  });

  it('rejects a wrong grade, an archived group and a capacity overflow', () => {
    const target = newGroup({ name: 'مجموعة صغيرة', capacity: 1 });
    expect(() => moveStudentsToGroup(f.db, f.admin, [f.students[2]!.id], target.id, AT)).toThrow('WRONG_GRADE');
    expect(() =>
      moveStudentsToGroup(f.db, f.admin, [f.students[0]!.id, f.students[1]!.id], target.id, AT),
    ).toThrow('CAPACITY_FULL');
    expect(
      moveStudentsToGroup(f.db, f.admin, [f.students[0]!.id, f.students[1]!.id], target.id, AT, true).capacityWarning,
    ).toBe(true);
    archiveGroup(f.db, f.admin, target.id, AT);
    expect(() => moveStudentsToGroup(f.db, f.admin, [f.students[0]!.id], target.id, AT)).toThrow('NOT_FOUND:group');
  });
});
