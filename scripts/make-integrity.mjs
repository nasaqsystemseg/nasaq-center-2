#!/usr/bin/env node
// Build-time SHA-256 manifest for the packaged application (T-109).
// Runs after `electron-vite build` and before `electron-builder`, so the hashes
// cover exactly the files that will be packed into app.asar.
//
//   node scripts/make-integrity.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTEGRITY_MANIFEST_PATH, buildIntegrityManifest } from '../electron/main/services/integrity.ts';
import { LICENSE_PUBLIC_KEY_B64 } from '../electron/main/license/publicKey.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

const manifest = buildIntegrityManifest({
  appDir: ROOT,
  publicKeyB64: LICENSE_PUBLIC_KEY_B64,
  appVersion,
});

const target = path.join(ROOT, INTEGRITY_MANIFEST_PATH);
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(manifest, null, 2) + '\n');

console.log(`INTEGRITY_MANIFEST:${path.relative(ROOT, target)}`);
for (const [file, hash] of Object.entries(manifest.files)) console.log(`  ${hash}  ${file}`);
console.log(`  ${manifest.publicKeySha256}  license public key`);
