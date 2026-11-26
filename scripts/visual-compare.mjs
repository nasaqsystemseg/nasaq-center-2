#!/usr/bin/env node
// Usage: node scripts/visual-compare.mjs <actual.png> <reference.png> [outDir]
// Resizes both images to the reference size, runs pixelmatch, writes diff + overlay, prints JSON metrics.
// Requires dev deps: sharp, pixelmatch, pngjs   (npm i -D sharp pixelmatch pngjs)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const [actual, reference, outDir = 'artifacts/visual'] = process.argv.slice(2);
if (!actual || !reference) { console.error('usage: visual-compare.mjs <actual> <reference> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const name = path.basename(actual, path.extname(actual));
const thresholds = JSON.parse(fs.readFileSync(new URL('./visual-thresholds.json', import.meta.url), 'utf8'));
const baseName = name.replace(/-(dark|125|150)$/, '');
const exception = thresholds.exceptions?.[baseName];
const limit = exception?.limit ?? thresholds.default;
const ref = await sharp(reference).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = ref.info;
const act = await sharp(actual).resize(width, height, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
const diff = new PNG({ width, height });
const mismatched = pixelmatch(act, ref.data, diff.data, width, height, { threshold: 0.15, includeAA: false });
const ratio = mismatched / (width * height);
fs.writeFileSync(path.join(outDir, `${name}.diff.png`), PNG.sync.write(diff));
await sharp(reference).composite([{ input: await sharp(actual).resize(width, height, { fit: 'fill' }).png().toBuffer(), blend: 'over', opacity: 0.5 }]).png().toFile(path.join(outDir, `${name}.overlay.png`)).catch(async () => {
  // opacity composite is not supported in all sharp versions: fall back to a linear blend
  const blend = Buffer.alloc(act.length);
  for (let i = 0; i < act.length; i++) blend[i] = (act[i] + ref.data[i]) >> 1;
  await sharp(blend, { raw: { width, height, channels: 4 } }).png().toFile(path.join(outDir, `${name}.overlay.png`));
});
const metrics = {
  name,
  width,
  height,
  mismatchedPixels: mismatched,
  mismatchRatio: +ratio.toFixed(4),
  limit,
  pass: ratio <= limit,
  ...(exception ? { exception: exception.reason } : {}),
};
fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics));
process.exit(0);
