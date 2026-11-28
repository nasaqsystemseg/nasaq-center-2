import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AT, createFixture, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { updateUser } from '../services/users';
import { IpcRegistry, type AppPaths } from './registry';
import { registerHandlers } from './handlers';

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

let f: Fixture;
let dir: string;
let registry: IpcRegistry;
let auth: AuthService;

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

function build(): IpcRegistry {
  auth = new AuthService(f.db, f.settings, () => AT);
  const license = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
  license.activate(TEST_KEY, 1);
  const r = new IpcRegistry({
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
  registerHandlers(r);
  auth.current = f.admin;
  return r;
}

/** N-02: the makeup link is the missed SESSION id, so this returns the session. */
function insertAbsence(studentId: number, date: string): number {
  const sessionId = f.insertSession({ groupId: 1, date, status: 'finished', roster: [studentId] });
  f.db
    .prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
       VALUES (?,?, 'absent', 'regular', 1, ?)`,
    )
    .run(studentId, sessionId, AT.toISOString());
  return sessionId;
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-makeup-ipc-'));
  registry = build();
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('attendance.makeupOptions — IPC surface', () => {
  it('returns the student absences and persists the chosen link on registration', async () => {
    const older = insertAbsence(f.students[0]!.id, '2026-01-10');
    const newer = insertAbsence(f.students[0]!.id, '2026-01-15');

    const options = await registry.invoke('attendance.makeupOptions', { studentId: f.students[0]!.id });
    expect(options.ok).toBe(true);
    if (!options.ok) return;
    expect((options.data as { sessionId: number }[]).map((row) => row.sessionId)).toEqual([newer, older]);

    const registered = await registry.invoke('attendance.register', {
      sessionId: f.sessionId,
      code: 1001,
      makeup: true,
      makesUpSessionId: newer,
    });
    expect(registered.ok).toBe(true);

    const row = f.db.prepare('SELECT type, makes_up_session_id FROM attendances WHERE id=?').get(
      (registered.ok && (registered.data as { attendanceId: number }).attendanceId) as number,
    ) as { type: string; makes_up_session_id: number };
    expect(row).toEqual({ type: 'makeup', makes_up_session_id: newer });

    const after = await registry.invoke('attendance.makeupOptions', { studentId: f.students[0]!.id });
    if (after.ok) expect((after.data as { sessionId: number }[]).map((r) => r.sessionId)).toEqual([older]);
  });

  it('refuses a link that belongs to another student and a caller without page.attendance', async () => {
    const other = insertAbsence(f.students[1]!.id, '2026-01-12');
    const wrong = await registry.invoke('attendance.register', {
      sessionId: f.sessionId,
      code: 1001,
      makeup: true,
      makesUpSessionId: other,
    });
    expect(wrong.ok === false && wrong.error.code).toBe('NOT_FOUND');

    updateUser(f.db, f.admin, 2, { permissions: ['page.dashboard'] }, AT);
    auth.current = f.secretary;
    const denied = await registry.invoke('attendance.makeupOptions', { studentId: f.students[0]!.id });
    expect(denied.ok === false && denied.error.code).toBe('FORBIDDEN');
  });
});
