import { hash as argonHash, verify as argonVerify, Algorithm } from '@node-rs/argon2';
import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { toLocalISO } from '@shared/domain/time';

export interface AuthStatus {
  needsSetup: boolean;
  authenticated: boolean;
  locked: boolean;
  user: SessionUser | null;
  lockoutUntil: string | null;
  lockoutSeconds: number;
  /** Distinct PIN lengths in use; the login screen auto-submits only when unambiguous. */
  pinLengths: number[];
}

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'secretary';
  password_hash: string | null;
  pin_hash: string | null;
  pin_length: number | null;
  status: 'active' | 'disabled';
}

const ARGON_OPTIONS = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashSecret(secret: string): Promise<string> {
  return argonHash(secret, ARGON_OPTIONS);
}

export function verifySecret(hashValue: string, secret: string): Promise<boolean> {
  return argonVerify(hashValue, secret, ARGON_OPTIONS);
}

function toSession(row: UserRow): SessionUser {
  return { id: row.id, username: row.username, displayName: row.display_name, role: row.role };
}

export class AuthService {
  current: SessionUser | null = null;
  locked = false;
  lastActivity = Date.now();

  constructor(
    private readonly db: DB,
    private readonly settings: SettingsService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  needsSetup(): boolean {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND status='active'").get() as { n: number };
    return row.n === 0;
  }

  /** Used by destructive operations (reset, restore) to re-check the acting admin. */
  async verifyAdminPassword(userId: number, password: string): Promise<boolean> {
    const row = this.db
      .prepare("SELECT password_hash FROM users WHERE id=? AND role='admin' AND status='active'")
      .get(userId) as { password_hash: string | null } | undefined;
    if (!row?.password_hash) return false;
    return verifySecret(row.password_hash, password);
  }

  /**
   * Verifies the password of any active admin. Used where a secretary needs a
   * one-off unlock (after-hours write, late-payment attendance override) and no
   * admin is logged in on this device.
   */
  async verifyAnyAdminPassword(password: string): Promise<boolean> {
    if (!password) return false;
    const rows = this.db
      .prepare("SELECT password_hash FROM users WHERE role='admin' AND status='active' AND password_hash IS NOT NULL")
      .all() as { password_hash: string }[];
    for (const row of rows) {
      if (await verifySecret(row.password_hash, password)) return true;
    }
    return false;
  }

  private afterHoursUntil: number | null = null;

  /** In-memory unlock granted with an admin password for the after-hours rule. */
  async unlockAfterHours(password: string): Promise<boolean> {
    if (!(await this.verifyAnyAdminPassword(password))) return false;
    // A 15-minute window is enough for one action and avoids a permanent bypass.
    this.afterHoursUntil = this.now().getTime() + 15 * 60_000;
    return true;
  }

  isAfterHoursUnlocked(): boolean {
    return this.afterHoursUntil != null && this.now().getTime() < this.afterHoursUntil;
  }

  clearAfterHoursUnlock(): void {
    this.afterHoursUntil = null;
  }

  private getMeta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  private setMeta(key: string, value: string): void {
    this.db.prepare('INSERT INTO meta (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
  }

  private failures(kind: 'pin' | 'admin'): number {
    return Number(this.getMeta(`auth.${kind}.failures`) ?? 0);
  }

  private lockUntil(kind: 'pin' | 'admin'): Date | null {
    const raw = this.getMeta(`auth.${kind}.lockUntil`);
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private lockoutInfo(kind: 'pin' | 'admin'): { until: string | null; seconds: number } {
    const until = this.lockUntil(kind);
    if (!until) return { until: null, seconds: 0 };
    const seconds = Math.max(0, Math.ceil((until.getTime() - this.now().getTime()) / 1000));
    return { until: seconds > 0 ? until.toISOString() : null, seconds };
  }

  private recordFailure(kind: 'pin' | 'admin', username: string | null): void {
    const count = this.failures(kind) + 1;
    this.setMeta(`auth.${kind}.failures`, String(count));
    if (count % 5 === 0) {
      const level = Math.floor(count / 5);
      const seconds = Math.min(60 * 2 ** (level - 1), 15 * 60);
      this.setMeta(`auth.${kind}.lockUntil`, new Date(this.now().getTime() + seconds * 1000).toISOString());
    }
    writeLog(this.db, {
      action: 'auth.failed',
      entity: 'auth',
      entityId: username,
      details: { kind, failures: count },
      userId: null,
      at: toLocalISO(this.now()),
    });
  }

  private clearFailures(kind: 'pin' | 'admin'): void {
    this.setMeta(`auth.${kind}.failures`, '0');
    this.db.prepare('DELETE FROM meta WHERE key=?').run(`auth.${kind}.lockUntil`);
  }

  status(): AuthStatus {
    const pin = this.lockoutInfo('pin');
    const admin = this.lockoutInfo('admin');
    const active = pin.seconds > 0 ? pin : admin.seconds > 0 ? admin : { until: null, seconds: 0 };
    const lengths = this.db
      .prepare("SELECT DISTINCT pin_length AS n FROM users WHERE role='secretary' AND status='active' AND pin_hash IS NOT NULL")
      .all() as { n: number | null }[];
    return {
      needsSetup: this.needsSetup(),
      authenticated: !!this.current,
      locked: this.locked,
      user: this.current,
      lockoutUntil: active.until,
      lockoutSeconds: active.seconds,
      pinLengths: lengths.map((l) => Number(l.n)).filter((n) => n >= 4 && n <= 6),
    };
  }

  async createFirstAdmin(input: { username: string; password: string; displayName: string }): Promise<SessionUser> {
    if (!this.needsSetup()) throw new Error('SETUP_ALREADY_DONE');
    const username = input.username.trim();
    const password = input.password;
    const displayName = input.displayName.trim();
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) throw new Error('INVALID_USERNAME');
    if (password.length < 6) throw new Error('WEAK_PASSWORD');
    if (displayName.length < 2) throw new Error('INVALID_DISPLAY_NAME');
    const at = toLocalISO(this.now());
    const passwordHash = await hashSecret(password);
    const result = this.db
      .prepare(
        `INSERT INTO users (username, display_name, role, password_hash, status, created_at, updated_at)
         VALUES (?,?, 'admin', ?, 'active', ?, ?)`,
      )
      .run(username, displayName, passwordHash, at, at);
    const id = Number(result.lastInsertRowid);
    writeLog(this.db, {
      action: 'auth.createFirstAdmin',
      entity: 'users',
      entityId: id,
      details: { username },
      userId: id,
      at,
    });
    const row = this.db.prepare('SELECT * FROM users WHERE id=?').get(id) as UserRow;
    this.current = toSession(row);
    this.locked = false;
    this.lastActivity = Date.now();
    return this.current;
  }

  async loginAdmin(username: string, password: string): Promise<SessionUser> {
    const lock = this.lockoutInfo('admin');
    if (lock.seconds > 0) throw new Error('LOCKED_OUT');
    const row = this.db.prepare("SELECT * FROM users WHERE username=? AND role='admin'").get(username.trim()) as UserRow | undefined;
    const ok = row && row.status === 'active' && row.password_hash ? await verifySecret(row.password_hash, password) : false;
    if (!row || !ok) {
      this.recordFailure('admin', username);
      throw new Error('INVALID_CREDENTIALS');
    }
    this.clearFailures('admin');
    this.current = toSession(row);
    this.locked = false;
    this.lastActivity = Date.now();
    const at = toLocalISO(this.now());
    this.db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(at, row.id);
    writeLog(this.db, { action: 'auth.login', entity: 'users', entityId: row.id, details: { role: 'admin' }, userId: row.id, at });
    return this.current;
  }

  async loginPin(pin: string): Promise<SessionUser> {
    const lock = this.lockoutInfo('pin');
    if (lock.seconds > 0) throw new Error('LOCKED_OUT');
    if (!/^\d{4,6}$/.test(pin)) {
      this.recordFailure('pin', null);
      throw new Error('INVALID_CREDENTIALS');
    }
    const rows = this.db.prepare("SELECT * FROM users WHERE role='secretary' AND status='active' AND pin_hash IS NOT NULL").all() as UserRow[];
    let matched: UserRow | null = null;
    for (const row of rows) {
      if ((row.pin_length ?? pin.length) !== pin.length) continue;
      if (row.pin_hash && (await verifySecret(row.pin_hash, pin))) {
        matched = row;
        break;
      }
    }
    if (!matched) {
      this.recordFailure('pin', null);
      throw new Error('INVALID_CREDENTIALS');
    }
    this.clearFailures('pin');
    this.current = toSession(matched);
    this.locked = false;
    this.lastActivity = Date.now();
    const at = toLocalISO(this.now());
    this.db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(at, matched.id);
    writeLog(this.db, { action: 'auth.login', entity: 'users', entityId: matched.id, details: { role: 'secretary' }, userId: matched.id, at });
    return this.current;
  }

  async unlockWithPin(pin: string): Promise<SessionUser> {
    const user = this.current;
    if (!user) throw new Error('NOT_AUTHENTICATED');
    if (user.role !== 'secretary') throw new Error('WRONG_UNLOCK_METHOD');
    this.current = null; // validate through the normal path
    try {
      const next = await this.loginPin(pin);
      if (next.id !== user.id) {
        this.current = user;
        throw new Error('WRONG_USER');
      }
      return next;
    } catch (error) {
      this.current = user;
      throw error;
    }
  }

  async unlockWithAdmin(username: string, password: string): Promise<SessionUser> {
    const user = this.current;
    if (!user) throw new Error('NOT_AUTHENTICATED');
    if (user.role !== 'admin') throw new Error('WRONG_UNLOCK_METHOD');
    this.current = null;
    try {
      const next = await this.loginAdmin(username, password);
      if (next.id !== user.id) {
        this.current = user;
        throw new Error('WRONG_USER');
      }
      return next;
    } catch (error) {
      this.current = user;
      throw error;
    }
  }

  logout(): void {
    const user = this.current;
    if (user) {
      writeLog(this.db, {
        action: 'auth.logout',
        entity: 'users',
        entityId: user.id,
        details: {},
        userId: user.id,
        at: toLocalISO(this.now()),
      });
    }
    this.current = null;
    this.locked = false;
  }

  lock(): void {
    if (!this.current) return;
    this.locked = true;
  }

  touch(): void {
    this.lastActivity = Date.now();
  }

  shouldAutoLock(): boolean {
    if (!this.current || this.locked) return false;
    const minutes = this.settings.getNumber('general.idleLockMinutes');
    return Date.now() - this.lastActivity >= minutes * 60_000;
  }
}

export function listActiveUsers(db: DB): { id: number; displayName: string; role: string }[] {
  return (db.prepare("SELECT id, display_name AS displayName, role FROM users WHERE status='active' ORDER BY role, id").all() as {
    id: number;
    displayName: string;
    role: string;
  }[]);
}
