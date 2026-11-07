import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DB } from '../db/connection';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import type { AppPaths } from '../ipc/registry';
import type { LicenseService } from '../license/service';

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

export async function createBackup(db: DB, paths: AppPaths, actor: SessionUser | null, now: Date): Promise<BackupEntry> {
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  const dest = path.join(paths.backupsDir, `nasaq-${stamp(now)}.db`);
  await db.backup(dest);
  const size = fs.statSync(dest).size;
  const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string } | undefined;
  const ok = integrity?.integrity_check === 'ok';
  const at = now.toISOString();
  const result = db
    .prepare('INSERT INTO backups_log (path, size, at, status, integrity_ok) VALUES (?,?,?,?,?)')
    .run(dest, size, at, 'success', ok ? 1 : 0);
  writeLog(db, {
    action: 'backup.create',
    entity: 'backups',
    entityId: Number(result.lastInsertRowid),
    details: { path: dest, size, integrity: ok },
    userId: actor?.id ?? null,
    at,
  });
  return { id: Number(result.lastInsertRowid), fileName: path.basename(dest), path: dest, size, at, status: 'success', integrityOk: ok };
}

/** Copies a backup into place; the main process swaps it on the next start. */
export function restoreBackup(db: DB, paths: AppPaths, actor: SessionUser, backupPath: string, now: Date): { restartRequired: true } {
  if (!fs.existsSync(backupPath)) throw new Error('NOT_FOUND:backup');
  const size = fs.statSync(backupPath).size;
  if (size < 1024) throw new Error('INVALID_BACKUP');
  // A SQLCipher database starts with the standard SQLite header, but its pages are encrypted.
  const header = Buffer.alloc(16);
  const fd = fs.openSync(backupPath, 'r');
  fs.readSync(fd, header, 0, 16, 0);
  fs.closeSync(fd);
  if (header.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw new Error('INVALID_BACKUP');
  fs.copyFileSync(backupPath, `${paths.dbFile}.restore`);
  writeLog(db, {
    action: 'backup.restore.requested',
    entity: 'backups',
    entityId: null,
    details: { source: backupPath },
    userId: actor.id,
    at: now.toISOString(),
  });
  return { restartRequired: true };
}

export function deleteBackupFile(db: DB, actor: SessionUser, backupPath: string, now: Date): void {
  if (!backupPath.startsWith('')) throw new Error('INVALID_PATH');
  if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
  db.prepare('DELETE FROM backups_log WHERE path=?').run(backupPath);
  writeLog(db, {
    action: 'backup.delete',
    entity: 'backups',
    entityId: null,
    details: { path: backupPath },
    userId: actor.id,
    at: now.toISOString(),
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
    },
    errors,
    health: { score, ...health },
    generatedAt: now.toISOString(),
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
