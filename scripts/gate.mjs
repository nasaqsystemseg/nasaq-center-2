#!/usr/bin/env node
// Usage: node scripts/gate.mjs G1   -> exits 0 only if every task tagged Gate <= G1 is fully done and `npm run verify` passes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseTasks, isDone } from './progress.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gate = process.argv[2];
if (!/^G[0-5]$/.test(gate || '')) { console.error('usage: node scripts/gate.mjs G0..G5'); process.exit(2); }
const n = +gate[1];
const tasks = parseTasks(fs.readFileSync(path.join(root, 'docs/plan/TASKS.md'), 'utf8'));
const open = tasks.filter(t => +t.gate[1] <= n && !isDone(t));
let failed = false;
if (open.length) {
  failed = true;
  console.error(`Gate ${gate} NOT satisfied. Open tasks:`);
  for (const t of open) console.error(` - ${t.id} ${t.title} [${t.gate}] stages=${JSON.stringify(t.stages)}`);
}
const skipVerify = process.env.GATE_SKIP_VERIFY === '1';
if (!skipVerify && fs.existsSync(path.join(root, 'package.json'))) {
  const r = spawnSync('npm', ['run', 'verify'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { failed = true; console.error('npm run verify failed'); }
}
if (n === 5) {
  const dev = fs.readFileSync(path.join(root, 'docs/review/DEVIATIONS.md'), 'utf8');
  if (/\|\s*OPEN\s*\|/.test(dev)) { failed = true; console.error('DEVIATIONS.md still has OPEN rows'); }
  const bugs = fs.readFileSync(path.join(root, 'docs/review/BUGS.md'), 'utf8');
  if (/\|\s*P[0-2]\s*\|[^\n]*\|\s*OPEN\s*\|/.test(bugs)) { failed = true; console.error('BUGS.md has open P0-P2'); }
}
if (failed) process.exit(1);
console.log(`Gate ${gate} satisfied.`);
