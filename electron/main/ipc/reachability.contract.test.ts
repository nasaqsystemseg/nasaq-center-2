import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Reachability contract (AGENTS.md section 15, T-100).
 *
 * A capability counts as implemented only when a user can perform it from the
 * UI. This static contract fails when a registered IPC channel is neither
 * referenced by renderer code nor explicitly justified as internal.
 *
 * The allowlist is deliberately small: only channels whose public surface is a
 * different channel (bootstrap, session detail) or that exist for tests belong
 * here. Everything else is a work item, not an exemption.
 */
const INTERNAL_CHANNELS: Record<string, string> = {
  'auth.status':
    'Alias of app.bootstrap kept for integration tests and session refresh; the renderer always boots through app.bootstrap.',
  'license.status':
    'Public license projection is already delivered inside app.bootstrap/system.info; this channel exists for tests and the activation flow fallback.',
  'license.get':
    'Full license state (including failure details) for main-process diagnostics and tests; the renderer reads the public projection.',
  'payments.revenue':
    'Same domain function exposed by reports.* and analytics; retained for integration tests of the revenue invariant.',
  'attendance.counters':
    'Counters are embedded in sessions.detail; this channel is the integration-test surface for the counter function.',
  'sessions.counters':
    'Counters are embedded in sessions.list/detail; this channel is the integration-test surface for the counter function.',
  'sessions.summary':
    'Session summary is embedded in sessions.detail and the session panel; this channel is the integration-test surface.',
};

const ROOT = process.cwd();

function walk(dir: string, accept: (name: string) => boolean): string[] {
  const out: string[] = [];
  const skip = new Set(['node_modules', '.git', 'out', 'dist', 'artifacts', 'release', 'release-keygen', 'test-results']);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skip.has(entry.name)) continue;
      out.push(...walk(full, accept));
    } else if (accept(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function registeredChannels(): string[] {
  const files = walk(path.join(ROOT, 'electron', 'main', 'ipc'), (name) => name.endsWith('.ts') && !name.includes('.test.'));
  const names = new Set<string>();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\.add\(\s*'([^']+)'/g)) names.add(match[1]!);
  }
  return [...names].sort();
}

function rendererSource(): string {
  const files = walk(path.join(ROOT, 'src'), (name) => /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name));
  return files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
}

/** A channel is reachable when the renderer references its exact string literal. */
function isReferenced(source: string, channel: string): boolean {
  return source.includes(`'${channel}'`) || source.includes(`"${channel}"`);
}

describe('reachability contract', () => {
  const channels = registeredChannels();
  const source = rendererSource();

  it('registers at least one channel', () => {
    expect(channels.length).toBeGreaterThan(0);
  });

  it('every registered channel is called from the renderer or justified as internal', () => {
    const unreachable = channels.filter((channel) => !isReferenced(source, channel) && !(channel in INTERNAL_CHANNELS));
    const detail = unreachable.map((channel) => `  - ${channel}`).join('\n');
    expect(unreachable, `IPC channels with no UI caller and no INTERNAL_CHANNELS entry:\n${detail}`).toEqual([]);
  });

  it('the internal allowlist contains only registered channels', () => {
    const unknown = Object.keys(INTERNAL_CHANNELS).filter((channel) => !channels.includes(channel));
    expect(unknown).toEqual([]);
  });

  it('every internal channel documents a reason', () => {
    const undocumented = Object.entries(INTERNAL_CHANNELS)
      .filter(([, reason]) => reason.trim().length < 20)
      .map(([channel]) => channel);
    expect(undocumented).toEqual([]);
  });
});
