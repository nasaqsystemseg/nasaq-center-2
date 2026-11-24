/**
 * Encrypted Ed25519 key file used by the offline scripts (T-110).
 *
 * Same format as `tools/keygen/core.ts` and readable by the keygen tool; kept
 * free of project imports so a plain `node scripts/...` run can load it without
 * a bundler. `tools/keygen/core.test.ts` decrypts a file produced here so the
 * two implementations cannot drift.
 */
import crypto from 'node:crypto';

export interface EncryptedKeyFileData {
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

const SCRYPT_KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export function createEncryptedKeyFile(passphrase: string): { file: EncryptedKeyFileData; publicKeyB64: string } {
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
    publicKeyB64: publicDer.toString('base64'),
  };
}
