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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-followups-'));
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

describe('ipc — follow-ups (FEATURE-FOLLOWUPS)', () => {
  async function createDaily(): Promise<number> {
    const created = await registry.invoke('followups.create', {
      kind: 'daily',
      name: 'واجب الرياضيات',
      gradeId: 1,
      groupId: 1,
      maxDegree: 10,
      date: '2026-01-21',
    });
    expect(created.ok).toBe(true);
    return (created as { data: { id: number } }).data.id;
  }

  it('creates and reads a follow-up through its own channels only', async () => {
    const id = await createDaily();
    const list = await registry.invoke('followups.list', { kind: 'daily' });
    expect(list.ok).toBe(true);
    expect((list as { data: { id: number; kind: string }[] }).data).toMatchObject([{ id, kind: 'daily' }]);

    // The exams channels keep their own meaning: a follow-up is not an exam.
    const examsList = await registry.invoke('exams.list', {});
    expect((examsList as { data: unknown[] }).data).toEqual([]);
    expect(await registry.invoke('followups.roster', { id })).toMatchObject({ ok: true });
  });

  it('refuses to read an exam through a follow-up channel', async () => {
    const exam = await registry.invoke('exams.create', {
      name: 'امتحان',
      gradeId: 1,
      maxDegree: 10,
      date: '2026-01-20',
    });
    expect(exam.ok).toBe(true);
    const examId = (exam as { data: { id: number } }).data.id;
    expect(await registry.invoke('followups.roster', { id: examId })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    expect(await registry.invoke('followups.summary', { id: examId })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
  });

  it('gates create, view, enter and edit with the four follow-up keys', async () => {
    const id = await createDaily();

    auth.current = f.secretary;
    // Secretary default: view + enter + edit, never create.
    expect(await registry.invoke('followups.list', { kind: 'daily' })).toMatchObject({ ok: true });
    expect(
      await registry.invoke('followups.create', {
        kind: 'weekly',
        name: 'تقييم الأسبوع',
        gradeId: 1,
        maxDegree: 10,
        date: '2026-01-22',
      }),
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(await registry.invoke('followups.enterScore', { examId: id, code: 1001, degree: 9 })).toMatchObject({
      ok: true,
    });

    // Without followups.edit the second entry is refused as a duplicate.
    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['page.exams', 'followups.view', 'followups.enter'] }, AT);
    expect(await registry.invoke('followups.enterScore', { examId: id, code: 1001, degree: 8 })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_SCORE' },
    });

    // Without followups.view nothing is readable.
    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['page.exams'] }, AT);
    expect(await registry.invoke('followups.list', { kind: 'daily' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(await registry.invoke('followups.studentHistory', { id: 1, kind: 'daily' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('rejects an unknown follow-up kind before it reaches the service', async () => {
    expect(
      await registry.invoke('followups.create', {
        kind: 'homework',
        name: 'واجب',
        gradeId: 1,
        maxDegree: 10,
        date: '2026-01-21',
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
  });
});
