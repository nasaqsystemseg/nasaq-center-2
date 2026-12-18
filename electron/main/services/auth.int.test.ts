import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toLocalISO } from '@shared/domain/time';
import { createFixture, AT, type Fixture } from './test-fixture';
import { AuthService } from './auth';
import { createUser, resetPassword, resetPin, updateUser } from './users';
import { openDatabase, migrate } from '../db/connection';
import { seedDefaults } from '../db/seedDefaults';
import { SettingsService } from './settings';

let f: Fixture;
let auth: AuthService;
let clock: Date;

beforeEach(async () => {
  f = createFixture();
  clock = AT;
  // The fixture stores placeholder hashes; replace them with real Argon2id ones.
  f.db.prepare('UPDATE users SET pin_hash=NULL, pin_length=NULL WHERE id=2').run();
  await resetPassword(f.db, f.admin, 1, 'admin123', AT);
  await resetPin(f.db, f.admin, 2, '1234', AT);
  auth = new AuthService(f.db, f.settings, () => clock);
});

afterEach(() => {
  f.close();
});

describe('auth — first run', () => {
  it('creates the first admin and refuses a second setup', async () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(db);
    const settings = new SettingsService(db, () => AT);
    seedDefaults(db, settings, { now: AT });
    const fresh = new AuthService(db, settings, () => AT);

    expect(fresh.needsSetup()).toBe(true);
    const user = await fresh.createFirstAdmin({ username: 'owner', password: 'secret123', displayName: 'المدير' });
    expect(user.role).toBe('admin');
    expect(fresh.current?.id).toBe(user.id);
    expect(fresh.needsSetup()).toBe(false);
    await expect(
      fresh.createFirstAdmin({ username: 'other', password: 'secret123', displayName: 'آخر' }),
    ).rejects.toThrow('SETUP_ALREADY_DONE');
    db.close();
  });

  it('rejects weak passwords and invalid usernames', async () => {
    const db = openDatabase({ file: ':memory:' });
    migrate(db);
    const settings = new SettingsService(db, () => AT);
    seedDefaults(db, settings, { now: AT });
    const fresh = new AuthService(db, settings, () => AT);
    await expect(fresh.createFirstAdmin({ username: 'ab', password: 'secret123', displayName: 'المدير' })).rejects.toThrow(
      'INVALID_USERNAME',
    );
    await expect(fresh.createFirstAdmin({ username: 'owner', password: '123', displayName: 'المدير' })).rejects.toThrow(
      'WEAK_PASSWORD',
    );
    db.close();
  });
});

describe('auth — login', () => {
  it('logs an admin in and records last login', async () => {
    const user = await auth.loginAdmin('admin', 'admin123');
    expect(user.role).toBe('admin');
    expect(auth.current?.username).toBe('admin');
    expect(auth.status().authenticated).toBe(true);
    const row = f.db.prepare('SELECT last_login_at FROM users WHERE id=1').get() as { last_login_at: string };
    // Owner report 10: stored as the centre's local wall clock, not UTC.
    expect(row.last_login_at).toBe(toLocalISO(AT));
  });

  it('rejects a wrong password and writes an auth.failed log row', async () => {
    await expect(auth.loginAdmin('admin', 'wrong')).rejects.toThrow('INVALID_CREDENTIALS');
    expect(auth.current).toBeNull();
    const count = (f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='auth.failed'").get() as { n: number }).n;
    expect(count).toBe(1);
  });

  it('logs a secretary in with the PIN and rejects a wrong PIN', async () => {
    const user = await auth.loginPin('1234');
    expect(user.role).toBe('secretary');
    expect(auth.current?.id).toBe(2);
    auth.logout();
    await expect(auth.loginPin('9999')).rejects.toThrow('INVALID_CREDENTIALS');
  });

  it('does not allow a disabled user to log in', async () => {
    updateUser(f.db, f.admin, 2, { status: 'disabled' }, AT);
    await expect(auth.loginPin('1234')).rejects.toThrow('INVALID_CREDENTIALS');
  });

  it('keeps the last active admin from being disabled', () => {
    expect(() => updateUser(f.db, f.admin, 1, { status: 'disabled' }, AT)).toThrow('LAST_ADMIN');
  });

  it('enforces unique PINs across active secretaries', async () => {
    await expect(
      createUser(f.db, f.admin, { username: 'sec2', displayName: 'سكرتير 2', role: 'secretary', pin: '1234' }, AT),
    ).rejects.toThrow('PIN_TAKEN');
    const second = await createUser(
      f.db,
      f.admin,
      { username: 'sec2', displayName: 'سكرتير 2', role: 'secretary', pin: '5678' },
      AT,
    );
    expect(second.role).toBe('secretary');
  });
});

describe('auth — lockout and idle lock', () => {
  it('locks for one minute after five failures and doubles to two minutes at ten', async () => {
    for (let i = 0; i < 5; i++) {
      await expect(auth.loginPin('9999')).rejects.toThrow('INVALID_CREDENTIALS');
    }
    let status = auth.status();
    expect(status.lockoutSeconds).toBe(60);
    expect(status.lockoutUntil).not.toBeNull();
    await expect(auth.loginPin('1234')).rejects.toThrow('LOCKED_OUT');

    clock = new Date(AT.getTime() + 61_000);
    for (let i = 0; i < 5; i++) {
      await expect(auth.loginPin('9999')).rejects.toThrow('INVALID_CREDENTIALS');
    }
    status = auth.status();
    expect(status.lockoutSeconds).toBe(120);

    clock = new Date(AT.getTime() + 61_000 + 121_000);
    const user = await auth.loginPin('1234');
    expect(user.id).toBe(2);
    expect(auth.status().lockoutSeconds).toBe(0);
  });

  it('auto-locks after the configured idle period and keeps the session', async () => {
    auth.current = f.admin;
    f.settings.update({ 'general.idleLockMinutes': 15 }, 1);
    auth.lastActivity = Date.now() - 16 * 60_000;
    expect(auth.shouldAutoLock()).toBe(true);

    auth.lock();
    const status = auth.status();
    expect(status.locked).toBe(true);
    expect(status.authenticated).toBe(true);
    expect(status.user?.id).toBe(1);

    const unlocked = await auth.unlockWithAdmin('admin', 'admin123');
    expect(unlocked.id).toBe(1);
    expect(auth.locked).toBe(false);
  });

  it('does not auto-lock a fresh session', () => {
    auth.current = f.admin;
    auth.lastActivity = Date.now();
    expect(auth.shouldAutoLock()).toBe(false);
  });
});

describe('auth — after-hours unlock (T-107)', () => {
  it('verifies any active admin password and grants a 15-minute window', async () => {
    expect(await auth.verifyAnyAdminPassword('admin123')).toBe(true);
    expect(await auth.verifyAnyAdminPassword('wrong')).toBe(false);
    expect(auth.isAfterHoursUnlocked()).toBe(false);

    expect(await auth.unlockAfterHours('wrong')).toBe(false);
    expect(auth.isAfterHoursUnlocked()).toBe(false);

    expect(await auth.unlockAfterHours('admin123')).toBe(true);
    expect(auth.isAfterHoursUnlocked()).toBe(true);

    clock = new Date(AT.getTime() + 16 * 60_000);
    expect(auth.isAfterHoursUnlocked()).toBe(false);
  });
});
