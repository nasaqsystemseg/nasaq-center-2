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
 * Advanced exploratory QA (evidence for docs/qa/advanced-testing/).
 *
 * Every case runs against the real IpcRegistry, the real SQLite schema and the
 * real services — no mocks. Case titles carry the ID used in
 * `docs/qa/advanced-testing/TEST_EXECUTION_LOG.md`.
 */

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);
const THIS_MONTH = '2026-01';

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
    version: '1.4.7',
    recoveryKey: 'recovery',
  });
  registerHandlers(r);
  return r;
}

type Json = any;

async function call(role: 'admin' | 'secretary', name: string, input?: unknown): Promise<Json> {
  auth.current = role === 'admin' ? f.admin : f.secretary;
  return (await registry.invoke(name, input)) as Json;
}

/** Runs a channel and returns its data, failing the test with the error code. */
async function ok(role: 'admin' | 'secretary', name: string, input?: unknown): Promise<Json> {
  const res = await call(role, name, input);
  expect(res.ok, `${name} as ${role}: ${JSON.stringify(res.error ?? null)}`).toBe(true);
  return res.data;
}

/** Runs a channel and asserts the exact error code. */
async function fails(role: 'admin' | 'secretary', name: string, input: unknown, code: string): Promise<void> {
  const res = await call(role, name, input);
  expect(res.ok, `${name} as ${role} should fail with ${code}`).toBe(false);
  expect(res.error.code, `${name} as ${role}`).toBe(code);
}

