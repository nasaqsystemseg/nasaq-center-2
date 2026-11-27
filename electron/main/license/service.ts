import type { DB } from '../db/connection';
import { checkLicenseKey, type LicenseCheck, type LicenseStatus } from './verify';
import { getDeviceId } from './device';
import { writeLog } from '../services/logs';

export interface LicenseState extends LicenseCheck {
  deviceId: string;
  deviceIdFormatted: string;
  activatedAt: string | null;
  key: string | null;
}

interface LicenseRow {
  activation_key: string;
  issued_at: string | null;
  expires_at: string | null;
  status: string;
  last_check_at: string | null;
}

/** The licence gate runs on every IPC call; verification is recomputed at most this often. */
const STATUS_TTL_MS = 30_000;
/** `license.lastSeen` only needs minute resolution to detect a backwards clock. */
const LAST_SEEN_WRITE_MS = 60_000;
/** `licenses.last_check_at` is diagnostic metadata, not an audit trail. */
const LAST_CHECK_WRITE_MS = 3_600_000;

function formatDeviceId(deviceId: string): string {
  return (deviceId.toUpperCase().match(/.{1,4}/g) ?? []).join(' ');
}

export class LicenseService {
  readonly deviceId: string;
  private cache: { at: number; state: LicenseState } | null = null;

  constructor(
    private readonly db: DB,
    private readonly now: () => Date = () => new Date(),
    deviceId?: string,
  ) {
    this.deviceId = deviceId ?? getDeviceId();
  }

  private latest(): LicenseRow | undefined {
    return this.db
      .prepare('SELECT activation_key, issued_at, expires_at, status, last_check_at FROM licenses ORDER BY id DESC LIMIT 1')
      .get() as LicenseRow | undefined;
  }

  private compute(now: Date): LicenseState {
    const row = this.latest();
    if (!row) {
      return {
        status: 'not_activated',
        readOnly: true,
        deviceId: this.deviceId,
        deviceIdFormatted: formatDeviceId(this.deviceId),
        activatedAt: null,
        key: null,
      };
    }
    let check = checkLicenseKey(row.activation_key, this.deviceId, now);
    // Backwards clock detection: last seen is persisted on every check.
    const lastSeenRaw = (this.db.prepare("SELECT value FROM meta WHERE key='license.lastSeen'").get() as { value: string } | undefined)?.value;
    if (lastSeenRaw) {
      const lastSeen = new Date(lastSeenRaw);
      if (!Number.isNaN(lastSeen.getTime()) && now.getTime() < lastSeen.getTime() - 5 * 60_000) {
        check = { ...check, status: 'invalid', failure: 'CLOCK_ROLLBACK', readOnly: true };
      }
    }
    const lastSeenMs = lastSeenRaw ? new Date(lastSeenRaw).getTime() : Number.NaN;
    const shouldPersistLastSeen = !Number.isFinite(lastSeenMs) || now.getTime() - lastSeenMs >= LAST_SEEN_WRITE_MS;
    if (shouldPersistLastSeen && (!lastSeenRaw || now.toISOString() > lastSeenRaw)) {
      this.db
        .prepare("INSERT INTO meta (key,value) VALUES ('license.lastSeen',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(now.toISOString());
    }
    const lastCheckMs = row.last_check_at ? new Date(row.last_check_at).getTime() : Number.NaN;
    const statusChanged = row.status !== check.status;
    if (statusChanged || !Number.isFinite(lastCheckMs) || now.getTime() - lastCheckMs >= LAST_CHECK_WRITE_MS) {
      this.db.prepare('UPDATE licenses SET last_check_at=?, status=? WHERE id=(SELECT MAX(id) FROM licenses)').run(now.toISOString(), check.status);
    }
    return {
      ...check,
      deviceId: this.deviceId,
      deviceIdFormatted: formatDeviceId(this.deviceId),
      activatedAt: row.issued_at,
      key: row.activation_key,
    };
  }

  /**
   * Cached for {@link STATUS_TTL_MS}. Any clock movement is recomputed (a rolled
   * back clock must be caught immediately), and `activate` invalidates the cache.
   */
  status(force = false): LicenseState {
    const now = this.now();
    if (!force && this.cache && now.getTime() >= this.cache.at && now.getTime() - this.cache.at < STATUS_TTL_MS) {
      return this.cache.state;
    }
    const state = this.compute(now);
    this.cache = { at: now.getTime(), state };
    return state;
  }

  activate(rawKey: string, userId: number | null): LicenseState {
    const key = rawKey.trim();
    const check = checkLicenseKey(key, this.deviceId, this.now());
    if (check.status === 'invalid') {
      const error = new Error(check.failure ?? 'INVALID_SIGNATURE');
      throw error;
    }
    // An expired key must never replace a working licence with a read-only one (B-023).
    if (check.status === 'expired') throw new Error('EXPIRED');
    const at = this.now().toISOString();
    const issued = check.issuedAt ?? at;
    const expires = check.expiresAt ?? at;
    this.db
      .prepare(
        `INSERT INTO licenses (device_id, activation_key, issued_at, expires_at, status, last_check_at)
         VALUES (?,?,?,?,?,?)`,
      )
      .run(this.deviceId, key, issued, expires, check.status, at);
    writeLog(this.db, {
      action: 'license.activate',
      entity: 'licenses',
      entityId: null,
      details: { expires, status: check.status },
      userId,
      at,
    });
    this.cache = null;
    return this.status(true);
  }

  isReadOnly(): boolean {
    const s = this.status();
    return s.status === 'expired' || s.status === 'invalid';
  }

  /** For System Info and settings: last activation metadata without re-verification side effects. */
  summary(): { status: LicenseStatus; expiresAt: string | null; activatedAt: string | null; daysLeft: number } {
    const s = this.status();
    return { status: s.status, expiresAt: s.expiresAt ?? null, activatedAt: s.activatedAt, daysLeft: s.daysLeft ?? 0 };
  }
}
