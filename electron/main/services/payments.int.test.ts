import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  cancelPayment,
  listExemptions,
  registerExemption,
  cancelExemption,
  registerSubscriptionPayment,
  revenueBetween,
  monthlyRevenue,
  studentPaidMonths,
  unpaidMonthsFor,
} from './payments';
import { paymentStatusForStudent } from './paymentStatus';
import { updateGrade } from './grades';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function pay(studentId: number, months = 1, canCustom = true, customAmountCents?: number, advance = false) {
  return registerSubscriptionPayment(
    f.db,
    f.settings,
    f.admin,
    { studentId, months, customAmountCents, advance },
    AT,
    canCustom,
  );
}

describe('payments.register — monthly mode', () => {
  it('registers the current month, assigns a receipt and flips the status to paid', () => {
    const student = f.students[0]!;
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('late');

    const result = pay(student.id);

    expect(result.months).toEqual(['2026-01']);
    expect(result.amountCents).toBe(50000);
    expect(result.receiptNo).toBe(1);
    expect(result.paymentIds).toHaveLength(1);
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('paid');
    expect(studentPaidMonths(f.db, student.id)).toEqual(['2026-01']);
  });

  it('collects three months under one receipt number', () => {
    const student = f.students[0]!;

    const result = pay(student.id, 3);

    expect(result.months).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(result.paymentIds).toHaveLength(3);
    expect(result.amountCents).toBe(150000);
    expect(result.receiptNo).toBe(1);
    expect(studentPaidMonths(f.db, student.id)).toEqual(['2026-01', '2026-02', '2026-03']);
  });

  it('writes the payment row and the audit log in one transaction', () => {
    const student = f.students[0]!;
    const result = pay(student.id);
    const row = f.db.prepare('SELECT status, amount_cents, receipt_no FROM payments WHERE id=?').get(result.paymentIds[0]) as {
      status: string;
      amount_cents: number;
      receipt_no: number;
    };
    expect(row).toEqual({ status: 'active', amount_cents: 50000, receipt_no: 1 });

    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='payments.register'").get() as { details_json: string };
    expect(JSON.parse(log.details_json)).toMatchObject({ studentId: student.id, amount: 50000, mode: 'monthly' });
  });

  it('keeps the paid amount as a snapshot when the grade price changes', () => {
    const student = f.students[0]!;
    const first = pay(student.id);
    expect(first.amountCents).toBe(50000);

    updateGrade(f.db, f.admin, student.gradeId, { subscriptionPriceCents: 60000 }, AT);
    const row = f.db.prepare('SELECT amount_cents FROM payments WHERE id=?').get(first.paymentIds[0]) as {
      amount_cents: number;
    };
    expect(row.amount_cents).toBe(50000);

    // The next month is charged with the new price (explicit advance, N-04).
    const next = pay(student.id, 1, true, undefined, true);
    expect(next.months).toEqual(['2026-02']);
    expect(next.amountCents).toBe(60000);
  });

  it('frees the month for a new payment after the original one was cancelled', () => {
    const student = f.students[0]!;
    const first = pay(student.id);
    cancelPayment(f.db, f.admin, first.paymentIds[0]!, 'خطأ في المبلغ', AT);
    const second = pay(student.id);
    expect(second.months).toEqual(['2026-01']);
    expect(second.receiptNo).toBe(2);
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('paid');
  });

  it('refuses a second press on a paid month unless advance is explicit (N-04)', () => {
    const student = f.students[0]!;
    pay(student.id, 1);
    // A double Enter used to buy the next month silently.
    expect(() => pay(student.id, 1)).toThrow('ALREADY_PAID');

    const second = pay(student.id, 1, true, undefined, true);
    expect(second.months).toEqual(['2026-02']);
    expect(second.receiptNo).toBe(2);
  });

  it('never writes two payments for the same request id (N-04)', () => {
    const student = f.students[0]!;
    const first = registerSubscriptionPayment(
      f.db,
      f.settings,
      f.admin,
      { studentId: student.id, months: 1, requestId: 'req-double-enter-1' },
      AT,
      true,
    );
    const again = registerSubscriptionPayment(
      f.db,
      f.settings,
      f.admin,
      { studentId: student.id, months: 1, requestId: 'req-double-enter-1' },
      AT,
      true,
    );
    expect(again.replayed).toBe(true);
    expect(again.paymentIds).toEqual(first.paymentIds);
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM payments').get() as { n: number }).n).toBe(1);
  });

  it('forbids a custom amount for a secretary and accepts it for an admin', () => {
    const student = f.students[0]!;
    expect(() => pay(student.id, 1, false, 12345)).toThrow('FORBIDDEN:custom_amount');
    const result = pay(student.id, 1, true, 12345);
    expect(result.amountCents).toBe(12345);
  });

  it('charges a late joiner the prorated first month and allows paying it (N-12, N-15)', () => {
    const late = f.insertStudent(1100, 'طالب متأخر التسجيل', 1);
    f.db.prepare("UPDATE students SET registered_at='2026-01-20' WHERE id=?").run(late.id);
    const status = paymentStatusForStudent(f.db, f.settings, late.id, AT);
    // Defaults: prorate / half — day 20 is inside 15..25.
    expect(status.startMonth).toBe('2026-01');
    expect(status.state).toBe('due');
    expect(status.amountDueCents).toBe(25000);

    const result = pay(late.id);
    expect(result.months).toEqual(['2026-01']);
    expect(result.amountCents).toBe(25000);
    const row = f.db.prepare('SELECT amount_cents, list_price_cents, ratio_bp, is_prorated FROM payments WHERE id=?').get(result.paymentIds[0]) as {
      amount_cents: number;
      list_price_cents: number;
      ratio_bp: number;
      is_prorated: number;
    };
    expect(row).toEqual({ amount_cents: 25000, list_price_cents: 50000, ratio_bp: 5000, is_prorated: 1 });

    // The next month is charged in full, and the decision is locked.
    const next = pay(late.id, 1, true, undefined, true);
    expect(next.months).toEqual(['2026-02']);
    expect(next.amountCents).toBe(50000);
  });

  it('defers the subscription to next month after the cutoff (N-15)', () => {
    const late = f.insertStudent(1101, 'طالب بعد القطع', 1);
    f.db.prepare("UPDATE students SET registered_at='2026-01-26' WHERE id=?").run(late.id);
    const status = paymentStatusForStudent(f.db, f.settings, late.id, AT);
    expect(status.startMonth).toBe('2026-02');
    expect(status.state).toBe('not_due');
    expect(status.stateForSecretary).toBe('not_due');
  });
});

