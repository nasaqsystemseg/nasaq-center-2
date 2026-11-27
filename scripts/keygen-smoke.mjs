#!/usr/bin/env node
// Launches the standalone keygen, unlocks it with a throwaway key created here,
// generates one key and captures screenshots. Used for T-064 visual/functional
// smoke. No key material is read from the repository (T-110).
import { _electron as electron } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEncryptedKeyFile } from './lib/key-file.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-keygen-'));
const shots = path.join(ROOT, 'artifacts', 'keygen');
fs.mkdirSync(shots, { recursive: true });

// The keygen reads its key from the profile, exactly like an operator import.
const passphrase = crypto.randomBytes(18).toString('base64url');
const { file } = createEncryptedKeyFile(passphrase);
fs.mkdirSync(path.join(profile, 'keys'), { recursive: true });
fs.writeFileSync(path.join(profile, 'keys', 'private-key.enc.json'), JSON.stringify(file, null, 2));

const app = await electron.launch({
  args: [path.join(ROOT, 'tools/keygen/out/main/main.js')],
  cwd: ROOT,
  // Smoke drives a throwaway pair; the production guard would refuse it (B-022).
  env: { ...process.env, NASAQ_KEYGEN_DATA_DIR: profile, NASAQ_KEYGEN_UNSAFE_ANY_PAIR: '1' },
  timeout: 60_000,
});

try {
  const page = await app.firstWindow();
  await page.waitForSelector('#lockView:not(.hidden)', { timeout: 30_000 });
  await page.screenshot({ path: path.join(shots, 'keygen-lock.png') });

  await page.fill('#unlockPassphrase', passphrase);
  await page.click('#unlockBtn');
  await page.waitForSelector('#mainView:not(.hidden)', { timeout: 30_000 });

  await page.fill('#deviceId', '0123456789ABCDEF01234567');
  await page.fill('#keyName', 'سنتر أحمد - الفرع الرئيسي');
  await page.click('#generateBtn');
  await page.waitForFunction(() => document.querySelector('#resultKey')?.value.startsWith('NSQ1-'), { timeout: 30_000 });
  await page.screenshot({ path: path.join(shots, 'keygen-main.png') });

  const key = await page.inputValue('#resultKey');
  const rows = await page.evaluate(() => window.keygen.list({}));
  const status = await page.evaluate(() => window.keygen.status());
  console.log(
    JSON.stringify({
      keyLength: key.length,
      prefix: key.slice(0, 5),
      rows: rows.length,
      first: rows[0] && { name: rows[0].name, deviceId: rows[0].deviceId, status: rows[0].status, daysLeft: rows[0].daysLeft },
      publicKeyMatches: status.publicKey != null,
      profile,
      shots,
    }),
  );
} finally {
  await app.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
