/**
 * First-month charge (REPAIR_PHASE8 §5, N-15): the single source of truth for
 * what a student who joins mid-month pays for their first subscription month.
 * Status, the pay dialog, the student form preview and the receipt all call
 * this function, so the shown amount always equals the recorded amount.
 */
import { daysInMonth, monthKeyOf, parseDateOnly, weekdayKey } from './time';
import { pad2 } from './time';

export type LateJoinMode = 'next_month' | 'prorate' | 'full';
export type ProrateMethod = 'half' | 'daily' | 'sessions';

export interface FirstMonthSettings {
  mode: LateJoinMode;
  method: ProrateMethod;
  /** Joined on or before this day → a full month. */
  fullMonthUntilDay: number;
  /** Joined after this day → the subscription starts next month. */
  nextMonthAfterDay: number;
  /** Rounding step in piasters (100 = one pound). */
  roundingCents: number;
  /** `collection.startAfterDay`: the boundary the legacy `next_month` mode used. */
  legacyStartAfterDay: number;
}

export interface FirstMonthInput {
  /** Local registration timestamp (`YYYY-MM-DDTHH:mm:ss`). */
  registeredAt: string;
  monthPriceCents: number;
  settings: FirstMonthSettings;
  /** Group weekday keys; null when the student has no group yet. */
  groupDays?: string[] | null;
  offDays?: string[];
  /** Dates whose sessions were cancelled — never counted for the `sessions` method. */
  cancelledDates?: string[];
}

export interface FirstMonthCharge {
  startMonth: string;
  /** True when the subscription simply begins next month (nothing charged now). */
  deferred: boolean;
  /** 10000 = a full month. */
  ratioBp: number;
  listPriceCents: number;
  amountCents: number;
  method: 'full' | 'half' | 'daily' | 'sessions';
  /** First and last charged day of the start month (for the receipt line). */
  fromDay: number;
  toDay: number;
}

export const RATIO_BP_FULL = 10000;

function roundToStep(cents: number, step: number): number {
  const size = Math.max(1, Math.round(step) || 100);
  return Math.max(size, Math.round(cents / size) * size);
}

/** Rounds a prorated amount to the configured step; exported for frozen student rows. */
export function proratedAmountCents(listPriceCents: number, ratioBp: number, roundingCents: number): number {
  const price = Math.max(0, Math.round(listPriceCents));
  return roundToStep(Math.round((price * Math.max(0, ratioBp)) / RATIO_BP_FULL), roundingCents);
}

function nextMonthKey(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return monthKeyOf(new Date(y ?? 1970, (m ?? 1) - 1 + 1, 1));
}

/** Sessions of the group inside `from..to` (off days and cancelled dates excluded). */
function countSessions(
  month: string,
  from: number,
  to: number,
  groupDays: string[],
  offDays: string[],
  cancelled: Set<string>,
): number {
  let total = 0;
  for (let day = from; day <= to; day += 1) {
    const date = `${month}-${pad2(day)}`;
    const weekday = weekdayKey(date);
    if (!groupDays.includes(weekday)) continue;
    if (offDays.includes(weekday)) continue;
    if (cancelled.has(date)) continue;
    total += 1;
  }
  return total;
}

function ratioBpFor(input: FirstMonthInput, month: string, day: number, lastDay: number, forceDaily = false): {
  ratioBp: number;
  method: 'half' | 'daily' | 'sessions';
} {
  const settings = input.settings;
  const dailyBp = Math.round(((lastDay - day + 1) / lastDay) * RATIO_BP_FULL);
  // Late in the month the half-month rule overcharges a few remaining days, so
  // from `nextMonthAfterDay` the daily rate is used instead.
  if (forceDaily) return { ratioBp: dailyBp, method: 'daily' };
  if (settings.method === 'half') return { ratioBp: 5000, method: 'half' };

  if (settings.method !== 'sessions') return { ratioBp: dailyBp, method: 'daily' };

  const groupDays = input.groupDays ?? [];
  if (groupDays.length === 0) return { ratioBp: dailyBp, method: 'daily' };
  const offDays = input.offDays ?? [];
  const cancelled = new Set(input.cancelledDates ?? []);
  const monthTotal = countSessions(month, 1, lastDay, groupDays, offDays, cancelled);
  if (monthTotal === 0) return { ratioBp: dailyBp, method: 'daily' };
  const remaining = countSessions(month, day, lastDay, groupDays, offDays, cancelled);
  return { ratioBp: Math.round((remaining / monthTotal) * RATIO_BP_FULL), method: 'sessions' };
}

export function firstMonthCharge(input: FirstMonthInput): FirstMonthCharge {
  const date = parseDateOnly(input.registeredAt);
  const day = date.getDate();
  const month = monthKeyOf(date);
  const lastDay = daysInMonth(month);
  const settings = input.settings;
  const listPriceCents = Math.max(0, Math.round(input.monthPriceCents));

  const full = (): FirstMonthCharge => ({
    startMonth: month,
    deferred: false,
    ratioBp: RATIO_BP_FULL,
    listPriceCents,
    // B-E: a full month is charged the list price — rounding exists only for a
    // prorated amount, otherwise 12,550 would be collected as 12,600.
    amountCents: listPriceCents,
    method: 'full',
    fromDay: 1,
    toDay: lastDay,
  });

  if (settings.mode === 'full') return full();

  if (settings.mode === 'next_month') {
    if (day <= settings.legacyStartAfterDay) return full();
    return {
      startMonth: nextMonthKey(month),
      deferred: true,
      ratioBp: RATIO_BP_FULL,
      listPriceCents,
      amountCents: 0,
      method: 'full',
      fromDay: 1,
      toDay: daysInMonth(nextMonthKey(month)),
    };
  }

  if (day <= settings.fullMonthUntilDay) return full();
  // The current month is always the first due month in `prorate` mode: a late
  // joiner owes the rest of it now, never «غير مستحق بعد». Only the explicit
  // `next_month` mode defers, so a new student is payable on the day they join.
  const { ratioBp, method } = ratioBpFor(input, month, day, lastDay, day > settings.nextMonthAfterDay);
  return {
    startMonth: month,
    deferred: false,
    ratioBp,
    listPriceCents,
    amountCents: roundToStep(Math.round((listPriceCents * ratioBp) / RATIO_BP_FULL), settings.roundingCents),
    method,
    fromDay: day,
    toDay: lastDay,
  };
}

/** Arabic label for the receipt/pay dialog, e.g. «اشتراك جزئي — من 20/11 إلى 30/11 (50%)». */
export function firstMonthLabel(charge: FirstMonthCharge): string {
  if (charge.deferred) return 'يبدأ الاشتراك الشهر القادم';
  if (charge.ratioBp >= RATIO_BP_FULL) return 'اشتراك شهر كامل';
  const percent = Math.round(charge.ratioBp / 100);
  const month = charge.startMonth;
  const [y, m] = month.split('-').map(Number);
  return `اشتراك جزئي — من ${charge.fromDay}/${pad2(m ?? 1)}/${y} إلى ${charge.toDay}/${pad2(m ?? 1)}/${y} (${percent}%)`;
}
