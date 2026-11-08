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

function formatDeviceId(deviceId: string): string {
  return (deviceId.toUpperCase().match(/.{1,4}/g) ?? []).join(' ');
}

export class LicenseService {
  readonly deviceId: string;

  constructor(
    private readonly db: DB,
    private readonly now: () => Date = () => new Date(),
    deviceId?: string,
  ) {
    this.deviceId = deviceId ?? getDeviceId();
  }

  private latest(): { activation_key: string; issued_at: string | null; expires_at: string | null; status: string } | undefined {
    return this.db
      .prepare('SELECT activation_key, issued_at, expires_at, status FROM licenses ORDER BY id DESC LIMIT 1')
      .get() as { activation_key: string; issued_at: string | null; expires_at: string | null; status: string } | undefined;
  }

  status(): LicenseState {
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
    let check = checkLicenseKey(row.activation_key, this.deviceId, this.now());
    // Backwards clock detection: last seen is persisted on every check.
    const lastSeenRaw = (this.db.prepare("SELECT value FROM meta WHERE key='license.lastSeen'").get() as { value: string } | undefined)?.value;
    const now = this.now();
    if (lastSeenRaw) {
      const lastSeen = new Date(lastSeenRaw);
      if (!Number.isNaN(lastSeen.getTime()) && now.getTime() < lastSeen.getTime() - 5 * 60_000) {
        check = { ...check, status: 'invalid', failure: 'CLOCK_ROLLBACK', readOnly: true };
      }
    }
    if (!lastSeenRaw || now.toISOString() > lastSeenRaw) {
      this.db
        .prepare("INSERT INTO meta (key,value) VALUES ('license.lastSeen',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(now.toISOString());
    }
    this.db.prepare('UPDATE licenses SET last_check_at=?, status=? WHERE id=(SELECT MAX(id) FROM licenses)').run(now.toISOString(), check.status);
    return {
      ...check,
      deviceId: this.deviceId,
      deviceIdFormatted: formatDeviceId(this.deviceId),
      activatedAt: row.issued_at,
      key: row.activation_key,
    };
  }

  activate(rawKey: string, userId: number | null): LicenseState {
    const key = rawKey.trim();
    const check = checkLicenseKey(key, this.deviceId, this.now());
    if (check.status === 'invalid') {
      const error = new Error(check.failure ?? 'INVALID_SIGNATURE');
      throw error;
    }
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
    return this.status();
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
