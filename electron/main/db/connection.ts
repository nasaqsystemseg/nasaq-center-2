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

/** Forward-only migration runner. Returns the versions applied in this call. */
export function migrate(db: DB, migrations = MIGRATIONS): number[] {
  const applied: number[] = [];
  const version = currentVersion(db);
  for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
    if (migration.version <= version) continue;
    const tx = db.transaction(() => {
      db.exec(migration.sql);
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
