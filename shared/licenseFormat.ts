/**
 * License key wire format shared by the app and the key generator.
 *
 * Layout (big-endian, 87 bytes before Base32):
 *   payload (23): version u8 | device id 12 bytes | issued day u32 |
 *                 expiry day u32 | key id u16
 *   signature (64): Ed25519 over the 23 payload bytes
 *
 * 87 bytes encode to 140 Base32 characters (28 groups of 5), rendered as
 * `NSQ1-` followed by the 28 hyphen-separated groups: 5 + 140 + 27 = 172
 * characters. SPEC §9.3's 130–150 estimate predates the Ed25519 signature;
 * decision C-039 records the measured length and this comment is the code-side
 * source of truth. Tests assert the 172-character shape.
 */

export const LICENSE_PREFIX = 'NSQ1-';
export const LICENSE_VERSION = 1;
export const DEVICE_BYTES = 12;
export const PAYLOAD_BYTES = 1 + DEVICE_BYTES + 4 + 4 + 2; // 23
export const SIGNATURE_BYTES = 64;
export const TOTAL_BYTES = PAYLOAD_BYTES + SIGNATURE_BYTES; // 87
export const GRACE_DAYS = 7;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(bytes);
}

export interface LicensePayload {
  version: number;
  deviceId: string; // 24 hex chars
  issuedDay: number; // days since 1970-01-01 UTC
  expiryDay: number;
  keyId: number;
}

export function dayNumber(date: Date): number {
  return Math.floor(date.getTime() / 86_400_000);
}

export function dayToDate(day: number): Date {
  return new Date(day * 86_400_000);
}

export function encodePayload(payload: LicensePayload): Uint8Array {
  const buf = new Uint8Array(PAYLOAD_BYTES);
  buf[0] = payload.version;
  const hex = payload.deviceId.replace(/[^0-9a-fA-F]/g, '');
  if (hex.length !== DEVICE_BYTES * 2) throw new Error('INVALID_DEVICE_ID');
  for (let i = 0; i < DEVICE_BYTES; i++) buf[1 + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const view = new DataView(buf.buffer);
  view.setUint32(13, payload.issuedDay, false);
  view.setUint32(17, payload.expiryDay, false);
  view.setUint16(21, payload.keyId, false);
  return buf;
}

export function decodePayload(bytes: Uint8Array): LicensePayload {
  if (bytes.length < PAYLOAD_BYTES) throw new Error('MALFORMED_KEY');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let deviceId = '';
  for (let i = 0; i < DEVICE_BYTES; i++) deviceId += bytes[1 + i]!.toString(16).padStart(2, '0');
  return {
    version: bytes[0]!,
    deviceId,
    issuedDay: view.getUint32(13, false),
    expiryDay: view.getUint32(17, false),
    keyId: view.getUint16(21, false),
  };
}

export function formatLicenseKey(payload: Uint8Array, signature: Uint8Array): string {
  const all = new Uint8Array(payload.length + signature.length);
  all.set(payload, 0);
  all.set(signature, payload.length);
  const b32 = base32Encode(all);
  const groups = b32.match(/.{1,5}/g) ?? [];
  return `${LICENSE_PREFIX}${groups.join('-')}`;
}

export function parseLicenseKey(key: string): { payloadBytes: Uint8Array; signature: Uint8Array; payload: LicensePayload } {
  // `trim()` does not remove a UTF-8 BOM, and Windows editors/Notepad add one
  // to a saved .nsqlic; strip it before the prefix check (B-022).
  const trimmed = key.replace(/^\uFEFF/, '').trim();
  if (!/^NSQ1[-:\s]/i.test(trimmed)) throw new Error('MALFORMED_KEY');
  const body = trimmed.replace(/^NSQ1/i, '').replace(/[^A-Za-z2-7]/g, '');
  const bytes = base32Decode(body);
  if (bytes.length !== TOTAL_BYTES) throw new Error('MALFORMED_KEY');
  const payloadBytes = bytes.slice(0, PAYLOAD_BYTES);
  const signature = bytes.slice(PAYLOAD_BYTES);
  const payload = decodePayload(payloadBytes);
  if (payload.version !== LICENSE_VERSION) throw new Error('UNSUPPORTED_VERSION');
  return { payloadBytes, signature, payload };
}

/** Renders a device id (24 hex chars) as 6 groups of 4. */
export function formatDeviceId(deviceId: string): string {
  const clean = deviceId.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  return (clean.match(/.{1,4}/g) ?? []).join(' ');
}

export function isValidDeviceId(deviceId: string): boolean {
  return /^[0-9a-fA-F]{24}$/.test(deviceId.replace(/[\s-]/g, ''));
}
