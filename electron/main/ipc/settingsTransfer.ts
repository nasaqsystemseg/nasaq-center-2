import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { exportSettings, importSettings, previewSettings } from '../services/settingsTransfer';

/**
 * Settings import/export (T-114). The renderer reads the picked file's bytes
 * and sends base64, exactly like the students import; parsing, validation and
 * writing stay in main so the UI cannot bypass the schema.
 */
const fileInput = z.object({
  fileName: z.string().min(1).max(160),
  /** Base64 of a UTF-8 JSON settings file (≤1 MB decoded). */
  data: z.string().min(2).max(2_000_000),
});

const IMPORT_MAX_BYTES = 1024 * 1024;

function decodeFile(data: string): string {
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length === 0 || buffer.length > IMPORT_MAX_BYTES) throw new Error('INVALID_SETTINGS_FILE');
  return buffer.toString('utf8');
}

function stamp(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

const exportOutput = z.object({
  path: z.string(),
  fileName: z.string(),
  keys: z.number().int().nonnegative(),
});

export function registerSettingsTransferHandlers(registry: IpcRegistry): void {
  registry.add('settings.export', {
    input: z.unknown().optional(),
    output: exportOutput,
    permission: 'settings.manage',
    // Export writes a file, not business data, and is safe in read-only mode.
    readOnlyAllowed: true,
    handler: (ctx): z.infer<typeof exportOutput> => {
      fs.mkdirSync(ctx.paths.exportsDir, { recursive: true });
      const now = ctx.now();
      const file = exportSettings(ctx.settings, now);
      const base = `nasaq-settings-${stamp(now)}`;
      let fileName = `${base}.json`;
      let index = 2;
      while (fs.existsSync(path.join(ctx.paths.exportsDir, fileName))) {
        fileName = `${base}-${index}.json`;
        index += 1;
      }
      const target = path.join(ctx.paths.exportsDir, fileName);
      fs.writeFileSync(target, JSON.stringify(file, null, 2), 'utf8');
      return { path: target, fileName, keys: Object.keys(file.settings).length };
    },
  });

  registry.add('settings.importPreview', {
    input: fileInput,
    output: z.unknown(),
    permission: 'settings.manage',
    handler: (ctx, input) => {
      const { values: _values, ...preview } = previewSettings(ctx.settings, decodeFile(input.data));
      return preview;
    },
  });

  registry.add('settings.importCommit', {
    input: fileInput.extend({ password: z.string().min(1).max(200) }),
    output: z.unknown(),
    permission: 'settings.manage',
    write: true,
    // The handler awaits the admin password check before writing.
    manualTransaction: true,
    handler: async (ctx, input) => {
      if (!(await ctx.auth.verifyAdminPassword(ctx.user!.id, input.password))) throw new Error('INVALID_PASSWORD');
      const result = importSettings(
        ctx.db,
        ctx.settings,
        ctx.user!.id,
        { fileName: input.fileName, text: decodeFile(input.data) },
        ctx.now(),
      );
      if (result.changed.length > 0) {
        const changed = Object.fromEntries(
          result.preview.entries.filter((entry) => entry.changed).map((entry) => [entry.key, entry.after]),
        );
        ctx.broadcast('settings:changed', changed);
      }
      return result;
    },
  });
}
