import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { IpcRegistry, type AppPaths } from './registry';
import { registerHandlers } from './handlers';
import { writeLog } from '../services/logs';
import { updateUser } from '../services/users';
import { registerExemption } from '../services/payments';

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
// The development license was issued in November 2026, so license checks use a
// date after issuance instead of the fixture's January date.
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

let f: Fixture;
let dir: string;
let auth: AuthService;
let license: LicenseService;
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

function build(activate = true, onBroadcast: (event: string, payload: unknown) => void = () => {}): IpcRegistry {
  auth = new AuthService(f.db, f.settings, () => AT);
  license = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
  if (activate) license.activate(TEST_KEY, 1);
  const r = new IpcRegistry({
    db: f.db,
    auth,
    settings: f.settings,
    license,
    paths: paths(dir),
    dbKey: 'test',
    now: () => AT,
    broadcast: onBroadcast,
    version: '1.0.0',
    recoveryKey: 'recovery',
  });
  registerHandlers(r);
  return r;
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-ipc-'));
  registry = build();
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ipc — write broadcast', () => {
  it('broadcasts data:changed after a committed write and never for reads (B-030)', async () => {
    const events: { event: string; payload: unknown }[] = [];
    const r = build(true, (event, payload) => events.push({ event, payload }));
    auth.current = f.admin;
    const write = await r.invoke('students.update', { id: f.students[0]!.id, notes: 'ملاحظة' });
    expect(write.ok).toBe(true);
    expect(events).toContainEqual({ event: 'data:changed', payload: { channel: 'students.update' } });
    events.length = 0;
    expect((await r.invoke('students.list', { page: 1 })).ok).toBe(true);
    expect(events).toEqual([]);
  });
});

