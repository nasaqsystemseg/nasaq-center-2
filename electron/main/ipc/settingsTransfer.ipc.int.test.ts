import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AT, createFixture, type Fixture } from '../services/test-fixture';
import { AuthService, hashSecret } from '../services/auth';
import { LicenseService } from '../license/service';
import { IpcRegistry, type AppPaths } from './registry';
import { registerHandlers } from './handlers';
import { exportSettings } from '../services/settingsTransfer';

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

let f: Fixture;
let dir: string;
let registry: IpcRegistry;
let auth: AuthService;

function paths(root: string): AppPaths {
  return {
    userData: root,
    dbFile: path.join(root, 'nasaq.db'),
    backupsDir: path.join(root, 'backups'),
    logsDir: path.join(root, 'logs'),
    keyFile: path.join(root, 'nasaq.key'),
    recoveryFile: path.join(root, 'nasaq.recovery'),
    exportsDir: path.join(root, 'exports'),
    tempDir: path.join(root, 'temp'),
  };
}

function build(): IpcRegistry {
  auth = new AuthService(f.db, f.settings, () => AT);
  const license = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
  license.activate(TEST_KEY, 1);
  const r = new IpcRegistry({
    db: f.db,
    auth,
    settings: f.settings,
    license,
    paths: paths(dir),
    dbKey: 'test',
    now: () => AT,
    broadcast: () => {},
    version: '1.0.0',
    recoveryKey: 'recovery',
  });
  registerHandlers(r);
  auth.current = f.admin;
  return r;
}

function encoded(settings: Record<string, unknown>): string {
  const text = JSON.stringify({
    format: 'nasaq-settings',
    version: 1,
    exportedAt: AT.toISOString(),
    centerName: 'سنتر آخر',
    settings,
  });
  return Buffer.from(text, 'utf8').toString('base64');
}

beforeEach(async () => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-settings-ipc-'));
  registry = build();
  auth.current = f.admin;
  f.db.prepare('UPDATE users SET password_hash=? WHERE id=1').run(await hashSecret('admin-pass'));
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('settings transfer — IPC surface', () => {
  it('exports a JSON file into the profile exports folder', async () => {
    const result = await registry.invoke('settings.export', undefined);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as { path: string; fileName: string; keys: number };
    expect(data.fileName).toMatch(/^nasaq-settings-\d{8}-\d{6}\.json$/);
    expect(fs.existsSync(path.join(dir, 'exports', data.fileName))).toBe(true);
    const written = JSON.parse(fs.readFileSync(data.path, 'utf8'));
    expect(written.format).toBe('nasaq-settings');
    expect(Object.keys(written.settings)).toHaveLength(data.keys);
    expect(written.settings['center.name']).toBe('نسق سنتر');
    expect(written.settings['backup.location']).toBeUndefined();
    expect(written.settings['system.logActions']).toBeUndefined();
  });

  it('previews the diff without writing and never returns the raw value map', async () => {
    const result = await registry.invoke('settings.importPreview', {
      fileName: 'x.json',
      data: encoded({ 'collection.graceDays': 10 }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const preview = result.data as { changed: number; entries: { key: string; before: unknown; after: unknown }[]; values?: unknown };
    expect(preview.changed).toBe(1);
    expect(preview.entries[0]).toMatchObject({ key: 'collection.graceDays', before: 7, after: 10 });
    expect(preview.values).toBeUndefined();
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
  });

  it('refuses to apply without the admin password', async () => {
    const data = encoded({ 'collection.graceDays': 10 });
    const wrong = await registry.invoke('settings.importCommit', { fileName: 'x.json', data, password: 'nope' });
    expect(wrong.ok === false && wrong.error.code).toBe('INVALID_PASSWORD');
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);

    const right = await registry.invoke('settings.importCommit', { fileName: 'x.json', data, password: 'admin-pass' });
    expect(right.ok).toBe(true);
    if (right.ok) expect((right.data as { changed: string[] }).changed).toEqual(['collection.graceDays']);
    expect(f.settings.getNumber('collection.graceDays')).toBe(10);
    const rows = f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='settings.import'").get() as { n: number };
    expect(rows.n).toBe(1);
  });

  it('rejects an invalid file before asking for the password and blocks a non-admin writer', async () => {
    const invalid = await registry.invoke('settings.importCommit', {
      fileName: 'x.json',
      data: Buffer.from('{"format":"nope"}', 'utf8').toString('base64'),
      password: 'admin-pass',
    });
    expect(invalid.ok === false && invalid.error.code).toBe('INVALID_SETTINGS_FILE');

    auth.current = f.secretary;
    const denied = await registry.invoke('settings.export', undefined);
    expect(denied.ok === false && denied.error.code).toBe('FORBIDDEN');
  });

  it('accepts a file produced by a previous installation', async () => {
    const previous = JSON.stringify({
      ...exportSettings(f.settings, AT),
      settings: { ...exportSettings(f.settings, AT).settings, 'center.name': 'سنتر سابق', 'exams.passPercent': 60 },
    });
    const result = await registry.invoke('settings.importCommit', {
      fileName: 'old.json',
      data: Buffer.from(previous, 'utf8').toString('base64'),
      password: 'admin-pass',
    });
    expect(result.ok).toBe(true);
    expect(f.settings.getString('center.name')).toBe('سنتر سابق');
    expect(f.settings.getNumber('exams.passPercent')).toBe(60);
  });
});
