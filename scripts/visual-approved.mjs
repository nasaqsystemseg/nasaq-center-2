#!/usr/bin/env node
// Approved-screenshot baseline for the visual regression guard.
//
//   npm run visual -- --no-compare   # capture current screens
//   npm run visual:approve           # promote those captures to the baseline
//   npm run visual:check             # compare a later run with the baseline
//
// The baseline lives in e2e/visual/__approved__/ and is committed. Comparison
// resizes the current capture to the approved size only for pixel accounting;
// content and layout changes above 2% fail the check.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURRENT = path.join(ROOT, 'artifacts', 'visual');
const APPROVED = path.join(ROOT, 'e2e', 'visual', '__approved__');
const MANIFEST = path.join(APPROVED, 'manifest.json');
const TOLERANCE = 0.02;

const SCREENS = [
  'login', 'dashboard', 'students', 'groups', 'attendance', 'archive',
  'collection', 'payments', 'expenses', 'handouts', 'exams', 'performance',
  'reports', 'settings', 'system', 'barcode',
];

const mode = process.argv[2];
if (mode !== 'approve' && mode !== 'check') {
  console.error('usage: visual-approved.mjs approve|check');
  process.exit(2);
}

if (mode === 'approve') {
  const missing = SCREENS.filter((name) => !fs.existsSync(path.join(CURRENT, `${name}.png`)));
  if (missing.length) {
    console.error(`missing light captures: ${missing.join(', ')} — run npm run visual -- --no-compare first`);
    process.exit(2);
  }
  fs.mkdirSync(APPROVED, { recursive: true });
  for (const name of SCREENS) {
    fs.copyFileSync(path.join(CURRENT, `${name}.png`), path.join(APPROVED, `${name}.png`));
  }
  fs.writeFileSync(
    MANIFEST,
    JSON.stringify({ generatedAt: new Date().toISOString(), tolerance: TOLERANCE, screens: SCREENS }, null, 2) + '\n',
  );
  console.log(`approved ${SCREENS.length} screens → ${path.relative(ROOT, APPROVED)}`);
  process.exit(0);
}

if (!fs.existsSync(MANIFEST)) {
  console.error('no approved baseline — run npm run visual:approve first');
  process.exit(2);
}
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const failures = [];
const results = [];
for (const name of manifest.screens) {
  const currentFile = path.join(CURRENT, `${name}.png`);
  const approvedFile = path.join(APPROVED, `${name}.png`);
  if (!fs.existsSync(currentFile) || !fs.existsSync(approvedFile)) {
    failures.push({ name, reason: 'missing capture or baseline' });
    continue;
  }
  const baseline = await sharp(approvedFile).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = baseline.info;
  const actual = await sharp(currentFile).resize(width, height, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  const diff = new PNG({ width, height });
  const mismatched = pixelmatch(actual, baseline.data, diff.data, width, height, { threshold: 0.15, includeAA: false });
  const ratio = mismatched / (width * height);
  fs.writeFileSync(path.join(CURRENT, `${name}.approved-diff.png`), PNG.sync.write(diff));
  const pass = ratio <= manifest.tolerance;
  results.push({ name, mismatchRatio: +ratio.toFixed(4), pass });
  if (!pass) failures.push({ name, reason: `${(ratio * 100).toFixed(2)}% > ${(manifest.tolerance * 100).toFixed(0)}%` });
}
fs.writeFileSync(path.join(CURRENT, 'approved.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
for (const row of results) console.log(`${row.pass ? 'PASS' : 'FAIL'} ${row.name} ${(row.mismatchRatio * 100).toFixed(2)}%`);
if (failures.length) {
  console.error(`approved baseline failed: ${failures.map((f) => `${f.name} (${f.reason})`).join(', ')}`);
  process.exit(1);
}
console.log(`approved baseline PASS (${results.length} screens, tolerance ${(manifest.tolerance * 100).toFixed(0)}%)`);
