import { describe, expect, it } from 'vitest';
import { formatMoney, parseMoneyToCents, applyPercent, sumCents } from './money';
import { getPaymentStatus, nextPaymentMonths, type PaymentStatusInput } from './paymentStatus';
import { calculateGroupScore, calculateStudentScore, gradeBand, scoreColor } from './score';
import { normalizeArabic, normalizeDigits, parseSearchShortcut } from './arabic';
import { nextStudentCode, canTransition } from './sessionState';
import { addDays, addMonths, formatDateLong, formatTime12, monthKey, weekdayName } from './time';

const base = (overrides: Partial<PaymentStatusInput> = {}): PaymentStatusInput => ({
  mode: 'monthly',
  now: new Date(2025, 4, 1, 10, 0, 0),
  registeredAt: '2025-01-05',
  subscriptionPriceCents: 50000,
  sessionPriceCents: 5000,
  graceDays: 7,
  debtSessions: 1,
  startAfterDay: 15,
  payments: [],
  exemptions: [],
  attendanceCount: 0,
  ...overrides,
});

describe('money', () => {
  it('formats integer piasters with Latin digits and currency', () => {
    expect(formatMoney(125000)).toBe('1,250 ج.م');
    expect(formatMoney(125050)).toBe('1,250.50 ج.م');
    expect(formatMoney(0)).toBe('0 ج.م');
  });
  it('parses Arabic-Indic digits, separators and decimals', () => {
    expect(parseMoneyToCents('1,250')).toBe(125000);
    expect(parseMoneyToCents('١٢٥٠٫٥')).toBe(125050);
    expect(parseMoneyToCents('-5')).toBeNull();
    expect(parseMoneyToCents('abc')).toBeNull();
  });
  it('applies percent discounts and sums', () => {
    expect(applyPercent(10000, 25)).toBe(7500);
    expect(applyPercent(10000, 100)).toBe(0);
    expect(sumCents([100, 250, 1])).toBe(351);
  });
});

describe('payment status — monthly', () => {
  it('is due inside grace days 1..7 and late from day 8', () => {
    for (const day of [1, 7]) {
      expect(getPaymentStatus(base({ now: new Date(2025, 4, day) })).state).toBe('due');
    }
    expect(getPaymentStatus(base({ now: new Date(2025, 4, 8) })).state).toBe('late');
  });

  it('is paid when an active payment covers the current month', () => {
    const s = getPaymentStatus(
      base({ payments: [{ kind: 'subscription', periodMonth: '2025-05', sessionsCount: null, amountCents: 50000, status: 'active' }] }),
    );
    expect(s.state).toBe('paid');
    expect(s.amountDueCents).toBe(0);
  });

  it('ignores cancelled payments', () => {
    const s = getPaymentStatus(
      base({ payments: [{ kind: 'subscription', periodMonth: '2025-05', sessionsCount: null, amountCents: 50000, status: 'cancelled' }] }),
    );
    expect(s.state).toBe('due');
  });

  it('defers the first due month when registered after day 15', () => {
    const s = getPaymentStatus(base({ registeredAt: '2025-05-20', now: new Date(2025, 4, 20) }));
    expect(s.startMonth).toBe('2025-06');
    expect(s.state).toBe('not_due');
    // N-11: «غير مستحق بعد» is never shown as paid, not even to the secretary.
    expect(s.stateForSecretary).toBe('not_due');
    expect(getPaymentStatus(base({ registeredAt: '2025-05-15', now: new Date(2025, 4, 20) })).startMonth).toBe('2025-05');
  });

  it('handles year rollover', () => {
    const s = getPaymentStatus(base({ registeredAt: '2024-12-20', now: new Date(2025, 0, 3) }));
    expect(s.startMonth).toBe('2025-01');
    expect(s.state).toBe('due');
  });

  it('supports advance multi-month payments', () => {
    const months = nextPaymentMonths('2025-05', 3, ['2025-06']);
    expect(months).toEqual(['2025-05', '2025-07', '2025-08']);
  });

  it('shows full exemptions as exempt (paid for secretary)', () => {
    const s = getPaymentStatus(
      base({ exemptions: [{ type: 'full', percent: null, fromMonth: '2025-01', toMonth: null, status: 'active' }] }),
    );
    expect(s.state).toBe('exempt');
    expect(s.stateForSecretary).toBe('paid');
  });

  it('reduces the amount for percent exemptions but keeps normal state', () => {
    const s = getPaymentStatus(
      base({ exemptions: [{ type: 'percent', percent: 20, fromMonth: '2025-05', toMonth: '2025-05', status: 'active' }] }),
    );
    expect(s.state).toBe('due');
    expect(s.amountDueCents).toBe(40000);
  });

  it('expires exemptions outside their month range', () => {
    const s = getPaymentStatus(
      base({ exemptions: [{ type: 'full', percent: null, fromMonth: '2025-01', toMonth: '2025-04', status: 'active' }] }),
    );
    expect(s.state).toBe('due');
  });
});

