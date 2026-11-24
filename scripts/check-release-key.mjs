#!/usr/bin/env node
// Release guard: refuse to build a release that still embeds the development
// licence public key (T-110). `npm run package` (a local/dev package) is not
// guarded; `npm run package:release` runs this first.
//
//   node scripts/check-release-key.mjs
import fs from 'node:fs';
import path from 'node:path';
import { publicKeyFingerprint } from '../electron/main/services/integrity.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_KEY_FILE = path.join(ROOT, 'electron/main/license/publicKey.ts');

/** Fingerprint of the development public key that was in the tree before T-110. */
export const DEV_PUBLIC_KEY_FINGERPRINT = 'sha256:d113ae6d4da40000f2aef2bd7157788f9a5747318e7535a75f7f462cde345243';

const source = fs.readFileSync(PUBLIC_KEY_FILE, 'utf8');
const match = /LICENSE_PUBLIC_KEY_B64\s*=\s*'([^']+)'/.exec(source);
if (!match) {
  console.error('RELEASE_KEY_CHECK_FAIL: could not read LICENSE_PUBLIC_KEY_B64 from electron/main/license/publicKey.ts');
  process.exit(1);
}

const fingerprint = publicKeyFingerprint(match[1]);
if (fingerprint === DEV_PUBLIC_KEY_FINGERPRINT) {
  console.error('RELEASE_KEY_CHECK_FAIL: the app still embeds the development licence public key.');
  console.error(`  fingerprint: ${fingerprint}`);
  console.error('Run `node scripts/rotate-license-key.mjs` with the production key OUTSIDE the repository,');
  console.error('then rebuild both installers (docs/RELEASE_KEY_ROTATION.md).');
  process.exit(1);
}

console.log(`RELEASE_KEY_CHECK_OK: ${fingerprint}`);
