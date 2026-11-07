import { beforeEach, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type DB } from '../db/connection';
import { createUser, updateUser } from './users';
import { hasPermission, type SessionUser } from './permissions';
import { SECRETARY_DEFAULTS } from '../../../shared/permissions';

const AT = new Date('2026-01-04T10:00:00.000Z');
const ADMIN: SessionUser = { id: 1, username: 'admin', displayName: 'المدير', role: 'admin' };

let db: DB;

function insertSecretary(username: string): number {
  const result = db
    .prepare(
      `INSERT INTO users (username, display_name, role, pin_hash, pin_length, status, created_at, updated_at)
       VALUES (?, 'سكرتير اختبار', 'secretary', 'hash', 4, 'active', ?, ?)`,
    )
    .run(username, AT.toISOString(), AT.toISOString());
  return Number(result.lastInsertRowid);
}

function permissionRows(userId: number): { permission_key: string; allowed: number }[] {
  return db
    .prepare('SELECT permission_key, allowed FROM user_permissions WHERE user_id=? ORDER BY permission_key')
    .all(userId) as { permission_key: string; allowed: number }[];
}

beforeEach(() => {
  db = openDatabase({ file: ':memory:' });
  migrate(db);
  db.prepare(
    `INSERT INTO users (id, username, display_name, role, password_hash, status, created_at, updated_at)
     VALUES (1, 'admin', 'المدير', 'admin', 'hash', 'active', ?, ?)`,
  ).run(AT.toISOString(), AT.toISOString());
});

describe('users.update — permission revocation', () => {
  it('revokes a secretary-default permission that is unchecked', () => {
    const id = insertSecretary('secretary1');
    const secretary: SessionUser = { id, username: 'secretary1', displayName: 'سكرتير اختبار', role: 'secretary' };

    // Defaults grant page.students before any override exists.
    expect(hasPermission(db, secretary, 'page.students')).toBe(true);

    updateUser(db, ADMIN, id, { permissions: ['page.dashboard', 'attendance.register'] }, AT);

    expect(hasPermission(db, secretary, 'page.students')).toBe(false);
    expect(hasPermission(db, secretary, 'page.dashboard')).toBe(true);
    expect(hasPermission(db, secretary, 'attendance.register')).toBe(true);
  });

  it('persists an explicit deny row for every grantable key', () => {
    const id = insertSecretary('secretary2');
    updateUser(db, ADMIN, id, { permissions: ['page.dashboard'] }, AT);

    const rows = permissionRows(id);
    expect(rows.length).toBeGreaterThan(30);
    const students = rows.find((row) => row.permission_key === 'page.students');
    expect(students?.allowed).toBe(0);
    const dashboard = rows.find((row) => row.permission_key === 'page.dashboard');
    expect(dashboard?.allowed).toBe(1);
    // Admin-only keys are never stored for secretaries.
    expect(rows.some((row) => row.permission_key === 'settings.manage')).toBe(false);
  });

  it('grants a non-default permission when explicitly checked', () => {
    const id = insertSecretary('secretary3');
    const secretary: SessionUser = { id, username: 'secretary3', displayName: 'سكرتير اختبار', role: 'secretary' };
    expect(hasPermission(db, secretary, 'page.reports')).toBe(false);

    updateUser(db, ADMIN, id, { permissions: [...SECRETARY_DEFAULTS, 'page.reports'] }, AT);

    expect(hasPermission(db, secretary, 'page.reports')).toBe(true);
  });

  it('writes the audit log in the same transaction', () => {
    const id = insertSecretary('secretary4');
    updateUser(db, ADMIN, id, { displayName: 'اسم جديد', permissions: ['page.dashboard'] }, AT);

    const log = db.prepare("SELECT action, entity, entity_id FROM logs WHERE action='users.update'").get() as
      | { action: string; entity: string; entity_id: string }
      | undefined;
    expect(log).toBeTruthy();
    expect(log?.entity_id).toBe(String(id));
    expect((db.prepare('SELECT display_name FROM users WHERE id=?').get(id) as { display_name: string }).display_name).toBe('اسم جديد');
  });

  it('refuses to disable the last active admin', () => {
    expect(() => updateUser(db, ADMIN, 1, { status: 'disabled' }, AT)).toThrow('LAST_ADMIN');
  });
});

describe('users.create — explicit permissions', () => {
  it('does not fall back to defaults when a permission list is supplied', async () => {
    const user = await createUser(
      db,
      ADMIN,
      {
        username: 'newsec',
        displayName: 'سكرتير جديد',
        role: 'secretary',
        pin: '4321',
        pinLength: 4,
        permissions: ['page.dashboard'],
      },
      AT,
    );
    const session: SessionUser = { id: user.id, username: user.username, displayName: user.displayName, role: 'secretary' };

    expect(hasPermission(db, session, 'page.dashboard')).toBe(true);
    expect(hasPermission(db, session, 'page.students')).toBe(false);
    expect(permissionRows(user.id).length).toBeGreaterThan(30);
  });
});
