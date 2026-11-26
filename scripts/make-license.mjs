#!/usr/bin/env node
// Dev/test license generator. Production keys are made by tools/keygen (same format).
// Usage: node scripts/make-license.mjs <deviceId> [days] [outFile]
import crypto from 'node:crypto';
import fs from 'node:fs';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// No key material or passphrase is stored in the tree (T-110). Point these at a
// development key created with `node scripts/make-keypair.mjs`.
const keyFileArg = process.env.NASAQ_KEY_FILE || 'artifacts/dev-keys/dev-key.enc.json';
const passphrase = process.env.NASAQ_KEY_PASSPHRASE;

function base32Encode(bytes) {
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
  return out;
}

const [deviceArg, daysArg, outArg] = process.argv.slice(2);
if (!deviceArg || !/^[0-9a-fA-F]{24}$/.test(deviceArg.replace(/[\s-]/g, ''))) {
  console.error('usage: node scripts/make-license.mjs <24-hex-device-id> [days] [outFile]');
  process.exit(2);
}
const deviceId = deviceArg.replace(/[\s-]/g, '').toLowerCase();
const days = Number(daysArg ?? 365);

if (!passphrase) {
  console.error('NASAQ_KEY_PASSPHRASE is required (create a development key with scripts/make-keypair.mjs)');
  process.exit(2);
}
if (!fs.existsSync(keyFileArg)) {
  console.error(`missing key file ${keyFileArg} — run: node scripts/make-keypair.mjs`);
  process.exit(2);
}
const keyFile = JSON.parse(fs.readFileSync(keyFileArg, 'utf8'));
const salt = Buffer.from(keyFile.salt, 'base64');
const iv = Buffer.from(keyFile.iv, 'base64');
const tag = Buffer.from(keyFile.tag, 'base64');
const ciphertext = Buffer.from(keyFile.ciphertext, 'base64');
const aesKey = crypto.scryptSync(passphrase, salt, 32);
const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
decipher.setAuthTag(tag);
const privateDer = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
const privateKey = crypto.createPrivateKey({ key: privateDer, format: 'der', type: 'pkcs8' });

const now = new Date();
// Fixed-date test fixtures may be older than today; let a caller backdate the
// issue day so the verifier's clock-rollback guard does not reject the licence.
const issuedDay = Number(process.env.NASAQ_ISSUED_DAY ?? Math.floor(now.getTime() / 86_400_000));
if (!Number.isInteger(issuedDay) || issuedDay <= 0) {
  console.error('NASAQ_ISSUED_DAY must be a positive integer day number');
  process.exit(2);
}
const expiryDay = issuedDay + days;
const payload = Buffer.alloc(23);
payload[0] = 1;
for (let i = 0; i < 12; i++) payload[1 + i] = parseInt(deviceId.slice(i * 2, i * 2 + 2), 16);
payload.writeUInt32BE(issuedDay, 13);
payload.writeUInt32BE(expiryDay, 17);
payload.writeUInt16BE(1, 21);
const signature = crypto.sign(null, payload, privateKey);
const all = Buffer.concat([payload, signature]);
const groups = base32Encode(all).match(/.{1,5}/g);
const key = `NSQ1-${groups.join('-')}`;
const outFile = outArg || `docs/dev/license-${deviceId.slice(0, 8)}.txt`;
fs.mkdirSync('docs/dev', { recursive: true });
fs.writeFileSync(outFile, key + '\n');
console.log(JSON.stringify({ deviceId, expires: new Date(expiryDay * 86_400_000).toISOString().slice(0, 10), outFile, key }));
