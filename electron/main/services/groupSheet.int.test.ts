import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { groupMonthSheet } from './groupSheet';
import { registerAttendance } from './attendance';
import { endSession } from './sessions';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
  registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: 1001 }, AT);
  // Ending the session writes the automatic absence for the rest of the roster.
  endSession(f.db, f.admin, f.sessionId, AT);
});

afterEach(() => {
  f.close();
});

describe('group monthly attendance sheet', () => {
  it('lists every session of the month with one mark per student', () => {
    const sheet = groupMonthSheet(f.db, 1, '2026-01');
    expect(sheet.group).toMatchObject({ id: 1, name: 'مجموعة 1', gradeName: 'الصف الأول الثانوي' });
    expect(sheet.monthLabel).toBe('يناير 2026');
    expect(sheet.sessions).toHaveLength(1);

    const first = sheet.rows.find((row) => row.code === 1001)!;
    expect(first.marks).toEqual(['present']);
    expect(first).toMatchObject({ present: 1, absent: 0, rate: 100 });

    const second = sheet.rows.find((row) => row.code === 1002)!;
    expect(second.marks).toEqual(['absent']);
    expect(second).toMatchObject({ present: 0, absent: 1, rate: 0 });
  });

  it('keeps a student who left the group after attending inside the month', () => {
    f.db
      .prepare('UPDATE student_group_assignments SET to_date=? WHERE student_id=? AND group_id=1')
      .run('2026-01-21', f.students[0]!.id);
    const sheet = groupMonthSheet(f.db, 1, '2026-01');
    expect(sheet.rows.map((row) => row.code)).toContain(1001);
  });

  it('returns an empty month without inventing rows', () => {
    const sheet = groupMonthSheet(f.db, 1, '2026-02');
    expect(sheet.sessions).toEqual([]);
    expect(sheet.rows).toEqual([]);
  });
});