describe('payments.register — per-session mode', () => {
  it('charges the session price for the requested number of sessions', () => {
    f.settings.update({ 'collection.mode': 'per_session' }, f.admin.id);
    const student = f.students[0]!;
    const result = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id, sessions: 3 }, AT, true);
    expect(result.sessionsCount).toBe(3);
    expect(result.amountCents).toBe(15000);
    expect(result.months).toEqual([]);
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('paid');
  });

  it('is late when attendance exceeds the paid sessions plus the allowed debt', () => {
    f.settings.update({ 'collection.mode': 'per_session' }, f.admin.id);
    const student = f.students[0]!;
    for (let i = 0; i < 5; i += 1) {
      const session = f.insertSession({ groupId: 1, date: `2026-01-1${i + 1}`, status: 'finished' });
      f.db
        .prepare("INSERT INTO attendances (student_id, session_id, status, type, recorded_at) VALUES (?,?, 'present', 'regular', ?)")
        .run(student.id, session, AT.toISOString());
    }
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('late');
  });
});

describe('payments.cancel — no hard deletes', () => {
  it('requires an admin and a reason', () => {
    const result = pay(f.students[0]!.id);
    const id = result.paymentIds[0]!;
    expect(() => cancelPayment(f.db, f.secretary, id, 'خطأ في المبلغ', AT)).toThrow('FORBIDDEN');
    expect(() => cancelPayment(f.db, f.admin, id, '  ', AT)).toThrow('REASON_REQUIRED');
  });

  it('keeps the row, logs the reason and removes the amount from revenue', () => {
    const student = f.students[0]!;
    const result = pay(student.id);
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(50000);

    cancelPayment(f.db, f.admin, result.paymentIds[0]!, 'تم الإلغاء بالخطأ', AT);

    const row = f.db.prepare('SELECT status, cancel_reason FROM payments WHERE id=?').get(result.paymentIds[0]) as {
      status: string;
      cancel_reason: string;
    };
    expect(row).toEqual({ status: 'cancelled', cancel_reason: 'تم الإلغاء بالخطأ' });
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(0);
    expect(monthlyRevenue(f.db, '2026-01').total).toBe(0);
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('late');
    expect(() => cancelPayment(f.db, f.admin, result.paymentIds[0]!, 'مرة أخرى', AT)).toThrow('ALREADY_CANCELLED');
  });
});

