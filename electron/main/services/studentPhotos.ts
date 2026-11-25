import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Student photos live as PNG files under `<userData>/student-photos`, never in
 * the database. The renderer only ever sees a stored name and a data URL; it
 * can never choose a filesystem path (T-113, SPEC 8.3).
 */

export const PHOTO_MAX_INPUT_BYTES = 2 * 1024 * 1024;
export const PHOTO_MAX_STORED_BYTES = 2 * 1024 * 1024;
export const PHOTO_MAX_EDGE = 512;
export const PHOTOS_DIR_NAME = 'student-photos';

/** Stored names are generated here: `photo-<32 hex>-<epoch ms>.png`. */
const STORED_NAME = /^photo-[a-f0-9]{32}-\d{10,16}\.png$/;

export function photosDir(userData: string): string {
  return path.join(userData, PHOTOS_DIR_NAME);
}

/** Detects the container by magic bytes; the extension never decides. */
export function detectImageType(buffer: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (buffer.byteLength < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Rejects an empty, oversized or non-image upload before anything is decoded. */
export function assertPhotoInput(buffer: Buffer): 'png' | 'jpeg' | 'webp' {
  if (buffer.byteLength === 0) throw new Error('INVALID_PHOTO');
  if (buffer.byteLength > PHOTO_MAX_INPUT_BYTES) throw new Error('PHOTO_TOO_LARGE');
  const type = detectImageType(buffer);
  if (!type) throw new Error('INVALID_PHOTO_TYPE');
  return type;
}

export function readPngSize(buffer: Buffer): { width: number; height: number } | null {
  if (detectImageType(buffer) !== 'png' || buffer.byteLength < 24) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/**
 * Persists an already-normalised PNG (≤512 px, decoded and resized in main) and
 * returns its stored name. The name is random so a replaced photo never keeps
 * the old bytes in the renderer's cache.
 */
export function storePhotoFile(userData: string, png: Buffer, now: Date): { fileName: string; dataUrl: string } {
  const size = readPngSize(png);
  if (!size || size.width < 1 || size.height < 1) throw new Error('INVALID_PHOTO');
  if (size.width > PHOTO_MAX_EDGE || size.height > PHOTO_MAX_EDGE) throw new Error('INVALID_PHOTO_SIZE');
  if (png.byteLength > PHOTO_MAX_STORED_BYTES) throw new Error('PHOTO_TOO_LARGE');
  const dir = photosDir(userData);
  fs.mkdirSync(dir, { recursive: true });
  const fileName = `photo-${crypto.randomBytes(16).toString('hex')}-${now.getTime()}.png`;
  const target = path.join(dir, fileName);
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, png, { mode: 0o600 });
  fs.renameSync(temp, target);
  return { fileName, dataUrl: `data:image/png;base64,${png.toString('base64')}` };
}

/** True only for a generated name that currently exists as a real file. */
export function isValidStoredPhoto(userData: string, stored: string): boolean {
  if (!STORED_NAME.test(stored)) return false;
  const file = path.join(photosDir(userData), stored);
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile();
  } catch {
    return false;
  }
}

/** Reads a stored photo as a data URL; unsafe names, symlinks and folders yield null. */
export function readStudentPhotoDataUrl(userData: string, stored: string | null | undefined): string | null {
  if (!stored || !STORED_NAME.test(stored)) return null;
  const file = path.join(photosDir(userData), stored);
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile()) return null;
    if (stat.size > PHOTO_MAX_STORED_BYTES) return null;
    const data = fs.readFileSync(file);
    if (!data.byteLength) return null;
    return `data:image/png;base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Deletes one stored photo; only generated names are ever touched. */
export function removeStudentPhoto(userData: string, stored: string | null | undefined): void {
  if (!stored || !STORED_NAME.test(stored)) return;
  fs.rmSync(path.join(photosDir(userData), stored), { force: true });
}
