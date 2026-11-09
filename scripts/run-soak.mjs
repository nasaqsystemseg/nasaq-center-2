#!/usr/bin/env node
// Four-week soak / endurance run (T-076).
//
//   npm run soak                # build, run 28 simulated days, validate the report
//   npm run soak -- --no-build  # reuse the existing out/ build
//
// The Electron main process runs electron/main/soak.ts through the real IPC
// registry against a throwaway profile, then prints `SOAK_RESULT:<json>` and
// exits. This script parses that report and fails on invariant, integrity,
// error, count or heap-growth problems.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILE = path.join(ROOT, 'artifacts', 'soak-profile');
const DEVICE_ID = '0123456789abcdef01234567';
const TIMEOUT_MS = 20 * 60_000;
const HEAP_BUDGET_MB = 256;

const args = new Set(process.argv.slice(2));
const build = !args.has('--no-build');

function fail(message) {
  console.error(`\nSOAK FAILED: ${message}`);
  process.exit(1);
}

if (build) {
  console.log('Building the app…');
  const result = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'), 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (result.status !== 0) fail('electron-vite build failed');
}

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });

console.log('Starting 28-day soak run…');
const child = spawn(
  electronPath,
  ['.', '--soak', '--disable-gpu', `--user-data-dir=${path.join(PROFILE, 'electron')}`],
  {
    cwd: ROOT,
    env: { ...process.env, NASAQ_DATA_DIR: PROFILE, NASAQ_DEVICE_ID: DEVICE_ID },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
);

let stdout = '';
let stderr = '';
let finished = false;

const timer = setTimeout(() => {
  if (finished) return;
  finished = true;
  child.kill('SIGKILL');
  fail(`timed out after ${TIMEOUT_MS / 60_000} minutes`);
}, TIMEOUT_MS);
timer.unref?.();

child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  stdout += chunk;
});
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});

child.on('error', (error) => {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  fail(`could not start Electron: ${error.message}`);
});

child.on('close', (code) => {
  if (finished) return;
  finished = true;
  clearTimeout(timer);

  const line = stdout
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.startsWith('SOAK_RESULT:'));
  if (!line) {
    if (stderr.trim()) console.error(stderr.trim().slice(-4000));
    fail(`no SOAK_RESULT in the output (exit code ${code})`);
  }

  let report;
  try {
    report = JSON.parse(line.slice('SOAK_RESULT:'.length));
  } catch (error) {
    fail(`invalid SOAK_RESULT JSON: ${error.message}`);
  }

  console.log('\nSoak report');
  for (const key of [
    'days',
    'groups',
    'students',
    'sessions',
    'attendances',
    'payments',
    'cancellations',
    'expenses',
    'backups',
    'restarts',
    'integrity',
    'heapStartMb',
    'heapEndMb',
  ]) {
    console.log(`  ${key.padEnd(14)} ${report[key]}`);
  }
  console.log(`  invariants     ${JSON.stringify(report.invariants)}`);

  if (report.errors?.length) {
    console.error('\nRuntime errors:');
    for (const error of report.errors.slice(0, 20)) console.error(`  - ${error}`);
    if (stderr.trim()) {
      console.error('\nMain-process log (tail):');
      console.error(stderr.trim().split(/\r?\n/).slice(-40).join('\n'));
    }
  }

  const problems = [];
  if (report.ok !== true) problems.push('report.ok is false');
  if (report.integrity !== 'ok') problems.push(`integrity_check=${report.integrity}`);
  for (const [name, value] of Object.entries(report.invariants ?? {})) {
    if (value !== 0) problems.push(`${name}=${value}`);
  }
  if (report.errors?.length) problems.push(`${report.errors.length} runtime error(s)`);
  if (report.days !== 28) problems.push(`days=${report.days}`);
  if (!(report.restarts >= 1)) problems.push('no simulated restart');
  if (!(report.sessions >= 150)) problems.push(`sessions=${report.sessions}`);
  if (!(report.attendances >= 1000)) problems.push(`attendances=${report.attendances}`);
  if (!(report.payments >= 20)) problems.push(`payments=${report.payments}`);
  if (!(report.backups >= 4)) problems.push(`backups=${report.backups}`);
  const heapGrowth = (report.heapEndMb ?? 0) - (report.heapStartMb ?? 0);
  if (heapGrowth > HEAP_BUDGET_MB) problems.push(`heap grew ${heapGrowth} MB (budget ${HEAP_BUDGET_MB} MB)`);

  if (problems.length) {
    console.error('\nProblems:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log('\nSOAK PASSED');
});
