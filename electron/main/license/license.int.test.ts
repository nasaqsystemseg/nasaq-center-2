import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, type Fixture } from '../services/test-fixture';
import { checkLicenseKey } from './verify';
import { LicenseService } from './service';
import { LICENSE_PREFIX, formatLicenseKey, parseLicenseKey, base32Decode, base32Encode } from '../../../shared/licenseFormat';
import { createEncryptedKeyFile, dayNumber, generateActivationKey } from '../../../tools/keygen/core';

const DEVICE_ID = '0123456789abcdef01234567';
const OTHER_DEVICE = 'fedcba9876543210fedcba98';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('license — verification', () => {
  it('accepts the development key for the matching device', () => {
    const check = checkLicenseKey(TEST_KEY, DEVICE_ID, LICENSE_NOW);
    expect(check.status).toBe('active');
    expect(check.readOnly).toBe(false);
    expect(check.payload?.deviceId).toBe(DEVICE_ID);
    expect(check.expiresAt).toBeTruthy();
    expect(check.daysLeft).toBeGreaterThan(3000);
  });

  it('rejects a key for another device', () => {
    expect(checkLicenseKey(TEST_KEY, OTHER_DEVICE, LICENSE_NOW)).toMatchObject({ status: 'invalid', failure: 'DEVICE_MISMATCH', readOnly: true });
  });

  it('rejects malformed keys and unsupported versions', () => {
    expect(checkLicenseKey('NSQ1-ABC', DEVICE_ID, LICENSE_NOW)).toMatchObject({ status: 'invalid', failure: 'MALFORMED_KEY' });
    expect(checkLicenseKey('not-a-key', DEVICE_ID, LICENSE_NOW)).toMatchObject({ status: 'invalid', failure: 'MALFORMED_KEY' });

    const parsed = parseLicenseKey(TEST_KEY);
    const payload = new Uint8Array(parsed.payloadBytes);
    payload[0] = 2;
    const unsupported = formatLicenseKey(payload, parsed.signature);
    expect(checkLicenseKey(unsupported, DEVICE_ID, LICENSE_NOW)).toMatchObject({ status: 'invalid', failure: 'UNSUPPORTED_VERSION' });
  });

  it('rejects a tampered payload and a tampered signature', () => {
    const parsed = parseLicenseKey(TEST_KEY);
    const payload = new Uint8Array(parsed.payloadBytes);
    payload[1] = payload[1]! ^ 0xff;
    expect(checkLicenseKey(formatLicenseKey(payload, parsed.signature), DEVICE_ID, LICENSE_NOW)).toMatchObject({
      status: 'invalid',
      failure: 'INVALID_SIGNATURE',
    });

    const signature = new Uint8Array(parsed.signature);
    signature[0] = signature[0]! ^ 0xff;
    expect(checkLicenseKey(formatLicenseKey(parsed.payloadBytes, signature), DEVICE_ID, LICENSE_NOW)).toMatchObject({
      status: 'invalid',
      failure: 'INVALID_SIGNATURE',
    });
  });

  it('moves through grace and expiry using the signed expiry day', () => {
    const check = checkLicenseKey(TEST_KEY, DEVICE_ID, LICENSE_NOW);
    const expiry = new Date(check.expiresAt!);
    const graceEnd = new Date(check.graceEndsAt!);
    expect(checkLicenseKey(TEST_KEY, DEVICE_ID, new Date(expiry.getTime() + 86_400_000))).toMatchObject({
      status: 'grace',
      readOnly: false,
    });
    expect(checkLicenseKey(TEST_KEY, DEVICE_ID, new Date(graceEnd.getTime() + 86_400_000))).toMatchObject({
      status: 'expired',
      failure: 'EXPIRED',
      readOnly: true,
    });
  });

  it('strips a UTF-8 BOM from a pasted key file (B-022)', () => {
    expect(parseLicenseKey(`\uFEFF${TEST_KEY}`).payload.deviceId).toBe(DEVICE_ID);
    expect(checkLicenseKey(`\uFEFF${TEST_KEY}`, DEVICE_ID, LICENSE_NOW).status).toBe('active');
  });

  it('rejects a key signed by a pair other than the build key (B-022)', () => {
    const { material } = createEncryptedKeyFile('a-strong-passphrase');
    const issuedDay = dayNumber(LICENSE_NOW);
    const foreign = generateActivationKey(material.privateKey, {
      deviceId: DEVICE_ID,
      issuedDay,
      expiryDay: issuedDay + 365,
      keyId: 1,
    });
    expect(formatLicenseKey.length).toBeGreaterThan(0);
    expect(checkLicenseKey(foreign, DEVICE_ID, LICENSE_NOW)).toMatchObject({
      status: 'invalid',
      failure: 'INVALID_SIGNATURE',
      readOnly: true,
    });
  });

  it('round-trips the Base32 wire format and strips spaces and dashes', () => {
    expect(TEST_KEY.startsWith(LICENSE_PREFIX)).toBe(true);
    const spaced = `  ${TEST_KEY.replace(/-/g, ' ').toLowerCase()}  `;
    expect(parseLicenseKey(spaced).payload.deviceId).toBe(DEVICE_ID);
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
  });
});

