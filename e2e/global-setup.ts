import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const E2E_PROFILE = path.join(ROOT, 'artifacts', 'e2e-profile');

/** Path of the Electron binary installed by the `electron` dev dependency. */
export function electronExecutable(): string {
  const relative = fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'path.txt'), 'utf8').trim();
  return path.join(ROOT, 'node_modules', 'electron', 'dist', relative);
}

function runSeed(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(electronExecutable(), ['.', '--seed-demo'], {
      cwd: ROOT,
      env: {
        ...process.env,
        NASAQ_DATA_DIR: E2E_PROFILE,
        NASAQ_DEVICE_ID: '0123456789abcdef01234567',
      },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Demo seed exited with code ${code}`));
    });
  });
}

/**
 * Playwright global setup: rebuild the deterministic demo profile from scratch
 * so every run starts from identical data. The seed refuses to touch a database
 * that already has users, so the profile is deleted first.
 */
export default async function globalSetup(): Promise<void> {
  if (!fs.existsSync(path.join(ROOT, 'out', 'main', 'index.js'))) {
    throw new Error('Missing out/main/index.js — run `npm run build` before the e2e suite.');
  }
  fs.rmSync(E2E_PROFILE, { recursive: true, force: true });
  fs.mkdirSync(E2E_PROFILE, { recursive: true });
  await runSeed();
}
