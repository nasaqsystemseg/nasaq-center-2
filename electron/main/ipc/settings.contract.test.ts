import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCKED_SETTINGS, SETTINGS } from '../services/settings';

/**
 * Settings contract (SETTINGS_MATRIX section D, T-108).
 *
 * A registry key counts as implemented only when some production source reads
 * it, or when it is explicitly locked with a reason. A stored setting that
 * nothing consumes is a fake setting; the test lists every offender.
 */
const ROOT = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', 'artifacts', 'release', 'release-keygen', 'test-results']);

/** Files that may mention a key without consuming it. */
const EXCLUDED_FILES = new Set([
  path.normalize('electron/main/services/settings.ts'),
  path.normalize('src/screens/SettingsScreen.tsx'),
]);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function consumingSources(): { file: string; text: string }[] {
  const roots = ['electron', 'shared', 'src', 'tools'].map((dir) => path.join(ROOT, dir));
  return roots
    .flatMap((dir) => (fs.existsSync(dir) ? walk(dir) : []))
    .filter((file) => !EXCLUDED_FILES.has(path.normalize(path.relative(ROOT, file))))
    .map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
}

function isReadBy(text: string, key: string): boolean {
  return text.includes(`'${key}'`) || text.includes(`"${key}"`);
}

describe('settings contract', () => {
  const files = consumingSources();

  it('every registered setting is read by production code or locked with a reason', () => {
    const offenders = SETTINGS.map((def) => def.key).filter(
      (key) => !files.some((entry) => isReadBy(entry.text, key)) && !(key in LOCKED_SETTINGS),
    );
    expect(
      offenders,
      `Settings stored but never read (add behaviour or move to LOCKED_SETTINGS):\n${offenders.map((k) => `  - ${k}`).join('\n')}`,
    ).toEqual([]);
  });

  it('every locked setting is registered and documents a reason', () => {
    for (const [key, reason] of Object.entries(LOCKED_SETTINGS)) {
      expect(SETTINGS.some((def) => def.key === key), `${key} is locked but not registered`).toBe(true);
      expect(reason.trim().length, `${key} needs a written reason`).toBeGreaterThan(20);
    }
  });

  it('locked settings default to the decided value', () => {
    const byKey = new Map(SETTINGS.map((def) => [def.key, def]));
    expect(byKey.get('general.language')?.default).toBe('ar');
    expect(byKey.get('center.currency')?.default).toBe('ج.م');
    expect(byKey.get('students.duplicatePrevention')?.default).toBe(true);
    expect(byKey.get('system.logActions')?.default).toBe(true);
    expect(byKey.get('archive.retentionDays')?.default).toBe(0);
  });
});
