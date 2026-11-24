import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOGO_MAX_BYTES, readLogoDataUrl, removeLogoFiles, storeLogo } from './logo';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

let dir: string;
let source: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-logo-'));
  source = path.join(dir, 'picked.png');
  fs.writeFileSync(source, PNG);
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('logo — profile storage', () => {
  it('copies the chosen image into the profile and reads it back as a data URL', () => {
    const stored = storeLogo(dir, source);
    expect(stored.fileName).toBe('logo.png');
    expect(stored.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(readLogoDataUrl(dir, 'logo.png')).toBe(stored.dataUrl);
  });

  it('rejects a name that escapes the profile folder', () => {
    expect(readLogoDataUrl(dir, '../logo.png')).toBeNull();
    expect(readLogoDataUrl(dir, 'C:\\logo.png')).toBeNull();
  });

  it('rejects a file that does not match its extension', () => {
    const fake = path.join(dir, 'fake.png');
    fs.writeFileSync(fake, 'not a png');
    expect(() => storeLogo(dir, fake)).toThrow('INVALID_LOGO_FILE');
  });

  it('rejects files above one megabyte', () => {
    const big = path.join(dir, 'big.png');
    fs.writeFileSync(big, Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_BYTES)]));
    expect(() => storeLogo(dir, big)).toThrow('LOGO_TOO_LARGE');
  });

  it('removes every stored variant and tolerates an empty profile', () => {
    storeLogo(dir, source);
    removeLogoFiles(dir);
    expect(readLogoDataUrl(dir, 'logo.png')).toBeNull();
    expect(() => removeLogoFiles(dir)).not.toThrow();
  });
});
