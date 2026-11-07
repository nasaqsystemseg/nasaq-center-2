import crypto from 'node:crypto';
import fs from 'node:fs';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pubDer = publicKey.export({ type: 'spki', format: 'der' });
const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });

// Encrypt private key with scrypt+AES-256-GCM using the dev passphrase.
const passphrase = 'nasaq-dev-passphrase-2026';
const salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12);
const key = crypto.scryptSync(passphrase, salt, 32);
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const ciphertext = Buffer.concat([cipher.update(privDer), cipher.final()]);
const tag = cipher.getAuthTag();

fs.mkdirSync('electron/main/license', { recursive: true });
fs.mkdirSync('tools/keygen/keys', { recursive: true });
fs.writeFileSync(
  'electron/main/license/publicKey.ts',
  `/** Ed25519 public key (SPKI DER, base64). Generated at T-021; the private key exists only in tools/keygen. */\nexport const LICENSE_PUBLIC_KEY_B64 = '${pubDer.toString('base64')}';\n`,
);
fs.writeFileSync(
  'tools/keygen/keys/private-key.enc.json',
  JSON.stringify(
    {
      version: 1,
      algorithm: 'ed25519',
      kdf: 'scrypt',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      publicKey: pubDer.toString('base64'),
      hint: 'dev passphrase is documented in docs/ENVIRONMENT.md; replace in production',
    },
    null,
    2,
  ),
);
console.log('public key bytes:', pubDer.length, 'private key bytes:', privDer.length);
console.log('wrote electron/main/license/publicKey.ts and tools/keygen/keys/private-key.enc.json');
