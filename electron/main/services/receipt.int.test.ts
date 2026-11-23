import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { registerSubscriptionPayment } from './payments';
import { paymentReceiptHtml } from './receipt';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('receipt — money redaction', () => {
  it('includes the amount only when the caller holds money_view', () => {
    const student = f.students[0]!;
    const payment = registerSubscriptionPayment(f.db, f.settings, f.admin, { studentId: student.id, months: 1 }, AT, true);

    const hidden = paymentReceiptHtml(f.db, f.settings, payment.paymentIds[0]!, false);
    expect(hidden.html).toContain(student.name);
    expect(hidden.html).toContain(`#${payment.receiptNo}`);
    expect(hidden.html).not.toContain('ج.م');

    const shown = paymentReceiptHtml(f.db, f.settings, payment.paymentIds[0]!, true);
    expect(shown.html).toContain('500 ج.م');
    expect(shown.fileName).toBe(`receipt-${payment.receiptNo}.pdf`);
  });

  it('refuses an unknown payment id', () => {
    expect(() => paymentReceiptHtml(f.db, f.settings, 9999, true)).toThrow('NOT_FOUND:payment');
  });
});
