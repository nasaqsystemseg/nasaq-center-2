import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AT, createFixture, type Fixture } from './test-fixture';
import { LOCKED_SETTINGS, SETTINGS } from './settings';
import {
  exportSettings,
  importSettings,
  previewSettings,
  readSettingsFile,
  SETTINGS_FILE_FORMAT,
  SETTINGS_FILE_VERSION,
  TRANSFER_EXCLUDED_KEYS,
} from './settingsTransfer';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function fileText(settings: Record<string, unknown>, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: SETTINGS_FILE_FORMAT,
    version: SETTINGS_FILE_VERSION,
    exportedAt: AT.toISOString(),
    centerName: 'سنتر آخر',
    settings,
    ...overrides,
  });
}

function countLogs(action: string): number {
  return (f.db.prepare('SELECT COUNT(*) AS n FROM logs WHERE action=?').get(action) as { n: number }).n;
}

function countAllLogs(): number {
  return (f.db.prepare('SELECT COUNT(*) AS n FROM logs').get() as { n: number }).n;
}

describe('settings export', () => {
  it('exports every transferable setting and no locked, profile-bound or secret value', () => {
    const file = exportSettings(f.settings, AT);
    expect(file.format).toBe(SETTINGS_FILE_FORMAT);
    expect(file.version).toBe(SETTINGS_FILE_VERSION);
    expect(file.centerName).toBe('نسق سنتر');
    const keys = Object.keys(file.settings);
    expect(keys.length).toBeGreaterThan(40);
    expect(keys).toContain('center.name');
    expect(keys).toContain('collection.graceDays');
    for (const key of Object.keys(TRANSFER_EXCLUDED_KEYS)) expect(keys).not.toContain(key);
    for (const key of Object.keys(LOCKED_SETTINGS)) expect(keys).not.toContain(key);
    expect(keys.every((key) => SETTINGS.some((def) => def.key === key))).toBe(true);
    const json = JSON.stringify(file);
    expect(json).not.toMatch(/password|pin_hash|recovery|private.?key|licen[cs]e/i);
  });
});

describe('settings import', () => {
  it('round-trips an exported file and writes exactly one settings.import row', () => {
    f.settings.update({ 'center.name': 'مركز النور', 'collection.graceDays': 10 }, 1);
    const text = JSON.stringify(exportSettings(f.settings, AT));
    f.settings.reset(1);
    const updatesBefore = countLogs('settings.update');
    const importsBefore = countLogs('settings.import');

    const result = importSettings(f.db, f.settings, 1, { fileName: 'nasaq.json', text }, AT);

    expect(result.changed.sort()).toEqual(['center.name', 'collection.graceDays']);
    expect(f.settings.getString('center.name')).toBe('مركز النور');
    expect(f.settings.getNumber('collection.graceDays')).toBe(10);
    expect(countLogs('settings.import')).toBe(importsBefore + 1);
    // The aggregate row replaces per-key rows so the log reads as one operation.
    expect(countLogs('settings.update')).toBe(updatesBefore);
    const row = f.db.prepare("SELECT details_json, user_id FROM logs WHERE action='settings.import'").get() as {
      details_json: string;
      user_id: number;
    };
    const details = JSON.parse(row.details_json);
    expect(row.user_id).toBe(1);
    expect(details.fileName).toBe('nasaq.json');
    expect(details.changed.sort()).toEqual(['center.name', 'collection.graceDays']);
    expect(details.changes).toEqual(
      expect.arrayContaining([{ key: 'collection.graceDays', label: 'فترة السماح (يوم)', before: 7, after: 10 }]),
    );
  });

  it('previews before/after without writing anything', () => {
    const before = countAllLogs();
    const preview = previewSettings(f.settings, fileText({ 'collection.graceDays': 10, 'center.name': 'نسق سنتر' }));
    expect(preview.changed).toBe(1);
    expect(preview.unchanged).toBe(1);
    expect(preview.entries.find((entry) => entry.key === 'collection.graceDays')).toMatchObject({
      label: 'فترة السماح (يوم)',
      before: 7,
      after: 10,
      changed: true,
    });
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
    expect(countAllLogs()).toBe(before);
  });

  it('is a no-op that logs nothing when the file matches the current settings', () => {
    const text = JSON.stringify(exportSettings(f.settings, AT));
    const before = countAllLogs();
    const result = importSettings(f.db, f.settings, 1, { fileName: 'same.json', text }, AT);
    expect(result.changed).toEqual([]);
    expect(countAllLogs()).toBe(before);
  });

  it('applies the whole file or nothing when one value is invalid', () => {
    expect(() =>
      importSettings(f.db, f.settings, 1, {
        fileName: 'bad.json',
        text: fileText({ 'collection.graceDays': 10, 'center.name': '' }),
      }, AT),
    ).toThrow('INVALID_SETTING:center.name');
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
    expect(countLogs('settings.import')).toBe(0);
  });

  it('rejects malformed files, another format, another version, unknown, locked and profile-bound keys', () => {
    expect(() => readSettingsFile('{oops')).toThrow('INVALID_SETTINGS_FILE');
    expect(() => readSettingsFile(JSON.stringify({ format: 'other', version: 1, settings: { 'center.name': 'x' } }))).toThrow(
      'INVALID_SETTINGS_FILE',
    );
    expect(() => readSettingsFile(fileText({ 'center.name': 'x' }, { version: 99 }))).toThrow('UNSUPPORTED_SETTINGS_VERSION');
    expect(() => readSettingsFile(fileText({ 'unknown.key': 1 }))).toThrow('UNKNOWN_SETTING:unknown.key');
    expect(() => readSettingsFile(fileText({ 'system.logActions': false }))).toThrow('LOCKED_SETTING:system.logActions');
    expect(() => readSettingsFile(fileText({ 'backup.location': 'C:/elsewhere' }))).toThrow(
      'SETTING_NOT_TRANSFERABLE:backup.location',
    );
    expect(() => readSettingsFile(fileText({ 'center.name': 42 }))).toThrow('INVALID_SETTING:center.name');
    expect(() => readSettingsFile(fileText({}))).toThrow('INVALID_SETTINGS_FILE');
  });
});
