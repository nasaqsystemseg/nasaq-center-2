import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  INTEGRITY_FILES,
  INTEGRITY_MANIFEST_PATH,
  buildIntegrityManifest,
  integrityMessage,
  publicKeyFingerprint,
  verifyIntegrity,
} from './integrity';

const KEY = 'MCowBQYDK2VwAyEAexampleKeyMaterialForTests0123456789abc=';
const OTHER_KEY = 'MCowBQYDK2VwAyEArotatedKeyMaterialForTests9876543210zyx=';
const VERSION = '9.9.9';

let appDir: string;

function manifestFile(): string {
  return path.join(appDir, INTEGRITY_MANIFEST_PATH);
}

function writeFiles(): void {
  for (const relative of INTEGRITY_FILES) {
    const file = path.join(appDir, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `// ${relative}\nconsole.log('${relative}');\n`);
  }
}

function writeManifest(publicKey = KEY): void {
  fs.mkdirSync(path.dirname(manifestFile()), { recursive: true });
  fs.writeFileSync(manifestFile(), JSON.stringify(buildIntegrityManifest({ appDir, publicKeyB64: publicKey, appVersion: VERSION })));
}

beforeEach(() => {
  appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-integrity-'));
  writeFiles();
  writeManifest();
});

afterEach(() => {
  fs.rmSync(appDir, { recursive: true, force: true });
});

describe('install integrity manifest (T-109)', () => {
  it('accepts an untouched build and pins every executable file plus the public key', () => {
    const result = verifyIntegrity({ appDir, publicKeyB64: KEY });
    expect(result).toEqual({ ok: true });

    const manifest = JSON.parse(fs.readFileSync(manifestFile(), 'utf8'));
    expect(Object.keys(manifest.files).sort()).toEqual([...INTEGRITY_FILES].sort());
    expect(manifest.publicKeySha256).toBe(publicKeyFingerprint(KEY));
    expect(manifest.algorithm).toBe('sha256');
    expect(manifest.appVersion).toBe(VERSION);
  });

  it('refuses a modified main bundle', () => {
    const file = path.join(appDir, 'out/main/index.js');
    fs.appendFileSync(file, '\n// injected\n');
    const result = verifyIntegrity({ appDir, publicKeyB64: KEY });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure).toEqual({ code: 'HASH_MISMATCH', file: 'out/main/index.js' });
      expect(integrityMessage(result.failure)).toContain('تم تعديل');
    }
  });

  it('refuses a modified preload and a modified renderer entry', () => {
    fs.writeFileSync(path.join(appDir, 'out/preload/index.cjs'), 'tampered\n');
    const preload = verifyIntegrity({ appDir, publicKeyB64: KEY });
    expect(preload.ok).toBe(false);
    if (!preload.ok) expect(preload.failure).toEqual({ code: 'HASH_MISMATCH', file: 'out/preload/index.cjs' });

    writeFiles();
    fs.writeFileSync(path.join(appDir, 'out/renderer/index.html'), '<html><script src="evil.js"></script></html>');
    const renderer = verifyIntegrity({ appDir, publicKeyB64: KEY });
    expect(renderer.ok).toBe(false);
    if (!renderer.ok) expect(renderer.failure).toEqual({ code: 'HASH_MISMATCH', file: 'out/renderer/index.html' });
  });

  it('refuses a swapped license public key', () => {
    const result = verifyIntegrity({ appDir, publicKeyB64: OTHER_KEY });
    expect(result).toEqual({ ok: false, failure: { code: 'PUBLIC_KEY_MISMATCH' } });
  });

  it('refuses a missing manifest, a missing file and a corrupt manifest', () => {
    fs.rmSync(manifestFile());
    expect(verifyIntegrity({ appDir, publicKeyB64: KEY })).toEqual({ ok: false, failure: { code: 'MANIFEST_MISSING' } });

    writeManifest();
    fs.rmSync(path.join(appDir, 'out/preload/index.cjs'));
    expect(verifyIntegrity({ appDir, publicKeyB64: KEY })).toEqual({
      ok: false,
      failure: { code: 'FILE_MISSING', file: 'out/preload/index.cjs' },
    });

    fs.writeFileSync(manifestFile(), '{not json');
    expect(verifyIntegrity({ appDir, publicKeyB64: KEY })).toEqual({
      ok: false,
      failure: { code: 'MANIFEST_INVALID', detail: 'JSON' },
    });
  });

  it('ignores whitespace in the public key when fingerprinting', () => {
    expect(publicKeyFingerprint(`  ${KEY.slice(0, 20)}\n  ${KEY.slice(20)}  `)).toBe(publicKeyFingerprint(KEY));
  });

  it('describes every failure in Arabic for the startup screen', () => {
    const messages = [
      integrityMessage({ code: 'MANIFEST_MISSING' }),
      integrityMessage({ code: 'MANIFEST_INVALID', detail: 'JSON' }),
      integrityMessage({ code: 'FILE_MISSING', file: 'a.js' }),
      integrityMessage({ code: 'HASH_MISMATCH', file: 'a.js' }),
      integrityMessage({ code: 'PUBLIC_KEY_MISMATCH' }),
    ];
    for (const message of messages) {
      expect(message.length).toBeGreaterThan(20);
      expect(/[\u0600-\u06FF]/.test(message)).toBe(true);
    }
  });
});
