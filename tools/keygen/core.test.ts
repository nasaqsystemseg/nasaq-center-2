import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLicenseKey } from '../../electron/main/license/verify';
import { createEncryptedKeyFile as createScriptKeyFile } from '../../scripts/lib/key-file';
import {
  APP_LICENSE_PUBLIC_KEY_B64,
  APP_LICENSE_PUBLIC_KEY_FINGERPRINT,
  assertKeyPairMatchesBuild,
  keyPairMatchesBuild,
  createEncryptedKeyFile,
  dateFromDay,
  dayNumber,
  decryptKeyFile,
  expiryDayFromDate,
  formatDeviceId,
  generateActivationKey,
  keyStatus,
  normalizeDeviceId,
  parseImportedKeyFile,
  verifyActivationKey,
} from './core';

const DEVICE = '0123456789abcdef01234567';
const OTHER_DEVICE = 'fedcba9876543210fedcba98';
const NOW = new Date('2026-05-24T10:00:00Z');

describe('keygen core — build pairing (B-022)', () => {
  it('accepts only the public key embedded in the app', () => {
    const { file, material } = createEncryptedKeyFile('a-strong-passphrase');
    expect(keyPairMatchesBuild(APP_LICENSE_PUBLIC_KEY_B64)).toBe(true);
    expect(keyPairMatchesBuild(` ${APP_LICENSE_PUBLIC_KEY_B64} `)).toBe(true);
    expect(keyPairMatchesBuild(file.publicKey)).toBe(false);
    expect(keyPairMatchesBuild(material.publicKeyB64)).toBe(false);
    expect(() => assertKeyPairMatchesBuild(file.publicKey)).toThrow('KEY_PAIR_NOT_FOR_BUILD');
    expect(() => assertKeyPairMatchesBuild(APP_LICENSE_PUBLIC_KEY_B64)).not.toThrow();
  });

  it('prints a stable fingerprint of the build key', () => {
    expect(APP_LICENSE_PUBLIC_KEY_FINGERPRINT).toBe('F927B2B9BA968C77');
  });
});

describe('keygen core — encryption', () => {
  it('round-trips a passphrase-protected private key', () => {
    const { file, material } = createEncryptedKeyFile('a-strong-passphrase');
    const restored = decryptKeyFile(file, 'a-strong-passphrase');
    expect(restored.publicKeyB64).toBe(material.publicKeyB64);
    expect(() => decryptKeyFile(file, 'wrong-passphrase')).toThrow('WRONG_PASSPHRASE');
  });

  it('reads a key file produced by the offline scripts (T-110)', () => {
    const { file, publicKeyB64 } = createScriptKeyFile('a-strong-passphrase');
    const material = decryptKeyFile(file, 'a-strong-passphrase');
    expect(material.publicKeyB64).toBe(publicKeyB64);
  });

  it('ships no private key or key folder in the repository (T-110)', () => {
    const keyFile = path.join(process.cwd(), 'tools/keygen/keys/private-key.enc.json');
    expect(fs.existsSync(keyFile)).toBe(false);
    const keyDir = path.join(process.cwd(), 'tools/keygen/keys');
    const leftovers = fs.existsSync(keyDir) ? fs.readdirSync(keyDir).filter((name) => name.endsWith('.json')) : [];
    expect(leftovers).toEqual([]);
  });
});

