import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Install integrity (T-109, SPEC 4.2/4.3).
 *
 * Two independent layers protect the installed application:
 *  - the Electron `embeddedAsarIntegrityValidation` fuse validates the asar
 *    header and `onlyLoadAppFromAsar` makes it impossible to load unpacked code;
 *  - this manifest pins the SHA-256 of the files that actually execute (main
 *    bundle, preload, renderer entry) plus the license public key fingerprint,
 *    so a modified file inside a valid asar is still refused before the
 *    database opens.
 *
 * The manifest is produced at build time by `scripts/make-integrity.mjs`.
 */
export const INTEGRITY_MANIFEST_PATH = path.join('out', 'main', 'integrity.json');

/** Files whose content must match the build. License verifier and public key are compiled into the main bundle. */
export const INTEGRITY_FILES = ['out/main/index.js', 'out/preload/index.cjs', 'out/renderer/index.html'] as const;

export interface IntegrityManifest {
  version: 1;
  algorithm: 'sha256';
  generatedAt: string;
  appVersion: string;
  files: Record<string, string>;
  /** `sha256:<hex>` of the DER public key, so a swapped key cannot verify licenses. */
  publicKeySha256: string;
}

export type IntegrityFailure =
  | { code: 'MANIFEST_MISSING' }
  | { code: 'MANIFEST_INVALID'; detail: string }
  | { code: 'FILE_MISSING'; file: string }
  | { code: 'HASH_MISMATCH'; file: string }
  | { code: 'PUBLIC_KEY_MISMATCH' };

export type IntegrityResult = { ok: true } | { ok: false; failure: IntegrityFailure };

export function sha256(data: string | Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** Fingerprint of the license public key; whitespace never changes the key, so it never changes the fingerprint. */
export function publicKeyFingerprint(publicKeyB64: string): string {
  const normalized = publicKeyB64.replace(/\s+/g, '');
  return `sha256:${sha256(Buffer.from(normalized, 'base64'))}`;
}

export function fileSha256(file: string): string | null {
  try {
    return sha256(fs.readFileSync(file));
  } catch {
    return null;
  }
}

export interface BuildManifestOptions {
  appDir: string;
  publicKeyB64: string;
  appVersion: string;
  files?: readonly string[];
  now?: Date;
}

export function buildIntegrityManifest(options: BuildManifestOptions): IntegrityManifest {
  const files: Record<string, string> = {};
  for (const relative of options.files ?? INTEGRITY_FILES) {
    const hash = fileSha256(path.join(options.appDir, relative));
    if (!hash) throw new Error(`INTEGRITY_SOURCE_MISSING:${relative}`);
    files[relative.split(path.sep).join('/')] = hash;
  }
  return {
    version: 1,
    algorithm: 'sha256',
    generatedAt: (options.now ?? new Date()).toISOString(),
    appVersion: options.appVersion,
    files,
    publicKeySha256: publicKeyFingerprint(options.publicKeyB64),
  };
}

function readManifest(file: string): IntegrityResult {
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return { ok: false, failure: { code: 'MANIFEST_MISSING' } };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, failure: { code: 'MANIFEST_INVALID', detail: 'JSON' } };
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as IntegrityManifest).version !== 1 ||
    (parsed as IntegrityManifest).algorithm !== 'sha256' ||
    typeof (parsed as IntegrityManifest).files !== 'object' ||
    (parsed as IntegrityManifest).files === null ||
    typeof (parsed as IntegrityManifest).publicKeySha256 !== 'string'
  ) {
    return { ok: false, failure: { code: 'MANIFEST_INVALID', detail: 'SHAPE' } };
  }
  return { ok: true };
}

export interface VerifyOptions {
  appDir: string;
  publicKeyB64: string;
  manifestPath?: string;
  files?: readonly string[];
}

export function verifyIntegrity(options: VerifyOptions): IntegrityResult {
  const manifestPath = path.join(options.appDir, options.manifestPath ?? INTEGRITY_MANIFEST_PATH);
  const read = readManifest(manifestPath);
  if (!read.ok) return read;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as IntegrityManifest;

  if (manifest.publicKeySha256 !== publicKeyFingerprint(options.publicKeyB64)) {
    return { ok: false, failure: { code: 'PUBLIC_KEY_MISMATCH' } };
  }

  for (const relative of options.files ?? INTEGRITY_FILES) {
    const key = relative.split(path.sep).join('/');
    const expected = manifest.files[key];
    if (typeof expected !== 'string' || !/^[0-9a-f]{64}$/.test(expected)) {
      return { ok: false, failure: { code: 'MANIFEST_INVALID', detail: key } };
    }
    const actual = fileSha256(path.join(options.appDir, relative));
    if (!actual) return { ok: false, failure: { code: 'FILE_MISSING', file: key } };
    if (actual !== expected) return { ok: false, failure: { code: 'HASH_MISMATCH', file: key } };
  }
  return { ok: true };
}

/** Arabic text shown on the startup failure screen; never build this in the renderer. */
export function integrityMessage(failure: IntegrityFailure): string {
  switch (failure.code) {
    case 'MANIFEST_MISSING':
      return 'ملف التحقق من سلامة التثبيت غير موجود.';
    case 'MANIFEST_INVALID':
      return 'ملف التحقق من سلامة التثبيت تالف.';
    case 'FILE_MISSING':
      return `ملف أساسي مفقود من التثبيت: ${failure.file}`;
    case 'HASH_MISMATCH':
      return `تم تعديل ملف أساسي في التثبيت: ${failure.file}`;
    case 'PUBLIC_KEY_MISMATCH':
      return 'مفتاح الترخيص العام لا يطابق التثبيت الرسمي.';
  }
}
