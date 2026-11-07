import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

/**
 * Stable device fingerprint: Windows MachineGuid + CPU identifier + baseboard
 * serial, hashed with a fixed salt and truncated to 96 bits. The hostname is
 * deliberately excluded (S-4).
 */
const SALT = 'nasaq-center-device-v1';

function readRegistry(path: string, value: string): string | null {
  try {
    const out = execFileSync('reg', ['query', path, '/v', value], { encoding: 'utf8', windowsHide: true });
    const match = new RegExp(`${value}\\s+REG_SZ\\s+(.+)`, 'i').exec(out);
    return match?.[1]?.trim() ?? null;
  } catch {
    return null;
  }
}

function rawFingerprint(): string {
  if (process.platform === 'win32') {
    const machineGuid = readRegistry('HKLM\\SOFTWARE\\Microsoft\\Cryptography', 'MachineGuid');
    const cpu = process.env.PROCESSOR_IDENTIFIER ?? readRegistry('HKLM\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0', 'ProcessorNameString');
    const board = readRegistry('HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS', 'BaseBoardSerialNumber');
    return [machineGuid ?? 'no-guid', cpu ?? 'no-cpu', board ?? 'no-board'].join('|');
  }
  // Dev fallback on non-Windows: stable per machine, clearly marked via meta.
  return [os.platform(), os.arch(), os.cpus()[0]?.model ?? 'cpu', String(os.totalmem())].join('|');
}

export function deviceIdFromFingerprint(fingerprint: string): string {
  return crypto.createHash('sha256').update(`${SALT}|${fingerprint}`).digest('hex').slice(0, 24);
}

export function getDeviceId(): string {
  const override = process.env.NASAQ_DEVICE_ID;
  if (override && /^[0-9a-fA-F]{24}$/.test(override)) return override.toLowerCase();
  return deviceIdFromFingerprint(rawFingerprint());
}
