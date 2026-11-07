import type { DB } from '../db/connection';
import { ADMIN_ONLY_KEYS, PERMISSION_KEYS, SECRETARY_DEFAULTS, type PermissionKey } from '../../../shared/permissions';

export interface SessionUser {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'secretary';
}

const KEY_SET = new Set<string>(PERMISSION_KEYS);
const ADMIN_ONLY = new Set<string>(ADMIN_ONLY_KEYS);
const SECRETARY = new Set<string>(SECRETARY_DEFAULTS);

export function isPermissionKey(key: string): key is PermissionKey {
  return KEY_SET.has(key);
}

export function hasPermission(db: DB, user: SessionUser | null, key: PermissionKey | string): boolean {
  if (!user) return false;
  if (!KEY_SET.has(key)) return false;
  if (user.role === 'admin') return true;
  if (ADMIN_ONLY.has(key)) return false;
  const row = db
    .prepare('SELECT allowed FROM user_permissions WHERE user_id = ? AND permission_key = ?')
    .get(user.id, key) as { allowed: number } | undefined;
  if (row) return row.allowed === 1;
  return SECRETARY.has(key);
}

export function effectivePermissions(db: DB, user: SessionUser): PermissionKey[] {
  if (user.role === 'admin') return [...PERMISSION_KEYS];
  return PERMISSION_KEYS.filter((key) => hasPermission(db, user, key));
}

/** Full permission matrix for the users screen: defaults + per-user overrides. */
export function permissionMatrix(db: DB, user: SessionUser): { key: PermissionKey; allowed: boolean; adminOnly: boolean }[] {
  return PERMISSION_KEYS.map((key) => ({
    key,
    allowed: hasPermission(db, user, key),
    adminOnly: ADMIN_ONLY.has(key),
  }));
}

export function assertPermission(db: DB, user: SessionUser | null, key: PermissionKey): void {
  if (!hasPermission(db, user, key)) {
    throw new Error(`FORBIDDEN:${key}`);
  }
}
