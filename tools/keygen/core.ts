import crypto from 'node:crypto';
import { LICENSE_PUBLIC_KEY_B64, LICENSE_PUBLIC_KEY_FINGERPRINT, keyPairMatchesBuild } from '../../shared/licensePublicKey';
import {
  LICENSE_VERSION,
  PAYLOAD_BYTES,
  decodePayload,
  encodePayload,
  formatLicenseKey,
  formatDeviceId,
  isValidDeviceId,
  parseLicenseKey,
  type LicensePayload,
} from '../../shared/licenseFormat';

export interface EncryptedKeyFile {
  version: 1;
  algorithm: 'ed25519';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  publicKey: string;
  hint?: string;
}

export interface KeyMaterial {
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
  publicKeyB64: string;
}

const SCRYPT_KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export function normalizeDeviceId(input: string): string | null {
  const clean = input.replace(/[\s-]/g, '').toLowerCase();
  return isValidDeviceId(clean) ? clean : null;
}

/**
 * The app and the keygen are one signing system: a key signed by any other
 * pair is silently dead on the customer's machine (B-022). Every unlock,
 * import and generation path checks the pair against the key embedded in the
 * build, and only the smoke-test escape hatch may bypass it.
 */
export const APP_LICENSE_PUBLIC_KEY_B64 = LICENSE_PUBLIC_KEY_B64;
export const APP_LICENSE_PUBLIC_KEY_FINGERPRINT = LICENSE_PUBLIC_KEY_FINGERPRINT;
export { keyPairMatchesBuild };

export function assertKeyPairMatchesBuild(publicKeyB64: string): void {
  if (!keyPairMatchesBuild(publicKeyB64)) throw new Error('KEY_PAIR_NOT_FOR_BUILD');
}

export function createEncryptedKeyFile(passphrase: string): { file: EncryptedKeyFile; material: KeyMaterial } {
  if (passphrase.length < 8) throw new Error('WEAK_PASSPHRASE');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicDer = publicKey.export({ type: 'spki', format: 'der' });
  const privateDer = privateKey.export({ type: 'pkcs8', format: 'der' });
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = crypto.scryptSync(passphrase, salt, SCRYPT_KEY_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(privateDer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    file: {
      version: 1,
      algorithm: 'ed25519',
      kdf: 'scrypt',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      publicKey: publicDer.toString('base64'),
      hint: 'keep this file and passphrase separate from the generated keys',
    },
    material: { privateKey, publicKey, publicKeyB64: publicDer.toString('base64') },
  };
}

export function decryptKeyFile(file: EncryptedKeyFile, passphrase: string): KeyMaterial {
  try {
    const salt = Buffer.from(file.salt, 'base64');
    const iv = Buffer.from(file.iv, 'base64');
    const tag = Buffer.from(file.tag, 'base64');
    const ciphertext = Buffer.from(file.ciphertext, 'base64');
    const key = crypto.scryptSync(passphrase, salt, SCRYPT_KEY_BYTES);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const privateDer = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const privateKey = crypto.createPrivateKey({ key: privateDer, format: 'der', type: 'pkcs8' });
    const publicDer = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
    return {
      privateKey,
      publicKey: crypto.createPublicKey(privateKey),
      publicKeyB64: publicDer.toString('base64'),
    };
  } catch {
    throw new Error('WRONG_PASSPHRASE');
  }
}

/** Validate an encrypted key file chosen through the import dialog. */
export function parseImportedKeyFile(text: string): EncryptedKeyFile {
  let parsed: EncryptedKeyFile;
  try {
    parsed = JSON.parse(text) as EncryptedKeyFile;
  } catch {
    throw new Error('INVALID_KEY_FILE');
  }
  if (
    !parsed ||
    parsed.version !== 1 ||
    parsed.algorithm !== 'ed25519' ||
    typeof parsed.ciphertext !== 'string' ||
    typeof parsed.publicKey !== 'string'
  ) {
    throw new Error('INVALID_KEY_FILE');
  }
  return parsed;
}

export interface GenerateKeyInput {
  deviceId: string;
  issuedDay: number;
  expiryDay: number;
  keyId: number;
}

export function generateActivationKey(privateKey: crypto.KeyObject, input: GenerateKeyInput): string {
  const deviceId = normalizeDeviceId(input.deviceId);
  if (!deviceId) throw new Error('INVALID_DEVICE_ID');
  if (!Number.isInteger(input.expiryDay) || input.expiryDay <= input.issuedDay) throw new Error('INVALID_EXPIRY');
  const payload: LicensePayload = {
    version: LICENSE_VERSION,
    deviceId,
    issuedDay: input.issuedDay,
    expiryDay: input.expiryDay,
    keyId: input.keyId,
  };
  const payloadBytes = encodePayload(payload);
  if (payloadBytes.length !== PAYLOAD_BYTES) throw new Error('MALFORMED_PAYLOAD');
  const signature = crypto.sign(null, payloadBytes, privateKey);
  return formatLicenseKey(payloadBytes, signature);
}

/** Verifies a generated key against the matching public key (self-check before saving). */
export function verifyActivationKey(key: string, publicKey: crypto.KeyObject): LicensePayload {
  const parsed = parseLicenseKey(key);
  if (!crypto.verify(null, parsed.payloadBytes, publicKey, parsed.signature)) throw new Error('INVALID_SIGNATURE');
  return decodePayload(parsed.payloadBytes);
}

export function dayNumber(date: Date): number {
  return Math.floor(date.getTime() / 86_400_000);
}

export function expiryDayFromDate(dateOnly: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) throw new Error('INVALID_DATE');
  const parsed = Date.parse(`${dateOnly}T00:00:00Z`);
  if (Number.isNaN(parsed)) throw new Error('INVALID_DATE');
  return Math.floor(parsed / 86_400_000);
}

export function dateFromDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

export type KeyStatus = 'active' | 'expiring_soon' | 'expiring' | 'expired';

export interface KeyStatusInfo {
  status: KeyStatus;
  daysLeft: number;
  label: string;
}

/**
 * Thresholds from SPEC 8.17: >15 green, 8–15 yellow, ≤7 red, expired red.
 * `expiryDate` is the last valid calendar day (inclusive).
 */
export function keyStatus(expiryDate: string, now: Date): KeyStatusInfo {
  const end = Date.parse(`${expiryDate}T23:59:59.999Z`);
  const daysLeft = Math.max(0, Math.ceil((end - now.getTime()) / 86_400_000));
  if (end < now.getTime()) return { status: 'expired', daysLeft: 0, label: 'منتهي' };
  if (daysLeft <= 7) return { status: 'expiring', daysLeft, label: 'ينتهي خلال أيام' };
  if (daysLeft <= 15) return { status: 'expiring_soon', daysLeft, label: 'ينتهي قريبًا' };
  return { status: 'active', daysLeft, label: 'نشط' };
}

export { formatDeviceId, normalizeDeviceId as canonicalDeviceId };
