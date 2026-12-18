import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';

const RECOVERY_SALT_BYTES = 16;
const RECOVERY_IV_BYTES = 12;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomHex(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function formatRecoveryKey(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return (out.match(/.{1,5}/g) ?? []).join('-');
}

export function decodeRecoveryKey(key: string): Buffer {
  // The alphabet contains digits 2-9; only separators and whitespace may be
  // stripped. Any other character means the key was mistyped, so reject it
  // instead of silently shifting the bit stream (B-015).
  const clean = key.toUpperCase().replace(/[\s-]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('INVALID_RECOVERY_KEY');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

interface StoredKey {
  mode: 'safeStorage' | 'plain';
  data: string;
}

/**
 * The stored key cannot be unwrapped: Windows ties a `safeStorage` value to the
 * installed executable, so any reinstall or update makes an old blob unreadable
 * (B-052). The caller must ask for the one-time recovery key instead of
 * crashing; the data is intact and the recovery file can still unwrap it.
 */
export class KeyUnlockRequiredError extends Error {
  constructor() {
    super('KEY_UNLOCK_REQUIRED');
    this.name = 'KeyUnlockRequiredError';
  }
}

/** Loads the SQLCipher key, generating it (and the one-time recovery key) on first run. */
export function loadOrCreateDatabaseKey(keyFile: string, recoveryFile: string): { key: string; recoveryKey: string | null } {
  if (fs.existsSync(keyFile)) {
    const stored = JSON.parse(fs.readFileSync(keyFile, 'utf8')) as StoredKey;
    if (stored.mode === 'safeStorage') {
      try {
        return { key: safeStorage.decryptString(Buffer.from(stored.data, 'base64')), recoveryKey: null };
      } catch {
        throw new KeyUnlockRequiredError();
      }
    }
    return { key: Buffer.from(stored.data, 'base64').toString('utf8'), recoveryKey: null };
  }

  const key = randomHex(32);
  const recoveryRaw = crypto.randomBytes(32);
  const recoveryKey = formatRecoveryKey(recoveryRaw);
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(key);
    fs.writeFileSync(keyFile, JSON.stringify({ mode: 'safeStorage', data: encrypted.toString('base64') } satisfies StoredKey));
  } else {
    fs.writeFileSync(keyFile, JSON.stringify({ mode: 'plain', data: Buffer.from(key).toString('base64') } satisfies StoredKey));
  }

  const salt = crypto.randomBytes(RECOVERY_SALT_BYTES);
  const iv = crypto.randomBytes(RECOVERY_IV_BYTES);
  const derived = crypto.scryptSync(recoveryRaw, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', derived, iv);
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(key, 'utf8')), cipher.final()]);
  const tag = cipher.getAuthTag();
  fs.writeFileSync(
    recoveryFile,
    JSON.stringify({
      version: 1,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
    }),
  );
  return { key, recoveryKey };
}

/** Persists a database key (used after a cross-device restore adopts the backup's key). */
export function saveDatabaseKey(keyFile: string, key: string): void {
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(key);
    fs.writeFileSync(keyFile, JSON.stringify({ mode: 'safeStorage', data: encrypted.toString('base64') } satisfies StoredKey));
  } else {
    fs.writeFileSync(keyFile, JSON.stringify({ mode: 'plain', data: Buffer.from(key).toString('base64') } satisfies StoredKey));
  }
}

/**
 * Rewraps the database key with the recovery key after the installed executable
 * changed (B-052): the key is unwrapped from `recoveryFile`, checked, and saved
 * again for this installation so the next start is normal.
 */
export function unlockDatabaseKey(keyFile: string, recoveryFile: string, recoveryKey: string): string {
  if (!fs.existsSync(recoveryFile)) throw new Error('NO_RECOVERY_FILE');
  let key: string;
  try {
    key = unwrapDatabaseKey(recoveryFile, recoveryKey.trim()).trim();
  } catch {
    throw new Error('INVALID_RECOVERY_KEY');
  }
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error('INVALID_RECOVERY_KEY');
  saveDatabaseKey(keyFile, key);
  return key;
}

/** Unwraps the database key from a recovery file using the one-time recovery key. */
export function unwrapDatabaseKey(recoveryFile: string, recoveryKey: string): string {
  const payload = JSON.parse(fs.readFileSync(recoveryFile, 'utf8')) as {
    salt: string;
    iv: string;
    tag: string;
    ciphertext: string;
  };
  const raw = decodeRecoveryKey(recoveryKey);
  const derived = crypto.scryptSync(raw, Buffer.from(payload.salt, 'base64'), 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', derived, Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

export function hasRecoveryFile(recoveryFile: string): boolean {
  return fs.existsSync(recoveryFile);
}
