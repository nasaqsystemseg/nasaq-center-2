import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { currentVersion, migrate, openDatabase, tableExists, type DB } from './connection';
import { MIGRATIONS } from './migrations';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-mig-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('migrations — real schema', () => {
  it('builds the full schema from an empty database', () => {
    const db = openDatabase({ file: ':memory:' });
    const applied = migrate(db);
    expect(applied).toEqual([...MIGRATIONS].map((m) => m.version).sort((a, b) => a - b));
    expect(currentVersion(db)).toBe(Math.max(...MIGRATIONS.map((m) => m.version)));
    for (const table of [
      'users',
      'user_permissions',
      'grades',
      'students',
      'groups',
      'student_group_assignments',
      'sessions',
      'session_roster',
      'attendances',
      'payments',
      'exemptions',
      'handout_categories',
      'handouts',
      'handout_operations',
      'exams',
      'exam_scores',
      'expense_categories',
      'expenses',
      'logs',
      'settings',
      'licenses',
      'backups_log',
      'meta',
      'analytics_students',
      'analytics_groups',
    ]) {
      expect(tableExists(db, table), table).toBe(true);
    }
    db.close();
  });

  it('is idempotent: a second run applies nothing', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(db);
    expect(migrate(db)).toEqual([]);
    db.close();
  });
});

describe('migrations — forward-only runner', () => {
  it('applies only newer versions and keeps existing rows', () => {
    const db = openDatabase({ file: ':memory:' });
    const v1 = { version: 1, name: 'legacy', sql: 'CREATE TABLE legacy (id INTEGER PRIMARY KEY, name TEXT NOT NULL);' };
    const v2 = { version: 2, name: 'legacy-note', sql: 'ALTER TABLE legacy ADD COLUMN note TEXT;' };
    expect(migrate(db, [v1])).toEqual([1]);
    db.prepare("INSERT INTO legacy (name) VALUES ('first')").run();

    expect(migrate(db, [v2, v1])).toEqual([2]);
    expect(currentVersion(db)).toBe(2);
    const row = db.prepare('SELECT name, note FROM legacy').get() as { name: string; note: string | null };
    expect(row).toEqual({ name: 'first', note: null });
    expect(migrate(db, [v1, v2])).toEqual([]);
    db.close();
  });

  it('rolls back the whole migration when its SQL fails', () => {
    const db = openDatabase({ file: ':memory:' });
    const bad = { version: 1, name: 'bad', sql: 'CREATE TABLE ok (id INTEGER); CREATE TABLE bad (id INTEGER, );' };
    expect(() => migrate(db, [bad])).toThrow();
    expect(currentVersion(db)).toBe(0);
    expect(tableExists(db, 'ok')).toBe(false);
    db.close();
  });
});

describe('migrations — encryption and constraints', () => {
  it('encrypts the database file and rejects a missing or wrong key', () => {
    const file = path.join(dir, 'enc.db');
    const key = 'a'.repeat(64);
    const db = openDatabase({ file, key });
    migrate(db);
    db.prepare("INSERT INTO meta (key,value) VALUES ('probe','1')").run();
    db.close();

    const header = fs.readFileSync(file).subarray(0, 16).toString('latin1');
    expect(header).not.toContain('SQLite format 3');

    const noKey = new Database(file);
    expect(() => noKey.prepare('SELECT name FROM sqlite_master').all()).toThrow();
    noKey.close();

    const wrongKey = new Database(file);
    wrongKey.pragma(`key='${'b'.repeat(64)}'`);
    expect(() => wrongKey.prepare('SELECT name FROM sqlite_master').all()).toThrow();
    wrongKey.close();

    const rightKey = openDatabase({ file, key });
    expect(rightKey.prepare("SELECT value FROM meta WHERE key='probe'").get()).toEqual({ value: '1' });
    rightKey.close();
  });

  it('enforces foreign keys, unique codes and the single active attendance index', () => {
    const db: DB = openDatabase({ file: ':memory:' });
    migrate(db);
    db.prepare(
      `INSERT INTO grades (name, short_name, subscription_price_cents, session_price_cents, sort, active)
       VALUES ('صف','ص',1000,100,1,1)`,
    ).run();
    db.prepare(
      `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
       VALUES (1001,'طالب','طالب',1,'active','2026-01-01')`,
    ).run();
    db.prepare(
      `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
       VALUES (NULL,'2026-01-20','10:00','12:00','extra_open',1,'running','2026-01-20T10:00:00')`,
    ).run();

    expect(() =>
      db
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (1001,'مكرر','مكرر',1,'active','2026-01-01')`,
        )
        .run(),
    ).toThrow();

    expect(() =>
      db
        .prepare(
          `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
           VALUES (999,1,'present','regular',0,'2026-01-20T10:00:00')`,
        )
        .run(),
    ).toThrow();

    const insert = db.prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
       VALUES (1,1,'present','regular',0,'2026-01-20T10:00:00')`,
    );
    insert.run();
    expect(() => insert.run()).toThrow();
    db.prepare("UPDATE attendances SET cancelled_at='2026-01-20T11:00:00', cancel_reason='undo_last' WHERE id=1").run();
    expect(() => insert.run()).not.toThrow();
    db.close();
  });
});
