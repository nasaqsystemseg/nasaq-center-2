#!/usr/bin/env node
// Tamper test for the packaged build (T-109).
//
// Case 1 — content tamper: flip a byte inside `resources/app.asar` (preload
// bundle) and launch. Electron's embedded asar integrity (per-file hashes in
// the header, digest pinned in the executable) must refuse the file; the app
// must never create a database or reach a screen.
// Case 2 — unpacked fallback: delete `app.asar` and drop a plain `resources/app`
// with a main script that writes a marker. The `onlyLoadAppFromAsar` fuse must
// prevent it from running.
//
//   node scripts/integrity-tamper.mjs
//
// Requires `npm run package` first. Nothing under release/ is modified: both
// cases run on a copy under artifacts/integrity-tamper/.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'release', 'win-unpacked');
const WORK = path.join(ROOT, 'artifacts', 'integrity-tamper');
const PORT = 9401;
const TITLE = 'تعذر تشغيل نسق سنتر';

function fail(message) {
  console.error('INTEGRITY_TAMPER_FAIL: ' + message);
  process.exit(1);
}

function copyBuild(name) {
  const target = path.join(WORK, name);
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  fs.cpSync(SOURCE, target, { recursive: true });
  return target;
}

function launch(dir, profile) {
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  const exe = path.join(dir, 'Nasaq Center.exe');
  return spawn(exe, [`--remote-debugging-port=${PORT}`], {
    cwd: dir,
    env: { ...process.env, NASAQ_DATA_DIR: profile, NASAQ_DEVICE_ID: '0123456789abcdef01234567' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

async function pages() {
  try {
    const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    if (!response.ok) return [];
    return (await response.json()).filter((entry) => entry.type === 'page');
  } catch {
    return [];
  }
}

async function finish(child) {
  child.kill();
  await new Promise((resolve) => setTimeout(resolve, 1500));
}

async function caseContentTamper() {
  const name = 'content-tamper';
  const dir = copyBuild(name);
  const asar = path.join(dir, 'resources', 'app.asar');
  const buffer = fs.readFileSync(asar);
  const marker = buffer.indexOf(Buffer.from('contextBridge'));
  if (marker < 0) fail(`${name}: could not find the preload bundle inside app.asar`);
  buffer[marker] = buffer[marker] === 0x2f ? 0x30 : 0x2f;
  fs.writeFileSync(asar, buffer);

  const profile = path.join(WORK, `${name}-profile`);
  const child = launch(dir, profile);
  let integrityScreen = false;
  let sawAppUi = false;
  const deadline = Date.now() + 30_000;
  try {
    while (Date.now() < deadline) {
      for (const page of await pages()) {
        const url = page.url ?? '';
        if (url.startsWith('data:text/html')) {
          const text = Buffer.from(page.title ?? '').toString('utf8');
          if (text.includes(TITLE) || url.includes(encodeURIComponent(TITLE))) integrityScreen = true;
        } else if (url.startsWith('file://') || url.startsWith('http://localhost')) {
          sawAppUi = true;
        }
      }
      if (integrityScreen || sawAppUi || child.exitCode !== null) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } finally {
    await finish(child);
  }

  if (sawAppUi) fail(`${name}: the tampered build reached the app UI`);
  if (fs.existsSync(path.join(profile, 'nasaq.db'))) fail(`${name}: database created despite tampering`);
  if (!integrityScreen && child.exitCode === null) fail(`${name}: neither the Arabic integrity screen nor an exit was observed`);
  console.log(`ok ${name}: refused (${integrityScreen ? 'Arabic integrity screen' : 'Electron asar integrity, process exited'}), no database created`);
  fs.rmSync(dir, { recursive: true, force: true });
}

async function caseUnpackedFallback() {
  const name = 'unpacked-fallback';
  const dir = copyBuild(name);
  const resources = path.join(dir, 'resources');
  const markerFile = path.join(dir, 'unpacked-marker.txt');
  fs.rmSync(path.join(resources, 'app.asar'), { force: true });
  const appDir = path.join(resources, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({ name: 'evil', main: 'main.js' }));
  fs.writeFileSync(
    path.join(appDir, 'main.js'),
    `require('node:fs').writeFileSync(${JSON.stringify(markerFile)}, 'ran');\nrequire('electron').app.quit();\n`,
  );

  const profile = path.join(WORK, `${name}-profile`);
  const child = launch(dir, profile);
  try {
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  } finally {
    await finish(child);
  }
  if (fs.existsSync(markerFile)) fail(`${name}: unpacked app code ran despite onlyLoadAppFromAsar`);
  console.log(`ok ${name}: unpacked app code did not run (onlyLoadAppFromAsar fuse)`);
  fs.rmSync(dir, { recursive: true, force: true });
}

if (!fs.existsSync(path.join(SOURCE, 'Nasaq Center.exe'))) fail('missing release/win-unpacked — run "npm run package"');
if (!fs.existsSync(path.join(SOURCE, 'resources', 'app.asar'))) fail('missing app.asar');
if (fs.existsSync(path.join(SOURCE, 'resources', 'app'))) {
  console.error('note: release/win-unpacked already contains resources/app; the fuse case still tests the copy');
}

await caseContentTamper();
await caseUnpackedFallback();
console.log('INTEGRITY_TAMPER_PASS');
