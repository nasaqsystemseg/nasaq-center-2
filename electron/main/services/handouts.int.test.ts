import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  cancelHandoutReservation,
  createHandout,
  deliverHandout,
  depositAmountCents,
  handoutPaidCents,
  handoutStateInfo,
  handoutStats,
  listHandoutOperations,
  payHandout,
  reserveHandout,
  studentHandoutState,
} from './handouts';
import { revenueBetween, cancelPayment } from './payments';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function handout(priceCents = 15000, gradeId = 1) {
  return createHandout(f.db, f.admin, { name: 'مذكرة المراجعة', gradeId, categoryId: 1, priceCents }, AT);
}

function setMode(mode: 'none' | 'deposit' | 'full', extra: Record<string, unknown> = {}) {
  f.settings.update({ 'collection.reservationMode': mode, ...extra }, f.admin.id);
}

describe('handouts — reservation, payment and delivery', () => {
  it('moves the student through reserved → paid → delivered', () => {
    const item = handout();
    const student = f.students[0]!;

    const reserve = reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(reserve.operationId).toBeGreaterThan(0);
    expect(reserve.paymentId).toBeNull();
    expect(reserve.amountCents).toBe(0);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('reserved');

    const paid = payHandout(f.db, f.admin, student.id, item.id, AT);
    expect(paid.amountCents).toBe(15000);
    expect(paid.receiptNo).toBe(1);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('paid');
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31')).toMatchObject({ subscription: 0, handout: 15000, total: 15000 });

    deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('delivered');
    expect(handoutStats(f.db)).toMatchObject({ delivered: 1 });
  });

  it('refuses a duplicate reservation while one is active', () => {
    const item = handout();
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(() => reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT)).toThrow('ALREADY_RESERVED');
  });

  it('refuses a handout that belongs to another grade', () => {
    const item = handout(15000, 1);
    expect(() => reserveHandout(f.db, f.settings, f.admin, f.students[2]!.id, item.id, AT)).toThrow('GRADE_MISMATCH');
  });

  it('blocks delivery without payment when the setting requires it', () => {
    const item = handout();
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    f.settings.update({ 'handouts.blockDeliveryWithoutPayment': true }, f.admin.id);
    expect(() => deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT)).toThrow('PAYMENT_REQUIRED');
  });

  it('counts a cancelled handout payment as no revenue and cancels its operation', () => {
    const item = handout();
    const student = f.students[0]!;
    const paid = payHandout(f.db, f.admin, student.id, item.id, AT);
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(15000);

    cancelPayment(f.db, f.admin, paid.paymentId, 'تم الإلغاء بالخطأ', AT);

    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(0);
    const op = f.db.prepare('SELECT cancelled_at, cancel_reason FROM handout_operations WHERE id=?').get(paid.operationId) as {
      cancelled_at: string | null;
      cancel_reason: string;
    };
    expect(op.cancelled_at).toBeTruthy();
    expect(op.cancel_reason).toBe('تم الإلغاء بالخطأ');
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('none');
  });

  it('requires an active handout and category', () => {
    const item = handout();
    f.db.prepare('UPDATE handouts SET active=0 WHERE id=?').run(item.id);
    expect(() => reserveHandout(f.db, f.settings, f.admin, f.students[0]!.id, item.id, AT)).toThrow('HANDOUT_INACTIVE');
  });

  it('refuses a bare reservation when the center disabled reserving before pay', () => {
    const item = handout();
    f.settings.update({ 'handouts.allowReserveBeforePay': false }, f.admin.id);
    expect(() => reserveHandout(f.db, f.settings, f.admin, f.students[0]!.id, item.id, AT)).toThrow('RESERVE_NOT_ALLOWED');
  });

  it('flags a reservation older than handouts.reserveLateDays', () => {
    const item = handout();
    const student = f.students[0]!;
    const reserve = reserveHandout(f.db, f.settings, f.admin, student.id, item.id, new Date(Date.now() - 6 * 86_400_000));
    const recent = listHandoutOperations(f.db, f.settings, { page: 1, pageSize: 50 }).items.find((i) => i.id === reserve.operationId);
    expect(recent?.lateReserve).toBe(false);

    f.db.prepare('UPDATE handout_operations SET at=? WHERE id=?').run(new Date(Date.now() - 8 * 86_400_000).toISOString(), reserve.operationId);
    const late = listHandoutOperations(f.db, f.settings, { page: 1, pageSize: 50 }).items.find((i) => i.id === reserve.operationId);
    expect(late?.lateReserve).toBe(true);
  });

  it('keeps delivery terminal while still allowing the debt to be collected afterwards', () => {
    const item = handout();
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('delivered');

    const paid = payHandout(f.db, f.admin, student.id, item.id, AT);
    expect(paid.amountCents).toBe(15000);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('delivered');
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').handout).toBe(15000);
    expect(() => deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT)).toThrow('ALREADY_DELIVERED');
  });
});

