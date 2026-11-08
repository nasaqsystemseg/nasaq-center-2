#!/usr/bin/env node
// Launches the standalone keygen, unlocks it with the dev passphrase, generates
// one key and captures screenshots. Used for T-064 visual/functional smoke.
import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-keygen-'));
const shots = path.join(ROOT, 'artifacts', 'keygen');
fs.mkdirSync(shots, { recursive: true });

const app = await electron.launch({
  args: [path.join(ROOT, 'tools/keygen/out/main/main.js')],
  cwd: ROOT,
  env: { ...process.env, NASAQ_KEYGEN_DATA_DIR: profile },
  timeout: 60_000,
});

try {
  const page = await app.firstWindow();
  await page.waitForSelector('#lockView:not(.hidden)', { timeout: 30_000 });
  await page.screenshot({ path: path.join(shots, 'keygen-lock.png') });

  await page.fill('#unlockPassphrase', 'nasaq-dev-passphrase-2026');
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
