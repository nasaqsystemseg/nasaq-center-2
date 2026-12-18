/**
 * Builds the NASAQ brand assets from the owner's logo file.
 *
 * 1. `src/assets/logo-mark.png` — the mark cropped from the square artwork, used
 *    by every place that shows the brand inside the app.
 * 2. `build/icon-<n>.png` + `build/icon.ico` — the Windows app icon.
 *
 * Run: node scripts/make-logo.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SOURCE = 'reference/logo/Gemini_Generated_Image_p572aup572aup572.jpg';
// The owner's cut-out mark: blue gradient on a transparent background. It sits on
// light surfaces (sidebar, title bar, login, printed cards) without a blue tile.
const SOURCE_CUTOUT = 'reference/logo/Code_Generated_Image.png';
const MARK_OUT = 'src/assets/logo-mark.png';
const CUTOUT_OUT = 'src/assets/logo-mark-transparent.png';
const BUILD = 'build';

const image = sharp(SOURCE).ensureAlpha();
const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;

// The mark is near-white on a blue gradient: find its bounding box.
let minX = width;
let minY = height;
let maxX = -1;
let maxY = -1;
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (min > 170 && max - min < 40) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
}
if (maxX < 0) throw new Error('LOGO_MARK_NOT_FOUND');
const boxW = maxX - minX + 1;
const boxH = maxY - minY + 1;

// Square crop, 20% padding around the mark so it never touches the tile edge.
const side = Math.round(Math.max(boxW, boxH) * 1.4);
const cx = Math.round((minX + maxX) / 2);
const cy = Math.round((minY + maxY) / 2);
const left = Math.max(0, Math.min(width - side, cx - Math.round(side / 2)));
const top = Math.max(0, Math.min(height - side, cy - Math.round(side / 2)));

fs.mkdirSync(path.dirname(MARK_OUT), { recursive: true });
await sharp(SOURCE)
  .extract({ left, top, width: side, height: side })
  .resize(512, 512, { fit: 'cover' })
  .png({ compressionLevel: 9 })
  .toFile(MARK_OUT);

// Cut-out mark: trim the transparent border, keep the aspect ratio.
{
  const cut = await sharp(SOURCE_CUTOUT).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const c = cut.info.channels;
  let x0 = cut.info.width;
  let y0 = cut.info.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < cut.info.height; y++) {
    for (let x = 0; x < cut.info.width; x++) {
      if ((cut.data[(y * cut.info.width + x) * c + 3] ?? 0) > 8) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error('LOGO_CUTOUT_EMPTY');
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const width = Math.min(cut.info.width - left, x1 - x0 + 1 + pad * 2);
  const height = Math.min(cut.info.height - top, y1 - y0 + 1 + pad * 2);
  await sharp(SOURCE_CUTOUT)
    .extract({ left, top, width, height })
    .resize({ width: 512, withoutEnlargement: false })
    .png({ compressionLevel: 9 })
    .toFile(CUTOUT_OUT);
  console.log(JSON.stringify({ cutout: { left, top, width, height } }));
}

// Windows icon sizes. < 256 stays a DIB so old shells read it; 256 is a PNG.
const sizes = [16, 24, 32, 48, 64, 128, 256];
for (const size of sizes) {
  await sharp(SOURCE).resize(size, size, { fit: 'cover' }).png().toFile(path.join(BUILD, `icon-${size}.png`));
}
await sharp(SOURCE).resize(512, 512, { fit: 'cover' }).png().toFile(path.join(BUILD, 'icon-512.png'));
await sharp(SOURCE).resize(512, 512, { fit: 'cover' }).png().toFile(path.join(BUILD, 'icon.png'));

/** ICO with PNG entries for every size (Windows 7+ reads these). */
function pngToIco(files) {
  const blobs = files.map((f) => fs.readFileSync(f));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(files.length, 4);
  const dir = Buffer.alloc(16 * files.length);
  let offset = 6 + dir.length;
  files.forEach((file, index) => {
    const size = sizes[index];
    const blob = blobs[index];
    const at = index * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, at);
    dir.writeUInt8(size >= 256 ? 0 : size, at + 1);
    dir.writeUInt8(0, at + 2);
    dir.writeUInt8(0, at + 3);
    dir.writeUInt16LE(1, at + 4);
    dir.writeUInt16LE(32, at + 6);
    dir.writeUInt32LE(blob.length, at + 8);
    dir.writeUInt32LE(offset, at + 12);
    offset += blob.length;
  });
  return Buffer.concat([header, dir, ...blobs]);
}

const icoFiles = sizes.map((size) => path.join(BUILD, `icon-${size}.png`));
fs.writeFileSync(path.join(BUILD, 'icon.ico'), pngToIco(icoFiles));

console.log(JSON.stringify({ markBox: { minX, minY, boxW, boxH }, crop: { left, top, side }, sizes }, null, 2));
