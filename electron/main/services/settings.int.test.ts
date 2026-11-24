import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, type Fixture } from './test-fixture';
import { SETTINGS } from './settings';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('settings — registry and defaults', () => {
  it('exposes a default for every registered key', () => {
    const all = f.settings.getAll();
    for (const def of SETTINGS) expect(all[def.key]).toEqual(def.default);
    expect(SETTINGS.length).toBeGreaterThan(40);
  });

  it('ships the spec defaults', () => {
    expect(f.settings.getNumber('attendance.absenceThreshold')).toBe(4);
    expect(f.settings.getNumber('attendance.consecutiveAbsenceThreshold')).toBe(3);
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
    expect(f.settings.getNumber('collection.startAfterDay')).toBe(15);
    expect(f.settings.getNumber('general.idleLockMinutes')).toBe(15);
    expect(f.settings.getString('collection.reservationMode')).toBe('none');
    expect(f.settings.getArray('center.offDays')).toEqual(['fri']);
  });

  it('falls back to the default when a stored value is corrupt', () => {
    f.db.prepare("UPDATE settings SET value_json='{bad' WHERE key='collection.graceDays'").run();
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
  });
});

describe('settings — update', () => {
  it('validates, persists and logs before/after for each changed key', () => {
    const result = f.settings.update({ 'collection.graceDays': 10, 'center.name': 'مركز النور' }, 1);
    expect(result.changed.sort()).toEqual(['center.name', 'collection.graceDays']);
    expect(f.settings.getNumber('collection.graceDays')).toBe(10);
    expect(f.settings.getString('center.name')).toBe('مركز النور');

    const logs = f.db
      .prepare("SELECT entity_id, details_json FROM logs WHERE action='settings.update' ORDER BY id")
      .all() as { entity_id: string; details_json: string }[];
    expect(logs).toHaveLength(2);
    expect(JSON.parse(logs[0]!.details_json)).toMatchObject({ key: 'collection.graceDays', before: 7, after: 10 });
  });

  it('rejects unknown keys and out-of-schema values without writing anything', () => {
    expect(() => f.settings.update({ 'unknown.key': 1 }, 1)).toThrow('UNKNOWN_SETTING:unknown.key');
    expect(() => f.settings.update({ 'collection.graceDays': -1 }, 1)).toThrow('INVALID_SETTING:collection.graceDays');
    expect(() => f.settings.update({ 'center.offDays': ['funday'] }, 1)).toThrow('INVALID_SETTING:center.offDays');
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
  });

  it('does not log a value that did not change', () => {
    const result = f.settings.update({ 'collection.graceDays': 7 }, 1);
    expect(result.changed).toEqual([]);
    const count = (f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='settings.update'").get() as { n: number }).n;
    expect(count).toBe(0);
  });

  it('resets every setting to its default and logs the reset', () => {
    f.settings.update({ 'collection.graceDays': 12, 'center.name': 'مؤقت' }, 1);
    f.settings.reset(1);
    expect(f.settings.getNumber('collection.graceDays')).toBe(7);
    expect(f.settings.getString('center.name')).toBe('نسق سنتر');
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='settings.reset'").get()).toBeTruthy();
  });
});

describe('settings — locked keys (SETTINGS_MATRIX section C)', () => {
  it('refuses to change a locked setting and keeps its decided value', () => {
    expect(() => f.settings.update({ 'system.logActions': false }, 1)).toThrow('LOCKED_SETTING:system.logActions');
    expect(() => f.settings.update({ 'general.language': 'en' }, 1)).toThrow('LOCKED_SETTING:general.language');
    expect(() => f.settings.update({ 'archive.retentionDays': 30 }, 1)).toThrow('LOCKED_SETTING:archive.retentionDays');
    expect(f.settings.getBool('system.logActions')).toBe(true);
    expect(f.settings.getNumber('archive.retentionDays')).toBe(0);
  });

  it('still saves the unlocked keys in the same batch', () => {
    const result = f.settings.update({ 'collection.graceDays': 9 }, 1);
    expect(result.changed).toEqual(['collection.graceDays']);
  });
});
