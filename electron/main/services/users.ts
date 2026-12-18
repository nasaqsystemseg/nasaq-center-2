import type { DB } from '../db/connection';
import type { SessionUser } from './permissions';
import { effectivePermissions, hasPermission, isPermissionKey } from './permissions';
import { hashSecret, verifySecret } from './auth';
import { writeLog } from './logs';
import { ADMIN_ONLY_KEYS, PERMISSION_KEYS, type PermissionKey } from '../../../shared/permissions';
import { toLocalISO } from '@shared/domain/time';

export interface UserRecord {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'secretary';
  status: 'active' | 'disabled';
  lastLoginAt: string | null;
  pinLength: number | null;
  permissions: PermissionKey[];
}

interface Row {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'secretary';
  status: 'active' | 'disabled';
  last_login_at: string | null;
  pin_length: number | null;
}

function mapUser(db: DB, row: Row): UserRecord {
  const session: SessionUser = { id: row.id, username: row.username, displayName: row.display_name, role: row.role };
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    lastLoginAt: row.last_login_at,
    pinLength: row.pin_length,
    permissions: effectivePermissions(db, session),
  };
}

export function listUsers(db: DB): UserRecord[] {
  const rows = db.prepare('SELECT * FROM users ORDER BY role, id').all() as Row[];
  return rows.map((r) => mapUser(db, r));
}

async function assertPinUnique(db: DB, pin: string, exceptUserId: number | null): Promise<void> {
  const rows = db
    .prepare("SELECT id, pin_hash, pin_length FROM users WHERE role='secretary' AND pin_hash IS NOT NULL AND status='active'")
    .all() as { id: number; pin_hash: string; pin_length: number | null }[];
  for (const row of rows) {
    if (exceptUserId != null && row.id === exceptUserId) continue;
    if ((row.pin_length ?? pin.length) !== pin.length) continue;
    if (await verifySecret(row.pin_hash, pin)) throw new Error('PIN_TAKEN');
  }
}

function assertValidPin(pin: string, minLength: number): void {
  if (!new RegExp(`^\\d{${minLength},6}$`).test(pin)) throw new Error('INVALID_PIN');
}

export interface CreateUserInput {
  username: string;
  displayName: string;
  role: 'admin' | 'secretary';
  password?: string;
  pin?: string;
  pinLength?: number;
  permissions?: string[];
}

export async function createUser(db: DB, actor: SessionUser, input: CreateUserInput, now: Date): Promise<UserRecord> {
  if (!hasPermission(db, actor, 'users.manage')) throw new Error('FORBIDDEN:users.manage');
  const username = input.username.trim();
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) throw new Error('INVALID_USERNAME');
  if (input.displayName.trim().length < 2) throw new Error('INVALID_DISPLAY_NAME');
  if (db.prepare('SELECT id FROM users WHERE username=?').get(username)) throw new Error('USERNAME_TAKEN');

  let passwordHash: string | null = null;
  let pinHash: string | null = null;
  let pinLength: number | null = null;
  if (input.role === 'admin') {
    if (!input.password || input.password.length < 6) throw new Error('WEAK_PASSWORD');
    passwordHash = await hashSecret(input.password);
  } else {
    const len = input.pinLength ?? input.pin?.length ?? 4;
    if (len < 4 || len > 6) throw new Error('INVALID_PIN');
    if (!input.pin) throw new Error('INVALID_PIN');
    assertValidPin(input.pin, 4);
    if (input.pin.length !== len) throw new Error('INVALID_PIN');
    await assertPinUnique(db, input.pin, null);
    pinHash = await hashSecret(input.pin);
    pinLength = input.pin.length;
  }

  const at = toLocalISO(now);
  const id = db.transaction(() => {
    const row = db
      .prepare(
        `INSERT INTO users (username, display_name, role, password_hash, pin_hash, pin_length, status, created_at, updated_at)
         VALUES (?,?,?,?,?,?, 'active', ?, ?)`,
      )
      .run(username, input.displayName.trim(), input.role, passwordHash, pinHash, pinLength, at, at);
    const newId = Number(row.lastInsertRowid);

    if (input.permissions && input.role === 'secretary') {
      // Persist an explicit allow/deny row for every grantable key. Relying on the
      // secretary defaults for missing rows would silently restore revoked permissions.
      const allowed = new Set(input.permissions.filter((key) => isPermissionKey(key) && !ADMIN_ONLY_KEYS.includes(key)));
      const insert = db.prepare('INSERT INTO user_permissions (user_id, permission_key, allowed) VALUES (?,?,?)');
      for (const key of PERMISSION_KEYS) {
        if (ADMIN_ONLY_KEYS.includes(key)) continue;
        insert.run(newId, key, allowed.has(key) ? 1 : 0);
      }
    }

    writeLog(db, { action: 'users.create', entity: 'users', entityId: newId, details: { username, role: input.role }, userId: actor.id, at });
    return newId;
  })();
  return mapUser(db, db.prepare('SELECT * FROM users WHERE id=?').get(id) as Row);
}

