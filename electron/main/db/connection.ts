import Database from 'better-sqlite3-multiple-ciphers';
import fs from 'node:fs';
import path from 'node:path';
import { MIGRATIONS } from './migrations';

export type DB = Database.Database;

export interface OpenOptions {
  file: string;
  /** SQLCipher key. Omit only for throwaway in-memory test databases. */
  key?: string;
  readonly?: boolean;
}

export function openDatabase({ file, key, readonly = false }: OpenOptions): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { readonly });
  try {
    if (key) {
      // key is always generated hex, never user text, so interpolation is safe.
      db.pragma(`key='${key}'`);
    }
    if (!readonly) {
      db.pragma('journal_mode = WAL');
      db.pragma('synchronous = NORMAL');
      db.pragma('busy_timeout = 5000');
    }
    db.pragma('foreign_keys = ON');
    return db;
  } catch (error) {
    // A corrupt or wrongly keyed file must not leak an open handle.
    try {
      db.close();
    } catch {
      // ignore close failure on an already broken connection
    }
    throw error;
  }
}

export function currentVersion(db: DB): number {
  return Number(db.pragma('user_version', { simple: true }) ?? 0);
}

/**
 * B-F: a database that already holds data is copied before any pending
 * migration runs, so a failed conversion never leaves the centre without a
 * snapshot of the pre-upgrade state. Fresh databases (`user_version = 0`) and
 * in-memory test databases are skipped.
 */
function backupBeforeMigrate(db: DB, version: number): void {
  if (version <= 0) return;
  const file = db.name;
  if (!file || file === ':memory:' || !fs.existsSync(file)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = `${file}.pre-migration-v${version}-${stamp}.bak`;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    fs.copyFileSync(file, target);
  } catch {
    throw new Error('MIGRATION_BACKUP_FAILED');
  }
}

/** Forward-only migration runner. Returns the versions applied in this call. */
export function migrate(db: DB, migrations = MIGRATIONS): number[] {
  const applied: number[] = [];
  const version = currentVersion(db);
  const pending = [...migrations].sort((a, b) => a.version - b.version).filter((m) => m.version > version);
  if (pending.length > 0) backupBeforeMigrate(db, version);
  for (const migration of pending) {
    if (migration.foreignKeysOff) {
      // Rebuilding a table that other tables reference needs FK enforcement off,
      // and a pragma cannot change inside a transaction.
      db.pragma('foreign_keys = OFF');
      try {
        db.exec('BEGIN IMMEDIATE');
        db.exec(migration.sql);
        migration.run?.(db);
        const broken = db.pragma('foreign_key_check') as unknown[];
        if (broken.length > 0) throw new Error('MIGRATION_FOREIGN_KEY_BROKEN');
        db.pragma(`user_version = ${migration.version}`);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        db.pragma('foreign_keys = ON');
      }
      applied.push(migration.version);
      continue;
    }
    const tx = db.transaction(() => {
      db.exec(migration.sql);
      // B-F: data conversions run inside the same transaction as the DDL.
      migration.run?.(db);
      db.pragma(`user_version = ${migration.version}`);
    });
    tx();
    applied.push(migration.version);
  }
  return applied;
}

export function tableExists(db: DB, table: string): boolean {
  return !!db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`).get(table);
}

/** Runs fn inside one immediate transaction; rolls back on any throw. */
export function inTransaction<T>(db: DB, fn: () => T): T {
  return db.transaction(fn)();
}
