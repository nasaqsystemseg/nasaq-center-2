import { applyPercent } from './money';
import { currentMonthKey, monthKey, monthKeyOf, parseDateOnly } from './time';

export type PaymentState = 'paid' | 'due' | 'late' | 'exempt' | 'not_due';
export type PaymentMode = 'monthly' | 'per_session';

export interface PaymentRow {
  kind: 'subscription' | 'handout';
  periodMonth: string | null;
  sessionsCount: number | null;
  amountCents: number;
  status: 'active' | 'cancelled';
  /** What the month cost when this row was written (snapshot). */
  listPriceCents?: number | null;
  /** Proration ratio of this row in basis points (10000 = a full month). */
  ratioBp?: number | null;
}

export interface ExemptionRow {
  type: 'full' | 'percent';
  percent: number | null;
  fromMonth: string;
  toMonth: string | null;
  status: 'active' | 'cancelled';
}

export interface PaymentStatusInput {
  mode: PaymentMode;
  now: Date;
  registeredAt: string;
  subscriptionPriceCents: number;
  sessionPriceCents: number;
  graceDays: number;
  debtSessions: number;
  /** Day of month after which registration defers the first due month (default 15). */
  startAfterDay: number;
  payments: PaymentRow[];
  exemptions: ExemptionRow[];
  /** Present + late attendances (makeup included) for per-session mode. */
  attendanceCount: number;
  /**
   * First month the student is charged for, frozen at registration (N-15).
   * When absent the legacy `firstDueMonth` rule applies.
   */
  billingStartMonth?: string | null;
  /** Prorated charge already rounded for `billingStartMonth` (N-15). */
  startMonthAmountCents?: number | null;
  /** Proration ratio in basis points (10000 = full month). */
  startMonthRatioBp?: number | null;
}

export interface PaymentStatus {
  state: PaymentState;
  /** What the secretary is allowed to see: full exemptions are shown as paid. */
  stateForSecretary: Exclude<PaymentState, 'exempt'>;
  periodMonth: string;
  /** First month the student is charged for. */
  startMonth: string;
  /** Proration ratio of the first month in basis points (10000 = a full month). */
  startMonthRatioBp: number;
  amountDueCents: number;
  amountPaidCents: number;
  exemptionPercent: number;
  paidMonths: string[];
  balanceSessions: number | null;
  /**
   * Money already recorded per month (`YYYY-MM`). A month is «paid» only when
   * this covers the month price, so a partial payment keeps the rest due.
   */
  paidByMonth: Record<string, number>;
}

function activePayments(payments: PaymentRow[]): PaymentRow[] {
  return payments.filter((p) => p.status === 'active' && p.kind === 'subscription');
}

export function exemptionForMonth(exemptions: ExemptionRow[], month: string): ExemptionRow | null {
  return (
    exemptions.find(
      (e) =>
        e.status === 'active' &&
        e.fromMonth <= month &&
        (e.toMonth == null || e.toMonth === '' || e.toMonth >= month),
    ) ?? null
  );
}

export interface MonthCharge {
  month: string;
  amount: number;
  /** 100 for a full exemption, the discount for a percent one, 0 otherwise. */
  percent: number;
}

/**
 * THE single source of truth for what a subscription month costs after
 * exemptions. Used by the payment service and by the pay dialogs so the
 * estimate always equals the recorded amount.
 */
export function subscriptionCharges(
  priceCents: number,
  months: string[],
  exemptions: ExemptionRow[],
  /** Per-month list price (N-15: a prorated first month); the exemption applies after. */
  priceOverrides: Record<string, number> = {},
): MonthCharge[] {
  return months.map((month) => {
    const base = priceOverrides[month] ?? priceCents;
    const exemption = exemptionForMonth(exemptions, month);
    if (exemption?.type === 'full') return { month, amount: 0, percent: 100 };
    const percent = exemption?.type === 'percent' ? (exemption.percent ?? 0) : 0;
    return { month, amount: applyPercent(base, percent), percent };
  });
}

