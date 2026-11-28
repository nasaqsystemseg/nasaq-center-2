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
  const paidSet = new Set(payments.map((p) => p.periodMonth).filter((m): m is string => !!m));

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
    };
  }

  const monthPayments = payments.filter((p) => p.periodMonth === nowMonth);
  const amountPaidCents = monthPayments.reduce((acc, p) => acc + p.amountCents, 0);

  if (nowMonth < startMonth) {
    return {
      // N-11/§4.1: «غير مستحق بعد» — never shown as paid, not even to the secretary.
      state: 'not_due',
      stateForSecretary: 'not_due',
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: 0,
      amountPaidCents,
      exemptionPercent: 0,
      paidMonths: [...paidSet].sort(),
      balanceSessions: null,
    };
  }

  const exemption = exemptionForMonth(input.exemptions, nowMonth);
  if (exemption?.type === 'full') {
    return {
      state: 'exempt',
      stateForSecretary: 'paid',
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: 0,
      amountPaidCents,
      exemptionPercent: 100,
      paidMonths: [...paidSet].sort(),
      balanceSessions: null,
    };
  }

  const percent = exemption?.type === 'percent' ? (exemption.percent ?? 0) : 0;
  // N-15: the first month may be prorated; the exemption applies after that.
  const monthPrice =
    nowMonth === startMonth && input.startMonthAmountCents != null ? input.startMonthAmountCents : input.subscriptionPriceCents;
  const price = applyPercent(monthPrice, percent);

  if (paidSet.has(nowMonth)) {
    return {
      state: 'paid',
      stateForSecretary: 'paid',
      periodMonth: nowMonth,
      startMonth,
      startMonthRatioBp: startRatioBp,
      amountDueCents: 0,
      amountPaidCents,
      exemptionPercent: percent,
      paidMonths: [...paidSet].sort(),
      balanceSessions: null,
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
    amountDueCents: price,
    amountPaidCents,
    exemptionPercent: percent,
    paidMonths: [...paidSet].sort(),
    balanceSessions: null,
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
