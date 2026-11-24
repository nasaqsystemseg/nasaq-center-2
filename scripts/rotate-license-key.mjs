#!/usr/bin/env node
// Rotate the licence signing key (T-110). OPERATOR TOOL.
//
// Generates a new Ed25519 pair, writes the encrypted private key to a path
// OUTSIDE this repository, and writes only the public key into
// `electron/main/license/publicKey.ts`. The agent must never run this with a
// real production passphrase, and the resulting private key must be stored on
// offline media, never committed.
//
//   NASAQ_KEY_PASSPHRASE='<long passphrase>' \
//     node scripts/rotate-license-key.mjs --private-out 'D:\offline\nasaq-prod-key.enc.json'
//
// Options:
//   --private-out <path>     required (unless --dry-run); must be outside the repo and must not exist
//   --passphrase-file <path> read the passphrase from a file (preferred over the environment)
//   --dry-run                generate in memory, print the new fingerprint, write nothing
import fs from 'node:fs';
import path from 'node:path';
import { createEncryptedKeyFile } from './lib/key-file.ts';
import { publicKeyFingerprint } from '../electron/main/services/integrity.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function arg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const dryRun = process.argv.includes('--dry-run');
const privateOut = arg('--private-out');
const passphraseFile = arg('--passphrase-file');

function fail(message) {
  console.error('ROTATE_KEY_FAIL: ' + message);
  process.exit(1);
}

function isInsideRepo(target) {
  const relative = path.relative(ROOT, path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

let passphrase = process.env.NASAQ_KEY_PASSPHRASE ?? '';
if (passphraseFile) passphrase = fs.readFileSync(passphraseFile, 'utf8').trim();
if (passphrase.length < 16) fail('passphrase missing or shorter than 16 characters (use --passphrase-file or NASAQ_KEY_PASSPHRASE)');
if (!dryRun) {
  if (!privateOut) fail('--private-out is required; keep the production private key outside the repository');
  if (isInsideRepo(privateOut)) fail('refusing to write a private key inside the repository');
  if (fs.existsSync(privateOut)) fail(`refusing to overwrite ${privateOut}`);
}

const { file, publicKeyB64 } = createEncryptedKeyFile(passphrase);
const fingerprint = publicKeyFingerprint(publicKeyB64);

if (dryRun) {
  console.log(`ROTATE_KEY_DRY_RUN_OK: new fingerprint ${fingerprint} (nothing written)`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(path.resolve(privateOut)), { recursive: true });
fs.writeFileSync(privateOut, JSON.stringify(file, null, 2) + '\n', { mode: 0o600 });

const publicKeySource = `/**
 * Ed25519 public key (SPKI DER, base64). Rotated ${new Date().toISOString().slice(0, 10)} with
 * \`scripts/rotate-license-key.mjs\`; the private key is kept offline and is never in this repository.
 */
export const LICENSE_PUBLIC_KEY_B64 = '${publicKeyB64}';
`;
fs.writeFileSync(path.join(ROOT, 'electron/main/license/publicKey.ts'), publicKeySource);

console.log(`ROTATE_KEY_OK: ${fingerprint}`);
console.log(`  private key: ${path.resolve(privateOut)} (move it to offline media and delete the working copy)`);
console.log('  public key:  electron/main/license/publicKey.ts');
console.log('  next: rebuild both installers, regenerate docs/dev/test-license.txt with the keygen tool,');
console.log('        then run `npm run verify`, `npm run package:release`, `node scripts/smoke-packaged.mjs`.');
console.log(`  keep the previous key if already-distributed builds must keep working (see docs/RELEASE_KEY_ROTATION.md)`);
