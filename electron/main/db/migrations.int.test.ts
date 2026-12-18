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
      'payment_requests',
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

describe('migrations — phase 9 (payment_requests and the month guard)', () => {
  it('moves stored request ids to one row per receipt and drops the unique index', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 7),
    );
    db.prepare(
      `INSERT INTO students (code, name, name_normalized, status, registered_at)
       VALUES (1001,'طالب قديم','طالب قديم','active','2026-01-01')`,
    ).run();
    db.prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, amount_cents, created_by, created_at, status, request_id)
       VALUES (1, 7, 'subscription', '2026-01', 50000, 50000, NULL, '2026-01-10T10:00:00', 'active', 'req-legacy-1')`,
    ).run();

    expect(migrate(db)).toEqual([8, 9, 10, 11, 12, 13]);
    expect(tableExists(db, 'payment_requests')).toBe(true);;
    expect(db.prepare('SELECT request_id, receipt_no FROM payment_requests').all()).toEqual([
      { request_id: 'req-legacy-1', receipt_no: 7 },
    ]);
    const columns = db.prepare("SELECT name FROM pragma_table_info('payments')").all() as { name: string }[];
    expect(columns.map((column) => column.name)).not.toContain('request_id');
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_payments_month_total'").get(),
    ).toBeTruthy();
    db.close();
  });

  it('refuses a month above its recorded price outside the service (B-C trigger)', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(db);
    db.prepare(
      `INSERT INTO students (code, name, name_normalized, status, registered_at)
       VALUES (1001,'طالب','طالب','active','2026-01-01')`,
    ).run();
    const insert = db.prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, list_price_cents, amount_cents, ratio_bp, is_prorated, is_custom, created_at, status)
       VALUES (1,?, 'subscription', '2026-01', 50000, 50000, ?, 10000, 0, ?, '2026-01-10T10:00:00', 'active')`,
    );
    insert.run(1, 30000, 0);
    expect(() => insert.run(1, 30000, 0)).toThrow(/PAYMENT_MONTH_TOTAL_EXCEEDS_PRICE/);
    expect(() => insert.run(2, 60000, 1)).not.toThrow();
    db.close();
  });
});

