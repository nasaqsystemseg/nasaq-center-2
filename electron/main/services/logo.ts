import fs from 'node:fs';
import path from 'node:path';

export const LOGO_MAX_BYTES = 1024 * 1024;
const ALLOWED: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function resolveStored(userData: string, stored: string): string | null {
  if (!stored) return null;
  const base = path.basename(stored);
  if (base !== stored) return null;
  return path.join(userData, base);
}

/** Reads the stored logo as a data URL for bootstrap and printed headers. */
export function readLogoDataUrl(userData: string, stored: string): string | null {
  const file = resolveStored(userData, stored);
  if (!file || !fs.existsSync(file)) return null;
  const ext = path.extname(file).toLowerCase();
  const mime = ALLOWED[ext];
  if (!mime) return null;
  try {
    const data = fs.readFileSync(file);
    if (data.byteLength > LOGO_MAX_BYTES) return null;
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

function validateImage(source: string, buffer: Buffer): void {
  const ext = path.extname(source).toLowerCase();
  if (!ALLOWED[ext]) throw new Error('INVALID_LOGO_TYPE');
  if (buffer.byteLength === 0) throw new Error('INVALID_LOGO_FILE');
  if (buffer.byteLength > LOGO_MAX_BYTES) throw new Error('LOGO_TOO_LARGE');
  if (ext === '.png' && !(buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)) {
    throw new Error('INVALID_LOGO_FILE');
  }
  if ((ext === '.jpg' || ext === '.jpeg') && !(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) {
    throw new Error('INVALID_LOGO_FILE');
  }
  if (ext === '.svg') {
    const head = buffer.toString('utf8', 0, Math.min(buffer.byteLength, 2048)).toLowerCase();
    if (!head.includes('<svg')) throw new Error('INVALID_LOGO_FILE');
  }
}

/** Copies a user-chosen image into the profile and returns its stored name. */
export function storeLogo(userData: string, source: string): { fileName: string; dataUrl: string } {
  const buffer = fs.readFileSync(source);
  validateImage(source, buffer);
  const ext = path.extname(source).toLowerCase();
  removeLogoFiles(userData);
  const fileName = `logo${ext}`;
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(path.join(userData, fileName), buffer);
  const dataUrl = readLogoDataUrl(userData, fileName);
  if (!dataUrl) throw new Error('INVALID_LOGO_FILE');
  return { fileName, dataUrl };
}

/** Removes every stored logo variant; safe to call when none exists. */
export function removeLogoFiles(userData: string): void {
  for (const ext of Object.keys(ALLOWED)) {
    fs.rmSync(path.join(userData, `logo${ext}`), { force: true });
  }
}
