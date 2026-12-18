import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { hasPermission } from '../services/permissions';
import {
  registerSubscriptionPayment,
  cancelPayment,
  listPaymentOperations,
  paymentOperationCounts,
  getPaymentDetail,
  recentPaymentOperations,
  revenueBetween,
  studentPaidMonths,
  unpaidMonthsFor,
  registerExemption,
  cancelExemption,
  listExemptions,
  paymentStatusFor,
} from '../services/payments';
import { currentMonthKey } from '@shared/domain/time';
import { exemptionForMonth, unpaidMonthsFrom } from '@shared/domain/paymentStatus';
import { printHtml } from './exports';
import { dateOnly, monthKey, unknownOutput } from './shared';
import { paymentReceiptHtml } from '../services/receipt';
import { readLogoDataUrl } from '../services/logo';
import { renderPdf } from './exports';

/**
 * `recordType` must echo the requested record type. It used to be derived from
 * `kind`, which never equals 'payment', so the payments log could not render
 * its «إلغاء العملية» button for any real payment (P2, Phase 10).
 */
function mapPaymentDetail(row: Record<string, unknown>, recordType: 'payment' | 'handout_reserve'): Record<string, unknown> {
  const field = (key: string) => row[key] ?? null;
  return {
    id: field('id'),
    recordType,
    studentId: field('student_id'),
    studentName: field('student_name'),
    studentCode: field('student_code'),
    gradeName: field('grade_name'),
    handoutName: field('handout_name'),
    kind: field('kind'),
    receiptNo: field('receipt_no'),
    periodMonth: field('period_month'),
    sessionsCount: field('sessions_count'),
    unitPriceCents: field('unit_price_cents'),
    amountCents: field('amount_cents'),
    isCustom: field('is_custom'),
    note: field('note'),
    status: field('status'),
    userName: field('user_name'),
    createdAt: field('created_at') ?? field('at'),
    cancelledAt: field('cancelled_at'),
    cancelledByName: field('cancelled_by_name'),
    cancelReason: field('cancel_reason'),
    operationType:
      recordType === 'handout_reserve' ? 'handout_reserve' : field('kind') === 'handout' ? 'handout_payment' : 'subscription',
  };
}

