import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { effectivePermissions, hasPermission, permissionMatrix } from './permissions';
import { updateUser } from './users';
import { ADMIN_ONLY_KEYS, SECRETARY_DEFAULTS } from '../../../shared/permissions';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('permissions — role matrix', () => {
  it('grants the admin every key', () => {
    const matrix = permissionMatrix(f.db, f.admin);
    expect(matrix.every((row) => row.allowed)).toBe(true);
    expect(matrix.length).toBeGreaterThan(40);
  });

  it('applies the secretary defaults and never the admin-only keys', () => {
    const matrix = new Map(permissionMatrix(f.db, f.secretary).map((row) => [row.key, row.allowed]));
    for (const key of SECRETARY_DEFAULTS) expect(matrix.get(key), key).toBe(true);
    for (const key of ADMIN_ONLY_KEYS) expect(matrix.get(key), key).toBe(false);
    expect(matrix.get('money_view')).toBe(false);
    expect(matrix.get('phone_view')).toBe(false);
    expect(matrix.get('payments.cancel')).toBe(false);
    expect(matrix.get('data.reset')).toBe(false);
    // Follow-ups have their own keys: a secretary enters and corrects scores
    // but never creates a new follow-up list (FEATURE-FOLLOWUPS, decision 4).
    expect(matrix.get('followups.view')).toBe(true);
    expect(matrix.get('followups.enter')).toBe(true);
    expect(matrix.get('followups.edit')).toBe(true);
    expect(matrix.get('followups.create')).toBe(false);
  });

  it('honours explicit per-user grants and denials', () => {
    updateUser(f.db, f.admin, 2, { permissions: ['page.dashboard', 'page.students', 'money_view', 'phone_view'] }, AT);
    expect(hasPermission(f.db, f.secretary, 'money_view')).toBe(true);
    expect(hasPermission(f.db, f.secretary, 'phone_view')).toBe(true);
    expect(hasPermission(f.db, f.secretary, 'page.students')).toBe(true);
    expect(hasPermission(f.db, f.secretary, 'page.collection')).toBe(false);
    expect(effectivePermissions(f.db, f.secretary)).not.toContain('page.collection');
  });

  it('refuses to grant an admin-only key even when the row is forced into the DB', () => {
    f.db.prepare('INSERT INTO user_permissions (user_id, permission_key, allowed) VALUES (2, ?, 1)').run('data.reset');
    expect(hasPermission(f.db, f.secretary, 'data.reset')).toBe(false);
    expect(hasPermission(f.db, f.secretary, 'page.settings')).toBe(false);
  });

  it('returns false for unknown keys and anonymous users', () => {
    expect(hasPermission(f.db, f.secretary, 'not.a.key')).toBe(false);
    expect(hasPermission(f.db, null, 'page.dashboard')).toBe(false);
    expect(effectivePermissions(f.db, f.secretary).length).toBeGreaterThan(10);
  });
});
