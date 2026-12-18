import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type DB } from '../db/connection';
import { seedDefaults } from '../db/seedDefaults';
import { SettingsService } from '../services/settings';
import { applyPendingRestore, createBackup, restoreBackup } from '../services/system';
import { createStudent, nextStudentCode } from '../services/students';
import type { SessionUser } from '../services/permissions';
import type { AppPaths } from '../ipc/registry';

/**
 * Hill-climb step: the grade counters live in `meta`, and a backup swap replaces
 * the whole file. After a restore the next student must continue from the
 * restored state and never repeat a number of his grade.
 */

const AT = new Date(2026, 0, 20, 10, 0, 0);
const admin: SessionUser = { id: 1, username: 'admin', displayName: 'مدير', role: 'admin' };

let root: string;
let db: DB;
let settings: SettingsService;
let paths: AppPaths;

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

function openCentre(): DB {
  const database = openDatabase({ file: paths.dbFile });
  migrate(database);
  settings = new SettingsService(database, () => AT);
  seedDefaults(database, settings, { now: AT });
  database
    .prepare(
      `INSERT INTO users (id, username, display_name, role, password_hash, pin_hash, pin_length, status, created_at, updated_at)
       VALUES (1,'admin','مدير','admin','h',NULL,NULL,'active',?,?)`,
    )
    .run(AT.toISOString(), AT.toISOString());
  settings.update({ 'students.codeStart': 1 }, 1);
  return database;
}

function add(name: string, gradeId: number): number {
  return createStudent(db, settings, admin, { name, gradeId }, AT).student.code;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-codes-backup-'));
  paths = appPaths(root);
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  db = openCentre();
});

afterEach(() => {
  try {
    db.close();
  } catch {
    // the restore step closes it
  }
  fs.rmSync(root, { recursive: true, force: true });
});

describe('grade counters after a backup and a restore', () => {
  it('reverts to the restored numbers and continues without a duplicate', async () => {
    expect(add('أولى أ', 1)).toBe(1);
    expect(add('أولى ب', 1)).toBe(2);
    expect(add('تانية أ', 2)).toBe(1);
    const entry = await createBackup(db, paths, admin, AT);
    expect(entry.integrityOk).toBe(true);

    // Work done after the snapshot.
    expect(add('أولى ج', 1)).toBe(3);
    expect(add('تانية ب', 2)).toBe(2);

    await restoreBackup(db, paths, admin, entry.path, AT);
    db.close();
    expect(applyPendingRestore(paths)).toBe(true);
    db = openDatabase({ file: paths.dbFile });
    migrate(db);
    settings = new SettingsService(db, () => AT);

    // The restored rows are back to two in grade 1 and one in grade 2.
    const codes = (gradeId: number) =>
      (db.prepare('SELECT code FROM students WHERE grade_id=? ORDER BY code').all(gradeId) as { code: number }[]).map(
        (row) => row.code,
      );
    expect(codes(1)).toEqual([1, 2]);
    expect(codes(2)).toEqual([1]);
    // The next number continues after the restored state, no duplicate.
    expect(add('أولى بعد الاستعادة', 1)).toBe(3);
    expect(add('تانية بعد الاستعادة', 2)).toBe(2);
    expect(codes(1)).toEqual([1, 2, 3]);
    expect(codes(2)).toEqual([1, 2]);
    // And the counters still point one step ahead of each grade.
    expect(nextStudentCode(db, settings, 1)).toBe(4);
    expect(nextStudentCode(db, settings, 2)).toBe(3);
  });
});