export function registerPaymentHandlers(registry: IpcRegistry): void {
  registry.add('payments.register', {
    input: z.object({
      studentId: z.number().int().positive(),
      months: z.number().int().min(1).max(12).optional(),
      sessions: z.number().int().min(1).max(60).optional(),
      customAmountCents: z.number().int().min(0).optional(),
      note: z.string().max(500).optional(),
      /** N-04: explicit advance payment for the month after an already-paid one. */
      advance: z.boolean().optional(),
      /** N-04: idempotency key for a single click/Enter. */
      requestId: z.string().min(8).max(80).optional(),
    }),
    output: unknownOutput,
    permission: 'collection.register_payment',
    write: true,
    handler: (ctx, input) => {
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      let result: ReturnType<typeof registerSubscriptionPayment>;
      try {
        result = registerSubscriptionPayment(
          ctx.db,
          ctx.settings,
          ctx.user!,
          input,
          ctx.now(),
          hasPermission(ctx.db, ctx.user, 'custom_amount'),
        );
      } catch (error) {
        // QA-ADV SEC-05: `ALREADY_EXEMPT` tells a secretary that an admin hid a
        // full exemption. They already see the student as paid, so answer that.
        if (!money && error instanceof Error && error.message.startsWith('ALREADY_EXEMPT')) {
          throw new Error('ALREADY_PAID');
        }
        throw error;
      }
      return { ...result, amountCents: money ? result.amountCents : 0 };
    },
  });

  // `mode: 'print'` sends the A5 receipt to the printer (system dialog);
  // `mode: 'pdf'` (the default) saves it. The setting gates both.
  registry.add('payments.printReceipt', {
    input: z.object({ paymentId: z.number().int().positive(), mode: z.enum(['pdf', 'print']).optional() }),
    output: z.object({
      canceled: z.boolean(),
      path: z.string().nullable(),
      printed: z.boolean(),
      failureReason: z.string().nullable(),
    }),
    permission: 'collection.register_payment',
    readOnlyAllowed: true,
    handler: async (ctx, input) => {
      if (!ctx.settings.getBool('collection.printReceipt')) throw new Error('PRINT_RECEIPT_DISABLED');
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      const logo = readLogoDataUrl(ctx.paths.userData, ctx.settings.getString('center.logoPath'));
      const { html, fileName } = paymentReceiptHtml(ctx.db, ctx.settings, input.paymentId, money, logo);
      if (input.mode === 'print') {
        const result = await printHtml(ctx.paths, html, false, null);
        return { canceled: false, path: null, ...result };
      }
      const pdf = await renderPdf(ctx.paths, html, fileName, false);
      return { ...pdf, printed: false, failureReason: null };
    },
  });

  registry.add('payments.cancel', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'payments.cancel',
    write: true,
    handler: (ctx, input) => {
      cancelPayment(ctx.db, ctx.user!, input.id, input.reason, ctx.now());
      return { cancelled: true };
    },
  });

  registry.add('payments.list', {
    input: z.object({
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      gradeId: z.number().int().positive().nullable().optional(),
      userId: z.number().int().positive().nullable().optional(),
      q: z.string().max(120).optional(),
      kind: z.enum(['all', 'subscription', 'handout', 'handout_reserve']).optional(),
      status: z.enum(['all', 'active', 'cancelled']).optional(),
      page: z.number().int().min(1).optional(),
      pageSize: z.number().int().min(1).max(200).optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.payments_log',
    handler: (ctx, input) => {
      const result = listPaymentOperations(ctx.db, ctx.settings, input ?? {});
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return {
        items: result.items.map((item) => ({ ...item, amountCents: money ? item.amountCents : 0 })),
        total: result.total,
      };
    },
  });

  registry.add('payments.counts', {
    input: z.object({
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      gradeId: z.number().int().positive().nullable().optional(),
      userId: z.number().int().positive().nullable().optional(),
      q: z.string().max(120).optional(),
      kind: z.enum(['all', 'subscription', 'handout', 'handout_reserve']).optional(),
      status: z.enum(['all', 'active', 'cancelled']).optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.payments_log',
    handler: (ctx, input) => {
      if (!hasPermission(ctx.db, ctx.user, 'money_view')) return { total: 0, paidStudents: 0, cancelled: 0, hidden: true };
      return paymentOperationCounts(ctx.db, input ?? {});
    },
  });

  registry.add('payments.detail', {
    input: z.object({ recordType: z.enum(['payment', 'handout_reserve']), id: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'page.payments_log',
    handler: (ctx, input) => {
      const row = mapPaymentDetail(getPaymentDetail(ctx.db, input.recordType, input.id), input.recordType);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return money ? row : { ...row, amountCents: 0, unitPriceCents: 0 };
    },
  });

  registry.add('payments.recent', {
    input: z.object({ limit: z.number().int().min(1).max(50).optional() }).optional(),
    output: unknownOutput,
    permission: 'page.payments_log',
    handler: (ctx, input) => {
      const rows = recentPaymentOperations(ctx.db, input?.limit ?? 8);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return rows.map((r) => ({ ...r, amountCents: money ? r.amountCents : 0 }));
    },
  });

  registry.add('payments.revenue', {
    input: z.object({ from: dateOnly, to: dateOnly }),
    output: unknownOutput,
    permission: 'page.payments_log',
    handler: (ctx, input) => {
      if (!hasPermission(ctx.db, ctx.user, 'money_view')) return { subscription: 0, handout: 0, total: 0 };
      return revenueBetween(ctx.db, input.from, input.to);
    },
  });

  registry.add('payments.months', {
    input: z.object({ studentId: z.number().int().positive(), count: z.number().int().min(1).max(24).optional() }).optional(),
    output: unknownOutput,
    permission: 'page.collection',
    handler: (ctx, input) => {
      if (!input) return { current: currentMonthKey(ctx.now()), paid: [] };
      const unpaid = unpaidMonthsFor(ctx.db, ctx.settings, input.studentId, input.count ?? 6, ctx.now());
      // QA-ADV SEC-06: an exempt month is not «unpaid» for a secretary — they
      // see the student as paid and must not be pushed to collect hidden money.
      const visible = hasPermission(ctx.db, ctx.user, 'money_view')
        ? unpaid
        : unpaid.filter((month) => exemptionForMonth(listExemptions(ctx.db, input.studentId), month)?.type !== 'full');
      return {
        current: currentMonthKey(ctx.now()),
        paid: studentPaidMonths(ctx.db, input.studentId),
        unpaid: visible,
      };
    },
  });

  registry.add('payments.status', {
    input: z.object({ studentId: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'page.collection',
    handler: (ctx, input) => {
      const status = paymentStatusFor(ctx.db, ctx.settings, input.studentId, ctx.now());
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      // N-06: how many past months are still unpaid (collection always starts
      // from the earliest one).
      const arrears = unpaidMonthsFrom(status.startMonth, status.periodMonth, status.paidMonths);
      return {
        ...status,
        state: money ? status.state : status.stateForSecretary,
        amountDueCents: money ? status.amountDueCents : 0,
        amountPaidCents: money ? status.amountPaidCents : 0,
        exemptionPercent: money ? status.exemptionPercent : 0,
        // §5: the secretary sees no ratio at all.
        startMonthRatioBp: money ? status.startMonthRatioBp : 0,
        paidByMonth: money ? status.paidByMonth : {},
        arrearsMonths: arrears.length,
        arrears,
      };
    },
  });

  registry.add('exemptions.list', {
    input: z.object({ studentId: z.number().int().positive().optional() }).optional(),
    output: unknownOutput,
    // Admin surface: secretaries must never see exemptions anywhere.
    permission: 'exemptions.manage',
    handler: (ctx, input) => {
      const rows = listExemptions(ctx.db, input?.studentId);
      return hasPermission(ctx.db, ctx.user, 'money_view')
        ? rows
        : rows.map((r) => ({ ...r, percent: null }));
    },
  });

  registry.add('exemptions.create', {
    input: z.object({
      studentId: z.number().int().positive(),
      type: z.enum(['full', 'percent']),
      percent: z.number().int().min(1).max(99).nullable().optional(),
      fromMonth: monthKey,
      toMonth: monthKey.nullable().optional(),
      reason: z.string().min(3).max(500),
    }),
    output: unknownOutput,
    permission: 'exemptions.manage',
    write: true,
    handler: (ctx, input) => ({ id: registerExemption(ctx.db, ctx.settings, ctx.user!, input, ctx.now()) }),
  });

  registry.add('exemptions.cancel', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'exemptions.manage',
    write: true,
    handler: (ctx, input) => {
      cancelExemption(ctx.db, ctx.user!, input.id, input.reason, ctx.now());
      return { cancelled: true };
    },
  });
}
