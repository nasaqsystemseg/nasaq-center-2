import { z } from 'zod';
import type { DB } from '../db/connection';
import { writeLog } from './logs';
import { LOCKED_SETTINGS, SETTINGS, type SettingsMap, type SettingsService } from './settings';
import { toLocalISO } from '@shared/domain/time';

/**
 * Settings transfer (T-114 / SPEC 8.13).
 *
 * A settings file carries user preferences only: secrets (licence, recovery
 * key, password/PIN hashes) never live in the settings table, locked settings
 * are decisions rather than data, and profile-bound keys describe this
 * installation's files. Everything else is exported, validated against the
 * registry schemas and applied all-or-nothing with one `settings.import` log
 * row, so the change log reads as one deliberate operation.
 */
export const SETTINGS_FILE_FORMAT = 'nasaq-settings';
export const SETTINGS_FILE_VERSION = 1;

/** Profile-bound settings: they point at files of one installation. */
export const TRANSFER_EXCLUDED_KEYS: Record<string, string> = {
  'center.logoPath': 'الشعار ملف داخل مجلد هذه النسخة ويُرفع من جديد',
  'backup.location': 'مجلد النسخ الاحتياطي يخص كل جهاز',
  'backup.lastRunAt': 'حالة آخر نسخة احتياطية تخص هذا الجهاز',
  'backup.lastStatus': 'حالة آخر نسخة احتياطية تخص هذا الجهاز',
};

const defs = new Map(SETTINGS.map((def) => [def.key, def]));

export interface SettingsExportFile {
  format: typeof SETTINGS_FILE_FORMAT;
  version: number;
  exportedAt: string;
  centerName: string;
  settings: SettingsMap;
}

export interface SettingsPreviewEntry {
  key: string;
  label: string;
  group: string;
  before: unknown;
  after: unknown;
  changed: boolean;
}

export interface SettingsPreview {
  version: number;
  exportedAt: string | null;
  entries: SettingsPreviewEntry[];
  changed: number;
  unchanged: number;
}

interface SettingsFile {
  version: number;
  exportedAt: string | null;
  values: SettingsMap;
}

/** Every transferable setting, in registry order. */
export function exportSettings(settings: SettingsService, now: Date): SettingsExportFile {
  const current = settings.getAll();
  const out: SettingsMap = {};
  for (const def of SETTINGS) {
    if (def.key in TRANSFER_EXCLUDED_KEYS || def.key in LOCKED_SETTINGS) continue;
    out[def.key] = current[def.key];
  }
  return {
    format: SETTINGS_FILE_FORMAT,
    version: SETTINGS_FILE_VERSION,
    exportedAt: toLocalISO(now),
    centerName: String(current['center.name'] ?? ''),
    settings: out,
  };
}

const envelopeSchema = z.object({
  format: z.literal(SETTINGS_FILE_FORMAT),
  version: z.number().int().min(1).max(1000),
  exportedAt: z.string().max(40).optional(),
  centerName: z.string().max(200).optional(),
  settings: z.record(z.string(), z.unknown()),
});

/** Parses and fully validates a settings file before anything is written. */
export function readSettingsFile(text: string): SettingsFile {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('INVALID_SETTINGS_FILE');
  }
  const parsed = envelopeSchema.safeParse(json);
  if (!parsed.success) throw new Error('INVALID_SETTINGS_FILE');
  if (parsed.data.version !== SETTINGS_FILE_VERSION) throw new Error('UNSUPPORTED_SETTINGS_VERSION');

  const values: SettingsMap = {};
  for (const [key, value] of Object.entries(parsed.data.settings)) {
    const def = defs.get(key);
    if (!def) throw new Error(`UNKNOWN_SETTING:${key}`);
    if (key in LOCKED_SETTINGS) throw new Error(`LOCKED_SETTING:${key}`);
    if (key in TRANSFER_EXCLUDED_KEYS) throw new Error(`SETTING_NOT_TRANSFERABLE:${key}`);
    const checked = def.schema.safeParse(value);
    if (!checked.success) throw new Error(`INVALID_SETTING:${key}`);
    values[key] = checked.data;
  }
  if (Object.keys(values).length === 0) throw new Error('INVALID_SETTINGS_FILE');
  return { version: parsed.data.version, exportedAt: parsed.data.exportedAt ?? null, values };
}

export function previewSettings(settings: SettingsService, text: string): SettingsPreview & { values: SettingsMap } {
  const file = readSettingsFile(text);
  const current = settings.getAll();
  const entries: SettingsPreviewEntry[] = [];
  for (const def of SETTINGS) {
    if (!(def.key in file.values)) continue;
    const before = current[def.key];
    const after = file.values[def.key];
    entries.push({
      key: def.key,
      label: def.label,
      group: def.group,
      before,
      after,
      changed: JSON.stringify(before) !== JSON.stringify(after),
    });
  }
  const changed = entries.filter((entry) => entry.changed).length;
  return {
    version: file.version,
    exportedAt: file.exportedAt,
    entries,
    changed,
    unchanged: entries.length - changed,
    values: file.values,
  };
}

export interface SettingsImportResult {
  changed: string[];
  preview: SettingsPreview;
}

/**
 * Validates the whole file, applies every changed value in one transaction and
 * writes a single `settings.import` row. A file that changes nothing is a
 * no-op and leaves no misleading log entry.
 */
export function importSettings(
  db: DB,
  settings: SettingsService,
  userId: number | null,
  input: { fileName: string; text: string },
  now: Date,
): SettingsImportResult {
  const preview = previewSettings(settings, input.text);
  const { values, ...publicPreview } = preview;
  const changes = preview.entries.filter((entry) => entry.changed);
  if (changes.length === 0) return { changed: [], preview: publicPreview };

  db.transaction(() => {
    settings.update(values, userId, { log: false });
    writeLog(db, {
      action: 'settings.import',
      entity: 'settings',
      entityId: null,
      details: {
        fileName: input.fileName,
        version: preview.version,
        changed: changes.map((entry) => entry.key),
        changes: changes.map((entry) => ({ key: entry.key, label: entry.label, before: entry.before, after: entry.after })),
      },
      userId,
      at: toLocalISO(now),
    });
  })();

  return { changed: changes.map((entry) => entry.key), preview: publicPreview };
}
