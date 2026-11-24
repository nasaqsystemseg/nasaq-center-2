#!/usr/bin/env node
// Development helper: create a throwaway licence key pair.
//
// Writes the encrypted private key under the gitignored `artifacts/` folder and
// prints the matching public key. It never touches
// `electron/main/license/publicKey.ts` — that file changes only through
// `scripts/rotate-license-key.mjs` with the production key (T-110).
//
//   NASAQ_KEY_PASSPHRASE='<>=16 chars>' node scripts/make-keypair.mjs [outPath]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createEncryptedKeyFile } from './lib/key-file.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const out = path.resolve(process.argv[2] ?? path.join(ROOT, 'artifacts', 'dev-keys', 'dev-key.enc.json'));

const relative = path.relative(ROOT, out);
if (relative.startsWith('..') || path.isAbsolute(relative)) {
  console.error('MAKE_KEYPAIR_FAIL: write the development key inside the repository artifacts folder');
  process.exit(2);
}
if (relative.startsWith(path.join('electron', 'main'))) {
  console.error('MAKE_KEYPAIR_FAIL: refusing to write key material next to the app source');
  process.exit(2);
}

const passphrase = process.env.NASAQ_KEY_PASSPHRASE ?? crypto.randomBytes(18).toString('base64url');
if (passphrase.length < 16) {
  console.error('MAKE_KEYPAIR_FAIL: passphrase must be at least 16 characters');
  process.exit(2);
}

if (fs.existsSync(out)) {
  console.error(`MAKE_KEYPAIR_FAIL: ${out} already exists; delete it deliberately to replace the development key`);
  process.exit(2);
}

const { file, publicKeyB64 } = createEncryptedKeyFile(passphrase);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(file, null, 2) + '\n', { mode: 0o600 });

console.log(`MAKE_KEYPAIR_OK: ${out}`);
console.log(`  public key: ${publicKeyB64}`);
console.log(`  passphrase: ${process.env.NASAQ_KEY_PASSPHRASE ? '(from NASAQ_KEY_PASSPHRASE)' : passphrase}`);
console.log('  use it with: NASAQ_KEY_FILE=... NASAQ_KEY_PASSPHRASE=... node scripts/make-license.mjs <deviceId>');
