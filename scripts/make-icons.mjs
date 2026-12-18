#!/usr/bin/env node
// Kept for the old command name: the Windows icon now comes from the owner's
// logo file, not from build/icon.svg (C-065). See scripts/make-logo.mjs.
//
//   node scripts/make-icons.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'make-logo.mjs')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