export function updateUser(
  db: DB,
  actor: SessionUser,
  id: number,
  changes: { displayName?: string; status?: 'active' | 'disabled'; permissions?: string[] },
  now: Date,
): void {
  if (!hasPermission(db, actor, 'users.manage')) throw new Error('FORBIDDEN:users.manage');
  const target = db.prepare('SELECT * FROM users WHERE id=?').get(id) as Row | undefined;
  if (!target) throw new Error('NOT_FOUND:user');

  if (changes.status === 'disabled' && target.role === 'admin') {
    const activeAdmins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND status='active'").get() as { n: number };
    if (activeAdmins.n <= 1) throw new Error('LAST_ADMIN');
  }
  if (changes.displayName != null && changes.displayName.trim().length < 2) throw new Error('INVALID_DISPLAY_NAME');

  const at = toLocalISO(now);
  db.transaction(() => {
    db.prepare('UPDATE users SET display_name = COALESCE(?, display_name), status = COALESCE(?, status), updated_at=? WHERE id=?').run(
      changes.displayName?.trim() ?? null,
      changes.status ?? null,
      at,
      id,
    );
    if (changes.permissions && target.role === 'secretary') {
      // Explicit deny rows are required: hasPermission() falls back to the
      // secretary defaults when no row exists, so deleting the rows would
      // re-grant every permission the admin just unchecked.
      db.prepare('DELETE FROM user_permissions WHERE user_id=?').run(id);
      const allowed = new Set(changes.permissions.filter((key) => isPermissionKey(key) && !ADMIN_ONLY_KEYS.includes(key)));
      const insert = db.prepare('INSERT INTO user_permissions (user_id, permission_key, allowed) VALUES (?,?,?)');
      for (const key of PERMISSION_KEYS) {
        if (ADMIN_ONLY_KEYS.includes(key)) continue;
        insert.run(id, key, allowed.has(key) ? 1 : 0);
      }
    }
    writeLog(db, {
      action: 'users.update',
      entity: 'users',
      entityId: id,
      details: { changes: { ...changes, permissions: changes.permissions ? 'updated' : undefined } },
      userId: actor.id,
      at,
    });
  })();
}

export async function resetPin(db: DB, actor: SessionUser, id: number, pin: string, now: Date): Promise<void> {
  if (!hasPermission(db, actor, 'users.manage')) throw new Error('FORBIDDEN:users.manage');
  const target = db.prepare("SELECT * FROM users WHERE id=? AND role='secretary'").get(id) as Row | undefined;
  if (!target) throw new Error('NOT_FOUND:user');
  assertValidPin(pin, 4);
  await assertPinUnique(db, pin, id);
  const pinHash = await hashSecret(pin);
  db.transaction(() => {
    db.prepare('UPDATE users SET pin_hash=?, pin_length=?, updated_at=? WHERE id=?').run(pinHash, pin.length, toLocalISO(now), id);
    writeLog(db, { action: 'users.resetPin', entity: 'users', entityId: id, details: {}, userId: actor.id, at: toLocalISO(now) });
  })();
}

export async function resetPassword(db: DB, actor: SessionUser, id: number, password: string, now: Date): Promise<void> {
  if (!hasPermission(db, actor, 'users.manage')) throw new Error('FORBIDDEN:users.manage');
  const target = db.prepare("SELECT * FROM users WHERE id=? AND role='admin'").get(id) as Row | undefined;
  if (!target) throw new Error('NOT_FOUND:user');
  if (password.length < 6) throw new Error('WEAK_PASSWORD');
  const hashValue = await hashSecret(password);
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash=?, updated_at=? WHERE id=?').run(hashValue, toLocalISO(now), id);
    writeLog(db, { action: 'users.resetPassword', entity: 'users', entityId: id, details: {}, userId: actor.id, at: toLocalISO(now) });
  })();
}
