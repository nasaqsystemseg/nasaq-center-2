import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { createHandout, deliverHandout, payHandout, reserveHandout, studentHandoutState, handoutStats } from './handouts';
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

describe('handouts — reservation, payment and delivery', () => {
  it('moves the student through reserved → paid → delivered', () => {
    const item = handout();
    const student = f.students[0]!;

    const reserveId = reserveHandout(f.db, f.settings, f.admin, student.id, item.id, AT);
    expect(reserveId).toBeGreaterThan(0);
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
});
