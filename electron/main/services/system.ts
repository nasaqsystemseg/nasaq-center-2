import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, type DB } from '../db/connection';
import { saveDatabaseKey, unwrapDatabaseKey } from '../db/keyring';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import type { AppPaths } from '../ipc/registry';
import type { LicenseService } from '../license/service';
import type { SettingsService } from './settings';
import { toLocalISO } from '@shared/domain/time';

export interface BackupEntry {
  id: number | null;
  fileName: string;
  path: string;
  size: number;
  at: string;
  status: string;
  integrityOk: boolean;
}

export function listBackups(db: DB, _paths: AppPaths): BackupEntry[] {
  const rows = db
    .prepare('SELECT id, path, size, at, status, integrity_ok AS integrityOk FROM backups_log ORDER BY at DESC')
    .all() as { id: number; path: string; size: number; at: string; status: string; integrityOk: number }[];
  return rows
    .filter((r) => fs.existsSync(r.path))
    .map((r) => ({
      id: r.id,
      fileName: path.basename(r.path),
      path: r.path,
      size: fs.statSync(r.path).size,
      at: r.at,
      status: r.status,
      integrityOk: !!r.integrityOk,
    }));
}

function stamp(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

function localDate(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function driveOf(target: string): string {
  return path.parse(path.resolve(target)).root.toLowerCase();
}

/**
 * The spec asks for backups on a different physical drive when one exists.
 * Falls back to `<userData>/backups` and surfaces the same-disk warning.
 */
export function preferredBackupDir(userData: string): string {
  const userDrive = driveOf(userData);
  if (process.platform === 'win32') {
    for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
      const root = `${letter}:\\`;
      if (root.toLowerCase() === userDrive) continue;
      try {
        if (fs.existsSync(root)) return path.join(root, 'NasaqBackup');
      } catch {
        // Unreadable/removable drive: try the next one.
      }
    }
  }
  return path.join(userData, 'backups');
}

export interface BackupLocation {
  dir: string;
  sameDrive: boolean;
  warning: string | null;
}

export function backupLocation(configured: string, paths: AppPaths): BackupLocation {
  const dir = configured.trim() ? path.resolve(configured.trim()) : preferredBackupDir(paths.userData);
  const sameDrive = driveOf(dir) === driveOf(paths.userData);
  return {
    dir,
    sameDrive,
    warning: sameDrive ? 'مكان النسخ على نفس قرص قاعدة البيانات — يُفضّل اختيار قرص آخر.' : null,
  };
}

export interface CreateBackupOptions {
  dir?: string;
  status?: 'success' | 'pre_restore' | 'pre_reset';
  prefix?: string;
  /** SQLCipher key of the live database; required for an encrypted source. */
  key?: string;
}

/**
 * better-sqlite3's `db.backup()` rejects encrypted sources (the target it
 * creates is plain), so an encrypted database is copied after a WAL
 * checkpoint, which leaves the main file complete and consistent.
 */
function copyEncryptedDatabase(db: DB, dest: string): void {
  const source = db.name;
  if (!source || source === ':memory:' || !fs.existsSync(source)) throw new Error('BACKUP_SOURCE_UNSUPPORTED');
  if (fs.existsSync(dest)) fs.unlinkSync(dest);
  db.pragma('wal_checkpoint(TRUNCATE)');
  fs.copyFileSync(source, dest);
}

export async function createBackup(
  db: DB,
  paths: AppPaths,
  actor: SessionUser | null,
  now: Date,
  options: CreateBackupOptions = {},
): Promise<BackupEntry> {
  const dir = options.dir?.trim() ? path.resolve(options.dir) : paths.backupsDir;
  fs.mkdirSync(dir, { recursive: true });
  const prefix = options.prefix ?? 'nasaq';
  const base = path.join(dir, `${prefix}-${stamp(now)}`);
  // Two snapshots in the same second must not share a path: the backup log and
  // the delete guard identify a snapshot by its path, so a collision would make
  // the older row undeletable and could point restore at the wrong file.
  let dest = `${base}.db`;
  for (let n = 2; fs.existsSync(dest) || db.prepare('SELECT 1 FROM backups_log WHERE path=?').get(dest); n += 1) {
    dest = `${base}-${n}.db`;
  }
  if (options.key) {
    copyEncryptedDatabase(db, dest);
  } else {
    await db.backup(dest);
  }
  const size = fs.statSync(dest).size;
  // The recovery file wraps this installation's database key. Copying it next
  // to the snapshot is what makes a restore on a new device possible with the
  // one-time recovery key (SPEC 9.2).
  if (fs.existsSync(paths.recoveryFile)) {
    fs.copyFileSync(paths.recoveryFile, `${dest}.recovery`);
  }
  // Verify the snapshot itself, not just the live database.
  const preview = previewBackup(dest, options.key);
  const ok = preview.valid && preview.integrityOk;
  const at = toLocalISO(now);
  const status = options.status ?? 'success';
  const result = db
    .prepare('INSERT INTO backups_log (path, size, at, status, integrity_ok) VALUES (?,?,?,?,?)')
    .run(dest, size, at, status, ok ? 1 : 0);
  writeLog(db, {
    action: status === 'success' ? 'backup.create' : `backup.${status}`,
    entity: 'backups',
    entityId: Number(result.lastInsertRowid),
    details: { path: dest, size, integrity: ok },
    userId: actor?.id ?? null,
    at,
  });
  return { id: Number(result.lastInsertRowid), fileName: path.basename(dest), path: dest, size, at, status, integrityOk: ok };
}

/** Keeps at least 7 snapshots; pre-restore/pre-reset safety copies are never pruned. */
export function pruneBackups(db: DB, retention: number, protectPath?: string): number {
  const keep = Math.max(7, Number.isFinite(retention) ? retention : 14);
  const rows = db
    .prepare("SELECT id, path FROM backups_log WHERE status='success' ORDER BY at DESC")
    .all() as { id: number; path: string }[];
  let removed = 0;
  for (const row of rows.slice(keep)) {
    if (protectPath && row.path === protectPath) continue;
    try {
      if (fs.existsSync(row.path)) fs.unlinkSync(row.path);
    } catch {
      // A missing/locked file must not block pruning the rest.
    }
    db.prepare('DELETE FROM backups_log WHERE id=?').run(row.id);
    removed += 1;
  }
  return removed;
}

function assertSqliteFile(backupPath: string, encrypted = false): void {
  if (!fs.existsSync(backupPath)) throw new Error('NOT_FOUND:backup');
  if (fs.statSync(backupPath).size < 1024) throw new Error('INVALID_BACKUP');
  // SQLCipher encrypts the header, so a keyed snapshot cannot be identified by
  // its magic bytes; opening it with the key is the real check.
  if (encrypted) return;
  const header = Buffer.alloc(16);
  const fd = fs.openSync(backupPath, 'r');
  try {
    fs.readSync(fd, header, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (header.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw new Error('INVALID_BACKUP');
}

export interface BackupPreview {
  valid: boolean;
  path: string;
  fileName: string;
  size: number;
  at: string;
  integrityOk: boolean;
  schemaVersion: number | null;
  counts: { students: number; sessions: number; payments: number; expenses: number; attendances: number };
  /** True when a `.recovery` sidecar exists, i.e. the backup can be opened on another device. */
  recoveryAvailable: boolean;
  /** True when the preview used the supplied recovery key instead of this installation's key. */
  usedRecoveryKey: boolean;
  error?: 'INVALID_BACKUP' | 'WRONG_KEY' | 'NO_RECOVERY_FILE';
}

/**
 * Recovers the backup's database key from its `.recovery` sidecar using the
 * one-time recovery key printed at setup. Throws WRONG_KEY for a bad key and
 * NO_RECOVERY_FILE when the snapshot predates sidecar creation.
 */
export function recoverBackupKey(backupPath: string, recoveryKey: string): string {
  const sidecar = `${backupPath}.recovery`;
  if (!fs.existsSync(sidecar)) throw new Error('NO_RECOVERY_FILE');
  let key: string;
  try {
    key = unwrapDatabaseKey(sidecar, recoveryKey);
  } catch {
    throw new Error('WRONG_KEY');
  }
  const check = previewBackup(backupPath, key);
  if (!check.valid || !check.integrityOk) throw new Error(check.error ?? 'INVALID_BACKUP');
  return key;
}

export function previewBackup(backupPath: string, dbKey?: string, recoveryKey?: string): BackupPreview {
  const recoveryAvailable = fs.existsSync(`${backupPath}.recovery`);
  assertSqliteFile(backupPath, !!dbKey || !!recoveryKey);
  const empty = { students: 0, sessions: 0, payments: 0, expenses: 0, attendances: 0 };
  const failure = (error: BackupPreview['error']): BackupPreview => ({
    valid: false,
    path: backupPath,
    fileName: path.basename(backupPath),
    size: fs.statSync(backupPath).size,
    at: toLocalISO(new Date(fs.statSync(backupPath).mtime)),
    integrityOk: false,
    schemaVersion: null,
    counts: empty,
    recoveryAvailable,
    usedRecoveryKey: false,
    error,
  });

  let key = dbKey;
  let usedRecoveryKey = false;
  if (recoveryKey) {
    try {
      key = recoverBackupKey(backupPath, recoveryKey);
      usedRecoveryKey = true;
    } catch (error) {
      return failure(error instanceof Error && error.message === 'NO_RECOVERY_FILE' ? 'NO_RECOVERY_FILE' : 'WRONG_KEY');
    }
  }

  let probe: DB | null = null;
  try {
    probe = openDatabase({ file: backupPath, ...(key ? { key } : {}), readonly: true });
    const integrity = probe.pragma('integrity_check', { simple: true });
    const count = (table: string) =>
      (probe!.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number } | undefined)?.n ?? 0;
    return {
      valid: integrity === 'ok',
      path: backupPath,
      fileName: path.basename(backupPath),
      size: fs.statSync(backupPath).size,
      at: toLocalISO(new Date(fs.statSync(backupPath).mtime)),
      integrityOk: integrity === 'ok',
      schemaVersion: Number(probe.pragma('user_version', { simple: true }) ?? 0),
      counts: {
        students: count('students'),
        sessions: count('sessions'),
        payments: count('payments'),
        expenses: count('expenses'),
        attendances: count('attendances'),
      },
      recoveryAvailable,
      usedRecoveryKey,
    };
  } catch {
    return failure('WRONG_KEY');
  } finally {
    probe?.close();
  }
}

/** Copies a backup into place; the main process swaps it on the next start. */
export async function restoreBackup(
  db: DB,
  paths: AppPaths,
  actor: SessionUser,
  backupPath: string,
  now: Date,
  options: { dbKey?: string; dir?: string; recoveryKey?: string } = {},
): Promise<{ restartRequired: true; safetyBackup: BackupEntry; crossDevice: boolean }> {
  assertSqliteFile(backupPath, !!options.dbKey || !!options.recoveryKey);
  let preview = previewBackup(backupPath, options.dbKey);
  let adoptedKey: string | null = null;
  if (!preview.valid || !preview.integrityOk) {
    if (!options.recoveryKey) throw new Error(preview.error ?? 'INVALID_BACKUP');
    adoptedKey = recoverBackupKey(backupPath, options.recoveryKey);
    preview = previewBackup(backupPath, adoptedKey);
    if (!preview.valid || !preview.integrityOk) throw new Error(preview.error ?? 'INVALID_BACKUP');
  }

  const safetyBackup = await createBackup(db, paths, actor, now, {
    dir: options.dir,
    status: 'pre_restore',
    prefix: 'pre-restore',
    key: options.dbKey,
  });

  // Restoring another installation's snapshot: adopt its database key and
  // recovery file so the swapped database opens after the restart and the
  // original recovery key remains valid.
  if (adoptedKey) {
    saveDatabaseKey(paths.keyFile, adoptedKey);
    const sidecar = `${backupPath}.recovery`;
    if (fs.existsSync(sidecar)) fs.copyFileSync(sidecar, paths.recoveryFile);
  }

  fs.copyFileSync(backupPath, `${paths.dbFile}.restore`);
  writeLog(db, {
    action: 'backup.restore.requested',
    entity: 'backups',
    entityId: null,
    details: { source: backupPath, safetyBackup: safetyBackup.path, crossDevice: adoptedKey != null },
    userId: actor.id,
    at: toLocalISO(now),
  });
  return { restartRequired: true, safetyBackup, crossDevice: adoptedKey != null };
}

export function deleteBackupFile(db: DB, actor: SessionUser, backupPath: string, now: Date): void {
  const known = db
    .prepare('SELECT status, integrity_ok AS integrityOk FROM backups_log WHERE path=?')
    .get(backupPath) as { status: string; integrityOk: number } | undefined;
  if (!known) throw new Error('NOT_FOUND:backup');
  // Never remove the last usable snapshot: the point of the backup log is that
  // the center can always recover. Deleting a corrupt or superseded copy stays
  // possible even when no other valid snapshot exists.
  const targetValid = known.status === 'success' && !!known.integrityOk && fs.existsSync(backupPath);
  if (targetValid) {
    const others = db
      .prepare("SELECT path FROM backups_log WHERE path<>? AND status='success' AND integrity_ok=1")
      .all(backupPath) as { path: string }[];
    if (!others.some((row) => fs.existsSync(row.path))) throw new Error('LAST_BACKUP');
  }
  if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  db.prepare('DELETE FROM backups_log WHERE path=?').run(backupPath);
  writeLog(db, {
    action: 'backup.delete',
    entity: 'backups',
    entityId: null,
    details: { path: backupPath },
    userId: actor.id,
    at: toLocalISO(now),
  });
}

export function applyPendingRestore(paths: AppPaths): boolean {
  const restoreFile = `${paths.dbFile}.restore`;
  if (!fs.existsSync(restoreFile)) return false;
  if (fs.existsSync(paths.dbFile)) {
    fs.copyFileSync(paths.dbFile, `${paths.dbFile}.pre-restore`);
  }
  fs.copyFileSync(restoreFile, paths.dbFile);
  fs.unlinkSync(restoreFile);
  return true;
}

/** Tables cleared by "تصفير بيانات التشغيل". Configuration, users and logs stay. */
export const RESET_TABLES = [
  'attendances',
  'session_roster',
  'sessions',
  'student_group_assignments',
  'handout_operations',
  'payments',
  'exemptions',
  'exam_scores',
  'exams',
  'expenses',
  'analytics_students',
  'analytics_groups',
  'students',
  'groups',
  'handouts',
] as const;

export interface ResetResult {
  backup: BackupEntry;
  deleted: Record<string, number>;
}

/**
 * Operational reset. A fresh backup is forced before anything is deleted; the
 * deletion itself runs in one transaction so a failure leaves the centre intact.
 */
export async function resetOperationalData(
  db: DB,
  paths: AppPaths,
  actor: SessionUser,
  now: Date,
  options: { dir?: string; dbKey?: string } = {},
): Promise<ResetResult> {
  const backup = await createBackup(db, paths, actor, now, {
    dir: options.dir,
    status: 'pre_reset',
    prefix: 'pre-reset',
    key: options.dbKey,
  });
  const deleted = db.transaction(() => {
    const counts: Record<string, number> = {};
    for (const table of RESET_TABLES) {
      counts[table] = (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
      db.prepare(`DELETE FROM ${table}`).run();
    }
    return counts;
  })();
  writeLog(db, {
    action: 'data.reset',
    entity: 'system',
    entityId: null,
    details: { backup: backup.path, deleted },
    userId: actor.id,
    at: toLocalISO(now),
  });
  return { backup, deleted };
}

export interface DailyBackupResult {
  ran: boolean;
  entry?: BackupEntry;
  pruned?: number;
}

/** Runs at most once per local day, after the configured time. */
export async function runDailyBackupIfDue(deps: {
  db: DB;
  settings: SettingsService;
  paths: AppPaths;
  now: () => Date;
  dbKey?: string;
}): Promise<DailyBackupResult> {
  const settings = deps.settings;
  if (!settings.getBool('backup.dailyEnabled')) return { ran: false };
  const now = deps.now();
  const lastRunAt = settings.getString('backup.lastRunAt');
  if (lastRunAt && localDate(new Date(lastRunAt)) === localDate(now)) return { ran: false };
  const [hours, minutes] = settings.getString('backup.dailyTime').split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < (hours || 0) * 60 + (minutes || 0)) return { ran: false };
  const location = backupLocation(settings.getString('backup.location'), deps.paths);
  const entry = await createBackup(deps.db, deps.paths, null, now, { dir: location.dir, key: deps.dbKey });
  const pruned = pruneBackups(deps.db, settings.getNumber('backup.retention'));
  settings.update(
    { 'backup.lastRunAt': entry.at, 'backup.lastStatus': entry.integrityOk ? 'success' : 'integrity_failed' },
    null,
  );
  return { ran: true, entry, pruned };
}

function dirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

export interface SystemInfo {
  device: {
    hostname: string;
    platform: string;
    arch: string;
    version: string;
    cpuModel: string;
    cpuCores: number;
    memoryTotal: number;
    memoryFree: number;
    diskFree: number;
    uptimeSeconds: number;
  };
  database: {
    path: string;
    size: number;
    walSize: number;
    tables: number;
    lastWrite: string | null;
    integrity: string;
    encrypted: boolean;
  };
  version: { app: string; electron: string; node: string; chrome: string; build: string; packaged: boolean };
  performance: { processMemory: number; systemMemory: number; loadAverage: number[] };
  backups: { lastAt: string | null; count: number; totalSize: number; lastStatus: string | null };
  license: {
    status: string;
    deviceId: string;
    activatedAt: string | null;
    expiresAt: string | null;
    daysLeft: number | null;
    graceDaysLeft: number | null;
  };
  errors: { at: string; action: string; message: string }[];
  health: { score: number; errors: number; performance: number; backup: number };
  generatedAt: string;
}

export function systemInfo(db: DB, paths: AppPaths, version: string, license: LicenseService, now: Date): SystemInfo {
  const cpus = os.cpus();
  const dbStat = fs.existsSync(paths.dbFile) ? fs.statSync(paths.dbFile) : null;
  const walPath = `${paths.dbFile}-wal`;
  const walSize = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
  const tables = (
    db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get() as { n: number }
  ).n;
  const lastLog = db.prepare('SELECT MAX(at) AS at FROM logs').get() as { at: string | null };
  const integrity = (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string } | undefined)?.integrity_check ?? 'unknown';
  const backupRows = db
    .prepare('SELECT at, status, size FROM backups_log WHERE status=\'success\' ORDER BY at DESC')
    .all() as { at: string; status: string; size: number }[];
  const lastBackup = backupRows[0] ?? null;
  const licenseState = license.status();
  const errors = db
    .prepare(
      "SELECT at, action, COALESCE(details_json,'') AS message FROM logs WHERE action LIKE 'error.%' ORDER BY at DESC LIMIT 5",
    )
    .all() as { at: string; action: string; message: string }[];
  const backupScore = lastBackup ? Math.max(0, 100 - Math.floor((now.getTime() - new Date(lastBackup.at).getTime()) / 86_400_000) * 10) : 0;
  const health = {
    errors: errors.length === 0 ? 100 : Math.max(0, 100 - errors.length * 20),
    performance: Math.min(100, Math.max(20, Math.round((1 - (os.loadavg()[0] ?? 0) / Math.max(1, cpus.length)) * 100))),
    backup: backupScore,
  };
  const score = Math.round((health.errors + health.performance + health.backup) / 3);
  return {
    device: {
      hostname: os.hostname(),
      platform: `${os.type()} ${os.release()}`,
      arch: os.arch(),
      version: os.version(),
      cpuModel: cpus[0]?.model ?? '',
      cpuCores: cpus.length,
      memoryTotal: os.totalmem(),
      memoryFree: os.freemem(),
      diskFree: 0,
      uptimeSeconds: os.uptime(),
    },
    database: {
      path: paths.dbFile,
      size: dbStat?.size ?? 0,
      walSize,
      tables,
      lastWrite: lastLog.at,
      integrity,
      encrypted: true,
    },
    version: {
      app: version,
      electron: process.versions.electron ?? '',
      node: process.versions.node,
      chrome: process.versions.chrome ?? '',
      build: process.env.BUILD_ID ?? 'dev',
      packaged: !!process.versions.electron && !process.defaultApp,
    },
    performance: {
      processMemory: process.memoryUsage().rss,
      systemMemory: os.totalmem() - os.freemem(),
      loadAverage: os.loadavg(),
    },
    backups: {
      lastAt: lastBackup?.at ?? null,
      count: backupRows.length,
      totalSize: backupRows.reduce((acc, b) => acc + b.size, 0),
      lastStatus: lastBackup?.status ?? null,
    },
    license: {
      status: licenseState.status,
      deviceId: licenseState.deviceIdFormatted,
      activatedAt: licenseState.activatedAt,
      expiresAt: licenseState.expiresAt ?? null,
      daysLeft: licenseState.daysLeft ?? null,
      graceDaysLeft: licenseState.graceDaysLeft ?? null,
    },
    errors,
    health: { score, ...health },
    generatedAt: toLocalISO(now),
  };
}

export function cleanupTemp(paths: AppPaths, _actor: SessionUser, _now: Date): { removedBytes: number } {
  const before = dirSize(paths.tempDir);
  if (fs.existsSync(paths.tempDir)) {
    for (const entry of fs.readdirSync(paths.tempDir)) {
      fs.rmSync(path.join(paths.tempDir, entry), { recursive: true, force: true });
    }
  }
  const after = dirSize(paths.tempDir);
  return { removedBytes: Math.max(0, before - after) };
}
