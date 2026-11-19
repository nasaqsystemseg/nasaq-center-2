/**
 * Handout reservation money rules (SPEC 5.4).
 *
 * Single source of truth for the deposit amount and the remaining balance, so
 * the service, the IPC redaction and the dialog can never disagree about what
 * a reservation costs.
 */

export type ReservationMode = 'none' | 'deposit' | 'full';
export type DepositType = 'percent' | 'fixed';

/** Deposit = percent of the price (rounded to the piaster) or a fixed amount, clamped to [0, price]. */
export function depositFor(priceCents: number, type: DepositType, percent: number, fixedCents: number): number {
  if (!Number.isFinite(priceCents) || priceCents <= 0) return 0;
  const raw = type === 'fixed' ? Math.round(fixedCents) : Math.round((priceCents * percent) / 100);
  return Math.max(0, Math.min(raw, priceCents));
}

/** What is still owed after the active payments already collected. */
export function remainingFor(priceCents: number, paidCents: number): number {
  return Math.max(0, priceCents - Math.max(0, paidCents));
}

/** A deposit is valid only when it is strictly between zero and the price. */
export function isValidDeposit(depositCents: number, priceCents: number): boolean {
  return Number.isInteger(depositCents) && depositCents > 0 && depositCents < priceCents;
}
