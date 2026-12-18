import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { IpcRegistry, type AppPaths } from '../ipc/registry';
import { registerHandlers } from '../ipc/handlers';

/**
 * Alerts through the real IPC surface, as an admin and as a secretary.
 *
 * The alert feed is computed from live data, so the cases below check the two
 * things that can leak between roles: the message text and the read state.
 */

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();

let f: Fixture;
let dir: string;
let auth: AuthService;
let registry: IpcRegistry;

function paths(root: string): AppPaths {
  return {
    userData: root,
    dbFile: path.join(root, 'nasaq.db'),
    backupsDir: path.join(root, 'backups'),
    logsDir: path.join(root, 'logs'),
    keyFile: path.join(root, 'nasaq.key'),
    recoveryFile: path.join(root, 'nasaq.recovery'),
    exportsDir: path.join(root, 'exports'),
    tempDir: path.join(root, 'temp'),
  };
}

type Json = any;

async function ok(role: 'admin' | 'secretary', name: string, input?: unknown): Promise<Json> {
  auth.current = role === 'admin' ? f.admin : f.secretary;
  const res = (await registry.invoke(name, input)) as Json;
  expect(res.ok, `${name} as ${role}: ${JSON.stringify(res.error ?? null)}`).toBe(true);
  return res.data;
}

