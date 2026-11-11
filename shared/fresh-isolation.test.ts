import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard for T-100: functional e2e under `e2e/fresh/` must run on an empty
 * profile. Importing the seeded demo helpers or the seed script would hide
 * reachability defects again, so it is a test failure.
 */
const ROOT = process.cwd();
const FRESH = path.join(ROOT, 'e2e', 'fresh');

const FORBIDDEN = [
  { pattern: /--seed-demo|seed:demo/, label: 'seed:demo invocation' },
  { pattern: /artifacts[\\/]e2e-profile|E2E_PROFILE/, label: 'seeded demo profile path' },
  { pattern: /from\s+['"](?:\.\.?\/)+helpers['"]/, label: 'import of e2e/helpers (seeded launcher)' },
  { pattern: /from\s+['"](?:\.\.?\/)+global-setup['"]/, label: 'import of e2e/global-setup (seeder)' },
];

function freshFiles(): string[] {
  if (!fs.existsSync(FRESH)) return [];
  return fs
    .readdirSync(FRESH, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(FRESH, entry.name));
}

describe('fresh e2e isolation', () => {
  it('has the fresh journey files', () => {
    expect(fs.existsSync(path.join(FRESH, 'journey.spec.ts'))).toBe(true);
    expect(fs.existsSync(path.join(FRESH, 'profile.ts'))).toBe(true);
  });

  it('never references seeded demo data', () => {
    const violations: string[] = [];
    for (const file of freshFiles()) {
      const source = fs.readFileSync(file, 'utf8');
      for (const rule of FORBIDDEN) {
        if (rule.pattern.test(source)) violations.push(`${path.basename(file)}: ${rule.label}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