describe('handouts — deposit reservation mode', () => {
  it('collects a percent deposit, then pays the remaining balance', () => {
    setMode('deposit', { 'handouts.depositType': 'percent', 'handouts.depositPercent': 25 });
    const item = handout(15000);
    const student = f.students[0]!;

    const reserve = reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(reserve.amountCents).toBe(3750);
    expect(reserve.receiptNo).toBe(1);
    expect(handoutPaidCents(f.db, student.id, item.id)).toBe(3750);
    expect(handoutStateInfo(f.db, f.settings, student.id, item.id)).toMatchObject({
      state: 'reserved',
      mode: 'deposit',
      priceCents: 15000,
      paidCents: 3750,
      remainingCents: 11250,
      depositCents: 3750,
    });
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31')).toMatchObject({ handout: 3750, total: 3750 });

    const paid = payHandout(f.db, f.admin, student.id, item.id, AT);
    expect(paid.amountCents).toBe(11250);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('paid');
    expect(handoutPaidCents(f.db, student.id, item.id)).toBe(15000);
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').handout).toBe(15000);

    deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('delivered');
  });

  it('uses a fixed deposit and clamps it to the price', () => {
    setMode('deposit', { 'handouts.depositType': 'fixed', 'handouts.depositFixedCents': 5000 });
    expect(depositAmountCents(f.settings, 15000)).toBe(5000);
    expect(depositAmountCents(f.settings, 999999)).toBe(5000);

    f.settings.update({ 'handouts.depositFixedCents': 20000 }, f.admin.id);
    const item = handout(15000);
    // Clamped to the full price → not a partial deposit.
    expect(depositAmountCents(f.settings, 15000)).toBe(15000);
    expect(() => reserveHandout(f.db, f.settings, f.admin, f.students[0]!.id, item.id, AT)).toThrow('INVALID_DEPOSIT');
  });

  it('blocks delivery until the deposit is topped up when the setting requires full payment', () => {
    setMode('deposit', { 'handouts.blockDeliveryWithoutPayment': true });
    const item = handout(15000);
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);

    expect(() => deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT)).toThrow('PAYMENT_REQUIRED');
    payHandout(f.db, f.admin, student.id, item.id, AT);
    deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('delivered');
  });

  it('rejects a payment larger than the remaining balance and a second full payment', () => {
    setMode('deposit');
    const item = handout(15000);
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);

    expect(() => payHandout(f.db, f.admin, student.id, item.id, AT, 11251)).toThrow('AMOUNT_EXCEEDS_REMAINING');
    expect(() => payHandout(f.db, f.admin, student.id, item.id, AT, 0)).toThrow('INVALID_AMOUNT');

    const partial = payHandout(f.db, f.admin, student.id, item.id, AT, 5000);
    expect(partial.amountCents).toBe(5000);
    expect(handoutPaidCents(f.db, student.id, item.id)).toBe(8750);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('paid');

    const rest = payHandout(f.db, f.admin, student.id, item.id, AT);
    expect(rest.amountCents).toBe(6250);
    expect(() => payHandout(f.db, f.admin, student.id, item.id, AT)).toThrow('ALREADY_PAID');
  });
});

describe('handouts — full payment reservation mode', () => {
  it('reserves and pays the whole price in one step', () => {
    setMode('full');
    const item = handout(15000);
    const student = f.students[0]!;

    const reserve = reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(reserve.amountCents).toBe(15000);
    expect(reserve.paymentId).toBeGreaterThan(0);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('paid');
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').handout).toBe(15000);

    deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('delivered');
  });
});

describe('handouts — cancelling a reservation', () => {
  it('cancels the reservation and its deposit, leaving no revenue', () => {
    setMode('deposit');
    const item = handout(15000);
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(3750);

    const result = cancelHandoutReservation(f.db, f.admin, student.id, item.id, 'الطالب غيّر رأيه', AT);
    expect(result.cancelledPayments).toBe(1);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('none');
    expect(revenueBetween(f.db, '2026-01-01', '2026-01-31').total).toBe(0);
    expect(handoutPaidCents(f.db, student.id, item.id)).toBe(0);
  });

  it('requires an admin and a reason', () => {
    const item = handout();
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);

    expect(() => cancelHandoutReservation(f.db, f.secretary, student.id, item.id, 'سبب الإلغاء', AT)).toThrow('FORBIDDEN');
    expect(() => cancelHandoutReservation(f.db, f.admin, student.id, item.id, '  ', AT)).toThrow('REASON_REQUIRED');
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('reserved');
  });

  it('refuses to cancel after delivery or when nothing was reserved', () => {
    const item = handout();
    const student = f.students[0]!;
    expect(() => cancelHandoutReservation(f.db, f.admin, student.id, item.id, 'لا يوجد حجز', AT)).toThrow('NOT_FOUND:reservation');

    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    payHandout(f.db, f.admin, student.id, item.id, AT);
    deliverHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(() => cancelHandoutReservation(f.db, f.admin, student.id, item.id, 'بعد التسليم', AT)).toThrow('ALREADY_DELIVERED');
  });

  it('lets the student reserve again after a cancellation', () => {
    setMode('deposit');
    const item = handout();
    const student = f.students[0]!;
    reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    cancelHandoutReservation(f.db, f.admin, student.id, item.id, 'إعادة الحجز', AT);
    const again = reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(again.amountCents).toBe(3750);
    expect(studentHandoutState(f.db, student.id, item.id)).toBe('reserved');
  });
});
