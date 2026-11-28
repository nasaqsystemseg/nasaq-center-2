import { describe, expect, it } from 'vitest';
import { firstMonthCharge, firstMonthLabel, proratedAmountCents, type FirstMonthSettings } from './firstMonth';

const base: FirstMonthSettings = {
  mode: 'prorate',
  method: 'half',
  fullMonthUntilDay: 15,
  nextMonthAfterDay: 25,
  roundingCents: 100,
  legacyStartAfterDay: 15,
};

describe('first month charge (N-15)', () => {
  it('charges a full month on or before the full-month boundary', () => {
    for (const day of [1, 10, 15]) {
      const charge = firstMonthCharge({ registeredAt: `2026-01-${String(day).padStart(2, '0')}T10:00:00`, monthPriceCents: 40000, settings: base });
      expect(charge.ratioBp).toBe(10000);
      expect(charge.amountCents).toBe(40000);
      expect(charge.deferred).toBe(false);
    }
  });

  it('charges half between the two boundaries', () => {
    const charge = firstMonthCharge({ registeredAt: '2026-11-20T10:00:00', monthPriceCents: 40000, settings: base });
    expect(charge.ratioBp).toBe(5000);
    expect(charge.amountCents).toBe(20000);
    expect(charge.startMonth).toBe('2026-11');
    expect(charge.fromDay).toBe(20);
    expect(charge.toDay).toBe(30);
    expect(firstMonthLabel(charge)).toContain('اشتراك جزئي');
    expect(firstMonthLabel(charge)).toContain('50%');
  });

  it('defers to next month after the second boundary', () => {
    const charge = firstMonthCharge({ registeredAt: '2026-01-26T10:00:00', monthPriceCents: 40000, settings: base });
    expect(charge.deferred).toBe(true);
    expect(charge.startMonth).toBe('2026-02');
    expect(charge.amountCents).toBe(0);
  });

  it('keeps the legacy next_month mode on startAfterDay', () => {
    const settings: FirstMonthSettings = { ...base, mode: 'next_month' };
    expect(firstMonthCharge({ registeredAt: '2026-01-15T10:00:00', monthPriceCents: 40000, settings }).startMonth).toBe('2026-01');
    const late = firstMonthCharge({ registeredAt: '2026-01-16T10:00:00', monthPriceCents: 40000, settings });
    expect(late.deferred).toBe(true);
    expect(late.startMonth).toBe('2026-02');
  });

  it('always charges a full month in full mode', () => {
    const settings: FirstMonthSettings = { ...base, mode: 'full' };
    const charge = firstMonthCharge({ registeredAt: '2026-01-28T10:00:00', monthPriceCents: 40000, settings });
    expect(charge.startMonth).toBe('2026-01');
    expect(charge.amountCents).toBe(40000);
  });

  it('rounds to the configured step with a minimum of one step', () => {
    expect(proratedAmountCents(39900, 5000, 100)).toBe(20000);
    expect(proratedAmountCents(39900, 5000, 500)).toBe(20000);
    expect(proratedAmountCents(1000, 1000, 500)).toBe(500);
  });

  it('counts the remaining days for the daily method in every month length', () => {
    const settings: FirstMonthSettings = { ...base, method: 'daily' };
    const cases: [string, number][] = [
      ['2026-02-20', 28],
      ['2028-02-20', 29],
      ['2026-04-20', 30],
      ['2026-01-20', 31],
    ];
    for (const [registeredAt, days] of cases) {
      const charge = firstMonthCharge({ registeredAt: `${registeredAt}T10:00:00`, monthPriceCents: 1000000, settings });
      const expected = Math.round(((days - 20 + 1) / days) * 10000);
      expect(charge.ratioBp).toBe(expected);
    }
  });

  it('counts the group sessions left in the month, skipping the off day and cancelled dates', () => {
    const settings: FirstMonthSettings = { ...base, method: 'sessions' };
    // January 2026: Jan 1 is Thursday. Saturday+Monday group, Friday off.
    const charge = firstMonthCharge({
      registeredAt: '2026-01-19T10:00:00',
      monthPriceCents: 40000,
      settings,
      groupDays: ['sat', 'mon'],
      offDays: ['fri'],
      cancelledDates: ['2026-01-24'],
    });
    // Month total: Sat 3,10,17,24,31 + Mon 5,12,19,26 = 9, minus the cancelled 24th = 8.
    // Remaining from the 19th: Mon 19, Mon 26, Sat 31 = 3 (the 24th is cancelled).
    expect(charge.ratioBp).toBe(Math.round((3 / 8) * 10000));
    expect(charge.method).toBe('sessions');
  });

  it('falls back to daily without a group', () => {
    const settings: FirstMonthSettings = { ...base, method: 'sessions' };
    const charge = firstMonthCharge({ registeredAt: '2026-01-20T10:00:00', monthPriceCents: 31000, settings, groupDays: [] });
    expect(charge.method).toBe('daily');
    expect(charge.ratioBp).toBe(Math.round((12 / 31) * 10000));
  });
});