describe('migrations — phase 9 (centre time zone and admin choices, B-F)', () => {
  it('converts old UTC rows with the centre zone, never the host clock', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 4),
    );
    db.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('general.timezone', '\"Africa/Cairo\"', '2026-01-01T00:00:00')",
    ).run();
    db.prepare(
      `INSERT INTO students (code, name, name_normalized, status, registered_at)
       VALUES (1001,'طالب قديم','طالب قديم','active','2026-01-01')`,
    ).run();
    db.prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, amount_cents, created_by, created_at, status)
       VALUES (1, 1, 'subscription', '2026-01', 50000, 50000, NULL, '2026-01-01T00:30:00.000Z', 'active')`,
    ).run();
    db.prepare(
      `INSERT INTO logs (action, entity, entity_id, details_json, user_id, at)
       VALUES ('probe','meta',NULL,NULL,NULL,'2026-01-01 23:10:00')`,
    ).run();

    migrate(db);

    // Cairo is UTC+2 in January: a 00:30 UTC payment is 02:30 local.
    expect(db.prepare('SELECT created_at FROM payments WHERE id=1').get()).toEqual({ created_at: '2026-01-01T02:30:00' });
    // A value that does not prove itself UTC is left untouched, not guessed.
    expect(db.prepare("SELECT at FROM logs WHERE action='probe'").get()).toEqual({ at: '2026-01-01 23:10:00' });
    db.close();
  });

  it('never overwrites an explicit admin setting when a migration ships a default', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 5),
    );
    db.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('attendance.allowLate','false','2026-01-01T00:00:00')",
    ).run();

    expect(migrate(db)).toContain(6);

    expect(db.prepare("SELECT value_json FROM settings WHERE key='attendance.allowLate'").get()).toEqual({
      value_json: 'false',
    });
    db.close();
  });

  it('copies an existing database before applying a pending migration', () => {
    const file = path.join(dir, 'legacy.db');
    const key = 'c'.repeat(64);
    const db = openDatabase({ file, key });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 7),
    );
    db.prepare("INSERT INTO meta (key,value) VALUES ('probe','1')").run();
    db.close();

    const again = openDatabase({ file, key });
    expect(migrate(again)).toEqual([8, 9, 10, 11, 12, 13]);
    const backups = fs.readdirSync(dir).filter((name) => name.includes('.pre-migration-v7-'));
    expect(backups).toHaveLength(1);

    // The copy is the pre-upgrade state, encrypted with the same key.
    const backup = new Database(path.join(dir, backups[0]!));
    backup.pragma(`key='${key}'`);
    expect(currentVersion(backup)).toBe(7);
    expect(backup.prepare("SELECT value FROM meta WHERE key='probe'").get()).toEqual({ value: '1' });
    backup.close();
    again.close();
  });
});

describe('migrations — follow-up kinds (v9)', () => {
  it('marks every existing exam as an exam and keeps its scores', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 8),
    );
    db.prepare(
      `INSERT INTO grades (name, short_name, subscription_price_cents, session_price_cents, sort, active)
       VALUES ('صف','ص',1000,100,1,1)`,
    ).run();
    db.prepare(
      `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
       VALUES (1001,'طالب','طالب',1,'active','2026-01-01')`,
    ).run();
    db.prepare(
      `INSERT INTO exams (name, grade_id, max_degree, date, created_at)
       VALUES ('امتحان قديم', 1, 20, '2026-01-10', '2026-01-10T10:00:00')`,
    ).run();
    db.prepare('INSERT INTO exam_scores (exam_id, student_id, degree, entered_at) VALUES (1,1,17,?)').run(
      '2026-01-10T11:00:00',
    );

    expect(migrate(db)).toEqual([9, 10, 11, 12, 13]);
    expect(currentVersion(db)).toBe(13);
    expect(db.prepare('SELECT kind FROM exams WHERE id=1').get()).toEqual({ kind: 'exam' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM exam_scores').get()).toEqual({ n: 1 });
    // A second open is a no-op: the upgrade never rewrites rows twice.
    expect(migrate(db)).toEqual([]);
    db.close();
  });

  it('accepts the three kinds and refuses any other at SQL level', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(db);
    db.prepare(
      `INSERT INTO grades (name, short_name, subscription_price_cents, session_price_cents, sort, active)
       VALUES ('صف','ص',1000,100,1,1)`,
    ).run();
    const insert = db.prepare(
      `INSERT INTO exams (name, grade_id, max_degree, date, created_at, kind)
       VALUES (?,1,10,'2026-02-01','2026-02-01T09:00:00',?)`,
    );
    for (const kind of ['exam', 'daily', 'weekly']) expect(() => insert.run(kind, kind)).not.toThrow();
    expect(() => insert.run('homework', 'homework')).toThrow(/CHECK constraint failed/);
    db.close();
  });

  it('adds the stored follow-up average columns to both analytics tables', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(db);
    for (const table of ['analytics_students', 'analytics_groups']) {
      const columns = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all() as { name: string }[];
      expect(columns.map((column) => column.name), table).toContain('followup_avg_pct');
    }
    db.close();
  });

  it('upgrades a large database inside the budget without changing counts', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 8),
    );
    db.prepare(
      `INSERT INTO grades (name, short_name, subscription_price_cents, session_price_cents, sort, active)
       VALUES ('صف','ص',1000,100,1,1)`,
    ).run();
    const addStudent = db.prepare(
      `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
       VALUES (?, ?, ?, 1, 'active', '2026-01-01')`,
    );
    db.transaction(() => {
      for (let i = 1; i <= 3; i += 1) addStudent.run(1000 + i, `طالب ${i}`, `طالب ${i}`);
    })();
    const addExam = db.prepare(
      `INSERT INTO exams (name, grade_id, max_degree, date, created_at) VALUES (?,1,20,'2026-01-05','2026-01-05T09:00:00')`,
    );
    const addScore = db.prepare('INSERT INTO exam_scores (exam_id, student_id, degree, entered_at) VALUES (?,?,?,?)');
    db.transaction(() => {
      for (let i = 1; i <= 20_000; i += 1) {
        const examId = Number(addExam.run(`امتحان ${i}`).lastInsertRowid);
        for (let s = 1; s <= 3; s += 1) addScore.run(examId, s, 12, '2026-01-05T10:00:00');
      }
    })();

    const started = performance.now();
    expect(migrate(db)).toEqual([9, 10, 11, 12, 13]);
    const elapsed = performance.now() - started;

    expect(elapsed).toBeLessThan(2000);
    expect(db.prepare('SELECT COUNT(*) AS n FROM exams').get()).toEqual({ n: 20_000 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM exam_scores').get()).toEqual({ n: 60_000 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM exams WHERE kind='exam'").get()).toEqual({ n: 20_000 });
    db.close();
  });
});

describe('migrations — alert read state (v10)', () => {
  it('keeps one dismissal per user and alert key', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 9),
    );
    db.prepare(
      `INSERT INTO users (id, username, display_name, role, password_hash, status, created_at, updated_at)
       VALUES (1,'admin','مدير','admin','h','active','2026-01-01T00:00:00','2026-01-01T00:00:00')`,
    ).run();

    expect(migrate(db)).toEqual([10, 11, 12, 13]);
    expect(tableExists(db, 'alert_reads')).toBe(true);
    const insert = db.prepare('INSERT INTO alert_reads (user_id, alert_key, read_at) VALUES (?,?,?)');
    insert.run(1, 'payment-7', '2026-01-20T10:00:00');
    expect(() => insert.run(1, 'payment-7', '2026-01-20T10:01:00')).toThrow(/UNIQUE|PRIMARY/);
    // A second account stores its own row for the same alert.
    db.prepare(
      `INSERT INTO users (id, username, display_name, role, pin_hash, pin_length, status, created_at, updated_at)
       VALUES (2,'sec','سكرتير','secretary','h',4,'active','2026-01-01T00:00:00','2026-01-01T00:00:00')`,
    ).run();
    expect(() => insert.run(2, 'payment-7', '2026-01-20T10:02:00')).not.toThrow();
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

describe('migration 11 — student codes are numbered per grade (owner request)', () => {
  it('rebuilds students with UNIQUE (grade_id, code) and seeds one counter per grade', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 10),
    );
    db.prepare("INSERT INTO grades (id, name, short_name) VALUES (1, 'أولى ثانوي', '1ث'), (2, 'ثانية ثانوي', '2ث')").run();
    const insert = db.prepare(
      `INSERT INTO students (id, code, name, name_normalized, grade_id, status, registered_at)
       VALUES (?,?,?,?,?, 'active', '2026-01-01')`,
    );
    insert.run(1, 1001, 'طالب أولى أ', 'طالب أولى أ', 1);
    insert.run(2, 1002, 'طالب أولى ب', 'طالب أولى ب', 1);
    insert.run(3, 1003, 'طالب تانية أ', 'طالب تانية أ', 2);
    db.prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, amount_cents, created_by, created_at, status)
       VALUES (1, 5, 'subscription', '2026-01', 50000, 50000, NULL, '2026-01-10T10:00:00', 'active')`,
    ).run();

    expect(migrate(db)).toEqual([11, 12, 13]);

    // The rows keep their ids and their money links.
    expect(db.prepare('SELECT id, code, grade_id FROM students ORDER BY id').all()).toEqual([
      { id: 1, code: 1001, grade_id: 1 },
      { id: 2, code: 1002, grade_id: 1 },
      { id: 3, code: 1003, grade_id: 2 },
    ]);
    expect(db.prepare('SELECT student_id, amount_cents FROM payments').all()).toEqual([
      { student_id: 1, amount_cents: 50000 },
    ]);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('foreign_key_check')).toEqual([]);

    // One counter per grade, after that grade's highest code.
    expect(db.prepare("SELECT key, value FROM meta WHERE key LIKE 'students.nextCode%' ORDER BY key").all()).toEqual([
      { key: 'students.nextCode', value: '1001' },
      { key: 'students.nextCode.1', value: '1003' },
      { key: 'students.nextCode.2', value: '1004' },
    ]);

    // The same number may now exist in two grades, but never twice in one.
    db.prepare(
      `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
       VALUES (1001, 'طالب تانية ب', 'طالب تانية ب', 2, 'active', '2026-01-02')`,
    ).run();
    expect(() =>
      db
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (1001, 'مكرر', 'مكرر', 2, 'active', '2026-01-03')`,
        )
        .run(),
    ).toThrow(/UNIQUE/);
    db.close();
  });
});

describe('migrations 12 and 13 — session notes and exam time', () => {
  it('adds sessions.notes and exams.time without touching existing rows', () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 11),
    );
    db.prepare(
      `INSERT INTO grades (id, name, short_name) VALUES (1, 'أولى ثانوي', '1ث')`,
    ).run();
    db.prepare(
      `INSERT INTO exams (name, grade_id, max_degree, date, created_at)
       VALUES ('امتحان قديم', 1, 20, '2026-01-10', '2026-01-10T10:00:00')`,
    ).run();
    db.prepare(
      `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
       VALUES (NULL, '2026-01-10', '10:00', '12:00', 'extra_open', 1, 'finished', '2026-01-10T10:00:00')`,
    ).run();

    expect(migrate(db)).toEqual([12, 13]);
    expect(db.prepare('SELECT notes FROM sessions WHERE id=1').get()).toEqual({ notes: null });
    expect(db.prepare('SELECT time FROM exams WHERE id=1').get()).toEqual({ time: null });
    db.close();
  });
});