describe('ipc — channel registry', () => {
  it('registers the full channel surface and refuses duplicates', () => {
    const channels = registry.list();
    expect(channels.length).toBeGreaterThan(100);
    expect(channels).toContain('students.list');
    expect(channels).toContain('attendance.register');
    expect(channels).toContain('backup.restore');
    expect(() =>
      registry.add('students.list', { input: z.unknown(), output: z.unknown(), public: true, handler: () => null }),
    ).toThrow('DUPLICATE_CHANNEL');
    expect(() =>
      registry.add('test.noPermission', { input: z.unknown(), output: z.unknown(), handler: () => null }),
    ).toThrow('MISSING_PERMISSION');
  });

  it('gives every channel a zod input and output and keeps public channels to the allowlist', () => {
    const defs = (
      registry as unknown as {
        channels: Map<string, { public?: boolean; permission?: string; input: { safeParse?: unknown }; output: { safeParse?: unknown } }>;
      }
    ).channels;
    const publicChannels: string[] = [];
    for (const [name, def] of defs) {
      expect(typeof def.input.safeParse, `${name} input`).toBe('function');
      expect(typeof def.output.safeParse, `${name} output`).toBe('function');
      if (def.public) publicChannels.push(name);
      else expect(def.permission, `${name} permission`).toBeTruthy();
    }
    // Anything public is part of the pre-login surface; adding to this list is
    // a security decision, not an accident.
    expect(publicChannels.sort()).toEqual(
      [
        'app.bootstrap',
        'auth.lock',
        'auth.loginAdmin',
        'auth.loginPin',
        'auth.logout',
        'auth.setup',
        'auth.status',
        'auth.unlockAdmin',
        'auth.unlockPin',
        'license.activate',
        'license.get',
        'license.status',
      ].sort(),
    );
  });

  it('returns INVALID_CHANNEL for unknown names and INVALID_INPUT for bad payloads', async () => {
    expect(await registry.invoke('does.not.exist', {})).toMatchObject({ ok: false, error: { code: 'INVALID_CHANNEL' } });
    expect(await registry.invoke('students.list', { page: 0 })).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
  });

  it('rejects unauthenticated calls, locked screens and missing permissions', async () => {
    auth.current = null;
    expect(await registry.invoke('students.list', {})).toMatchObject({ ok: false, error: { code: 'NOT_AUTHENTICATED' } });

    auth.current = f.secretary;
    expect(await registry.invoke('settings.get', {})).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(await registry.invoke('users.list', {})).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(await registry.invoke('system.info', {})).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect((await registry.invoke('students.list', {})).ok).toBe(true);

    auth.locked = true;
    expect(await registry.invoke('students.list', {})).toMatchObject({ ok: false, error: { code: 'LOCKED' } });
  });

  it('redacts phones and money at the IPC boundary, not in the UI', async () => {
    const admin = await registry.invoke('students.list', {});
    expect(admin.ok).toBe(true);
    const adminItems = (admin as { data: { items: { phone: string | null; payment: { amountDueCents: number } }[] } }).data.items;
    expect(adminItems[0]!.phone).toBeTruthy();
    expect(adminItems[0]!.payment.amountDueCents).toBeGreaterThan(0);

    auth.current = f.secretary;
    const secretary = await registry.invoke('students.list', {});
    expect(secretary.ok).toBe(true);
    const secretaryItems = (secretary as { data: { items: { phone: string | null; payment: { amountDueCents: number; state: string } }[] } })
      .data.items;
    expect(secretaryItems[0]!.phone).toBeNull();
    expect(secretaryItems[0]!.payment.amountDueCents).toBe(0);
    expect(secretaryItems[0]!.payment.state).not.toBe('exempt');
  });

  it('keeps the requested recordType on payment details so the log can cancel (Phase 10)', async () => {
    const paid = await registry.invoke('payments.register', { studentId: f.students[0]!.id, months: 1 });
    expect(paid.ok).toBe(true);
    const list = await registry.invoke('payments.list', {});
    const row = (list as { data: { items: { id: number; recordType: string }[] } }).data.items[0]!;
    expect(row.recordType).toBe('payment');

    const detail = await registry.invoke('payments.detail', { recordType: 'payment', id: row.id });
    expect(detail.ok).toBe(true);
    const data = (detail as { data: { recordType: string; status: string; operationType: string } }).data;
    // The payments log renders «إلغاء العملية» only for recordType 'payment'.
    expect(data.recordType).toBe('payment');
    expect(data.status).toBe('active');
    expect(data.operationType).toBe('subscription');
  });

  it('keeps exemptions invisible and unreachable for a secretary', async () => {
    const student = f.students[0]!;
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student.id, type: 'full', fromMonth: '2026-01', reason: 'حالة اجتماعية' },
      AT,
    );

    // Admin sees the exemption and the exempt state.
    const adminList = await registry.invoke('exemptions.list', { studentId: student.id });
    expect(adminList.ok).toBe(true);
    expect((adminList as { data: { type: string; reason: string }[] }).data).toMatchObject([
      { type: 'full', reason: 'حالة اجتماعية' },
    ]);
    const exemptionId = (adminList as { data: { id: number }[] }).data[0]!.id;
    const adminStudent = await registry.invoke('students.get', { id: student.id });
    expect((adminStudent as { data: { payment: { state: string } } }).data.payment.state).toBe('exempt');

    // The secretary cannot list, create or cancel exemptions, and the student reads as paid.
    auth.current = f.secretary;
    expect(await registry.invoke('exemptions.list', { studentId: student.id })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(
      await registry.invoke('exemptions.create', {
        studentId: student.id,
        type: 'full',
        fromMonth: '2026-02',
        reason: 'محاولة',
      }),
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(await registry.invoke('exemptions.cancel', { id: exemptionId, reason: 'محاولة' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    const secretaryStudent = await registry.invoke('students.get', { id: student.id });
    expect((secretaryStudent as { data: { payment: { state: string; exemptionPercent: number } } }).data.payment).toMatchObject({
      state: 'paid',
      exemptionPercent: 0,
    });
  });

  it('refuses receipt printing when collection.printReceipt is OFF', async () => {
    const student = f.students[0]!;
    const paid = await registry.invoke('payments.register', { studentId: student.id, months: 1 });
    expect(paid.ok).toBe(true);
    const paymentId = (paid as { data: { paymentIds: number[] } }).data.paymentIds[0]!;

    f.settings.update({ 'collection.printReceipt': false }, f.admin.id);
    expect(await registry.invoke('payments.printReceipt', { paymentId })).toMatchObject({
      ok: false,
      error: { code: 'PRINT_RECEIPT_DISABLED' },
    });
  });

  it('refuses secretary writes outside the work window and lets an admin through', async () => {
    f.settings.update(
      {
        'general.preventWorkAfterClose': true,
        'center.workStart': '12:00',
        'center.workEnd': '13:00',
      },
      f.admin.id,
    );

    auth.current = f.secretary;
    expect(await registry.invoke('attendance.register', { sessionId: f.sessionId, code: 1001 })).toMatchObject({
      ok: false,
      error: { code: 'AFTER_HOURS' },
    });
    // Reads are never blocked by the work window.
    expect((await registry.invoke('students.list', { pageSize: 5 })).ok).toBe(true);

    auth.current = f.admin;
    expect((await registry.invoke('attendance.register', { sessionId: f.sessionId, code: 1001 })).ok).toBe(true);
  });

  it('guards the remaining admin actions: reasons, admin-only categories and the last backup', async () => {
    const student = f.students[0]!;

    // students.setStatus needs a reason and rejects a no-op transition.
    expect(await registry.invoke('students.setStatus', { id: student.id, status: 'paused', reason: '' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
    expect(await registry.invoke('students.setStatus', { id: student.id, status: 'paused', reason: 'سفر' })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(await registry.invoke('students.setStatus', { id: student.id, status: 'paused', reason: 'مرة أخرى' })).toMatchObject({
      ok: false,
      error: { code: 'ALREADY_PAUSED' },
    });
    const statusLog = f.db
      .prepare("SELECT details_json FROM logs WHERE action='students.status' ORDER BY id DESC LIMIT 1")
      .get() as { details_json: string };
    expect(JSON.parse(statusLog.details_json)).toMatchObject({ before: 'active', after: 'paused', reason: 'سفر' });

    // Expense categories are admin-only, renameable and reorderable.
    const categories = (await registry.invoke('expenses.categories', { includeInactive: true }) as {
      data: { id: number; name: string; sort: number }[];
    }).data;
    const second = categories[1]!;
    expect(await registry.invoke('expenses.updateCategory', { id: second.id, name: 'كهرباء', sort: 0 })).toMatchObject({ ok: true });
    const reordered = (await registry.invoke('expenses.categories', { includeInactive: true }) as { data: { id: number }[] }).data;
    expect(reordered[0]!.id).toBe(second.id);

    auth.current = f.secretary;
    expect(await registry.invoke('expenses.updateCategory', { id: second.id, name: 'محاولة' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(await registry.invoke('expenses.createCategory', { name: 'محاولة' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(await registry.invoke('handouts.setCategoryActive', { id: 1, active: false })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });

    // backup.delete is admin-only and refuses to remove the last valid snapshot.
    auth.current = f.admin;
    const backupPath = path.join(dir, 'only-valid.db');
    fs.writeFileSync(backupPath, 'snapshot');
    f.db
      .prepare('INSERT INTO backups_log (path, size, at, status, integrity_ok) VALUES (?,?,?,?,1)')
      .run(backupPath, 8, AT.toISOString(), 'success');
    expect(await registry.invoke('backup.delete', { path: backupPath })).toMatchObject({
      ok: false,
      error: { code: 'LAST_BACKUP' },
    });
    auth.current = f.secretary;
    expect(await registry.invoke('backup.delete', { path: backupPath })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(fs.existsSync(backupPath)).toBe(true);
  });

  it('redacts handout deposit configuration and money without money_view, and keeps cancellation admin-only', async () => {
    const created = (await registry.invoke('handouts.create', {
      name: 'مذكرة المراجعة',
      gradeId: 1,
      categoryId: 1,
      priceCents: 15000,
    })) as { data: { id: number } };
    const handoutId = created.data.id;
    const studentId = f.students[0]!.id;
    f.settings.update({ 'collection.reservationMode': 'deposit' }, f.admin.id);

    auth.current = f.secretary;
    expect(await registry.invoke('handouts.mode', undefined)).toMatchObject({
      ok: true,
      data: { mode: 'deposit', depositType: null, depositPercent: null, depositFixedCents: null },
    });
    expect(await registry.invoke('handouts.state', { studentId, handoutId })).toMatchObject({
      ok: true,
      data: { state: 'none', priceCents: 0, paidCents: 0, remainingCents: 0, depositCents: 0 },
    });
    expect(await registry.invoke('handouts.reserve', { studentId, handoutId })).toMatchObject({
      ok: true,
      data: { amountCents: 0 },
    });
    expect(await registry.invoke('handouts.cancel', { studentId, handoutId, reason: 'محاولة إلغاء' })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });

    auth.current = f.admin;
    expect(await registry.invoke('handouts.mode', undefined)).toMatchObject({
      ok: true,
      data: { mode: 'deposit', depositType: 'percent', depositPercent: 25, depositFixedCents: 5000 },
    });
    expect(await registry.invoke('handouts.state', { studentId, handoutId })).toMatchObject({
      ok: true,
      data: { state: 'reserved', priceCents: 15000, paidCents: 3750, remainingCents: 11250 },
    });
    expect(await registry.invoke('handouts.cancel', { studentId, handoutId, reason: 'إلغاء الحجز' })).toMatchObject({
      ok: true,
      data: { cancelledPayments: 1 },
    });
    expect(await registry.invoke('handouts.state', { studentId, handoutId })).toMatchObject({
      ok: true,
      data: { state: 'none', paidCents: 0, remainingCents: 15000 },
    });
  });

  it('wraps writes and their log row in one transaction', async () => {
    registry.add('test.rollback', {
      input: z.object({}),
      output: z.unknown(),
      permission: 'page.students',
      write: true,
      handler: (ctx) => {
        ctx.db.prepare("INSERT INTO meta (key,value) VALUES ('tx.rollback','1')").run();
        writeLog(ctx.db, {
          action: 'test.rollback',
          entity: 'test',
          entityId: 1,
          details: {},
          userId: ctx.user!.id,
          at: AT.toISOString(),
        });
        throw new Error('BOOM');
      },
    });
    expect(await registry.invoke('test.rollback', {})).toMatchObject({ ok: false, error: { code: 'BOOM' } });
    expect(f.db.prepare("SELECT 1 FROM meta WHERE key='tx.rollback'").get()).toBeUndefined();
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='test.rollback'").get()).toBeUndefined();

    registry.add('test.commit', {
      input: z.object({}),
      output: z.object({ ok: z.literal(true) }),
      permission: 'page.students',
      write: true,
      handler: (ctx) => {
        ctx.db.prepare("INSERT INTO meta (key,value) VALUES ('tx.commit','1')").run();
        writeLog(ctx.db, {
          action: 'test.commit',
          entity: 'test',
          entityId: 1,
          details: {},
          userId: ctx.user!.id,
          at: AT.toISOString(),
        });
        return { ok: true as const };
      },
    });
    expect(await registry.invoke('test.commit', {})).toEqual({ ok: true, data: { ok: true } });
    expect(f.db.prepare("SELECT 1 FROM meta WHERE key='tx.commit'").get()).toBeTruthy();
    expect(f.db.prepare("SELECT 1 FROM logs WHERE action='test.commit'").get()).toBeTruthy();
  });

  it('rejects a handler whose output does not match its schema', async () => {
    registry.add('test.badOutput', {
      input: z.object({}),
      output: z.object({ value: z.number() }),
      permission: 'page.students',
      handler: () => ({ value: 'not-a-number' }) as unknown as { value: number },
    });
    expect(await registry.invoke('test.badOutput', {})).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
  });
});

describe('ipc — license gates', () => {
  it('blocks business channels before activation and allows auth/license channels', async () => {
    f.db.prepare('DELETE FROM licenses').run();
    const fresh = build(false);
    auth.current = f.admin;
    expect(await fresh.invoke('students.list', {})).toMatchObject({ ok: false, error: { code: 'NOT_ACTIVATED' } });
    expect((await fresh.invoke('license.status', {})).ok).toBe(true);
    expect((await fresh.invoke('auth.status', {})).ok).toBe(true);
  });

  it('switches to read-only when the license is expired', async () => {
    const base = license.status();
    (license as unknown as { status: () => unknown }).status = () => ({ ...base, status: 'expired', readOnly: true });
    expect(await registry.invoke('settings.update', { values: { 'center.name': 'x' } })).toMatchObject({
      ok: false,
      error: { code: 'LICENSE_READ_ONLY' },
    });
    expect((await registry.invoke('students.list', {})).ok).toBe(true);
  });

  it('keeps admin-only operations denied even for a fully granted secretary', async () => {
    updateUser(f.db, f.admin, 2, { permissions: ['page.students', 'money_view', 'phone_view', 'settings.manage'] }, AT);
    auth.current = f.secretary;
    expect(await registry.invoke('settings.update', { values: {} })).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect((await registry.invoke('students.list', {})).ok).toBe(true);
  });
});