export function firstDueMonth(registeredAt: string, startAfterDay = 15): string {
  const date = parseDateOnly(registeredAt);
  const base = monthKeyOf(date);
  return date.getDate() > startAfterDay ? monthKeyOf(new Date(date.getFullYear(), date.getMonth() + 1, 1)) : base;
}

/**
 * Unpaid months from the student's first due month up to the current one —
 * arrears (N-06). Paying starts here, so a skipped month cannot be silently
 * left behind as «مدفوع».
 */
export function unpaidMonthsFrom(startMonth: string, nowMonth: string, paidMonths: Iterable<string>): string[] {
  const paid = new Set(paidMonths);
  const months: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= nowMonth && guard < 240) {
    if (!paid.has(cursor)) months.push(cursor);
    const [y, m] = cursor.split('-').map(Number);
    cursor = monthKeyOf(new Date(y ?? 1970, (m ?? 1) - 1 + 1, 1));
    guard += 1;
  }
  return months;
}

/**
 * THE single source of truth for payment status. Every screen must call this
 * (directly or through a service wrapper); never re-implement these rules.
 */
export function getPaymentStatus(input: PaymentStatusInput): PaymentStatus {
  const nowMonth = currentMonthKey(input.now);
  const startMonth = input.billingStartMonth && input.billingStartMonth !== '' ? input.billingStartMonth : firstDueMonth(input.registeredAt, input.startAfterDay);
  const startRatioBp = input.startMonthRatioBp ?? 10000;
  const payments = activePayments(input.payments);

  if (input.mode === 'per_session') {
    const paidSessions = payments.reduce((acc, p) => acc + (p.sessionsCount ?? 0), 0);
    const balance = paidSessions - input.attendanceCount;
    const discount = exemptionForMonth(input.exemptions, nowMonth);
    const percent = discount?.type === 'percent' ? (discount.percent ?? 0) : 0;
    const price = applyPercent(input.sessionPriceCents, percent);
    let state: PaymentState;
    // N-14: a zero balance is due, not paid. A new student who has not paid
    // anything must never show «مدفوع».
    if (discount?.type === 'full') state = 'exempt';
    else if (balance > 0) state = 'paid';
    else if (balance >= -Math.max(0, input.debtSessions)) state = 'due';
    else state = 'late';
    return {
      state,
      stateForSecretary: state === 'exempt' ? 'paid' : state,
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: state === 'paid' || state === 'exempt' ? 0 : price,
      amountPaidCents: paidSessions * input.sessionPriceCents,
      exemptionPercent: percent,
      paidMonths: [],
      balanceSessions: balance,
      paidByMonth: {},
    };
  }

  // Money recorded per month. A month is only «paid» when the sum covers its
  // price, so a partial payment leaves the remainder due (owner report 1).
  const paidByMonth: Record<string, number> = {};
  for (const payment of payments) {
    if (!payment.periodMonth) continue;
    paidByMonth[payment.periodMonth] = (paidByMonth[payment.periodMonth] ?? 0) + payment.amountCents;
  }
  const monthPrice = (month: string): { price: number; percent: number; exempt: boolean } => {
    const exemption = exemptionForMonth(input.exemptions, month);
    if (exemption?.type === 'full') return { price: 0, percent: 100, exempt: true };
    const percent = exemption?.type === 'percent' ? (exemption.percent ?? 0) : 0;
    // N-15: the first month may be prorated; the exemption applies after that.
    const base =
      month === startMonth && input.startMonthAmountCents != null ? input.startMonthAmountCents : input.subscriptionPriceCents;
    return { price: applyPercent(base, percent), percent, exempt: false };
  };
  const isCovered = (month: string): boolean => {
    const { price, percent, exempt } = monthPrice(month);
    if (exempt) return false;
    const monthRows = payments.filter((payment) => payment.periodMonth === month);
    if (monthRows.length === 0) return false;
    const recorded = monthRows.reduce((acc, payment) => acc + payment.amountCents, 0);
    if (recorded <= 0) return false;
    if (recorded >= price) return true;
    // B-D: a month is settled when the SUM of its rows reaches the price that
    // was recorded when they were written (the largest snapshot among them),
    // so two partial payments followed by a price rise leave no phantom debt.
    const snapshot = monthRows.reduce((max, payment) => {
      if (payment.listPriceCents == null) return max;
      const expected = Math.round((payment.listPriceCents * (payment.ratioBp ?? 10000)) / 10000);
      return Math.max(max, applyPercent(expected, percent));
    }, 0);
    return snapshot > 0 && recorded >= snapshot;
  };
  const coveredMonths = [...Object.keys(paidByMonth)].filter(isCovered).sort();

  const currentPrice = monthPrice(nowMonth);
  const amountPaidCents = paidByMonth[nowMonth] ?? 0;

  if (nowMonth < startMonth) {
    // N-11/§4.1: «غير مستحق بعد» — never shown as paid. A prepaid first month
    // is paid, because the money for it is already recorded.
    const prepaid = isCovered(startMonth);
    return {
      state: prepaid ? 'paid' : 'not_due',
      stateForSecretary: prepaid ? 'paid' : 'not_due',
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: 0,
      amountPaidCents,
      exemptionPercent: currentPrice.percent,
      paidMonths: coveredMonths,
      balanceSessions: null,
      paidByMonth,
    };
  }

  if (currentPrice.exempt) {
    return {
      state: 'exempt',
      stateForSecretary: 'paid',
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: 0,
      amountPaidCents,
      exemptionPercent: 100,
      paidMonths: coveredMonths,
      balanceSessions: null,
      paidByMonth,
    };
  }

  if (isCovered(nowMonth)) {
    return {
      state: 'paid',
      stateForSecretary: 'paid',
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: 0,
      amountPaidCents,
      exemptionPercent: currentPrice.percent,
      paidMonths: coveredMonths,
      balanceSessions: null,
      paidByMonth,
    };
  }

  // N-13: the first month is due from max(month start, registration day), and
  // lateness counts from that date plus the grace days.
  const registeredMonth = input.registeredAt.slice(0, 7);
  const dueDay =
    nowMonth === startMonth && registeredMonth === startMonth ? parseDateOnly(input.registeredAt).getDate() : 1;
  const day = input.now.getDate();
  const state: PaymentState = day <= dueDay + Math.max(0, input.graceDays) - 1 ? 'due' : 'late';
  return {
    state,
    stateForSecretary: state,
    periodMonth: nowMonth,
    startMonth,
    startMonthRatioBp: startRatioBp,
    // Only the uncovered part of the month is still owed.
    amountDueCents: Math.max(0, currentPrice.price - amountPaidCents),
    amountPaidCents,
    exemptionPercent: currentPrice.percent,
    paidMonths: coveredMonths,
    balanceSessions: null,
    paidByMonth,
  };
}

