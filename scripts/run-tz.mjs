/**
 * B-H (phase 9): the unit and integration suites must pass when the host clock
 * is NOT the centre zone. Runs both suites once per zone with `TZ` set for the
 * child process (Windows npm scripts cannot prefix `TZ=…` themselves).
 *
 *   node scripts/run-tz.mjs            → Africa/Cairo and UTC
 *   node scripts/run-tz.mjs UTC        → one zone
 */
import { spawnSync } from 'node:child_process';

const zones = process.argv.slice(2);
const targets = zones.length > 0 ? zones : ['Africa/Cairo', 'UTC'];
const configs = ['vitest.unit.config.ts', 'vitest.int.config.ts'];
const results = [];
let failed = false;

for (const zone of targets) {
  for (const config of configs) {
    console.log(`\n=== TZ=${zone} — ${config}`);
    const child = spawnSync('npx', ['vitest', 'run', '--config', config], {
      cwd: process.cwd(),
      env: { ...process.env, TZ: zone },
      shell: true,
      stdio: 'inherit',
    });
    results.push({ zone, config, status: child.status });
    if (child.status !== 0) failed = true;
  }
}

console.log('\n=== time-zone matrix');
for (const row of results) console.log(`${row.status === 0 ? 'PASS' : 'FAIL'}  TZ=${row.zone}  ${row.config}`);
process.exit(failed ? 1 : 0);