describe('exemptions — admin only, no hard deletes', () => {
  const student = () => f.students[0]!;

  it('marks a full exemption as exempt and blocks payment until it is cancelled', () => {
    const id = registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: 'حالة اجتماعية' },
      AT,
    );
    const status = paymentStatusForStudent(f.db, f.settings, student().id, AT);
    expect(status.state).toBe('exempt');
    expect(status.amountDueCents).toBe(0);
    expect(() => pay(student().id)).toThrow('ALREADY_EXEMPT');

    cancelExemption(f.db, f.admin, id, 'تحسنت الحالة', AT);
    expect(paymentStatusForStudent(f.db, f.settings, student().id, AT).state).toBe('late');
    expect(pay(student().id).amountCents).toBe(50000);
  });

  it('reduces the amount for a percent exemption', () => {
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student().id, type: 'percent', percent: 20, fromMonth: '2026-01', reason: 'خصم أخوة' },
      AT,
    );
    expect(paymentStatusForStudent(f.db, f.settings, student().id, AT).amountDueCents).toBe(40000);
    const result = pay(student().id);
    expect(result.amountCents).toBe(40000);
    const row = f.db.prepare('SELECT amount_cents FROM payments WHERE id=?').get(result.paymentIds[0]) as { amount_cents: number };
    expect(row.amount_cents).toBe(40000);
  });

  it('applies the exemption only inside its month range', () => {
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student().id, type: 'percent', percent: 50, fromMonth: '2026-02', toMonth: '2026-02', reason: 'إعفاء فبراير' },
      AT,
    );
    // January is outside the range: full price; February inside: half price.
    expect(pay(student().id, 2).amountCents).toBe(50000 + 25000);
  });

  it('requires an admin, a valid percent and a reason', () => {
    expect(() =>
      registerExemption(f.db, f.settings, f.secretary, { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: 'حالة' }, AT),
    ).toThrow('FORBIDDEN');
    expect(() =>
      registerExemption(f.db, f.settings, f.admin, { studentId: student().id, type: 'percent', percent: 0, fromMonth: '2026-01', reason: 'حالة' }, AT),
    ).toThrow('INVALID_INPUT');
    expect(() =>
      registerExemption(f.db, f.settings, f.admin, { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: '  ' }, AT),
    ).toThrow('REASON_REQUIRED');
    expect(() =>
      registerExemption(f.db, f.settings, f.admin, { studentId: student().id, type: 'full', fromMonth: '2026-03', toMonth: '2026-02', reason: 'حالة' }, AT),
    ).toThrow('INVALID_INPUT');
  });

  it('keeps the exemption row and logs who cancelled it and why', () => {
    const id = registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: 'حالة اجتماعية' },
      AT,
    );
    expect(() => cancelExemption(f.db, f.secretary, id, 'سبب', AT)).toThrow('FORBIDDEN');
    expect(() => cancelExemption(f.db, f.admin, id, ' ', AT)).toThrow('REASON_REQUIRED');
    cancelExemption(f.db, f.admin, id, 'تحسنت الحالة', AT);

    const row = f.db.prepare('SELECT status, cancel_reason, cancelled_by FROM exemptions WHERE id=?').get(id) as {
      status: string;
      cancel_reason: string;
      cancelled_by: number;
    };
    expect(row).toEqual({ status: 'cancelled', cancel_reason: 'تحسنت الحالة', cancelled_by: f.admin.id });
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='exemptions.cancel'").get() as { details_json: string };
    expect(JSON.parse(log.details_json)).toMatchObject({ reason: 'تحسنت الحالة' });
  });

  it('lists exemptions for one student with camelCase fields and the creator name', () => {
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student().id, type: 'percent', percent: 30, fromMonth: '2026-01', toMonth: '2026-03', reason: 'خصم' },
      AT,
    );
    const rows = listExemptions(f.db, student().id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      studentId: student().id,
      type: 'percent',
      percent: 30,
      fromMonth: '2026-01',
      toMonth: '2026-03',
      reason: 'خصم',
      status: 'active',
      createdByName: 'مدير النظام',
    });
    expect(listExemptions(f.db, f.students[1]!.id)).toHaveLength(0);
  });
});

