import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  cancelPayment,
  getPaymentDetail,
  listExemptions,
  listPaymentOperations,
  registerExemption,
  cancelExemption,
  registerSubscriptionPayment,
  revenueBetween,
  monthlyRevenue,
  studentPaidMonths,
  unpaidMonthsFor,
} from './payments';
import { createHandout, payHandout } from './handouts';
import { paymentStatusForStudent } from './paymentStatus';
import { updateGrade } from './grades';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

// B-A (phase 9): every call goes through the real path, so it carries a
// request id — a multi-month path can never hide behind a helper that omits it.
let requestSeq = 0;
function pay(studentId: number, months = 1, canCustom = true, customAmountCents?: number, advance = false) {
  requestSeq += 1;
  return registerSubscriptionPayment(
    f.db,
    f.settings,
    f.admin,
    { studentId, months, customAmountCents, advance, requestId: `req-pay-test-${requestSeq}` },
    AT,
    canCustom,
  );
}

describe('phase 10 — payment details name the month and the handout', () => {
  it('keeps the paid month on a subscription row and the handout name on a handout row', () => {
    const student = f.students[0]!;
    const subscription = pay(student.id);
    const subscriptionRow = getPaymentDetail(f.db, 'payment', subscription.paymentIds[0]!);
    expect(subscriptionRow.period_month).toBe('2026-01');
    expect(subscriptionRow.handout_name).toBeNull();

    const category = f.db.prepare('SELECT id FROM handout_categories LIMIT 1').get() as { id: number };
    const handout = createHandout(
      f.db,
      f.admin,
      { name: 'مذكرة الرياضيات', gradeId: 1, categoryId: category.id, priceCents: 5000 },
      AT,
    );
    const paid = payHandout(f.db, f.admin, student.id, handout.id, AT);

    const handoutRow = getPaymentDetail(f.db, 'payment', paid.paymentId);
    expect(handoutRow.kind).toBe('handout');
    expect(handoutRow.handout_name).toBe('مذكرة الرياضيات');

    const operations = listPaymentOperations(f.db, f.settings, { pageSize: 50 }).items;
    const operation = operations.find((row) => row.id === paid.paymentId && row.recordType === 'payment');
    expect(operation?.operationType).toBe('handout_payment');
    expect(operation?.handoutName).toBe('مذكرة الرياضيات');
  });
});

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

  it('a partial payment keeps the rest of the month due, and can be completed (owner report 1)', () => {
    const student = f.students[0]!;
    const first = pay(student.id, 1, true, 20000);
    expect(first.amountCents).toBe(20000);

    const partial = paymentStatusForStudent(f.db, f.settings, student.id, AT);
    expect(partial.state).not.toBe('paid');
    expect(partial.amountDueCents).toBe(30000);
    expect(partial.paidByMonth['2026-01']).toBe(20000);

    const rest = pay(student.id);
    expect(rest.months).toEqual(['2026-01']);
    expect(rest.amountCents).toBe(30000);
    const settled = paymentStatusForStudent(f.db, f.settings, student.id, AT);
    expect(settled.state).toBe('paid');
    expect(settled.amountDueCents).toBe(0);

    // The month is covered now: another payment is refused, and a custom amount
    // larger than the remainder cannot overpay it.
    expect(() => pay(student.id)).toThrow('ALREADY_PAID');
    expect(() => pay(f.students[1]!.id, 1, true, 999999)).toThrow('AMOUNT_EXCEEDS_REMAINING');
  });

  it('never counts a cancelled payment as covering its month', () => {
    const student = f.students[0]!;
    const partial = pay(student.id, 1, true, 20000);
    cancelPayment(f.db, f.admin, partial.paymentIds[0]!, 'مبلغ خطأ', AT);
    const status = paymentStatusForStudent(f.db, f.settings, student.id, AT);
    expect(status.state).toBe('late');
    expect(status.amountDueCents).toBe(50000);
    expect(status.paidByMonth['2026-01']).toBeUndefined();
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

  it('charges a student who joins after the cutoff for the rest of the month (owner report 1)', () => {
    const late = f.insertStudent(1101, 'طالب بعد القطع', 1);
    f.db.prepare("UPDATE students SET registered_at='2026-01-26' WHERE id=?").run(late.id);
    const status = paymentStatusForStudent(f.db, f.settings, late.id, AT);
    // «مستحق» on the day they join, never «غير مستحق بعد» with nothing to pay.
    expect(status.startMonth).toBe('2026-01');
    expect(status.state).not.toBe('not_due');
    expect(status.amountDueCents).toBeGreaterThan(0);

    const result = pay(late.id);
    expect(result.months).toEqual(['2026-01']);
    expect(result.amountCents).toBeGreaterThan(0);
    expect(paymentStatusForStudent(f.db, f.settings, late.id, AT).state).toBe('paid');
  });

  it('still defers when the centre chooses the explicit next-month mode', () => {
    f.settings.update({ 'collection.lateJoinMode': 'next_month', 'collection.startAfterDay': 15 }, f.admin.id);
    const late = f.insertStudent(1102, 'طالب الوضع الصريح', 1);
    f.db.prepare("UPDATE students SET registered_at='2026-01-26', billing_start_month='2026-02', first_month_ratio_bp=10000, first_month_method='full' WHERE id=?").run(late.id);
    const status = paymentStatusForStudent(f.db, f.settings, late.id, AT);
    expect(status.startMonth).toBe('2026-02');
    expect(status.state).toBe('not_due');
    // The first month can still be collected early instead of «تم السداد بالفعل».
    const result = pay(late.id);
    expect(result.months).toEqual(['2026-02']);
    expect(paymentStatusForStudent(f.db, f.settings, late.id, AT).state).toBe('paid');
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

describe('payments — multi-month receipts and idempotency (B-A, phase 9)', () => {
  it('writes one request row per receipt for a three-month payment', () => {
    const result = pay(f.students[0]!.id, 3);
    expect(result.months).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(result.paymentIds).toHaveLength(3);
    const requests = f.db.prepare('SELECT request_id, receipt_no FROM payment_requests').all() as {
      request_id: string;
      receipt_no: number;
    }[];
    expect(requests).toHaveLength(1);
    expect(requests[0]!.receipt_no).toBe(result.receiptNo);
  });

  it('collects the arrears and the current month in one receipt', () => {
    const student = f.students[0]!;
    f.db.prepare("UPDATE students SET registered_at='2025-11-05' WHERE id=?").run(student.id);
    const result = pay(student.id, 3);
    expect(result.months).toEqual(['2025-11', '2025-12', '2026-01']);
    expect(result.amountCents).toBe(150000);
    expect(result.receiptNo).toBe(1);
    expect(studentPaidMonths(f.db, student.id)).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it('replays a multi-month request id without writing again', () => {
    const student = f.students[0]!;
    const id = 'req-replay-three-months';
    const first = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id, months: 3, requestId: id }, AT, true);
    const again = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id, months: 3, requestId: id }, AT, true);
    expect(again.replayed).toBe(true);
    expect(again.receiptNo).toBe(first.receiptNo);
    expect(again.months).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(again.paymentIds).toEqual(first.paymentIds);
    expect(again.amountCents).toBe(first.amountCents);
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM payments').get() as { n: number }).n).toBe(3);
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM payment_requests').get() as { n: number }).n).toBe(1);
  });

  it('writes three months with a custom total under one request (B-A, N-05)', () => {
    const result = pay(f.students[0]!.id, 3, true, 100000);
    const rows = f.db
      .prepare('SELECT amount_cents FROM payments WHERE receipt_no=? ORDER BY id')
      .all(result.receiptNo) as { amount_cents: number }[];
    expect(rows.map((row) => row.amount_cents)).toEqual([33333, 33333, 33334]);
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM payment_requests').get() as { n: number }).n).toBe(1);
  });

  it('replays a per-session payment for the same request id (B-A)', () => {
    f.settings.update({ 'collection.mode': 'per_session' }, f.admin.id);
    const student = f.students[0]!;
    const first = registerSubscriptionPayment(
      f.db,
      f.settings,
      f.admin,
      { studentId: student.id, sessions: 2, requestId: 'req-session-replay' },
      AT,
      true,
    );
    const again = registerSubscriptionPayment(
      f.db,
      f.settings,
      f.admin,
      { studentId: student.id, sessions: 2, requestId: 'req-session-replay' },
      AT,
      true,
    );
    expect(again.replayed).toBe(true);
    expect(again.receiptNo).toBe(first.receiptNo);
    expect(again.sessionsCount).toBe(2);
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM payments').get() as { n: number }).n).toBe(1);
  });
});

describe('payments — month total guard (B-C, phase 9)', () => {
  const rawInsert = () =>
    f.db.prepare(
      `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, list_price_cents, amount_cents, ratio_bp, is_prorated, is_custom, created_by, created_at, status)
       VALUES (?,?, 'subscription', ?, 50000, 50000, ?, 10000, 0, ?, 1, '2026-01-10T10:00:00', 'active')`,
    );

  it('refuses a raw row set above the recorded month price', () => {
    const student = f.students[0]!;
    const insert = rawInsert();
    insert.run(student.id, 900, '2026-01', 30000, 0);
    expect(() => insert.run(student.id, 900, '2026-01', 30000, 0)).toThrow(/PAYMENT_MONTH_TOTAL_EXCEEDS_PRICE/);
    // A custom row is the admin's explicit override and stays outside the guard.
    expect(() => insert.run(student.id, 901, '2026-01', 60000, 1)).not.toThrow();
  });

  it('keeps every active month at or below its recorded price (B-C invariant)', () => {
    const a = f.students[0]!;
    const b = f.students[1]!;
    pay(a.id, 3);
    pay(b.id, 1, true, 20000);
    pay(b.id);
    updateGrade(f.db, f.admin, a.gradeId, { subscriptionPriceCents: 60000 }, AT);
    registerExemption(
      f.db,
      f.settings,
      f.admin,
      { studentId: a.id, type: 'percent', percent: 20, fromMonth: '2026-02', toMonth: '2026-02', reason: 'خصم أخوة' },
      AT,
    );
    const rows = f.db
      .prepare(
        `SELECT student_id, period_month,
                SUM(CASE WHEN is_custom=0 THEN amount_cents ELSE 0 END) AS recorded,
                MAX(CAST(list_price_cents AS INTEGER) * CAST(COALESCE(ratio_bp,10000) AS INTEGER) / 10000) AS month_price
           FROM payments
          WHERE kind='subscription' AND status='active' AND period_month IS NOT NULL
          GROUP BY student_id, period_month`,
      )
      .all() as { student_id: number; period_month: string; recorded: number; month_price: number }[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.recorded).toBeLessThanOrEqual(row.month_price);
  });
});

describe('payments — coverage and rounding (B-D, B-E, phase 9)', () => {
  it('keeps a month covered by the sum of two partial payments after a price rise (B-D)', () => {
    const student = f.students[0]!;
    pay(student.id, 1, true, 25000);
    pay(student.id, 1, true, 25000);
    expect(paymentStatusForStudent(f.db, f.settings, student.id, AT).state).toBe('paid');

    updateGrade(f.db, f.admin, student.gradeId, { subscriptionPriceCents: 60000 }, AT);
    const after = paymentStatusForStudent(f.db, f.settings, student.id, AT);
    expect(after.state).toBe('paid');
    expect(after.amountDueCents).toBe(0);
    expect(after.paidMonths).toEqual(['2026-01']);

    const next = pay(student.id, 1, true, undefined, true);
    expect(next.months).toEqual(['2026-02']);
    expect(next.amountCents).toBe(60000);
  });

  it('charges a full first month at the list price without rounding (B-E)', () => {
    updateGrade(f.db, f.admin, f.students[0]!.gradeId, { subscriptionPriceCents: 12550 }, AT);
    const result = pay(f.students[0]!.id);
    expect(result.amountCents).toBe(12550);
    const row = f.db
      .prepare('SELECT amount_cents, list_price_cents, ratio_bp, is_prorated FROM payments WHERE id=?')
      .get(result.paymentIds[0]) as {
      amount_cents: number;
      list_price_cents: number;
      ratio_bp: number;
      is_prorated: number;
    };
    expect(row).toEqual({ amount_cents: 12550, list_price_cents: 12550, ratio_bp: 10000, is_prorated: 0 });

    // The frozen first-month row (N-15) applies the same rule.
    const frozen = f.insertStudent(1201, 'طالب مجمد', 1);
    f.db
      .prepare(
        "UPDATE students SET registered_at='2026-01-10', billing_start_month='2026-01', first_month_ratio_bp=10000, first_month_method='full' WHERE id=?",
      )
      .run(frozen.id);
    expect(paymentStatusForStudent(f.db, f.settings, frozen.id, AT).amountDueCents).toBe(12550);
  });
});
