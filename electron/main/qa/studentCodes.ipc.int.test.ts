import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, TODAY, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { IpcRegistry, type AppPaths } from '../ipc/registry';
import { registerHandlers } from '../ipc/handlers';

/**
 * Per-grade student numbers through the REAL IPC surface — the same channels the
 * screens call. The service suite proves the rules; this file proves that a
 * payload from the renderer (including a missing or a wrong grade) can never
 * reach the wrong student's money or attendance.
 */

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();

let f: Fixture;
let dir: string;
let registry: IpcRegistry;

function appPaths(root: string): AppPaths {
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

type Envelope = { ok: boolean; data?: any; error?: { code: string; message: string } };

async function call(channel: string, input?: unknown): Promise<Envelope> {
  return (await registry.invoke(channel, input)) as Envelope;
}

async function ok(channel: string, input?: unknown): Promise<any> {
  const result = await call(channel, input);
  expect(result.ok, `${channel}: ${JSON.stringify(result.error ?? null)}`).toBe(true);
  return result.data;
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-codes-'));
  const auth = new AuthService(f.db, f.settings, () => AT);
  auth.current = f.admin;
  const license = new LicenseService(f.db, () => AT, DEVICE_ID);
  license.activate(TEST_KEY, 1);
  registry = new IpcRegistry({
    db: f.db,
    auth,
    settings: f.settings,
    license,
    paths: appPaths(dir),
    dbKey: 'test',
    now: () => AT,
    broadcast: () => {},
    version: '1.4.15',
    recoveryKey: 'recovery',
  });
  registerHandlers(registry);
  f.settings.update({ 'students.codeStart': 1 }, f.admin.id);
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function create(name: string, gradeId: number): Promise<{ student: { id: number; code: number } }> {
  return ok('students.create', { name, gradeId });
}

function gradeTwoSession(): number {
  const groupId = Number(
    f.db
      .prepare(
        `INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status)
         VALUES ('مجموعة تانية', 2, '["tue"]', '12:00', '14:00', 20, 'active')`,
      )
      .run().lastInsertRowid,
  );
  return f.insertSession({ groupId, date: TODAY, start: '12:00', end: '14:00' });
}

describe('student numbers per grade — through the IPC channels', () => {
  it('creates the same number in two grades and refuses the bare lookup', async () => {
    const one = await create('طالب أولى', 1);
    const two = await create('طالب تانية', 2);
    expect(one.student.code).toBe(1);
    expect(two.student.code).toBe(1);

    const bare = await call('students.get', { code: 1 });
    expect(bare.ok).toBe(false);
    expect(bare.error?.code).toBe('CODE_AMBIGUOUS');
    expect(bare.error?.message).toContain('أكثر من صف');

    expect((await ok('students.get', { code: 1, gradeId: 1 })).id).toBe(one.student.id);
    expect((await ok('students.get', { code: 1, gradeId: 2 })).id).toBe(two.student.id);
    // A grade that does not hold the number answers NOT_FOUND, never another grade.
    const wrong = await call('students.get', { code: 1, gradeId: 4 });
    expect(wrong.ok).toBe(false);
    expect(wrong.error?.code).toBe('NOT_FOUND');
  });

  it('registers attendance on the student of the session grade only', async () => {
    const one = await create('طالب أولى', 1);
    const two = await create('طالب تانية', 2);
    const sessionTwo = gradeTwoSession();
    f.db.prepare('INSERT INTO session_roster (session_id, student_id) VALUES (?,?)').run(sessionTwo, two.student.id);

    const card = await ok('attendance.card', { sessionId: sessionTwo, code: 1 });
    expect(card.studentId).toBe(two.student.id);

    const registered = await ok('attendance.register', { sessionId: sessionTwo, code: 1 });
    expect(registered.card.studentId).toBe(two.student.id);
    const rows = f.db.prepare('SELECT student_id FROM attendances').all() as { student_id: number }[];
    expect(rows).toEqual([{ student_id: two.student.id }]);
    expect(
      f.db.prepare('SELECT COUNT(*) AS n FROM attendances WHERE student_id=?').get(one.student.id),
    ).toEqual({ n: 0 });
  });

  it('refuses an open session where the number is shared', async () => {
    await create('طالب أولى', 1);
    await create('طالب تانية', 2);
    const open = f.insertSession({ groupId: null, date: TODAY, kind: 'extra_open' });
    const result = await call('attendance.register', { sessionId: open, code: 1 });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('CODE_AMBIGUOUS');
  });

  it('pays the student the caller chose by grade, never the other one', async () => {
    const one = await create('طالب أولى', 1);
    const two = await create('طالب تانية', 2);
    // What the collection screen does with the selected grade.
    const picked = await ok('students.get', { code: 1, gradeId: 2 });
    expect(picked.id).toBe(two.student.id);
    const paid = await ok('payments.register', { studentId: picked.id, months: 1 });
    expect(paid.receiptNo ?? paid.receipt?.receiptNo).toBeTruthy();

    const rows = f.db.prepare('SELECT student_id FROM payments').all() as { student_id: number }[];
    expect(rows).toEqual([{ student_id: two.student.id }]);
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM payments WHERE student_id=?').get(one.student.id)).toEqual({ n: 0 });
  });

  it('lists both students of a shared number and shows each grade', async () => {
    const one = await create('طالب أولى', 1);
    const two = await create('طالب تانية', 2);
    const list = await ok('students.list', { q: '1', pageSize: 50 });
    const ids = list.items.map((row: { id: number }) => row.id);
    expect(ids).toContain(one.student.id);
    expect(ids).toContain(two.student.id);
  });

  it('renumbers and resets through the settings buttons', async () => {
    await create('أولى أ', 1);
    await create('أولى ب', 1);
    await create('تانية أ', 2);
    const renumbered = await ok('students.renumberCodes');
    expect(renumbered.renumbered).toBe(6); // 3 fixture + 3 created
    const gradeOne = (f.db.prepare('SELECT code FROM students WHERE grade_id=1 ORDER BY code').all() as { code: number }[]).map(
      (row) => row.code,
    );
    expect(gradeOne).toEqual([1, 2, 3, 4]);
    const reset = await ok('students.resetCodeSequence');
    expect(reset.start).toBe(1);
    const afterReset = await create('أولى بعد الإعادة', 1);
    expect(afterReset.student.code).toBe(5);
  });

  it('moves a student to another grade with a number of that grade', async () => {
    const mover = await create('طالب ينتقل', 1);
    const other = await create('طالب تانية', 2);
    const updated = await ok('students.update', { id: mover.student.id, gradeId: 2 });
    expect(updated.gradeId).toBe(2);
    expect(updated.code).toBe(2);
    expect(other.student.code).toBe(1);
    // The move is written in the log with both numbers.
    const log = f.db
      .prepare("SELECT details_json FROM logs WHERE action='students.update' ORDER BY id DESC LIMIT 1")
      .get() as { details_json: string };
    expect(JSON.parse(log.details_json)).toMatchObject({ codeBefore: 1, codeAfter: 2 });
  });
});
