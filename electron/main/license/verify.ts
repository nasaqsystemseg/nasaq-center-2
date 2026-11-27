import crypto from 'node:crypto';
import {
  GRACE_DAYS,
  dayToDate,
  parseLicenseKey,
  type LicensePayload,
} from '../../../shared/licenseFormat';
import { LICENSE_PUBLIC_KEY_B64 } from './publicKey';

export type LicenseStatus = 'not_activated' | 'active' | 'grace' | 'expired' | 'invalid';
export type LicenseFailure =
  | 'MALFORMED_KEY'
  | 'INVALID_SIGNATURE'
  | 'DEVICE_MISMATCH'
  | 'EXPIRED'
  | 'UNSUPPORTED_VERSION'
  | 'CLOCK_ROLLBACK';

export interface LicenseCheck {
  status: LicenseStatus;
  failure?: LicenseFailure;
  payload?: LicensePayload;
  issuedAt?: string;
  expiresAt?: string;
  graceEndsAt?: string;
  /** Whole days until the paid period ends (excludes the grace window). */
  daysLeft?: number;
  /** Whole days until the read-only fallback starts. */
  graceDaysLeft?: number;
  readOnly: boolean;
}

export function getPublicKey(): crypto.KeyObject {
  return crypto.createPublicKey({ key: Buffer.from(LICENSE_PUBLIC_KEY_B64, 'base64'), format: 'der', type: 'spki' });
}

export function verifySignedPayload(payloadBytes: Uint8Array, signature: Uint8Array, publicKey = getPublicKey()): boolean {
  try {
    return crypto.verify(null, payloadBytes, publicKey, signature);
  } catch {
    return false;
  }
}

export function checkLicenseKey(key: string, deviceId: string, now: Date = new Date(), publicKey = getPublicKey()): LicenseCheck {
  let parsed: ReturnType<typeof parseLicenseKey>;
  try {
    parsed = parseLicenseKey(key);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'MALFORMED_KEY';
    return { status: 'invalid', failure: message as LicenseFailure, readOnly: true };
  }
  if (!verifySignedPayload(parsed.payloadBytes, parsed.signature, publicKey)) {
    return { status: 'invalid', failure: 'INVALID_SIGNATURE', readOnly: true };
  }
  const expected = deviceId.replace(/[^0-9a-f]/gi, '').toLowerCase();
  if (parsed.payload.deviceId.toLowerCase() !== expected) {
    return { status: 'invalid', failure: 'DEVICE_MISMATCH', readOnly: true };
  }
  if (parsed.payload.issuedDay > Math.floor(now.getTime() / 86_400_000) + 1) {
    return { status: 'invalid', failure: 'MALFORMED_KEY', readOnly: true };
  }

  const expiry = dayToDate(parsed.payload.expiryDay + 1); // end of expiry day
  const graceEnd = new Date(expiry.getTime() + GRACE_DAYS * 86_400_000);
  // "Days left" must describe the licence itself; measuring to the end of the
  // grace window overstated a one-year key by seven days (B-028).
  const daysLeft = Math.ceil((expiry.getTime() - now.getTime()) / 86_400_000);
  const graceDaysLeft = Math.ceil((graceEnd.getTime() - now.getTime()) / 86_400_000);
  const base = {
    payload: parsed.payload,
    issuedAt: dayToDate(parsed.payload.issuedDay).toISOString(),
    expiresAt: expiry.toISOString(),
    graceEndsAt: graceEnd.toISOString(),
    daysLeft: Math.max(0, daysLeft),
    graceDaysLeft: Math.max(0, graceDaysLeft),
  };
  if (now > graceEnd) return { ...base, status: 'expired', failure: 'EXPIRED', readOnly: true };
  if (now > expiry) return { ...base, status: 'grace', readOnly: false };
  return { ...base, status: 'active', readOnly: false };
}