describe('exemptions — settings enforcement (T-107)', () => {
  const student = () => f.students[0]!;

  it('refuses creation when collection.exemptionEnabled is OFF', () => {
    f.settings.update({ 'collection.exemptionEnabled': false }, f.admin.id);
    expect(() =>
      registerExemption(
        f.db,
        f.settings,
        f.admin,
        { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: 'حالة' },
        AT,
      ),
    ).toThrow('EXEMPTION_DISABLED');
  });

  it('restricts the exemption type to collection.exemptionType', () => {
    f.settings.update({ 'collection.exemptionType': 'full' }, f.admin.id);
    expect(() =>
      registerExemption(
        f.db,
        f.settings,
        f.admin,
        { studentId: student().id, type: 'percent', percent: 20, fromMonth: '2026-01', reason: 'خصم' },
        AT,
      ),
    ).toThrow('EXEMPTION_TYPE_DISABLED');
    // The allowed type still works.
    expect(
      registerExemption(
        f.db,
        f.settings,
        f.admin,
        { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: 'حالة' },
        AT,
      ),
    ).toBeGreaterThan(0);
  });

  it('ignores stored exemptions while the switch is OFF and restores them when ON', () => {
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: student().id, type: 'full', fromMonth: '2026-01', reason: 'حالة' },
      AT,
    );
    expect(paymentStatusForStudent(f.db, f.settings, student().id, AT).state).toBe('exempt');

    f.settings.update({ 'collection.exemptionEnabled': false }, f.admin.id);
    const off = paymentStatusForStudent(f.db, f.settings, student().id, AT);
    expect(off.state).toBe('late');
    expect(off.amountDueCents).toBe(50000);

    f.settings.update({ 'collection.exemptionEnabled': true }, f.admin.id);
    expect(paymentStatusForStudent(f.db, f.settings, student().id, AT).state).toBe('exempt');
  });
});

describe('payments — phase 8 rules (N-03, N-05, N-06, N-10)', () => {
  it('applies a percent exemption to per-session payments (N-03)', () => {
    f.settings.update({ 'collection.mode': 'per_session' }, f.admin.id);
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: f.students[0]!.id, type: 'percent', percent: 50, fromMonth: '2026-01', reason: 'خصم أخوة' },
      AT,
    );
    const result = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: f.students[0]!.id, sessions: 2 }, AT, true);
    // 2 sessions × 5000 piasters × 50% — the recorded amount equals the shown one.
    expect(result.amountCents).toBe(5000);
  });

  it('rejects a zero custom amount without a note (N-10)', () => {
    expect(() => pay(f.students[0]!.id, 1, true, 0)).toThrow('NOTE_REQUIRED');
    const ok = registerSubscriptionPayment(
      f.db,
      f.settings,
      f.admin,
      { studentId: f.students[0]!.id, months: 1, customAmountCents: 0, note: 'إعفاء إداري' },
      AT,
      true,
    );
    expect(ok.amountCents).toBe(0);
  });

  it('cancels every month of a receipt together (N-05)', () => {
    const result = pay(f.students[0]!.id, 3);
    expect(result.months).toHaveLength(3);

    cancelPayment(f.db, f.admin, result.paymentIds[0]!, 'إيصال بالخطأ', AT);

    const rows = f.db.prepare('SELECT status FROM payments WHERE receipt_no=?').all(result.receiptNo) as {
      status: string;
    }[];
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.status === 'cancelled')).toBe(true);
    expect(revenueBetween(f.db, '2026-01-01', '2026-12-31').total).toBe(0);
    expect(studentPaidMonths(f.db, f.students[0]!.id)).toEqual([]);
  });

  it('spreads a custom total across the months of the receipt (N-05)', () => {
    const result = pay(f.students[0]!.id, 3, true, 100000);
    const rows = f.db
      .prepare('SELECT amount_cents FROM payments WHERE receipt_no=? ORDER BY id')
      .all(result.receiptNo) as { amount_cents: number }[];
    expect(rows.map((row) => row.amount_cents)).toEqual([33333, 33333, 33334]);
    expect(rows.reduce((acc, row) => acc + row.amount_cents, 0)).toBe(100000);
  });

  it('starts from the arrears when the current month is already paid (N-06)', () => {
    const student = f.students[0]!;
    f.db.prepare("UPDATE students SET registered_at='2025-11-05' WHERE id=?").run(student.id);
    f.db
      .prepare(
        `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, amount_cents, created_by, created_at, status)
         VALUES (?, 900, 'subscription', '2026-01', 50000, 50000, 1, '2026-01-05T10:00:00', 'active')`,
      )
      .run(student.id);

    const status = paymentStatusForStudent(f.db, f.settings, student.id, AT);
    expect(status.state).toBe('paid');
    expect(unpaidMonthsFor(f.db, f.settings, student.id, 4, AT)).toEqual(['2025-11', '2025-12', '2026-02', '2026-03']);

    // Paying «the next month» collects the skipped one first.
    const result = pay(student.id);
    expect(result.months).toEqual(['2025-11']);
    expect(studentPaidMonths(f.db, student.id)).toEqual(['2025-11', '2026-01']);
  });
});
