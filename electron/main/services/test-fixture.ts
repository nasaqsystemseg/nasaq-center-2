import { openDatabase, migrate, type DB } from '../db/connection';
import { seedDefaults } from '../db/seedDefaults';
import { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { normalizeArabic } from '../../../shared/domain/arabic';

export const AT = new Date(2026, 0, 20, 10, 0, 0);
export const TODAY = '2026-01-20';
export const YESTERDAY = '2026-01-19';

export interface FixtureStudent {
  id: number;
  code: number;
  name: string;
  gradeId: number;
  groupId: number | null;
}

export interface Fixture {
  db: DB;
  settings: SettingsService;
  admin: SessionUser;
  secretary: SessionUser;
  groupId: number;
  sessionId: number;
  students: FixtureStudent[];
  insertStudent: (code: number, name: string, gradeId: number, groupId?: number | null) => FixtureStudent;
  insertSession: (input: {
    groupId?: number | null;
    date: string;
    start?: string;
    end?: string;
    status?: 'upcoming' | 'running' | 'finished' | 'cancelled';
    kind?: 'regular' | 'extra_linked' | 'extra_open';
    roster?: number[];
  }) => number;
  close: () => void;
}

function insertUser(db: DB, id: number, username: string, role: 'admin' | 'secretary'): void {
  db.prepare(
    `INSERT INTO users (id, username, display_name, role, password_hash, pin_hash, pin_length, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?, 'active', ?, ?)`,
  ).run(
    id,
    username,
    role === 'admin' ? 'مدير النظام' : 'سكرتير',
    role,
    role === 'admin' ? 'hash' : null,
    role === 'secretary' ? 'hash' : null,
    role === 'secretary' ? 4 : null,
    AT.toISOString(),
    AT.toISOString(),
  );
}

/**
 * In-memory encrypted-capable database with the defaults the app seeds on a
 * fresh install: six grades, expense/handout categories, one group, three
 * students and today's session. Tests add their own rows on top.
 */
export function createFixture(): Fixture {
  const db = openDatabase({ file: ':memory:' });
  migrate(db);
  const settings = new SettingsService(db, () => AT);
  seedDefaults(db, settings, { now: AT });
  insertUser(db, 1, 'admin', 'admin');
  insertUser(db, 2, 'secretary', 'secretary');

  const admin: SessionUser = { id: 1, username: 'admin', displayName: 'مدير النظام', role: 'admin' };
  const secretary: SessionUser = { id: 2, username: 'secretary', displayName: 'سكرتير', role: 'secretary' };

  db.prepare(
    `INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status)
     VALUES (1, 'مجموعة 1', 1, '["tue"]', '10:00', '12:00', 10, 'active')`,
  ).run();

  const insertStudent = (code: number, name: string, gradeId: number, groupId: number | null = null): FixtureStudent => {
    const result = db
      .prepare(
        `INSERT INTO students (code, name, name_normalized, phone, grade_id, status, registered_at)
         VALUES (?,?,?,?,?, 'active', '2026-01-05')`,
      )
      .run(code, name, normalizeArabic(name), `010${String(code).slice(-8)}`, gradeId);
    const id = Number(result.lastInsertRowid);
    if (groupId != null) {
      db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)').run(id, groupId, '2026-01-01');
    }
    return { id, code, name, gradeId, groupId };
  };

  const students = [
    insertStudent(1001, 'أحمد محمد علي', 1, 1),
    insertStudent(1002, 'محمد حسن محمود', 1, 1),
    insertStudent(1003, 'سارة عبدالله', 2, null),
  ];

  const insertSession: Fixture['insertSession'] = (input) => {
    const result = db
      .prepare(
        `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .run(
        input.groupId ?? null,
        input.date,
        input.start ?? '10:00',
        input.end ?? '12:00',
        input.kind ?? 'regular',
        input.kind === 'extra_open' ? 1 : 0,
        input.status ?? 'upcoming',
        AT.toISOString(),
      );
    const id = Number(result.lastInsertRowid);
    for (const studentId of input.roster ?? []) {
      db.prepare('INSERT INTO session_roster (session_id, student_id) VALUES (?,?)').run(id, studentId);
    }
    return id;
  };

  const sessionId = insertSession({ groupId: 1, date: TODAY, roster: [students[0]!.id, students[1]!.id] });

  return {
    db,
    settings,
    admin,
    secretary,
    groupId: 1,
    sessionId,
    students,
    insertStudent,
    insertSession,
    close: () => db.close(),
  };
}

/** Adds an absent attendance (used to test makeup linking). */
export function insertAbsence(fixture: Fixture, sessionId: number, studentId: number): number {
  const result = fixture.db
    .prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
       VALUES (?,?, 'absent', 'regular', 1, ?)`,
    )
    .run(studentId, sessionId, AT.toISOString());
  return Number(result.lastInsertRowid);
}