function mark(sessionId: number, studentId: number, status: 'present' | 'absent'): void {
  f.db
    .prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
       VALUES (?,?,?, 'regular', 0, ?)`,
    )
    .run(studentId, sessionId, status, AT.toISOString());
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-alerts-'));
  auth = new AuthService(f.db, f.settings, () => AT);
  const license = new LicenseService(f.db, () => AT, DEVICE_ID);
  license.activate(TEST_KEY, 1);
  registry = new IpcRegistry({
    db: f.db,
    auth,
    settings: f.settings,
    license,
    paths: paths(dir),
    dbKey: 'test',
    now: () => AT,
    broadcast: () => {},
    version: '1.4.10',
    recoveryKey: 'recovery',
  });
  registerHandlers(registry);

  const missed = f.insertSession({ groupId: 1, date: '2026-01-13', status: 'finished' });
  mark(missed, f.students[0]!.id, 'absent');
  mark(f.sessionId, f.students[0]!.id, 'present');
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('alerts — both roles', () => {
  it('shows the same alert feed and the same text to an admin and a secretary', async () => {
    const admin = await ok('admin', 'alerts.list', { limit: 100 });
    const secretary = await ok('secretary', 'alerts.list', { limit: 100 });
    expect(secretary.total).toBe(admin.total);
    expect(secretary.items.map((a: Json) => [a.id, a.message])).toEqual(admin.items.map((a: Json) => [a.id, a.message]));
    // Neither role gets a money figure inside an alert message.
    expect(admin.items.every((a: Json) => !/\d+,\d{3}|\d+ ج\.م|ق\.م/.test(a.message))).toBe(true);
  });

  it('keeps the read state private to the user who dismissed the alert', async () => {
    const admin = await ok('admin', 'alerts.list', { limit: 100 });
    const target = admin.items.find((a: Json) => a.id.startsWith('returned-'));
    expect(target).toBeDefined();
    expect(admin.unread).toBe(admin.total);

    const marked = await ok('admin', 'alerts.markRead', { ids: [target.id] });
    expect(marked.marked).toBe(1);
    expect(marked.unread).toBe(admin.unread - 1);

    const secretary = await ok('secretary', 'alerts.list', { limit: 100 });
    expect(secretary.items.find((a: Json) => a.id === target.id).read).toBe(false);
    expect(secretary.unread).toBe(admin.unread);

    const all = await ok('secretary', 'alerts.markRead', { all: true });
    expect(all.unread).toBe(0);
    const adminAgain = await ok('admin', 'alerts.list', { limit: 100 });
    expect(adminAgain.unread).toBe(admin.unread - 1);
  });

  it('refuses an empty markRead payload instead of marking everything', async () => {
    auth.current = f.admin;
    const res = (await registry.invoke('alerts.markRead', { ids: [] })) as Json;
    expect(res.ok).toBe(true);
    expect(res.data.marked).toBe(0);
    const bad = (await registry.invoke('alerts.markRead', { ids: ['x'.repeat(200)] })) as Json;
    expect(bad.ok).toBe(false);
    expect(bad.error.code).toBe('INVALID_INPUT');
  });

  it('drops the alert once a makeup covers the missed session', async () => {
    const before = await ok('admin', 'alerts.list', { limit: 100 });
    expect(before.items.some((a: Json) => a.id.startsWith('returned-'))).toBe(true);

    const extra = f.insertSession({ groupId: null, date: '2026-01-17', status: 'finished', kind: 'extra_open' });
    f.db
      .prepare(
        `INSERT INTO attendances (student_id, session_id, status, type, makes_up_session_id, auto_generated, recorded_at)
         VALUES (?,?, 'present', 'makeup', (SELECT id FROM sessions WHERE date='2026-01-13' AND group_id=1), 0, ?)`,
      )
      .run(f.students[0]!.id, extra, AT.toISOString());

    const after = await ok('admin', 'alerts.list', { limit: 100 });
    expect(after.items.some((a: Json) => a.id.startsWith('returned-'))).toBe(false);
  });
});

describe('alerts — more than one page (B-051)', () => {
  /**
   * 250 late students crowd the «high» priority. Before the fix the page was
   * cut after 200 payment rows, so every absence alert fell off the list and
   * the tab badges counted the truncated rows.
   */
  function crowd(): void {
    const insert = f.db.prepare(
      `INSERT INTO students (code, name, name_normalized, grade_id, status, registered_at)
       VALUES (?,?,?,1,'active','2026-01-05')`,
    );
    f.db.transaction(() => {
      for (let i = 0; i < 250; i += 1) insert.run(20_000 + i, `طالب متأخر ${i}`, `طالب متاخر ${i}`);
    })();
  }

  it('keeps every type reachable, and the counts describe the whole set', async () => {
    crowd();
    const all = await ok('admin', 'alerts.list', { limit: 200 });
    expect(all.total).toBeGreaterThanOrEqual(251);
    expect(all.items).toHaveLength(200);
    // Counts come from the full set, not from the 200 shown rows.
    expect(all.counts.priority.high).toBe(all.total - all.counts.priority.followup - all.counts.priority.info);
    expect(all.counts.type.absence).toBeGreaterThan(0);

    const absence = await ok('admin', 'alerts.list', { limit: 200, type: 'absence' });
    expect(absence.total).toBe(all.counts.type.absence);
    expect(absence.items.every((a: Json) => a.type === 'absence')).toBe(true);
    expect(absence.items.some((a: Json) => a.id.startsWith('returned-'))).toBe(true);

    const info = await ok('admin', 'alerts.list', { limit: 200, priority: 'info' });
    expect(info.total).toBe(all.counts.priority.info);
    expect(info.items.every((a: Json) => a.priority === 'info')).toBe(true);

    const both = await ok('admin', 'alerts.list', { limit: 200, type: 'absence', priority: 'info' });
    expect(both.items.every((a: Json) => a.type === 'absence' && a.priority === 'info')).toBe(true);

    const payment = await ok('admin', 'alerts.list', { limit: 200, type: 'payment' });
    expect(payment.total).toBeGreaterThanOrEqual(250);
    expect(payment.items.every((a: Json) => a.type === 'payment')).toBe(true);

    // The unread count follows the same scope as the rows.
    expect(absence.unread).toBe(absence.total);
  });

  it('marking one scope read never touches another scope', async () => {
    crowd();
    const absence = await ok('admin', 'alerts.list', { limit: 200, type: 'absence' });
    await ok('admin', 'alerts.markRead', { ids: absence.items.map((a: Json) => a.id) });
    const absenceAgain = await ok('admin', 'alerts.list', { limit: 200, type: 'absence' });
    expect(absenceAgain.unread).toBe(0);
    const payment = await ok('admin', 'alerts.list', { limit: 200, type: 'payment' });
    expect(payment.unread).toBe(payment.total);
    const all = await ok('admin', 'alerts.list', { limit: 200 });
    // Only the absence rows were dismissed; every other row is still unread.
    expect(all.unread).toBe(all.total - absence.total);
  });
});
