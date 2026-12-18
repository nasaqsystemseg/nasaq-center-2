import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PHOTO_MAX_INPUT_BYTES,
  assertPhotoInput,
  detectImageType,
  isValidStoredPhoto,
  photosDir,
  readPngSize,
  readStudentPhotoDataUrl,
  removeStudentPhoto,
  storePhotoFile,
} from './studentPhotos';

const NOW = new Date(2026, 10, 25, 12, 0, 0);
let dir: string;

/**
 * On a Windows account without symlink privilege `fs.symlinkSync` blocks for
 * ~31s before it throws EPERM (Developer Mode off and a security scanner in the
 * path), which is longer than any fair assertion timeout. Probe the privilege
 * once in a child process with a hard time limit, so the test runs its real
 * assertions wherever symlinks work and says why it cannot elsewhere.
 */
function symlinkPrivilege(): boolean {
  const script = `const fs=require('fs'),os=require('os'),path=require('path');const d=fs.mkdtempSync(path.join(os.tmpdir(),'probe-'));fs.writeFileSync(path.join(d,'t'),'x');fs.symlinkSync(path.join(d,'t'),path.join(d,'l'),'file');`;
  try {
    execFileSync(process.execPath, ['-e', script], { stdio: 'ignore', timeout: 4_000 });
    return true;
  } catch {
    return false;
  }
}

const CAN_SYMLINK = symlinkPrivilege();

function png(width: number, height: number): Buffer {
  const image = new PNG({ width, height });
  image.data.fill(180);
  return PNG.sync.write(image);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-photo-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('photo input validation', () => {
  it('accepts PNG, JPEG and WebP by magic bytes even without an extension', () => {
    expect(detectImageType(png(20, 20))).toBe('png');
    expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('jpeg');
    expect(detectImageType(Buffer.from('RIFF0000WEBPVP8 ', 'latin1'))).toBe('webp');
    expect(assertPhotoInput(png(20, 20))).toBe('png');
  });

  it('rejects a disguised text file, an empty file and anything above 2 MB', () => {
    const fake = Buffer.from('this is not an image at all');
    expect(() => assertPhotoInput(fake)).toThrow('INVALID_PHOTO_TYPE');
    expect(() => assertPhotoInput(Buffer.alloc(0))).toThrow('INVALID_PHOTO');
    const big = Buffer.concat([png(20, 20), Buffer.alloc(PHOTO_MAX_INPUT_BYTES)]);
    expect(() => assertPhotoInput(big)).toThrow('PHOTO_TOO_LARGE');
  });

  it('reads the PNG dimensions from the header', () => {
    expect(readPngSize(png(600, 400))).toEqual({ width: 600, height: 400 });
    expect(readPngSize(Buffer.from('not a png at all'))).toBeNull();
  });
});

describe('photo storage', () => {
  it('writes a generated name under the profile photos folder and reads it back', () => {
    const stored = storePhotoFile(dir, png(512, 512), NOW);
    expect(stored.fileName).toMatch(/^photo-[a-f0-9]{32}-\d{13}\.png$/);
    expect(fs.existsSync(path.join(photosDir(dir), stored.fileName))).toBe(true);
    expect(stored.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(readStudentPhotoDataUrl(dir, stored.fileName)).toBe(stored.dataUrl);
    expect(isValidStoredPhoto(dir, stored.fileName)).toBe(true);
  });

  it('refuses a PNG larger than 512 px and a non-PNG body', () => {
    expect(() => storePhotoFile(dir, png(600, 400), NOW)).toThrow('INVALID_PHOTO_SIZE');
    expect(() => storePhotoFile(dir, Buffer.from('nope'), NOW)).toThrow('INVALID_PHOTO');
  });

  it('never resolves traversal, absolute paths or a name that is not generated', () => {
    const stored = storePhotoFile(dir, png(64, 64), NOW);
    const outside = path.join(dir, 'outside.png');
    fs.copyFileSync(path.join(photosDir(dir), stored.fileName), outside);
    expect(readStudentPhotoDataUrl(dir, '../outside.png')).toBeNull();
    expect(readStudentPhotoDataUrl(dir, outside)).toBeNull();
    expect(readStudentPhotoDataUrl(dir, 'photo-..png')).toBeNull();
    expect(readStudentPhotoDataUrl(dir, null)).toBeNull();
    expect(isValidStoredPhoto(dir, '../outside.png')).toBe(false);
  });

  it('does not follow a symlink that matches the stored-name pattern', (ctx) => {
    if (!CAN_SYMLINK) ctx.skip(); // Windows without symlink privilege; the traversal cases above still cover the guard.
    const stored = storePhotoFile(dir, png(64, 64), NOW);
    const outside = path.join(dir, 'outside.png');
    fs.copyFileSync(path.join(photosDir(dir), stored.fileName), outside);
    const link = path.join(photosDir(dir), 'photo-' + 'a'.repeat(32) + '-1700000000000.png');
    fs.symlinkSync(outside, link, 'file');
    expect(readStudentPhotoDataUrl(dir, path.basename(link))).toBeNull();
    expect(isValidStoredPhoto(dir, path.basename(link))).toBe(false);
  });

  it('removes only a generated stored photo', () => {
    const stored = storePhotoFile(dir, png(64, 64), NOW);
    const outside = path.join(dir, 'keep.png');
    fs.writeFileSync(outside, 'keep');
    removeStudentPhoto(dir, '../keep.png');
    expect(fs.existsSync(outside)).toBe(true);
    removeStudentPhoto(dir, stored.fileName);
    expect(readStudentPhotoDataUrl(dir, stored.fileName)).toBeNull();
  });
});