describe('payment status — per session', () => {
  const per = (over: Partial<PaymentStatusInput> = {}) => base({ mode: 'per_session', ...over });
  it('is paid only with a positive balance (N-14)', () => {
    expect(getPaymentStatus(per({ attendanceCount: 1, payments: [{ kind: 'subscription', periodMonth: null, sessionsCount: 2, amountCents: 10000, status: 'active' }] })).state).toBe('paid');
    // A zero balance is due: a student who paid nothing is never «مدفوع».
    expect(getPaymentStatus(per({ attendanceCount: 2, payments: [{ kind: 'subscription', periodMonth: null, sessionsCount: 2, amountCents: 10000, status: 'active' }] })).state).toBe('due');
    expect(getPaymentStatus(per({ attendanceCount: 0 })).state).toBe('due');
  });
  it('is due at −N and late below −N', () => {
    expect(getPaymentStatus(per({ attendanceCount: 1, debtSessions: 1 })).state).toBe('due');
    expect(getPaymentStatus(per({ attendanceCount: 2, debtSessions: 1 })).state).toBe('late');
  });
});

describe('score and risk', () => {
  it('returns insufficient data without exams', () => {
    const s = calculateStudentScore({ examPercents: [], attendanceRate: 90, highAbsence: false });
    expect(s.score).toBeNull();
    expect(s.risk).toBe('green');
  });
  it('combines 70/30 and flags each risk condition', () => {
    const s = calculateStudentScore({ examPercents: [40, 50], attendanceRate: 80, highAbsence: true });
    expect(s.avgDegreePct).toBe(45);
    expect(s.score).toBeCloseTo(55.5, 1);
    expect(s.riskReasons).toContain('high_absence');
    expect(s.riskReasons).toContain('low_grades');
    expect(s.risk).toBe('red');
  });
  it('detects a decline of 10 points between the last two and previous two', () => {
    const s = calculateStudentScore({ examPercents: [80, 82, 60, 61], attendanceRate: 90, highAbsence: false });
    expect(s.riskReasons).toContain('declining');
    expect(s.risk).toBe('yellow');
  });
  // FEATURE-FOLLOWUPS, decision 2: follow-ups count beside exams, in one place.
  it('blends exams and follow-ups with the configured shares', () => {
    const s = calculateStudentScore({ examPercents: [60], dailyPercents: [100], attendanceRate: 50, highAbsence: false });
    // 60% exams at 60 and 40% follow-ups at 100 -> 76 academics, then 70/30.
    expect(s.avgDegreePct).toBeCloseTo(76, 6);
    expect(s.score).toBeCloseTo(68.2, 6);
    expect(s.followupAvgPct).toBe(100);
  });

  it('keeps exactly the exam-only result when no follow-ups exist', () => {
    const base = calculateStudentScore({ examPercents: [80, 60], attendanceRate: 75, highAbsence: false });
    const withEmpty = calculateStudentScore({
      examPercents: [80, 60],
      dailyPercents: [],
      weeklyPercents: [],
      attendanceRate: 75,
      highAbsence: false,
    });
    expect(withEmpty).toEqual(base);
  });

  it('uses the follow-ups alone when the student has no exams', () => {
    const s = calculateStudentScore({ examPercents: [], dailyPercents: [90], weeklyPercents: [90], attendanceRate: null, highAbsence: false });
    expect(s.avgDegreePct).toBe(90);
    expect(s.score).toBe(90);
  });

  it('respects a zero share and never divides by zero', () => {
    const examsOnly = calculateStudentScore({
      examPercents: [70],
      dailyPercents: [100],
      attendanceRate: null,
      highAbsence: false,
      shares: { examsShare: 100, followupsShare: 0 },
    });
    expect(examsOnly.avgDegreePct).toBe(70);
    const followupsOnly = calculateStudentScore({
      examPercents: [70],
      dailyPercents: [100],
      attendanceRate: null,
      highAbsence: false,
      shares: { examsShare: 0, followupsShare: 100 },
    });
    expect(followupsOnly.avgDegreePct).toBe(100);
    const equal = calculateStudentScore({
      examPercents: [60],
      dailyPercents: [100],
      attendanceRate: null,
      highAbsence: false,
      shares: { examsShare: 0, followupsShare: 0, dailyShare: 0, weeklyShare: 0 },
    });
    expect(equal.avgDegreePct).toBe(80);
  });

  it('splits daily and weekly inside the follow-up part', () => {
    const s = calculateStudentScore({ examPercents: [], dailyPercents: [40], weeklyPercents: [80], attendanceRate: null, highAbsence: false });
    expect(s.followupAvgPct).toBe(60);
    expect(s.dailyAvgPct).toBe(40);
    expect(s.weeklyAvgPct).toBe(80);
  });

  it('counts follow-ups in the trend and the decline reason', () => {
    const s = calculateStudentScore({
      examPercents: [],
      dailyPercents: [90, 80, 50, 40],
      orderedPercents: [90, 80, 50, 40],
      attendanceRate: 90,
      highAbsence: false,
    });
    expect(s.trend).toBe('down');
    expect(s.riskReasons).toContain('declining');
  });

  it('includes follow-ups in the group score without changing exam-only groups', () => {
    const base = calculateGroupScore({ examPercents: [80, 40], attendanceRate: 50, studentsCount: 2 });
    const withEmpty = calculateGroupScore({
      examPercents: [80, 40],
      dailyPercents: [],
      weeklyPercents: [],
      attendanceRate: 50,
      studentsCount: 2,
    });
    expect(withEmpty.score).toBe(base.score);
    expect(withEmpty.stddev).toBe(base.stddev);
    const mixed = calculateGroupScore({ examPercents: [60], dailyPercents: [100], attendanceRate: 50, studentsCount: 2 });
    expect(mixed.avgDegreePct).toBeCloseTo(76, 6);
  });

  it('maps grade bands at the documented boundaries', () => {
    expect(gradeBand(90)).toBe('excellent');
    expect(gradeBand(89.9)).toBe('veryGood');
    expect(gradeBand(75)).toBe('veryGood');
    expect(gradeBand(74.9)).toBe('good');
    expect(gradeBand(60)).toBe('good');
    expect(gradeBand(59.9)).toBe('pass');
    expect(gradeBand(50)).toBe('pass');
    expect(gradeBand(49.9)).toBe('weak');
  });
  it('uses green/amber/red score colors', () => {
    expect(scoreColor(85)).toBe('green');
    expect(scoreColor(50)).toBe('amber');
    expect(scoreColor(49)).toBe('red');
  });
});

