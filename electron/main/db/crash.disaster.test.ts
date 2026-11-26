// Crash, corruption and invariant tests for T-072.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type DB } from './connection';
import { MIGRATIONS } from './migrations';
import { AT, createFixture, type Fixture } from '../services/test-fixture';
import { registerAttendance, cancelAttendance } from '../services/attendance';
import { cancelPayment, registerSubscriptionPayment } from '../services/payments';
import { cancelExpense, createExpense } from '../services/expenses';
import { cancelSession } from '../services/sessions';
import { reportData } from '../services/reports';

const KEY = 'd'.repeat(64);
let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-crash-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

/** Runs a tiny writer in a separate Node process that exits before COMMIT. */
function crashWriter(file: string, key: string): void {
  const code = `
    const Database = require('better-sqlite3-multiple-ciphers');
    const [file, key] = process.argv.slice(1);
    const db = new Database(file);
    db.pragma("key='" + key + "'");
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.prepare("INSERT INTO students (code, name, name_normalized, status, registered_at) VALUES (9001,'مكتوب','مكتوب','active','2026-01-01')").run();
    db.exec('BEGIN IMMEDIATE');
    db.prepare("INSERT INTO students (code, name, name_normalized, status, registered_at) VALUES (9002,'غير مكتمل','غير مكتمل','active','2026-01-01')").run();
    process.exit(0);
  `;
  const result = spawnSync(process.execPath, ['-e', code, file, key], { cwd: process.cwd(), encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
}

function count(db: DB, sql: string, ...args: unknown[]): number {
  return Number((db.prepare(sql).get(...args) as { n: number }).n);
}

describe('crash and power-loss recovery', () => {
  it('keeps committed rows and rolls back an interrupted transaction after an abrupt exit', () => {
    const file = path.join(root, 'crash.db');
    const setup = openDatabase({ file, key: KEY });
    migrate(setup);
    setup.close();

    crashWriter(file, KEY);

    const reopened = openDatabase({ file, key: KEY });
    try {
      expect(reopened.pragma('integrity_check', { simple: true })).toBe('ok');
      expect(count(reopened, 'SELECT COUNT(*) AS n FROM students WHERE code=9001')).toBe(1);
      expect(count(reopened, 'SELECT COUNT(*) AS n FROM students WHERE code=9002')).toBe(0);
      expect(Number(reopened.pragma('user_version', { simple: true }))).toBe(Math.max(...MIGRATIONS.map((m) => m.version)));
    } finally {
      reopened.close();
    }
  });

  it('refuses to open a corrupt database file instead of silently recreating it', () => {
    const file = path.join(root, 'corrupt.db');
    fs.writeFileSync(file, Buffer.concat([Buffer.from('not a sqlite database at all'), Buffer.alloc(4096, 7)]));
    expect(() => openDatabase({ file, key: KEY })).toThrow();
    expect(fs.statSync(file).size).toBeGreaterThan(4096);
  });
});

describe('operational invariants', () => {
  let f: Fixture;

  beforeEach(() => {
    f = createFixture();
  });

  afterEach(() => {
    f.close();
  });

  it('keeps revenue equal to active payments, excludes expenses and keeps cancellation reasons', () => {
    const month = '2026-01';
    const student = f.students[0]!;
    const categoryId = (f.db.prepare('SELECT id FROM expense_categories ORDER BY id LIMIT 1').get() as { id: number }).id;

    registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id, months: 1 }, AT, true);
    const cancelledPayment = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[1]!.id, months: 1 }, AT, true);
    cancelPayment(f.db, f.admin, cancelledPayment.paymentIds[0]!, 'دفعة مكررة', AT);

    const expense = createExpense(f.db, f.admin, { categoryId, amountCents: 30_000, note: 'كهرباء', date: '2026-01-20' }, AT);
    const cancelledExpense = createExpense(f.db, f.admin, { categoryId, amountCents: 90_000, note: 'ملغى', date: '2026-01-20' }, AT);
    cancelExpense(f.db, f.admin, cancelledExpense.id, 'خطأ في الإدخال', AT);

    const attendance = registerAttendance(f.db, f.settings, f.admin, { sessionId: f.sessionId, code: student.code }, AT);
    cancelAttendance(f.db, f.admin, attendance.attendanceId, 'تسجيل خاطئ', AT);
    cancelSession(f.db, f.admin, f.sessionId, 'إلغاء تجريبي', AT);

    const report = reportData(f.db, f.settings, { month }, true);
    const activePayments = count(
      f.db,
      "SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status='active' AND kind IN ('subscription','handout') AND substr(created_at,1,7)=?",
      month,
    );
    expect(report.financial.current.revenue).toBe(activePayments);
    expect(report.financial.current.subscriptionRevenue).toBe(activePayments);
    expect(report.financial.current.expenses).toBe(expense.amountCents);
    expect(report.financial.current.profit).toBe(activePayments - expense.amountCents);

    // Adding a large expense must never increase revenue.
    createExpense(f.db, f.admin, { categoryId, amountCents: 999_999, note: 'ضخم', date: '2026-01-20' }, AT);
    expect(reportData(f.db, f.settings, { month }, true).financial.current.revenue).toBe(activePayments);

    expect(
      count(
        f.db,
        `SELECT COUNT(*) AS n FROM (
           SELECT session_id, student_id FROM attendances WHERE cancelled_at IS NULL
           GROUP BY session_id, student_id HAVING COUNT(*) > 1)`,
      ),
    ).toBe(0);
    for (const table of ['payments', 'expenses', 'sessions', 'attendances']) {
      const where = table === 'attendances' ? 'cancelled_at IS NOT NULL' : "status='cancelled'";
      expect(
        count(f.db, `SELECT COUNT(*) AS n FROM ${table} WHERE ${where} AND (cancel_reason IS NULL OR TRIM(cancel_reason)='')`),
      ).toBe(0);
    }
  });
});
