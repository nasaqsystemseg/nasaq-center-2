import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { hasPermission } from '../services/permissions';
import {
  listExpenses,
  expenseSummary,
  createExpense,
  updateExpense,
  cancelExpense,
  getExpenseDetail,
  listExpenseCategories,
  createExpenseCategory,
  updateExpenseCategory,
  setExpenseCategoryActive,
} from '../services/expenses';
import {
  listHandouts,
  createHandout,
  updateHandout,
  setHandoutActive,
  listHandoutCategories,
  createHandoutCategory,
  setHandoutCategoryActive,
  listHandoutOperations,
  getHandoutOperation,
  reserveHandout,
  payHandout,
  deliverHandout,
  handoutStats,
  handoutStateInfo,
  cancelHandoutReservation,
  reservationMode,
} from '../services/handouts';
import {
  listExams,
  createExam,
  examRoster,
  enterExamScore,
  recentExamScores,
  examSummary,
  examStudentHistory,
  getExam,
  getFollowup,
} from '../services/exams';
import { dateOnly, idInput, unknownOutput } from './shared';

export function registerOperationsHandlers(registry: IpcRegistry): void {
  registry.add('expenses.list', {
    input: z.object({
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      categoryId: z.number().int().positive().optional(),
      userId: z.number().int().positive().optional(),
      search: z.string().max(200).optional(),
      includeCancelled: z.boolean().optional(),
      page: z.number().int().min(1).optional(),
      pageSize: z.number().int().min(1).max(200).optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.expenses',
    handler: (ctx, input) => {
      const result = listExpenses(ctx.db, input ?? {});
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return {
        ...result,
        items: result.items.map((e) => ({ ...e, amountCents: money ? e.amountCents : 0 })),
      };
    },
  });

  registry.add('expenses.summary', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'page.expenses',
    handler: (ctx) => {
      const summary = expenseSummary(ctx.db, ctx.now());
      if (hasPermission(ctx.db, ctx.user, 'money_view')) return summary;
      return { ...summary, monthTotalCents: 0, todayTotalCents: 0 };
    },
  });

  registry.add('expenses.get', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.expenses',
    handler: (ctx, input) => {
      const row = getExpenseDetail(ctx.db, input.id);
      return hasPermission(ctx.db, ctx.user, 'money_view') ? row : { ...row, amountCents: 0 };
    },
  });

  registry.add('expenses.create', {
    input: z.object({
      categoryId: z.number().int().positive(),
      amountCents: z.number().int().min(1),
      note: z.string().max(500).optional(),
      date: dateOnly,
    }),
    output: unknownOutput,
    permission: 'expenses.add',
    write: true,
    handler: (ctx, input) => {
      const row = createExpense(ctx.db, ctx.user!, input, ctx.now());
      return hasPermission(ctx.db, ctx.user, 'money_view') ? row : { ...row, amountCents: 0 };
    },
  });

  registry.add('expenses.update', {
    input: z.object({
      id: z.number().int().positive(),
      categoryId: z.number().int().positive().optional(),
      amountCents: z.number().int().min(1).optional(),
      note: z.string().max(500).nullable().optional(),
      date: dateOnly.optional(),
    }),
    output: unknownOutput,
    permission: 'expenses.edit',
    write: true,
    handler: (ctx, input) => {
      const { id, ...changes } = input;
      const row = updateExpense(ctx.db, ctx.user!, id, changes, ctx.now());
      return hasPermission(ctx.db, ctx.user, 'money_view') ? row : { ...row, amountCents: 0 };
    },
  });

  registry.add('expenses.cancel', {
    input: z.object({ id: z.number().int().positive(), reason: z.string().min(3).max(500) }),
    output: unknownOutput,
    permission: 'expenses.cancel',
    write: true,
    handler: (ctx, input) => {
      cancelExpense(ctx.db, ctx.user!, input.id, input.reason, ctx.now());
      return { cancelled: true };
    },
  });

  registry.add('expenses.categories', {
    input: z.object({ includeInactive: z.boolean().optional() }).optional(),
    output: unknownOutput,
    permission: 'page.expenses',
    handler: (ctx, input) => listExpenseCategories(ctx.db, input?.includeInactive ?? true),
  });

  registry.add('expenses.createCategory', {
    input: z.object({ name: z.string().min(1).max(60), icon: z.string().max(40).optional() }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => createExpenseCategory(ctx.db, ctx.user!, input.name, input.icon ?? 'other', ctx.now()),
  });

  registry.add('expenses.updateCategory', {
    input: z.object({
      id: z.number().int().positive(),
      name: z.string().min(1).max(60).optional(),
      icon: z.string().max(40).optional(),
      sort: z.number().int().min(0).optional(),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      const { id, ...changes } = input;
      return updateExpenseCategory(ctx.db, ctx.user!, id, changes, ctx.now());
    },
  });

  registry.add('expenses.setCategoryActive', {
    input: z.object({ id: z.number().int().positive(), active: z.boolean() }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      setExpenseCategoryActive(ctx.db, ctx.user!, input.id, input.active, ctx.now());
      return { ok: true };
    },
  });

  registry.add('handouts.list', {
    input: z.object({ includeInactive: z.boolean().optional() }).optional(),
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx, input) => {
      const rows = listHandouts(ctx.db, input?.includeInactive ?? true);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return rows.map((h) => ({ ...h, priceCents: money ? h.priceCents : 0 }));
    },
  });

  registry.add('handouts.categories', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx) => listHandoutCategories(ctx.db),
  });

  registry.add('handouts.create', {
    input: z.object({
      name: z.string().min(1).max(120),
      gradeId: z.number().int().positive(),
      categoryId: z.number().int().positive(),
      priceCents: z.number().int().min(0),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => createHandout(ctx.db, ctx.user!, input, ctx.now()),
  });

  registry.add('handouts.update', {
    input: z.object({
      id: z.number().int().positive(),
      name: z.string().min(1).max(120).optional(),
      gradeId: z.number().int().positive().optional(),
      categoryId: z.number().int().positive().optional(),
      priceCents: z.number().int().min(0).optional(),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      const { id, ...changes } = input;
      updateHandout(ctx.db, ctx.user!, id, changes, ctx.now());
      return { updated: true };
    },
  });

  registry.add('handouts.setActive', {
    input: z.object({ id: z.number().int().positive(), active: z.boolean() }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      setHandoutActive(ctx.db, ctx.user!, input.id, input.active, ctx.now());
      return { ok: true };
    },
  });

  registry.add('handouts.createCategory', {
    input: z.object({ name: z.string().min(1).max(60) }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => createHandoutCategory(ctx.db, ctx.user!, input.name, ctx.now()),
  });

  registry.add('handouts.setCategoryActive', {
    input: z.object({ id: z.number().int().positive(), active: z.boolean() }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      setHandoutCategoryActive(ctx.db, ctx.user!, input.id, input.active, ctx.now());
      return { ok: true };
    },
  });

  registry.add('handouts.operations', {
    input: z.object({
      gradeId: z.number().int().positive().optional(),
      action: z.enum(['reserve', 'pay', 'deliver']).optional(),
      status: z.enum(['reserved', 'paid', 'delivered', 'cancelled']).optional(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      q: z.string().max(120).optional(),
      page: z.number().int().min(1).optional(),
      pageSize: z.number().int().min(1).max(200).optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx, input) => {
      const result = listHandoutOperations(ctx.db, ctx.settings, input ?? {});
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return {
        ...result,
        items: result.items.map((o) => ({ ...o, amountCents: money ? o.amountCents : 0 })),
      };
    },
  });

  registry.add('handouts.operation', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx, input) => {
      const row = getHandoutOperation(ctx.db, input.id);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      const redact = (item: typeof row) => ({
        ...item,
        amountCents: money ? item.amountCents : 0,
        timeline: item.timeline.map((t) => ({ ...t, amountCents: money ? t.amountCents : 0 })),
      });
      return redact(row);
    },
  });

  registry.add('handouts.reserve', {
    input: z.object({ studentId: z.number().int().positive(), handoutId: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'handouts.reserve',
    write: true,
    handler: (ctx, input) => {
      const result = reserveHandout(ctx.db, ctx.settings, ctx.user!, input.studentId, input.handoutId, ctx.now());
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return { ...result, amountCents: money ? result.amountCents : 0 };
    },
  });

  registry.add('handouts.mode', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx) => {
      const mode = reservationMode(ctx.settings);
      // Deposit configuration is money configuration: never expose it without money_view.
      if (!hasPermission(ctx.db, ctx.user, 'money_view')) {
        return { mode, depositType: null, depositPercent: null, depositFixedCents: null };
      }
      return {
        mode,
        depositType: ctx.settings.getString('handouts.depositType'),
        depositPercent: ctx.settings.getNumber('handouts.depositPercent'),
        depositFixedCents: ctx.settings.getNumber('handouts.depositFixedCents'),
      };
    },
  });

  registry.add('handouts.state', {
    input: z.object({ studentId: z.number().int().positive(), handoutId: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx, input) => {
      const info = handoutStateInfo(ctx.db, ctx.settings, input.studentId, input.handoutId);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return money
        ? info
        : { ...info, priceCents: 0, paidCents: 0, remainingCents: 0, depositCents: 0 };
    },
  });

  registry.add('handouts.cancel', {
    input: z.object({
      studentId: z.number().int().positive(),
      handoutId: z.number().int().positive(),
      reason: z.string().min(3).max(500),
    }),
    output: unknownOutput,
    permission: 'payments.cancel',
    write: true,
    handler: (ctx, input) =>
      cancelHandoutReservation(ctx.db, ctx.user!, input.studentId, input.handoutId, input.reason, ctx.now()),
  });

  registry.add('handouts.pay', {
    input: z.object({
      studentId: z.number().int().positive(),
      handoutId: z.number().int().positive(),
      customAmountCents: z.number().int().min(0).optional(),
    }),
    output: unknownOutput,
    permission: 'handouts.pay',
    write: true,
    handler: (ctx, input) => {
      if (input.customAmountCents != null && !hasPermission(ctx.db, ctx.user, 'custom_amount')) {
        throw new Error('FORBIDDEN:custom_amount');
      }
      const result = payHandout(ctx.db, ctx.user!, input.studentId, input.handoutId, ctx.now(), input.customAmountCents);
      const money = hasPermission(ctx.db, ctx.user, 'money_view');
      return { ...result, amountCents: money ? result.amountCents : 0 };
    },
  });

  registry.add('handouts.deliver', {
    input: z.object({ studentId: z.number().int().positive(), handoutId: z.number().int().positive() }),
    output: unknownOutput,
    permission: 'handouts.deliver',
    write: true,
    handler: (ctx, input) => ({
      id: deliverHandout(ctx.db, ctx.settings, ctx.user!, input.studentId, input.handoutId, ctx.now()),
    }),
  });

  registry.add('handouts.stats', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'page.handouts',
    handler: (ctx) => handoutStats(ctx.db),
  });

  registry.add('exams.list', {
    input: z.object({
      kind: z.enum(['exam', 'daily', 'weekly']).optional(),
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().optional(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.exams',
    // Defaults to exams: this channel is the exams screen and the filters that
    // list assessments; follow-ups have their own channel.
    handler: (ctx, input) => listExams(ctx.db, { ...(input ?? {}), kind: input?.kind ?? 'exam' }),
  });

  registry.add('exams.get', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.exams',
    handler: (ctx, input) => getExam(ctx.db, input.id),
  });

  registry.add('exams.roster', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.exams',
    handler: (ctx, input) => examRoster(ctx.db, input.id),
  });

  registry.add('exams.create', {
    input: z.object({
      name: z.string().min(1).max(120),
      gradeId: z.number().int().positive(),
      groupId: z.number().int().positive().nullable().optional(),
      maxDegree: z.number().positive().max(1000),
      passDegree: z.number().min(0).max(1000).nullable().optional(),
      date: dateOnly,
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
    }),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => createExam(ctx.db, ctx.user!, input, ctx.now()),
  });

  registry.add('exams.enterScore', {
    input: z.object({
      examId: z.number().int().positive(),
      code: z.number().int().positive().optional(),
      studentId: z.number().int().positive().optional(),
      degree: z.number().min(0),
    }),
    output: unknownOutput,
    permission: 'exams.enter',
    write: true,
    handler: (ctx, input) => {
      const canEdit = hasPermission(ctx.db, ctx.user, 'exams.edit');
      return enterExamScore(
        ctx.db,
        ctx.user!,
        input.examId,
        { code: input.code, studentId: input.studentId },
        input.degree,
        ctx.now(),
        canEdit,
      );
    },
  });

  registry.add('exams.recent', {
    input: z.object({ examId: z.number().int().positive(), limit: z.number().int().min(1).max(50).optional() }),
    output: unknownOutput,
    permission: 'page.exams',
    handler: (ctx, input) => recentExamScores(ctx.db, input.examId, input.limit ?? 8),
  });

  registry.add('exams.summary', {
    input: idInput,
    output: unknownOutput,
    permission: 'page.exams',
    handler: (ctx, input) => examSummary(ctx.db, input.id),
  });

  registry.add('exams.studentHistory', {
    input: z.object({
      id: z.number().int().positive(),
      kind: z.enum(['exam', 'daily', 'weekly']).optional(),
    }),
    output: unknownOutput,
    permission: 'page.exams',
    handler: (ctx, input) => examStudentHistory(ctx.db, input.id, 12, input.kind ?? 'exam'),
  });

  // ── Follow-ups ────────────────────────────────────────────────────────────
  // Same table and same domain function as exams; these channels exist only so
  // each action has its own permission key and audit action. Every read is
  // narrowed to a follow-up (`getFollowup`) so `followups.view` can never read
  // an exam the user is not allowed to open.
  const followupKind = z.enum(['daily', 'weekly']);

  registry.add('followups.list', {
    input: z.object({
      kind: followupKind,
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().optional(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
    }),
    output: unknownOutput,
    permission: 'followups.view',
    handler: (ctx, input) => listExams(ctx.db, input),
  });

  registry.add('followups.create', {
    input: z.object({
      kind: followupKind,
      name: z.string().min(1).max(120),
      gradeId: z.number().int().positive(),
      groupId: z.number().int().positive().nullable().optional(),
      maxDegree: z.number().positive().max(1000),
      passDegree: z.number().min(0).max(1000).nullable().optional(),
      date: dateOnly,
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
    }),
    output: unknownOutput,
    permission: 'followups.create',
    write: true,
    handler: (ctx, input) => createExam(ctx.db, ctx.user!, input, ctx.now()),
  });

  registry.add('followups.roster', {
    input: idInput,
    output: unknownOutput,
    permission: 'followups.view',
    handler: (ctx, input) => {
      getFollowup(ctx.db, input.id);
      return examRoster(ctx.db, input.id);
    },
  });

  registry.add('followups.enterScore', {
    input: z.object({
      examId: z.number().int().positive(),
      code: z.number().int().positive().optional(),
      studentId: z.number().int().positive().optional(),
      degree: z.number().min(0),
    }),
    output: unknownOutput,
    permission: 'followups.enter',
    write: true,
    handler: (ctx, input) => {
      getFollowup(ctx.db, input.examId);
      const canEdit = hasPermission(ctx.db, ctx.user, 'followups.edit');
      return enterExamScore(
        ctx.db,
        ctx.user!,
        input.examId,
        { code: input.code, studentId: input.studentId },
        input.degree,
        ctx.now(),
        canEdit,
      );
    },
  });

  registry.add('followups.recent', {
    input: z.object({ examId: z.number().int().positive(), limit: z.number().int().min(1).max(50).optional() }),
    output: unknownOutput,
    permission: 'followups.view',
    handler: (ctx, input) => {
      getFollowup(ctx.db, input.examId);
      return recentExamScores(ctx.db, input.examId, input.limit ?? 8);
    },
  });

  registry.add('followups.summary', {
    input: idInput,
    output: unknownOutput,
    permission: 'followups.view',
    handler: (ctx, input) => {
      getFollowup(ctx.db, input.id);
      return examSummary(ctx.db, input.id);
    },
  });

  registry.add('followups.studentHistory', {
    input: z.object({ id: z.number().int().positive(), kind: followupKind }),
    output: unknownOutput,
    permission: 'followups.view',
    handler: (ctx, input) => examStudentHistory(ctx.db, input.id, 12, input.kind),
  });
}