/** Returns the next `count` unpaid month keys starting at `fromMonth` (inclusive). */
export function nextPaymentMonths(fromMonth: string, count: number, paidMonths: Iterable<string>): string[] {
  const paid = new Set(paidMonths);
  const result: string[] = [];
  let cursor = fromMonth;
  let guard = 0;
  while (result.length < Math.max(0, count) && guard < 120) {
    if (!paid.has(cursor)) result.push(cursor);
    const [y, m] = cursor.split('-').map(Number);
    cursor = monthKeyOf(new Date(y ?? 1970, (m ?? 1) - 1 + 1, 1));
    guard += 1;
  }
  return result;
}

/** Unpaid months between the first due month and the current month (arrears). */
export function arrearsMonths(input: PaymentStatusInput): string[] {
  const start = firstDueMonth(input.registeredAt, input.startAfterDay);
  const current = input.mode === 'monthly' ? currentMonthKey(input.now) : monthKey(input.registeredAt);
  const paid = new Set(activePayments(input.payments).map((p) => p.periodMonth).filter((m): m is string => !!m));
  const months: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= current && guard < 240) {
    if (!paid.has(cursor)) months.push(cursor);
    const [y, m] = cursor.split('-').map(Number);
    cursor = monthKeyOf(new Date(y ?? 1970, (m ?? 1) - 1 + 1, 1));
    guard += 1;
  }
  return months;
}
