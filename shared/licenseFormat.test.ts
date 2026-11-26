import { describe, expect, it } from 'vitest';
import {
  LICENSE_PREFIX,
  PAYLOAD_BYTES,
  SIGNATURE_BYTES,
  TOTAL_BYTES,
  formatLicenseKey,
  parseLicenseKey,
} from './licenseFormat';

const payload = new Uint8Array(PAYLOAD_BYTES);
payload[0] = 1;
for (let i = 0; i < 12; i++) payload[1 + i] = i + 1;
new DataView(payload.buffer).setUint32(13, 20_000, false);
new DataView(payload.buffer).setUint32(17, 20_365, false);
new DataView(payload.buffer).setUint16(21, 7, false);
const signature = new Uint8Array(SIGNATURE_BYTES).fill(0xab);

describe('licence key wire format (C-039)', () => {
  it('encodes 23 payload + 64 signature bytes as a 172-character NSQ1 key', () => {
    const key = formatLicenseKey(payload, signature);
    expect(TOTAL_BYTES).toBe(87);
    expect(key.startsWith(LICENSE_PREFIX)).toBe(true);
    expect(key).toHaveLength(172);
    // Prefix plus 28 five-character Base32 groups.
    expect(key.split('-')).toHaveLength(29);
    expect(key.slice(LICENSE_PREFIX.length).replace(/-/g, '')).toHaveLength(140);
  });

  it('parses the key back to the same payload and signature', () => {
    const parsed = parseLicenseKey(formatLicenseKey(payload, signature));
    expect(parsed.payloadBytes).toEqual(payload);
    expect(parsed.signature).toEqual(signature);
    expect(parsed.payload).toMatchObject({ version: 1, issuedDay: 20_000, expiryDay: 20_365, keyId: 7 });
  });

  it('accepts spaces, dashes and lower case in user input', () => {
    const key = formatLicenseKey(payload, signature);
    const messy = `  ${key.toLowerCase().replace(/-/g, ' ')}  `;
    expect(parseLicenseKey(messy).payload.expiryDay).toBe(20_365);
  });

  it('rejects a body that decodes to the wrong number of bytes', () => {
    const key = formatLicenseKey(payload, signature);
    expect(() => parseLicenseKey(`${key}A`)).toThrow('MALFORMED_KEY');
    expect(() => parseLicenseKey(key.slice(0, -1))).toThrow('MALFORMED_KEY');
  });
});