/** Number of rows the raw SQL sees — proof the database agrees with the UI. */
function count(sql: string, ...params: unknown[]): number {
  return (f.db.prepare(sql).get(...params) as { n: number }).n;
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-qa-'));
  registry = build();
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function createFullExemption(studentId: number): Promise<void> {
  await ok('admin', 'exemptions.create', {
    studentId,
    type: 'full',
    fromMonth: '2026-01',
    toMonth: '2026-12',
    reason: 'حالة إنسانية معتمدة من الإدارة',
  });
}

describe('QA-ADV — cross-role confidentiality', () => {
  it('SEC-01 an exempt student reaches a secretary as paid, never as exempt', async () => {
    const studentId = f.students[0]!.id;
    await createFullExemption(studentId);

    const detail = await ok('secretary', 'students.get', { id: studentId });
    expect(detail.payment.state).toBe('paid');
    expect(detail.payment.exemptionPercent).toBe(0);
    expect(detail.payment.amountDueCents).toBe(0);
    expect(JSON.stringify(detail)).not.toContain('"exempt"');
  });

  it('SEC-02 the payment filter cannot be used to enumerate exemptions', async () => {
    const studentId = f.students[0]!.id;
    await createFullExemption(studentId);

    const adminList = await ok('admin', 'students.list', { payment: 'exempt', pageSize: 200 });
    expect(adminList.items.map((s: Json) => s.id)).toEqual([studentId]);

    const secretaryList = await ok('secretary', 'students.list', { payment: 'exempt', pageSize: 200 });
    expect(secretaryList.total).toBe(0);
    expect(secretaryList.items).toEqual([]);
  });

  it('SEC-03 the exempt student is inside the secretary’s «paid» filter', async () => {
    const studentId = f.students[0]!.id;
    await createFullExemption(studentId);

    const list = await ok('secretary', 'students.list', { payment: 'paid', pageSize: 200 });
    expect(list.items.map((s: Json) => s.id)).toContain(studentId);
  });

  it('SEC-04 exemption management is refused to a secretary at the channel layer', async () => {
    await fails('secretary', 'exemptions.create', {
      studentId: f.students[0]!.id,
      type: 'full',
      fromMonth: '2026-01',
      reason: 'محاولة من السكرتير',
    }, 'FORBIDDEN');
    await fails('secretary', 'exemptions.list', {}, 'FORBIDDEN');
  });

  it('SEC-05 collecting from an exempt student never answers ALREADY_EXEMPT to a secretary', async () => {
    const studentId = f.students[0]!.id;
    await createFullExemption(studentId);

    const admin = await call('admin', 'payments.register', { studentId });
    expect(admin.ok).toBe(false);
    expect(admin.error.code).toBe('ALREADY_EXEMPT');

    const secretary = await call('secretary', 'payments.register', { studentId });
    expect(secretary.ok).toBe(false);
    expect(secretary.error.code).toBe('ALREADY_PAID');
    expect(JSON.stringify(secretary)).not.toContain('exempt');
  });

  it('SEC-06 the unpaid-month list never exposes an exempt month to a secretary', async () => {
    const studentId = f.students[0]!.id;
    await createFullExemption(studentId);

    const admin = await ok('admin', 'payments.months', { studentId, count: 6 });
    expect(admin.unpaid).toContain(THIS_MONTH);

    const secretary = await ok('secretary', 'payments.months', { studentId, count: 6 });
    expect(secretary.unpaid).toEqual([]);
  });

  it('SEC-07 the session roster and the archive day never carry the exempt state', async () => {
    const studentId = f.students[0]!.id;
    await createFullExemption(studentId);

    const session = await ok('secretary', 'sessions.detail', { id: f.sessionId });
    expect(session.roster.length).toBeGreaterThan(0);
    for (const row of session.roster) expect(row.paymentState).not.toBe('exempt');

    const day = await ok('secretary', 'archive.day', { date: '2026-01-20' });
    expect(JSON.stringify(day)).not.toContain('exempt');
  });

  it('SEC-08 money stays inside the main process on every secretary-visible surface', async () => {
    const studentId = f.students[0]!.id;
    await ok('admin', 'payments.register', { studentId });

    // The secretary has no reports page at all — the channel refuses, not the UI.
    await fails('secretary', 'reports.data', { month: THIS_MONTH }, 'FORBIDDEN');
    await fails('secretary', 'performance.data', {}, 'FORBIDDEN');

    const log = await ok('secretary', 'payments.list', { pageSize: 50 });
    expect(log.items.length).toBeGreaterThan(0);
    for (const row of log.items) expect(row.amountCents).toBe(0);

    const counts = await ok('secretary', 'payments.counts', {});
    expect(counts.total).toBe(0);
    expect(counts.hidden).toBe(true);

    const dashboard = await ok('secretary', 'dashboard.get', {});
    expect(JSON.stringify(dashboard)).not.toContain('"exempt"');
  });

  it('SEC-09 phone numbers never leave the main process without phone_view', async () => {
    const student = f.students[0]!;
    const phone = (f.db.prepare('SELECT phone FROM students WHERE id=?').get(student.id) as { phone: string }).phone;

    const detail = await ok('secretary', 'students.get', { id: student.id });
    expect(detail.phone).toBeNull();

    const list = await ok('secretary', 'students.list', { pageSize: 200 });
    for (const row of list.items) expect(row.phone).toBeNull();
    expect(JSON.stringify(list)).not.toContain(phone);

    const byPhone = await ok('secretary', 'students.list', { q: phone, canSearchPhone: true });
    expect(byPhone.items).toEqual([]);
  });

  it('SEC-10 admin-only channels refuse a secretary through the registry, not the UI', async () => {
    const paymentId = (await ok('admin', 'payments.register', { studentId: f.students[0]!.id })).paymentIds[0];
    await fails('secretary', 'payments.cancel', { id: paymentId, reason: 'محاولة إلغاء' }, 'FORBIDDEN');
    await fails('secretary', 'expenses.cancel', { id: 1, reason: 'محاولة إلغاء' }, 'FORBIDDEN');
    await fails('secretary', 'users.list', {}, 'FORBIDDEN');
    await fails('secretary', 'settings.get', {}, 'FORBIDDEN');
    await fails('secretary', 'logs.list', {}, 'FORBIDDEN');
    await fails('secretary', 'students.delete', { id: f.students[2]!.id, reason: 'محاولة حذف' }, 'FORBIDDEN');
    await fails('secretary', 'backup.create', {}, 'FORBIDDEN');
  });
});

describe('QA-ADV — abuse, repeats and races', () => {
  it('RACE-01 the same requestId never writes a second payment', async () => {
    const studentId = f.students[0]!.id;
    const requestId = 'qa-request-0001';
    const first = await ok('admin', 'payments.register', { studentId, requestId });
    const second = await ok('admin', 'payments.register', { studentId, requestId });
    expect(second.receiptNo).toBe(first.receiptNo);
    expect(count('SELECT COUNT(*) AS n FROM payments WHERE student_id=?', studentId)).toBe(1);
  });

  it('RACE-02 a repeated scan is refused and leaves one attendance row', async () => {
    const code = f.students[0]!.code;
    await ok('admin', 'attendance.register', { sessionId: f.sessionId, code });
    await fails('admin', 'attendance.register', { sessionId: f.sessionId, code }, 'DUPLICATE');
    expect(count('SELECT COUNT(*) AS n FROM attendances WHERE session_id=? AND student_id=?', f.sessionId, f.students[0]!.id)).toBe(1);
  });

  it('RACE-03 paying the current month twice is refused', async () => {
    const studentId = f.students[0]!.id;
    await ok('admin', 'payments.register', { studentId });
    await fails('admin', 'payments.register', { studentId }, 'ALREADY_PAID');
    expect(count("SELECT COUNT(*) AS n FROM payments WHERE student_id=? AND status='active'", studentId)).toBe(1);
  });

  it('RACE-04 paying a handout twice does not double-charge', async () => {
    const handout = (await ok('admin', 'handouts.create', {
      name: 'مذكرة مراجعة',
      gradeId: 1,
      categoryId: (await ok('admin', 'handouts.categories', {})).data?.[0]?.id ?? 1,
      priceCents: 5000,
    })) as Json;
    const handoutId = handout.id ?? handout.handoutId ?? handout.data?.id;
    const studentId = f.students[0]!.id;
    await ok('admin', 'handouts.reserve', { studentId, handoutId });
    await ok('admin', 'handouts.pay', { studentId, handoutId });
    const second = await call('admin', 'handouts.pay', { studentId, handoutId });
    expect(second.ok).toBe(false);
    expect(count("SELECT COUNT(*) AS n FROM payments WHERE student_id=? AND kind='handout' AND status='active'", studentId)).toBe(1);
  });
});

describe('QA-ADV — state transitions', () => {
  it('STATE-01 an archived student keeps its history and cannot be scanned', async () => {
    const studentId = f.students[0]!.id;
    const payment = await ok('admin', 'payments.register', { studentId });
    await ok('admin', 'students.archive', { id: studentId, reason: 'انتقل لسنتر آخر' });

    await fails('admin', 'attendance.register', { sessionId: f.sessionId, code: f.students[0]!.code }, 'NOT_FOUND');
    const archived = await ok('admin', 'students.get', { id: studentId });
    expect(archived.status).toBe('archived');
    expect(archived.payments.map((p: Json) => p.id)).toContain(payment.paymentIds[0]);

    await ok('admin', 'students.restore', { id: studentId, reason: 'عاد للسنتر' });
    await ok('admin', 'attendance.register', { sessionId: f.sessionId, code: f.students[0]!.code });
  });

  it('STATE-02 a permanently deleted student leaves no identity and no list entry', async () => {
    const studentId = f.students[2]!.id;
    const name = f.students[2]!.name;
    await ok('admin', 'students.delete', { id: studentId, reason: 'طلب ولي الأمر الحذف' });

    const list = await ok('admin', 'students.list', { status: 'all', pageSize: 200 });
    expect(list.items.map((s: Json) => s.id)).not.toContain(studentId);

    // No hard delete: the row stays anonymised so the money history keeps its key.
    const row = f.db.prepare('SELECT name, phone, deleted_at FROM students WHERE id=?').get(studentId) as Json;
    expect(row.deleted_at).not.toBeNull();
    expect(row.name).not.toBe(name);
    expect(row.name).toContain('طالب محذوف');
    expect(row.phone).toBeNull();
    expect(count('SELECT COUNT(*) AS n FROM students WHERE id=? AND deleted_at IS NULL', studentId)).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM logs WHERE action LIKE 'students.delete%'")).toBeGreaterThan(0);
  });

  it('STATE-03 a cancelled payment leaves revenue and cannot be cancelled twice', async () => {
    const studentId = f.students[0]!.id;
    const payment = await ok('admin', 'payments.register', { studentId });
    const from = '2026-01-01';
    const to = '2026-01-31';
    const before = await ok('admin', 'payments.revenue', { from, to });
    expect(before.total).toBeGreaterThan(0);

    await ok('admin', 'payments.cancel', { id: payment.paymentIds[0], reason: 'سداد مكرر بالخطأ' });
    const after = await ok('admin', 'payments.revenue', { from, to });
    expect(after.total).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM payments WHERE id=? AND status='cancelled'", payment.paymentIds[0])).toBe(1);

    await fails('admin', 'payments.cancel', { id: payment.paymentIds[0], reason: 'إلغاء مرة أخرى' }, 'ALREADY_CANCELLED');
  });

  it('STATE-04 a student moved out of the group is an outsider in the old session', async () => {
    const other = await ok('admin', 'groups.create', {
      name: 'مجموعة 9',
      gradeId: 1,
      days: ['wed'],
      startTime: '14:00',
      endTime: '16:00',
      capacity: 10,
    });
    const groupId = other.id ?? other.groupId;
    const studentId = f.students[0]!.id;
    await ok('admin', 'students.moveGroup', { ids: [studentId], groupId });

    // A session started after the move has no snapshot of the old roster.
    const fresh = f.insertSession({ groupId: f.groupId, date: '2026-01-20', start: '16:00', end: '18:00' });
    await fails('admin', 'attendance.register', { sessionId: fresh, code: f.students[0]!.code }, 'OUTSIDE_GROUP');
    await ok('admin', 'attendance.register', { sessionId: fresh, code: f.students[0]!.code, makeup: true });
    expect(
      count("SELECT COUNT(*) AS n FROM attendances WHERE session_id=? AND student_id=? AND type='makeup'", fresh, studentId),
    ).toBe(1);
  });
});

describe('QA-ADV — boundaries and invalid input', () => {
  it('BOUND-01 name, reason and note lengths are enforced', async () => {
    await fails('admin', 'students.create', { name: 'أ', gradeId: 1 }, 'INVALID_INPUT');
    await fails('admin', 'students.archive', { id: f.students[0]!.id, reason: 'ab' }, 'INVALID_INPUT');
    await fails('admin', 'students.create', { name: 'طالب اختبار', gradeId: 1, notes: 'x'.repeat(2001) }, 'INVALID_INPUT');
  });

  it('BOUND-02 expenses reject zero, negative and fractional money', async () => {
    const categoryId = (await ok('admin', 'expenses.categories', {})).data?.[0]?.id ?? 1;
    await fails('admin', 'expenses.create', { categoryId, amountCents: 0, date: '2026-01-20' }, 'INVALID_INPUT');
    await fails('admin', 'expenses.create', { categoryId, amountCents: -500, date: '2026-01-20' }, 'INVALID_INPUT');
    await fails('admin', 'expenses.create', { categoryId, amountCents: 12.5, date: '2026-01-20' }, 'INVALID_INPUT');
  });

  it('BOUND-03 month, page and degree caps are enforced', async () => {
    await fails('admin', 'payments.register', { studentId: f.students[0]!.id, months: 13 }, 'INVALID_INPUT');
    await fails('admin', 'students.list', { pageSize: 201 }, 'INVALID_INPUT');
    await fails('admin', 'exams.create', { name: 'امتحان', gradeId: 1, maxDegree: 1500, date: '2026-01-20' }, 'INVALID_INPUT');
    await fails('admin', 'exams.create', { name: 'امتحان', gradeId: 1, maxDegree: 0, date: '2026-01-20' }, 'INVALID_INPUT');
  });

  it('BOUND-04 an exam score outside 0..max is refused', async () => {
    const exam = await ok('admin', 'exams.create', { name: 'امتحان يناير', gradeId: 1, groupId: null, maxDegree: 20, date: '2026-01-20' });
    const examId = exam.id ?? exam.examId;
    await fails('admin', 'exams.enterScore', { examId, code: f.students[0]!.code, degree: 21 }, 'DEGREE_OUT_OF_RANGE');
    await fails('admin', 'exams.enterScore', { examId, code: f.students[0]!.code, degree: -1 }, 'INVALID_INPUT');
    await ok('admin', 'exams.enterScore', { examId, code: f.students[0]!.code, degree: 20 });
  });

  it('BOUND-05 a full group needs an explicit override', async () => {
    const small = await ok('admin', 'groups.create', {
      name: 'مجموعة صغيرة',
      gradeId: 1,
      days: ['sat'],
      startTime: '09:00',
      endTime: '10:00',
      capacity: 1,
    });
    const groupId = small.id ?? small.groupId;
    await ok('admin', 'students.create', { name: 'طالب أول', gradeId: 1, groupId });
    await fails('admin', 'students.create', { name: 'طالب ثانٍ', gradeId: 1, groupId }, 'CAPACITY_FULL');
    const overridden = await ok('admin', 'students.create', { name: 'طالب ثالث', gradeId: 1, groupId, overrideCapacity: true });
    expect(overridden.capacityWarning).toBe(true);
  });
});

describe('QA-ADV — time rules and stale data', () => {
  it('TIME-01 a secretary cannot write outside the work window, an admin can', async () => {
    await ok('admin', 'settings.update', {
      values: { 'general.preventWorkAfterClose': true, 'center.workStart': '14:00', 'center.workEnd': '18:00' },
    });
    await fails('secretary', 'students.update', { id: f.students[0]!.id, notes: 'ملاحظة' }, 'AFTER_HOURS');
    await ok('secretary', 'students.list', { pageSize: 10 });
    await ok('admin', 'students.update', { id: f.students[0]!.id, notes: 'ملاحظة' });
  });

  it('STALE-01 an archived group cannot receive a moved student', async () => {
    const group = await ok('admin', 'groups.create', {
      name: 'مجموعة مؤقتة',
      gradeId: 1,
      days: ['thu'],
      startTime: '11:00',
      endTime: '12:00',
      capacity: 10,
    });
    const groupId = group.id ?? group.groupId;
    await ok('admin', 'groups.archive', { id: groupId });
    const moved = await call('admin', 'students.moveGroup', { ids: [f.students[0]!.id], groupId });
    expect(moved.ok).toBe(false);
  });
});
