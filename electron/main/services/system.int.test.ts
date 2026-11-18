import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppPaths } from '../ipc/registry';
import { migrate, openDatabase } from '../db/connection';
import { decodeRecoveryKey, formatRecoveryKey, loadOrCreateDatabaseKey } from '../db/keyring';
import { AT, createFixture, type Fixture } from './test-fixture';
import {
  RESET_TABLES,
  applyPendingRestore,
  backupLocation,
  createBackup,
  deleteBackupFile,
  preferredBackupDir,
  previewBackup,
  pruneBackups,
  resetOperationalData,
  restoreBackup,
  runDailyBackupIfDue,
} from './system';

// The keyring uses Electron's safeStorage; tests run in plain Node, where the
// documented fallback is a base64 key file.
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8'),
  },
}));

let f: Fixture;
let root: string;
let paths: AppPaths;

function makePaths(dir: string): AppPaths {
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

beforeEach(() => {
  f = createFixture();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-system-'));
  paths = makePaths(root);
  fs.mkdirSync(paths.backupsDir, { recursive: true });
});

afterEach(() => {
  f.close();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('backup snapshots', () => {
  it('creates an integrity-checked snapshot and logs it', async () => {
    const entry = await createBackup(f.db, paths, f.admin, AT);

    expect(fs.existsSync(entry.path)).toBe(true);
    expect(entry.integrityOk).toBe(true);
    expect(entry.status).toBe('success');

    const preview = previewBackup(entry.path);
    expect(preview.valid).toBe(true);
    expect(preview.integrityOk).toBe(true);
    expect(preview.counts.students).toBe(3);

    const logged = f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='backup.create'").get() as { n: number };
    expect(logged.n).toBe(1);
  });

  it('honours an explicit directory and prefixes safety copies', async () => {
    const custom = path.join(root, 'other-drive');
    const entry = await createBackup(f.db, paths, f.admin, AT, { dir: custom, status: 'pre_reset', prefix: 'pre-reset' });

    expect(path.dirname(entry.path)).toBe(custom);
    expect(entry.fileName.startsWith('pre-reset-')).toBe(true);
    expect(entry.status).toBe('pre_reset');
  });

  it('exports an encrypted SQLCipher snapshot that opens with the database key', async () => {
    const key = 'a'.repeat(64);
    const encrypted = openDatabase({ file: path.join(root, 'encrypted.db'), key });
    let entry;
    try {
      migrate(encrypted);
      encrypted
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (7001, 'طالب مشفر', 'طالب مشفر', NULL, 'active', '2026-01-05')`,
        )
        .run();
      entry = await createBackup(encrypted, paths, null, AT, { key });
    } finally {
      encrypted.close();
    }

    expect(entry.integrityOk).toBe(true);
    const preview = previewBackup(entry.path, key);
    expect(preview.valid).toBe(true);
    expect(preview.counts.students).toBe(1);

    const wrong = previewBackup(entry.path, 'b'.repeat(64));
    expect(wrong.valid).toBe(false);
    expect(wrong.error).toBe('WRONG_KEY');
    expect(() => previewBackup(entry.path)).toThrow('INVALID_BACKUP');

    const reopened = openDatabase({ file: entry.path, key, readonly: true });
    expect((reopened.prepare('SELECT COUNT(*) AS n FROM students').get() as { n: number }).n).toBe(1);
    reopened.close();
  });

  it('prunes beyond retention but never below seven and keeps safety copies', async () => {
    const entries = [];
    for (let i = 0; i < 9; i++) {
      entries.push(await createBackup(f.db, paths, f.admin, new Date(AT.getTime() + i * 1000)));
    }
    const safety = await createBackup(f.db, paths, f.admin, new Date(AT.getTime() + 60_000), {
      status: 'pre_restore',
      prefix: 'pre-restore',
    });

    const removed = pruneBackups(f.db, 2);
    expect(removed).toBe(2);
    expect(fs.existsSync(entries[0]!.path)).toBe(false);
    expect(fs.existsSync(entries[1]!.path)).toBe(false);
    expect(fs.existsSync(entries[2]!.path)).toBe(true);
    expect(fs.existsSync(safety.path)).toBe(true);
  });

  it('falls back to the same-disk warning when no other drive is used', () => {
    const location = backupLocation(paths.backupsDir, paths);
    expect(location.sameDrive).toBe(true);
    expect(location.warning).toBeTruthy();
    expect(preferredBackupDir(root)).toBeTruthy();
  });
});

describe('backup deletion', () => {
  it('deletes a superseded snapshot while another valid one exists', async () => {
    const older = await createBackup(f.db, paths, f.admin, AT);
    const newer = await createBackup(f.db, paths, f.admin, new Date(AT.getTime() + 1000));

    deleteBackupFile(f.db, f.admin, older.path, AT);

    expect(fs.existsSync(older.path)).toBe(false);
    expect(f.db.prepare('SELECT 1 FROM backups_log WHERE path=?').get(older.path)).toBeUndefined();
    expect(fs.existsSync(newer.path)).toBe(true);
    const log = f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='backup.delete'").get() as { n: number };
    expect(log.n).toBe(1);
  });

  it('refuses to remove the last valid snapshot', async () => {
    const only = await createBackup(f.db, paths, f.admin, AT);
    expect(() => deleteBackupFile(f.db, f.admin, only.path, AT)).toThrow('LAST_BACKUP');
    expect(fs.existsSync(only.path)).toBe(true);
    expect(f.db.prepare('SELECT 1 FROM backups_log WHERE path=?').get(only.path)).toBeTruthy();
  });

  it('still allows deleting a failed snapshot when it is the only row', () => {
    const failedPath = path.join(paths.backupsDir, 'nasaq-failed.db');
    fs.writeFileSync(failedPath, 'broken');
    f.db
      .prepare('INSERT INTO backups_log (path, size, at, status, integrity_ok) VALUES (?,?,?,?,0)')
      .run(failedPath, 6, AT.toISOString(), 'failed');

    deleteBackupFile(f.db, f.admin, failedPath, AT);

    expect(fs.existsSync(failedPath)).toBe(false);
    expect(f.db.prepare('SELECT 1 FROM backups_log WHERE path=?').get(failedPath)).toBeUndefined();
  });

  it('rejects an unknown path', () => {
    expect(() => deleteBackupFile(f.db, f.admin, path.join(root, 'ghost.db'), AT)).toThrow('NOT_FOUND:backup');
  });

  it('never reuses a path when two snapshots share the same second', async () => {
    const first = await createBackup(f.db, paths, f.admin, AT);
    const second = await createBackup(f.db, paths, f.admin, AT);

    expect(second.path).not.toBe(first.path);
    expect(fs.existsSync(second.path)).toBe(true);

    deleteBackupFile(f.db, f.admin, first.path, AT);
    expect(fs.existsSync(second.path)).toBe(true);
    expect(() => deleteBackupFile(f.db, f.admin, second.path, AT)).toThrow('LAST_BACKUP');
  });
});

describe('backup restore', () => {
  it('decodes every character of the recovery alphabet, including 8 and 9', () => {
    for (let i = 0; i < 64; i += 1) {
      const raw = crypto.randomBytes(32);
      expect(decodeRecoveryKey(formatRecoveryKey(raw))).toEqual(raw);
    }
    expect(() => decodeRecoveryKey('IIIII-IIIII')).toThrow('INVALID_RECOVERY_KEY');
  });
  it('rejects a corrupt snapshot before touching the current database', async () => {
    const corrupt = path.join(root, 'corrupt.db');
    fs.writeFileSync(corrupt, Buffer.concat([Buffer.from('SQLite format 3\u0000', 'latin1'), Buffer.alloc(4096, 7)]));

    expect(previewBackup(corrupt).valid).toBe(false);
    await expect(restoreBackup(f.db, paths, f.admin, corrupt, AT)).rejects.toThrow(/INVALID_BACKUP|WRONG_KEY/);
    expect(fs.existsSync(`${paths.dbFile}.restore`)).toBe(false);
  });

  it('stages a snapshot, creates a safety copy and swaps on next start', async () => {
    const entry = await createBackup(f.db, paths, f.admin, AT);
    f.insertStudent(1099, 'طالب بعد النسخة', 1);

    const result = await restoreBackup(f.db, paths, f.admin, entry.path, AT);
    expect(result.restartRequired).toBe(true);
    expect(fs.existsSync(result.safetyBackup.path)).toBe(true);
    expect(result.safetyBackup.status).toBe('pre_restore');
    expect(fs.existsSync(`${paths.dbFile}.restore`)).toBe(true);

    fs.writeFileSync(paths.dbFile, 'current-database');
    const current = fs.readFileSync(entry.path);
    expect(applyPendingRestore(paths)).toBe(true);
    expect(fs.existsSync(`${paths.dbFile}.pre-restore`)).toBe(true);
    expect(fs.readFileSync(paths.dbFile)).toEqual(current);
    expect(fs.existsSync(`${paths.dbFile}.restore`)).toBe(false);
  });

  it('restores another installation snapshot with its recovery key and adopts its key', async () => {
    // Source installation: own key, own recovery file, one student.
    const sourceDir = path.join(root, 'source-install');
    fs.mkdirSync(sourceDir, { recursive: true });
    const sourcePaths = makePaths(sourceDir);
    fs.mkdirSync(sourcePaths.backupsDir, { recursive: true });
    const source = loadOrCreateDatabaseKey(sourcePaths.keyFile, sourcePaths.recoveryFile);
    expect(source.recoveryKey).toBeTruthy();
    const sourceDb = openDatabase({ file: sourcePaths.dbFile, key: source.key });
    let entry;
    try {
      migrate(sourceDb);
      sourceDb
        .prepare(
          `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
           VALUES (8001, 'طالب من جهاز آخر', 'طالب من جهاز اخر', NULL, 'active', '2026-01-05')`,
        )
        .run();
      entry = await createBackup(sourceDb, sourcePaths, null, AT, { key: source.key });
    } finally {
      sourceDb.close();
    }
    expect(fs.existsSync(`${entry.path}.recovery`)).toBe(true);

    // Target installation: a different key on a real file-backed database, so
    // the safety snapshot before the restore is an encrypted file copy.
    const targetPaths = makePaths(path.join(root, 'target-install'));
    fs.mkdirSync(targetPaths.backupsDir, { recursive: true });
    const target = loadOrCreateDatabaseKey(targetPaths.keyFile, targetPaths.recoveryFile);
    const targetDb = openDatabase({ file: targetPaths.dbFile, key: target.key });
    migrate(targetDb);
    targetDb
      .prepare(
        `INSERT INTO users (id, username, display_name, role, password_hash, pin_hash, pin_length, status, created_at, updated_at)
         VALUES (1, 'admin', 'مدير النظام', 'admin', 'hash', NULL, NULL, 'active', ?, ?)`,
      )
      .run(AT.toISOString(), AT.toISOString());
    const targetAdmin = { id: 1, username: 'admin', displayName: 'مدير النظام', role: 'admin' as const };

    // The snapshot must not open with the target key.
    const foreign = previewBackup(entry.path, target.key);
    expect(foreign.valid).toBe(false);
    expect(foreign.error).toBe('WRONG_KEY');
    expect(foreign.recoveryAvailable).toBe(true);

    // Wrong recovery key is rejected without touching anything.
    await expect(
      restoreBackup(targetDb, targetPaths, targetAdmin, entry.path, AT, {
        dbKey: target.key,
        recoveryKey: 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AA',
      }),
    ).rejects.toThrow('WRONG_KEY');

    const result = await restoreBackup(targetDb, targetPaths, targetAdmin, entry.path, AT, {
      dbKey: target.key,
      recoveryKey: source.recoveryKey!,
    });
    expect(result.crossDevice).toBe(true);
    expect(result.safetyBackup.status).toBe('pre_restore');
    targetDb.close();

    fs.writeFileSync(targetPaths.dbFile, 'current-database');
    expect(applyPendingRestore(targetPaths)).toBe(true);

    // The installation now uses the restored key, and the source recovery file
    // replaced the target one so the original recovery key still works.
    const adopted = loadOrCreateDatabaseKey(targetPaths.keyFile, targetPaths.recoveryFile);
    expect(adopted.key).toBe(source.key);
    const reopened = openDatabase({ file: targetPaths.dbFile, key: adopted.key });
    try {
      const count = reopened.prepare('SELECT COUNT(*) AS n FROM students').get() as { n: number };
      expect(count.n).toBe(1);
    } finally {
      reopened.close();
    }
  });
});

describe('operational reset', () => {
  it('deletes operations, keeps configuration and forces a safety backup', async () => {
    const student = f.students[0]!;
    f.db
      .prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
         VALUES (?,?, 'present', 'regular', 0, ?)`,
      )
      .run(student.id, f.sessionId, AT.toISOString());
    f.db
      .prepare(
        `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, amount_cents, created_by, created_at)
         VALUES (?,1,'subscription','2026-01',50000,50000,1,?)`,
      )
      .run(student.id, AT.toISOString());
    f.db
      .prepare(`INSERT INTO expenses (category_id, amount_cents, date, created_by, created_at) VALUES (1, 1200, '2026-01-20', 1, ?)`)
      .run(AT.toISOString());
    const exam = f.db
      .prepare(
        `INSERT INTO exams (name, grade_id, max_degree, date, created_by, created_at)
         VALUES ('امتحان يناير', 1, 100, '2026-01-20', 1, ?)`,
      )
      .run(AT.toISOString());
    f.db
      .prepare('INSERT INTO exam_scores (exam_id, student_id, degree, entered_by, entered_at) VALUES (?,?,80,1,?)')
      .run(Number(exam.lastInsertRowid), student.id, AT.toISOString());

    const result = await resetOperationalData(f.db, paths, f.admin, AT);

    for (const table of RESET_TABLES) {
      const row = f.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
      expect(row.n, table).toBe(0);
    }
    const users = f.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    const grades = f.db.prepare('SELECT COUNT(*) AS n FROM grades').get() as { n: number };
    const settings = f.db.prepare('SELECT COUNT(*) AS n FROM settings').get() as { n: number };
    expect(users.n).toBe(2);
    expect(grades.n).toBeGreaterThan(0);
    expect(settings.n).toBeGreaterThan(0);

    expect(fs.existsSync(result.backup.path)).toBe(true);
    expect(previewBackup(result.backup.path).counts.students).toBe(3);
    const log = f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='data.reset'").get() as { n: number };
    expect(log.n).toBe(1);
  });
});

describe('daily backup scheduler', () => {
  it('runs once per day only after the configured time', async () => {
    const dir = path.join(root, 'daily');
    f.settings.update(
      { 'backup.dailyEnabled': true, 'backup.dailyTime': '22:00', 'backup.location': dir, 'backup.retention': 7 },
      null,
    );

    const before = await runDailyBackupIfDue({ db: f.db, settings: f.settings, paths, now: () => new Date(2026, 0, 20, 21, 0) });
    expect(before.ran).toBe(false);

    const first = await runDailyBackupIfDue({ db: f.db, settings: f.settings, paths, now: () => new Date(2026, 0, 20, 22, 30) });
    expect(first.ran).toBe(true);
    expect(fs.existsSync(first.entry!.path)).toBe(true);

    const again = await runDailyBackupIfDue({ db: f.db, settings: f.settings, paths, now: () => new Date(2026, 0, 20, 23, 30) });
    expect(again.ran).toBe(false);

    const nextDay = await runDailyBackupIfDue({ db: f.db, settings: f.settings, paths, now: () => new Date(2026, 0, 21, 22, 1) });
    expect(nextDay.ran).toBe(true);
  });

  it('does nothing when daily backups are disabled', async () => {
    f.settings.update({ 'backup.dailyEnabled': false }, null);
    const result = await runDailyBackupIfDue({ db: f.db, settings: f.settings, paths, now: () => new Date(2026, 0, 20, 23, 0) });
    expect(result.ran).toBe(false);
  });
});
