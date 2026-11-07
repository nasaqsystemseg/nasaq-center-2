import { z } from 'zod';
import type { HandlerCtx } from './registry';
import { hasPermission } from '../services/permissions';
import type { StudentDetail, StudentListItem, SessionDetail, AttendanceRow } from '@shared/types';

export const emptyInput = z.unknown().optional();
export const unknownOutput = z.unknown();

export const idInput = z.object({ id: z.number().int().positive() });
export const pageInput = z.object({
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(200).optional(),
});
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const monthKey = z.string().regex(/^\d{4}-\d{2}$/);
export const timeOnly = z.string().regex(/^\d{2}:\d{2}$/);

export function canMoney(ctx: HandlerCtx): boolean {
  return hasPermission(ctx.db, ctx.user, 'money_view');
}

export function canPhone(ctx: HandlerCtx): boolean {
  return hasPermission(ctx.db, ctx.user, 'phone_view');
}

/** Hides money fields at the IPC boundary; the renderer never receives them without the permission. */
export function redactStudentItem<T extends Pick<StudentListItem, 'phone' | 'payment'>>(item: T, money: boolean, phone: boolean): T {
  return {
    ...item,
    phone: phone ? item.phone : null,
    payment: {
      ...item.payment,
      state: money ? item.payment.state : item.payment.stateForSecretary,
      amountDueCents: money ? item.payment.amountDueCents : 0,
      exemptionPercent: money ? item.payment.exemptionPercent : 0,
    },
  };
}

export function redactStudentDetail(detail: StudentDetail, money: boolean, phone: boolean): StudentDetail {
  const base = redactStudentItem(detail, money, phone);
  return {
    ...base,
    payments: detail.payments.map((p) => ({ ...p, amountCents: money ? p.amountCents : 0 })),
    handoutOperations: detail.handoutOperations.map((o) => ({ ...o, amountCents: money ? o.amountCents : 0 })),
  };
}

export function redactSessionDetail(detail: SessionDetail, money: boolean, _phone: boolean): SessionDetail {
  return {
    ...detail,
    roster: detail.roster.map((r) => ({
      ...r,
      paymentState: money ? r.paymentState : r.paymentState === 'exempt' ? 'paid' : r.paymentState,
    })),
    attendances: detail.attendances,
  };
}

export function redactAttendanceRow(row: AttendanceRow): AttendanceRow {
  return row;
}

export function redactPaymentOperation<T extends { amountCents: number }>(row: T, money: boolean): T {
  return { ...row, amountCents: money ? row.amountCents : 0 };
}

export function asNumber(value: unknown, key: string): number {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`INVALID_${key.toUpperCase()}`);
  return n;
}