describe('license — service state', () => {
  it('reports not_activated before any key is stored', () => {
    const service = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
    const state = service.status();
    expect(state).toMatchObject({ status: 'not_activated', readOnly: true, deviceId: DEVICE_ID });
    expect(state.deviceIdFormatted).toBe('0123 4567 89AB CDEF 0123 4567');
  });

  it('activates, stores and exposes the license metadata', () => {
    const service = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
    const state = service.activate(TEST_KEY, 1);
    expect(state.status).toBe('active');
    expect(state.expiresAt).toBeTruthy();
    expect(service.isReadOnly()).toBe(false);
    expect(service.summary().daysLeft).toBeGreaterThan(0);
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='license.activate'").get()).toBeTruthy();
  });

  it('refuses to store an invalid key', () => {
    const service = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
    expect(() => service.activate(TEST_KEY, 1)).not.toThrow();
    expect(() => service.activate('NSQ1-ABC', 1)).toThrow('MALFORMED_KEY');
  });

  it('reports days left to expiry, not through the grace window (B-028)', () => {
    const check = checkLicenseKey(TEST_KEY, DEVICE_ID, LICENSE_NOW);
    const expected = Math.ceil((new Date(check.expiresAt!).getTime() - LICENSE_NOW.getTime()) / 86_400_000);
    expect(check.daysLeft).toBe(expected);
    expect(check.graceDaysLeft).toBe(expected + 7);
  });

  it('refuses an expired key instead of replacing a working licence (B-023)', () => {
    const service = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
    service.activate(TEST_KEY, 1);
    const graceEnd = new Date(checkLicenseKey(TEST_KEY, DEVICE_ID, LICENSE_NOW).graceEndsAt!);
    const laterClock = new Date(graceEnd.getTime() + 30 * 86_400_000);
    const later = new LicenseService(f.db, () => laterClock, DEVICE_ID);
    expect(() => later.activate(TEST_KEY, 1)).toThrow('EXPIRED');
    const rows = f.db.prepare('SELECT COUNT(*) AS n FROM licenses').get() as { n: number };
    expect(rows.n).toBe(1);
  });

  it('does not write the licence tables on repeated checks (B-029)', () => {
    const service = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
    service.activate(TEST_KEY, 1);
    service.status();
    const before = f.db.pragma('total_changes', { simple: true }) as number;
    service.status();
    service.status();
    expect(f.db.pragma('total_changes', { simple: true })).toBe(before);
  });

  it('detects a backwards system clock', () => {
    let clock = LICENSE_NOW;
    const service = new LicenseService(f.db, () => clock, DEVICE_ID);
    service.activate(TEST_KEY, 1);
    expect(service.status().status).toBe('active');
    clock = new Date(LICENSE_NOW.getTime() - 10 * 60_000);
    const rolledBack = service.status();
    expect(rolledBack).toMatchObject({ status: 'invalid', failure: 'CLOCK_ROLLBACK', readOnly: true });
  });
});
