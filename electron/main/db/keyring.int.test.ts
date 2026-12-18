import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Electron's safeStorage is not available under vitest, so it is replaced by a
// stand-in that fails exactly like Windows does when the installed executable
// changes: an old blob no longer decrypts (B-052).
const state = vi.hoisted(() => ({ encryptionAvailable: true }));

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => state.encryptionAvailable,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, 'utf8'),
    decryptString: (buffer: Buffer) => {
      const text = buffer.toString('utf8');
      if (!text.startsWith('enc:')) {
        throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
      }
      return text.slice(4);
    },
  },
}));

import { KeyUnlockRequiredError, loadOrCreateDatabaseKey, saveDatabaseKey, unlockDatabaseKey } from './keyring';

let dir: string;
let keyFile: string;
let recoveryFile: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-keyring-'));
  keyFile = path.join(dir, 'nasaq.key');
  recoveryFile = path.join(dir, 'nasaq.recovery');
  state.encryptionAvailable = true;
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Simulates the installer replacing the executable: the stored blob is now foreign. */
function breakStoredKey(): void {
  fs.writeFileSync(keyFile, JSON.stringify({ mode: 'safeStorage', data: Buffer.from('foreign-blob').toString('base64') }));
}

describe('database key after a reinstall (B-052)', () => {
  it('creates a 64-hex key and a recovery file on first run', () => {
    const created = loadOrCreateDatabaseKey(keyFile, recoveryFile);
    expect(created.key).toMatch(/^[0-9a-f]{64}$/);
    // 32 random bytes are 52 characters in this alphabet: ten full groups and a 2-char tail.
    expect(created.recoveryKey).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){9}-[A-Z2-9]{2}$/);
    expect(fs.existsSync(keyFile)).toBe(true);
    expect(fs.existsSync(recoveryFile)).toBe(true);
    expect(loadOrCreateDatabaseKey(keyFile, recoveryFile).key).toBe(created.key);
  });

  it('reports KEY_UNLOCK_REQUIRED instead of crashing when the blob is foreign', () => {
    const created = loadOrCreateDatabaseKey(keyFile, recoveryFile);
    saveDatabaseKey(keyFile, created.key);
    breakStoredKey();
    expect(() => loadOrCreateDatabaseKey(keyFile, recoveryFile)).toThrow(KeyUnlockRequiredError);
    try {
      loadOrCreateDatabaseKey(keyFile, recoveryFile);
    } catch (error) {
      expect((error as Error).message).toBe('KEY_UNLOCK_REQUIRED');
    }
  });

  it('unwraps the key with the recovery key, rewraps it, and the next start is normal', () => {
    const created = loadOrCreateDatabaseKey(keyFile, recoveryFile);
    breakStoredKey();
    const unlocked = unlockDatabaseKey(keyFile, recoveryFile, created.recoveryKey!);
    expect(unlocked).toBe(created.key);
    // The key file is usable again without the recovery key.
    expect(loadOrCreateDatabaseKey(keyFile, recoveryFile).key).toBe(created.key);
    const stored = JSON.parse(fs.readFileSync(keyFile, 'utf8')) as { mode: string; data: string };
    expect(stored.mode).toBe('safeStorage');
    expect(Buffer.from(stored.data, 'base64').toString('utf8')).toBe(`enc:${created.key}`);
  });

  it('accepts the key with spaces or lowercase, as a person would type it', () => {
    const created = loadOrCreateDatabaseKey(keyFile, recoveryFile);
    breakStoredKey();
    const messy = ` ${created.recoveryKey!.toLowerCase().replace(/-/g, ' ')} `;
    expect(unlockDatabaseKey(keyFile, recoveryFile, messy)).toBe(created.key);
  });

  it('rejects a wrong recovery key and leaves the stored key untouched', () => {
    loadOrCreateDatabaseKey(keyFile, recoveryFile);
    breakStoredKey();
    const before = fs.readFileSync(keyFile, 'utf8');
    expect(() => unlockDatabaseKey(keyFile, recoveryFile, 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE')).toThrow(/INVALID_RECOVERY_KEY/);
    expect(fs.readFileSync(keyFile, 'utf8')).toBe(before);
  });

  it('reports NO_RECOVERY_FILE when the recovery file is missing', () => {
    loadOrCreateDatabaseKey(keyFile, recoveryFile);
    breakStoredKey();
    fs.rmSync(recoveryFile);
    expect(() => unlockDatabaseKey(keyFile, recoveryFile, 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE')).toThrow(/NO_RECOVERY_FILE/);
  });

  it('keeps the plain mode working when the OS has no encryption backend', () => {
    state.encryptionAvailable = false;
    const created = loadOrCreateDatabaseKey(keyFile, recoveryFile);
    const stored = JSON.parse(fs.readFileSync(keyFile, 'utf8')) as { mode: string };
    expect(stored.mode).toBe('plain');
    expect(created.recoveryKey).not.toBeNull();
    expect(loadOrCreateDatabaseKey(keyFile, recoveryFile).key).toBe(created.key);
  });
});
