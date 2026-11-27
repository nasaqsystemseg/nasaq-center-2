import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasMessage } from './errors';

/** Codes the renderer maps itself; a main message is not required for those. */
function rendererCodes(): Set<string> {
  const source = fs.readFileSync(path.resolve('src/lib/format.ts'), 'utf8');
  return new Set([...source.matchAll(/^\s{6}([A-Z][A-Z0-9_]+):/gm)].map((match) => match[1]!));
}

/**
 * Every `new Error('<CODE>')` in main or shared must have an Arabic message,
 * either in the main catalog or in the renderer's `errorText` map.
 * Without this guard a code silently reaches the user as «حدث خطأ غير متوقع»
 * (B-031), which is what happened to NOT_DUE and ALREADY_CANCELLED.
 */
const ROOTS = ['electron/main', 'shared'];
const TEST_FILE = /\.(test|int\.test|perf\.test|disaster\.test)\.ts$/;

function collect(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') collect(full, out);
    } else if (entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('error codes — message coverage', () => {
  it('has a message for every code thrown in electron/main or shared', () => {
    const missing = new Set<string>();
    const renderer = rendererCodes();
    for (const root of ROOTS) {
      for (const file of collect(path.resolve(root))) {
        if (TEST_FILE.test(file)) continue;
        const source = fs.readFileSync(file, 'utf8');
        for (const match of source.matchAll(/new Error\('([A-Z][A-Z0-9_]+)/g)) {
          const code = match[1]!;
          if (!hasMessage(code) && !renderer.has(code)) missing.add(`${code} — ${path.relative(process.cwd(), file)}`);
        }
      }
    }
    expect([...missing].sort()).toEqual([]);
  });
});