describe('keygen core — activation keys', () => {
  it('produces a key accepted for the right device and rejected for another', () => {
    const { material } = createEncryptedKeyFile('a-strong-passphrase');
    const issuedDay = dayNumber(NOW);
    const key = generateActivationKey(material.privateKey, {
      deviceId: formatDeviceId(DEVICE),
      issuedDay,
      expiryDay: issuedDay + 365,
      keyId: 7,
    });

    const accepted = checkLicenseKey(key, DEVICE, NOW, material.publicKey);
    expect(accepted.status).toBe('active');
    expect(accepted.payload?.deviceId).toBe(DEVICE);
    expect(accepted.payload?.keyId).toBe(7);

    const rejected = checkLicenseKey(key, OTHER_DEVICE, NOW, material.publicKey);
    expect(rejected.status).toBe('invalid');
    expect(rejected.failure).toBe('DEVICE_MISMATCH');

    const payload = verifyActivationKey(key, material.publicKey);
    expect(payload.expiryDay).toBe(issuedDay + 365);
  });

  it('rejects malformed device ids and past expiry dates', () => {
    const { material } = createEncryptedKeyFile('a-strong-passphrase');
    expect(() =>
      generateActivationKey(material.privateKey, { deviceId: '123', issuedDay: 1, expiryDay: 2, keyId: 1 }),
    ).toThrow('INVALID_DEVICE_ID');
    expect(() =>
      generateActivationKey(material.privateKey, { deviceId: DEVICE, issuedDay: 10, expiryDay: 10, keyId: 1 }),
    ).toThrow('INVALID_EXPIRY');
    expect(normalizeDeviceId('0123-4567 89ab-cdef-0123-4567')).toBe(DEVICE);
    expect(normalizeDeviceId('zzzz')).toBeNull();
  });

  it('converts manual dates to the inclusive expiry day', () => {
    const day = expiryDayFromDate('2026-06-01');
    expect(dateFromDay(day)).toBe('2026-06-01');
    expect(() => expiryDayFromDate('01/06/2026')).toThrow('INVALID_DATE');
  });
});

describe('keygen core — status colours', () => {
  const at = new Date('2026-05-24T10:00:00Z');
  it('uses the 15/7 day thresholds', () => {
    expect(keyStatus('2026-07-01', at).status).toBe('active');
    expect(keyStatus('2026-06-05', at).status).toBe('expiring_soon');
    expect(keyStatus('2026-05-30', at).status).toBe('expiring');
    expect(keyStatus('2026-05-23', at).status).toBe('expired');
  });

  it('reports whole days left and never negative', () => {
    expect(keyStatus('2026-06-01', at).daysLeft).toBe(9);
    expect(keyStatus('2026-05-20', at).daysLeft).toBe(0);
  });
});

describe('keygen core — signatures', () => {
  it('does not accept a tampered payload', () => {
    const { material } = createEncryptedKeyFile('a-strong-passphrase');
    const issuedDay = dayNumber(NOW);
    const key = generateActivationKey(material.privateKey, { deviceId: DEVICE, issuedDay, expiryDay: issuedDay + 30, keyId: 1 });
    const tampered = key.slice(0, 10) + (key[10] === 'A' ? 'B' : 'A') + key.slice(11);
    expect(() => verifyActivationKey(tampered, material.publicKey)).toThrow();
  });

  it('is deterministic only for the same payload', () => {
    const { material } = createEncryptedKeyFile('a-strong-passphrase');
    const issuedDay = dayNumber(NOW);
    const a = generateActivationKey(material.privateKey, { deviceId: DEVICE, issuedDay, expiryDay: issuedDay + 30, keyId: 1 });
    const b = generateActivationKey(material.privateKey, { deviceId: DEVICE, issuedDay, expiryDay: issuedDay + 31, keyId: 2 });
    expect(a).not.toBe(b);
    expect(a.startsWith('NSQ1-')).toBe(true);
  });

  it('keeps the 87-byte payload+signature shape', () => {
    const { material } = createEncryptedKeyFile('a-strong-passphrase');
    const issuedDay = dayNumber(NOW);
    const key = generateActivationKey(material.privateKey, { deviceId: DEVICE, issuedDay, expiryDay: issuedDay + 30, keyId: 1 });
    const body = key.replace(/^NSQ1-/, '').replace(/-/g, '');
    // 87 bytes -> ceil(87*8/5) = 140 base32 chars, grouped by 5 => 28 groups
    expect(body.length).toBe(140);
    expect(key.split('-').length).toBe(29);
  });
});

describe('keygen core — imported key files', () => {
  it('accepts the encrypted file the tool itself writes', () => {
    const { file } = createEncryptedKeyFile('a-strong-passphrase');
    expect(parseImportedKeyFile(JSON.stringify(file)).publicKey).toBe(file.publicKey);
  });

  it('rejects malformed JSON and files without key material', () => {
    expect(() => parseImportedKeyFile('not json')).toThrow('INVALID_KEY_FILE');
    expect(() => parseImportedKeyFile(JSON.stringify({ version: 1, algorithm: 'ed25519' }))).toThrow('INVALID_KEY_FILE');
    expect(() => parseImportedKeyFile(JSON.stringify({ version: 2, algorithm: 'ed25519', ciphertext: 'x', publicKey: 'y' }))).toThrow(
      'INVALID_KEY_FILE',
    );
  });
});