describe('Arabic normalization and search shortcuts', () => {
  it('removes tashkeel and unifies letters and digits', () => {
    expect(normalizeArabic('أَحْمَد  مُحَمَّد')).toBe('احمد محمد');
    expect(normalizeArabic('مصطفى')).toBe('مصطفي');
    expect(normalizeArabic('فاطمة')).toBe('فاطمه');
    expect(normalizeDigits('١٢٣٤٥')).toBe('12345');
  });
  it('detects code, grade and group shortcuts', () => {
    expect(parseSearchShortcut('1001').kind).toBe('code');
    expect(parseSearchShortcut('3ث', ['3ث']).kind).toBe('grade');
    expect(parseSearchShortcut('مج 1')).toEqual({ kind: 'group', value: '1' });
    expect(parseSearchShortcut('احمد').kind).toBe('text');
  });
});

describe('session state machine', () => {
  it('allows only the documented transitions', () => {
    expect(canTransition('upcoming', 'running')).toBe(true);
    expect(canTransition('running', 'finished')).toBe(true);
    expect(canTransition('upcoming', 'cancelled')).toBe(true);
    expect(canTransition('finished', 'running')).toBe(false);
    expect(canTransition('cancelled', 'running')).toBe(false);
    expect(canTransition('running', 'upcoming')).toBe(false);
  });
  it('never reuses student codes', () => {
    expect(nextStudentCode(null)).toBe(1001);
    expect(nextStudentCode(1000)).toBe(1001);
    expect(nextStudentCode(1005)).toBe(1006);
  });
});

describe('time', () => {
  it('formats Arabic 12h with Latin digits', () => {
    expect(formatTime12('09:02')).toBe('09:02 ص');
    expect(formatTime12('13:05:00')).toBe('01:05 م');
    expect(formatTime12('00:00')).toBe('12:00 ص');
    expect(formatTime12('12:00')).toBe('12:00 م');
  });
  it('computes weekday names from the date', () => {
    expect(weekdayName('2025-05-25')).toBe('الأحد');
    expect(formatDateLong('2025-05-25')).toBe('الأحد 25 مايو 2025');
  });
  it('adds days and months across boundaries', () => {
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(monthKey('2025-05-25')).toBe('2025-05');
  });
});
