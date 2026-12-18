import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { IpcRegistry, type AppPaths } from './registry';
import { registerHandlers } from './handlers';
import { updateUser } from '../services/users';
import { registerSubscriptionPayment } from '../services/payments';

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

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

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-improvements-'));
  auth = new AuthService(f.db, f.settings, () => AT);
  const license = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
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
    version: '1.0.0',
    recoveryKey: 'recovery',
  });
  registerHandlers(registry);
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ipc — session notes', () => {
  it('saves a note through its channel and returns it with the session', async () => {
    const saved = await registry.invoke('sessions.setNotes', { id: f.sessionId, notes: 'واجب صفحة 12' });
    expect(saved).toMatchObject({ ok: true, data: { id: f.sessionId, notes: 'واجب صفحة 12' } });
    const detail = await registry.invoke('sessions.detail', { id: f.sessionId });
    expect((detail as { data: { notes: string | null } }).data.notes).toBe('واجب صفحة 12');
  });

  it('needs attendance.register and refuses a note over the limit', async () => {
    auth.current = f.secretary;
    expect(await registry.invoke('sessions.setNotes', { id: f.sessionId, notes: 'ملاحظة' })).toMatchObject({ ok: true });
    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['page.attendance'] }, AT);
    expect(await registry.invoke('sessions.setNotes', { id: f.sessionId, notes: 'ملاحظة' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    auth.current = f.admin;
    expect(await registry.invoke('sessions.setNotes', { id: f.sessionId, notes: 'x'.repeat(1001) })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
  });
});

describe('ipc — exam and follow-up time', () => {
  it('accepts a valid time, refuses a malformed one and returns time in the list', async () => {
    const created = await registry.invoke('exams.create', {
      name: 'امتحان بوقت',
      gradeId: 1,
      maxDegree: 100,
      date: '2026-01-21',
      time: '09:30',
    });
    expect(created).toMatchObject({ ok: true, data: { name: 'امتحان بوقت', time: '09:30' } });
    const list = await registry.invoke('exams.list', {});
    expect((list as { data: { time: string | null }[] }).data[0]!.time).toBe('09:30');

    expect(
      await registry.invoke('exams.create', { name: 'خطأ', gradeId: 1, maxDegree: 10, date: '2026-01-21', time: '25:99' }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    const followup = await registry.invoke('followups.create', {
      kind: 'daily',
      name: 'متابعة بوقت',
      gradeId: 1,
      maxDegree: 10,
      date: '2026-01-21',
      time: '14:00',
    });
    expect(followup).toMatchObject({ ok: true, data: { time: '14:00' } });
  });
});

describe('ipc — performance improvements', () => {
  it('accepts the smart filters and the improvement sort', async () => {
    const result = await registry.invoke('performance.students', {
      studentStatus: 'active',
      minAbsent: 0,
      maxDegree: 100,
      sort: 'improve-desc',
      page: 1,
      pageSize: 50,
    });
    expect(result).toMatchObject({ ok: true });
    const items = (result as { data: { items: { improvement: number | null }[] } }).data.items;
    expect(items.every((row) => 'improvement' in row)).toBe(true);

    expect(await registry.invoke('performance.students', { sort: 'nope' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
  });

  it('returns the group detail and refuses an unknown group', async () => {
    const detail = await registry.invoke('performance.groupDetail', { groupId: 1 });
    expect(detail).toMatchObject({ ok: true, data: { groupId: 1, name: 'مجموعة 1' } });
    expect(await registry.invoke('performance.groupDetail', { groupId: 999 })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
  });
});

describe('ipc — reports drill-down', () => {
  it('requires reports.view and removes money without money_view', async () => {
    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, months: 1 }, AT, true);

    auth.current = f.secretary;
    // Secretary default has no reports.view.
    expect(await registry.invoke('reports.drilldown', { month: '2026-01', kind: 'revenue' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });

    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['reports.view'] }, AT);
    const hidden = await registry.invoke('reports.drilldown', { month: '2026-01', kind: 'revenue' });
    expect(hidden).toMatchObject({ ok: true });
    const hiddenRows = (hidden as { data: { rows: { amountCents: number | null }[] } }).data.rows;
    expect(hiddenRows).toHaveLength(1);
    expect(hiddenRows[0]!.amountCents).toBe(0);

    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['reports.view', 'money_view'] }, AT);
    const shown = await registry.invoke('reports.drilldown', { month: '2026-01', kind: 'revenue' });
    expect((shown as { data: { rows: { amountCents: number | null }[] } }).data.rows[0]!.amountCents).toBe(50000);
  });

  it('validates the kind before calling the service', async () => {
    expect(await registry.invoke('reports.drilldown', { month: '2026-01', kind: 'unknown' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
  });
});
