#!/usr/bin/env node
// Renders build/icon.svg to PNG sizes and assembles build/icon.ico.
//
//   node scripts/make-icons.mjs
//
// Uses the installed Electron binary so Arabic shaping and the exact SVG
// renderer used by the app are what end up in the installer icon.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(ROOT, 'build');
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-icons-'));

const renderer = path.join(tmp, 'render.cjs');
const svg = fs.readFileSync(path.join(BUILD, 'icon.svg'), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:transparent;overflow:hidden}
  svg{display:block;width:512px;height:512px}
</style></head><body>${svg}</body></html>`;
fs.writeFileSync(path.join(tmp, 'icon.html'), html, 'utf8');

fs.writeFileSync(
  renderer,
  `const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const sizes = ${JSON.stringify(SIZES)};
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 512, height: 512, show: false, frame: false, transparent: true,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });
  await win.loadFile(path.join(${JSON.stringify(tmp)}, 'icon.html'));
  await new Promise((resolve) => setTimeout(resolve, 400));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  fs.writeFileSync(path.join(${JSON.stringify(BUILD)}, 'icon.png'), image.toPNG());
  for (const size of sizes) {
    fs.writeFileSync(path.join(${JSON.stringify(BUILD)}, 'icon-' + size + '.png'), image.resize({ width: size, height: size, quality: 'best' }).toPNG());
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
`,
  'utf8',
);

const result = spawnSync(electronPath, [renderer, '--disable-gpu'], { stdio: 'inherit' });
if (result.status !== 0) {
  fs.rmSync(tmp, { recursive: true, force: true });
  console.error('icon rendering failed');
  process.exit(1);
}

/** ICO container with PNG payloads (Vista+), one entry per size. */
function buildIco(sizes) {
  const entries = sizes.map((size) => ({ size, png: fs.readFileSync(path.join(BUILD, `icon-${size}.png`)) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + entries.length * 16;
  const directory = Buffer.alloc(entries.length * 16);
  entries.forEach((entry, index) => {
    const base = index * 16;
    directory.writeUInt8(entry.size >= 256 ? 0 : entry.size, base);
    directory.writeUInt8(entry.size >= 256 ? 0 : entry.size, base + 1);
    directory.writeUInt8(0, base + 2);
    directory.writeUInt8(0, base + 3);
    directory.writeUInt16LE(1, base + 4);
    directory.writeUInt16LE(32, base + 6);
    directory.writeUInt32LE(entry.png.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.png.length;
  });
  return Buffer.concat([header, directory, ...entries.map((entry) => entry.png)]);
}

fs.writeFileSync(path.join(BUILD, 'icon.ico'), buildIco([16, 24, 32, 48, 64, 128, 256]));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('Wrote build/icon.ico, build/icon.png and build/icon-{16..512}.png');
