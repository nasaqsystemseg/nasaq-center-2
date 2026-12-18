import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type DB } from '../db/connection';
import { MIGRATIONS } from '../db/migrations';
import { seedDefaults } from '../db/seedDefaults';
import { SettingsService } from '../services/settings';
import { createBackup, restoreBackup, applyPendingRestore } from '../services/system';
import { listAlerts, markAlertsRead } from '../services/dashboard';
import type { SessionUser } from '../services/permissions';
import type { AppPaths } from '../ipc/registry';
import { normalizeArabic } from '../../../shared/domain/arabic';

/**
 * Alerts survive a backup and a restore: the generated feed, the per-user read
 * state, and the absence→return scenario. Everything runs on a temporary
 * profile under the OS temp folder; the owner's database is never touched.
 */

const AT = new Date(2026, 0, 20, 10, 0, 0);
const TODAY = '2026-01-20';

let root: string;
let db: DB;
let paths: AppPaths;
let settings: SettingsService;

const admin: SessionUser = { id: 1, username: 'admin', displayName: 'مدير', role: 'admin' };
const secretary: SessionUser = { id: 2, username: 'sec', displayName: 'سكرتير', role: 'secretary' };

function appPaths(dir: string): AppPaths {
  return {
    userData: dir,
    dbFile: path.join(dir, 'nasaq.db'),
    backupsDir: path.join(dir, 'backups'),
    logsDir: path.join(dir, 'logs'),
    keyFile: path.join(dir, 'nasaq.key'),
    recoveryFile: path.join(dir, 'nasaq.recovery'),
    exportsDir: path.join(dir, 'exports'),
    tempDir: path.join(dir, 'temp'),
  };
}

/** One centre: two accounts, one group, one student, a missed session and a return. */
function seedCentre(database: DB, service: SettingsService): void {
  database
    .prepare(
      `INSERT INTO users (id, username, display_name, role, password_hash, pin_hash, pin_length, status, created_at, updated_at)
       VALUES (1,'admin','مدير','admin','h',NULL,NULL,'active',?,?),
              (2,'sec','سكرتير','secretary',NULL,'h',4,'active',?,?)`,
    )
    .run(AT.toISOString(), AT.toISOString(), AT.toISOString(), AT.toISOString());
  database
    .prepare(
      `INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status)
       VALUES (1,'مجموعة الاستعادة',1,'["sat"]','10:00','12:00',20,'active')`,
    )
    .run();
  database
    .prepare(
      `INSERT INTO students (id, code, name, name_normalized, grade_id, status, registered_at)
       VALUES (1,1001,'أحمد محمد علي',?,1,'active','2026-01-05')`,
    )
    .run(normalizeArabic('أحمد محمد علي'));
  database.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (1,1,?)').run('2026-01-01');

  const insertSession = database.prepare(
    `INSERT INTO sessions (id, group_id, date, start_time, end_time, kind, no_roster, status, created_at)
     VALUES (?,1,?,'10:00','12:00','regular',0,?,?)`,
  );
  insertSession.run(1, '2026-01-13', 'finished', AT.toISOString());
  insertSession.run(2, TODAY, 'finished', AT.toISOString());
  const insertAttendance = database.prepare(
    `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at) VALUES (1,?,?,'regular',0,?)`,
  );
  insertAttendance.run(1, 'absent', AT.toISOString());
  insertAttendance.run(2, 'present', AT.toISOString());
  void service;
}

function openCentre(dir: string): DB {
  const database = openDatabase({ file: path.join(dir, 'nasaq.db') });
  migrate(database);
  settings = new SettingsService(database, () => AT);
  return database;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-recovery-'));
  paths = appPaths(root);
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  db = openDatabase({ file: paths.dbFile });
  migrate(db);
  settings = new SettingsService(db, () => AT);
  seedDefaults(db, settings, { now: AT });
  seedCentre(db, settings);
});

afterEach(() => {
  try {
    db.close();
  } catch {
    // already closed by the restore step
  }
  fs.rmSync(root, { recursive: true, force: true });
});

describe('alerts after a backup and a restore', () => {
  it('brings back the feed, the read state and the absence→return alert', async () => {
    // Dismiss everything for the admin, leave the secretary untouched.
    const before = listAlerts(db, settings, AT, 50, true, admin.id);
    const returned = before.items.find((a) => a.id.startsWith('returned-'))!;
    expect(returned).toBeTruthy();
    markAlertsRead(db, settings, admin.id, { all: true }, AT);
    expect(listAlerts(db, settings, AT, 50, true, admin.id).unread).toBe(0);
    expect(listAlerts(db, settings, AT, 50, true, secretary.id).unread).toBeGreaterThan(0);

    const entry = await createBackup(db, paths, admin, AT);
    expect(entry.integrityOk).toBe(true);

    // Change the live database after the snapshot so the restore is visible.
    db.prepare("UPDATE attendances SET status='absent' WHERE session_id=2").run();
    expect(listAlerts(db, settings, AT, 50, true, admin.id).items.some((a) => a.id.startsWith('returned-'))).toBe(false);

    await restoreBackup(db, paths, admin, entry.path, AT);
    db.close();
    expect(applyPendingRestore(paths)).toBe(true);

    db = openCentre(root);
    expect(migrate(db)).toEqual([]); // already on the newest schema
    const restored = listAlerts(db, settings, AT, 50, true, admin.id);
    expect(restored.items.some((a) => a.id === returned.id)).toBe(true);
    expect(restored.unread).toBe(0);
    expect(restored.items.length).toBe(new Set(restored.items.map((a) => a.id)).size);

    const restoredSecretary = listAlerts(db, settings, AT, 50, true, secretary.id);
    expect(restoredSecretary.items.some((a) => a.id === returned.id)).toBe(true);
    expect(restoredSecretary.unread).toBeGreaterThan(0);
  });

  it('refuses a corrupt backup and leaves no restore file behind', async () => {
    const corrupt = path.join(paths.backupsDir, 'corrupt.db');
    fs.writeFileSync(corrupt, 'this is not a database');
    await expect(restoreBackup(db, paths, admin, corrupt, AT)).rejects.toThrow();
    expect(fs.existsSync(`${paths.dbFile}.restore`)).toBe(false);
  });

  it('upgrades a database that never had alert_reads and keeps the feed working', () => {
    const oldRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-old-'));
    const oldPath = path.join(oldRoot, 'nasaq.db');
    const old = openDatabase({ file: oldPath });
    try {
      migrate(
        old,
        MIGRATIONS.filter((m) => m.version <= 9),
      );
      expect(old.prepare("SELECT name FROM sqlite_master WHERE name='alert_reads'").get()).toBeUndefined();
      const oldSettings = new SettingsService(old, () => AT);
      seedDefaults(old, oldSettings, { now: AT });
      seedCentre(old, oldSettings);

      expect(migrate(old)).toEqual([10, 11, 12, 13]);
      const feed = listAlerts(old, oldSettings, AT, 50, true, admin.id);
      expect(feed.items.some((a) => a.id.startsWith('returned-'))).toBe(true);
      expect(feed.unread).toBe(feed.total);
      markAlertsRead(old, oldSettings, admin.id, { all: true }, AT);
      expect(listAlerts(old, oldSettings, AT, 50, true, admin.id).unread).toBe(0);
    } finally {
      old.close();
      fs.rmSync(oldRoot, { recursive: true, force: true });
    }
  });
});
