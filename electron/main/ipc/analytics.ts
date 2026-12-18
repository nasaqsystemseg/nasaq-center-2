import { z } from 'zod';
import { app } from 'electron';
import type { IpcRegistry } from './registry';
import { hasPermission } from '../services/permissions';
import { dashboardData, listAlerts, markAlertsRead } from '../services/dashboard';
import { archiveDays, dayDetail, archiveMonthSummary } from '../services/archive';
import { performanceData, performanceStudents, compareGroups, recomputeAnalytics, groupDetail, type PerformanceStudentSort } from '../services/analytics';
import { reportData, reportDrilldown, type DrilldownKind } from '../services/reports';
import { systemInfo, listBackups, createBackup, restoreBackup, deleteBackupFile, cleanupTemp, previewBackup, resetOperationalData, backupLocation, pruneBackups } from '../services/system';
import { dateOnly, monthKey, unknownOutput } from './shared';
import { addDays, todayDateOnly } from '@shared/domain/time';

export function registerAnalyticsHandlers(registry: IpcRegistry): void {
  registry.add('dashboard.get', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'page.dashboard',
    handler: (ctx) => dashboardData(ctx.db, ctx.settings, ctx.now(), hasPermission(ctx.db, ctx.user, 'money_view')),
  });

  registry.add('alerts.list', {
    input: z
      .object({
        limit: z.number().int().min(1).max(200).optional(),
        // Filtering happens before the page is cut, so a tab can never hide
        // its own rows behind another type's volume.
        type: z.enum(['payment', 'absence', 'handout', 'group', 'info']).optional(),
        priority: z.enum(['high', 'followup', 'info']).optional(),
      })
      .optional(),
    output: unknownOutput,
    permission: 'page.dashboard',
    handler: (ctx, input) =>
      listAlerts(
        ctx.db,
        ctx.settings,
        ctx.now(),
        input?.limit ?? 100,
        hasPermission(ctx.db, ctx.user, 'money_view'),
        ctx.user?.id ?? null,
        { type: input?.type, priority: input?.priority },
      ),
  });

  // Dismissing is UI state, not business data: no log row, and it stays
  // possible in read-only license mode (nothing about the centre changes).
  registry.add('alerts.markRead', {
    input: z.object({ ids: z.array(z.string().min(1).max(120)).max(2000).optional(), all: z.boolean().optional() }),
    output: unknownOutput,
    permission: 'page.dashboard',
    handler: (ctx, input) => {
      if (!ctx.user) throw new Error('NOT_AUTHENTICATED');
      return markAlertsRead(ctx.db, ctx.settings, ctx.user.id, input, ctx.now());
    },
  });

  registry.add('archive.days', {
    input: z.object({ month: monthKey }),
    output: unknownOutput,
    permission: 'page.archive',
    handler: (ctx, input) => ({
      days: archiveDays(ctx.db, input.month, ctx.now()),
      summary: archiveMonthSummary(ctx.db, input.month),
    }),
  });

  registry.add('archive.day', {
    input: z.object({ date: dateOnly }),
    output: unknownOutput,
    permission: 'page.archive',
    handler: (ctx, input) => dayDetail(ctx.db, ctx.settings, input.date),
  });

  registry.add('performance.data', {
    input: z.object({
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().optional(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      examId: z.number().int().positive().optional(),
      studentStatus: z.enum(['active', 'paused', 'all']).optional(),
      risk: z.enum(['green', 'yellow', 'red', 'all']).optional(),
      omitStudents: z.boolean().optional(),
    }).optional(),
    output: unknownOutput,
    permission: 'page.performance',
    handler: (ctx, input) => {
      const data = performanceData(
        ctx.db,
        ctx.settings,
        ctx.now(),
        input ?? {},
        hasPermission(ctx.db, ctx.user, 'money_view'),
        { omitStudents: input?.omitStudents },
      );
      if (hasPermission(ctx.db, ctx.user, 'money_view')) return data;
      return { ...data, kpis: { ...data.kpis, revenueCents: null, deltas: { ...data.kpis.deltas, revenueCents: null } } };
    },
  });

  registry.add('performance.students', {
    input: z.object({
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().optional(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
      examId: z.number().int().positive().optional(),
      studentStatus: z.enum(['active', 'paused', 'all']).optional(),
      risk: z.enum(['green', 'yellow', 'red', 'all']).optional(),
      search: z.string().max(120).optional(),
      minAbsent: z.number().int().min(0).max(1000).optional(),
      maxDegree: z.number().min(0).max(100).optional(),
      sort: z
        .enum(['score-desc', 'score-asc', 'degree-desc', 'degree-asc', 'attendance-desc', 'attendance-asc', 'improve-desc'])
        .optional(),
      page: z.number().int().min(1).optional(),
      pageSize: z.number().int().min(1).max(500).optional(),
    }),
    output: unknownOutput,
    permission: 'page.performance',
    handler: (ctx, input) => {
      const { search, sort, page, pageSize, ...filters } = input;
      return performanceStudents(ctx.db, ctx.settings, ctx.now(), filters, {
        search,
        sort: sort as PerformanceStudentSort | undefined,
        page,
        pageSize,
      });
    },
  });

  registry.add('performance.groupDetail', {
    input: z.object({
      groupId: z.number().int().positive(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
    }),
    output: unknownOutput,
    permission: 'page.performance',
    handler: (ctx, input) => groupDetail(ctx.db, ctx.settings, ctx.now(), input.groupId, input.from, input.to),
  });

  registry.add('performance.compare', {
    input: z.object({
      groupA: z.number().int().positive(),
      groupB: z.number().int().positive(),
      from: dateOnly.optional(),
      to: dateOnly.optional(),
    }),
    output: unknownOutput,
    permission: 'page.performance',
    handler: (ctx, input) => {
      const to = input.to ?? todayDateOnly(ctx.now());
      const from = input.from ?? addDays(to, -29);
      return compareGroups(ctx.db, ctx.settings, ctx.now(), from, to, input.groupA, input.groupB);
    },
  });

  registry.add('performance.recompute', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'settings.manage',
    write: true,
    handler: (ctx) => recomputeAnalytics(ctx.db, ctx.settings, ctx.user!, ctx.now()),
  });

  registry.add('reports.data', {
    input: z.object({
      month: monthKey,
      compareMonth: monthKey.optional(),
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().optional(),
      compare: z.boolean().optional(),
    }),
    output: unknownOutput,
    permission: 'reports.view',
    handler: (ctx, input) => {
      const data = reportData(ctx.db, ctx.settings, input, hasPermission(ctx.db, ctx.user, 'money_view'), ctx.now());
      if (hasPermission(ctx.db, ctx.user, 'money_view')) return data;
      return {
        ...data,
        financial: {
          ...data.financial,
          current: { ...data.financial.current, revenue: 0, subscriptionRevenue: 0, handoutRevenue: 0, expenses: 0, profit: 0 },
          previous: data.financial.previous
            ? { ...data.financial.previous, revenue: 0, subscriptionRevenue: 0, handoutRevenue: 0, expenses: 0, profit: 0 }
            : null,
          growth: null,
          rows: data.financial.rows.map((r) => ({ ...r, amountCents: 0 })),
        },
        summary: { ...data.summary, revenue: 0, expenses: 0, net: 0 },
        // Money fields never reach a user without `money_view`.
        receivables: {
          ...data.receivables,
          totalDueCents: 0,
          topDebtors: data.receivables.topDebtors.map((row) => ({ ...row, amountCents: 0 })),
        },
      };
    },
  });

  const drilldownKind = z.enum([
    'revenue',
    'expenses',
    'profit',
    'attendance-present',
    'attendance-absent',
    'students-all',
    'students-new',
    'students-paused',
    'handouts-reserved',
    'handouts-paid',
    'handouts-delivered',
    'handouts-operations',
    'exam-scores',
    'followup-scores',
    'receivables',
  ]);
  const moneyKinds: DrilldownKind[] = [
    'revenue',
    'expenses',
    'profit',
    'handouts-reserved',
    'handouts-paid',
    'handouts-delivered',
    'handouts-operations',
    'receivables',
  ];

  registry.add('reports.drilldown', {
    input: z.object({
      month: monthKey,
      kind: drilldownKind,
      examId: z.number().int().positive().optional(),
      gradeId: z.number().int().positive().optional(),
      groupId: z.number().int().positive().optional(),
    }),
    output: unknownOutput,
    permission: 'reports.view',
    handler: (ctx, input) => {
      const result = reportDrilldown(ctx.db, ctx.settings, input, ctx.now());
      if (hasPermission(ctx.db, ctx.user, 'money_view') || !moneyKinds.includes(input.kind)) return result;
      // Money never reaches a user without `money_view`.
      return { ...result, rows: result.rows.map((row) => ({ ...row, amountCents: row.amountCents == null ? null : 0 })) };
    },
  });

  registry.add('system.info', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'system.view',
    handler: (ctx) => systemInfo(ctx.db, ctx.paths, ctx.version, ctx.license, ctx.now()),
  });

  registry.add('backup.list', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'backup.manage',
    handler: (ctx) => listBackups(ctx.db, ctx.paths),
  });

  registry.add('backup.info', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'backup.manage',
    handler: (ctx) => {
      const settings = ctx.settings.getAll();
      const location = backupLocation(String(settings['backup.location'] ?? ''), ctx.paths);
      return {
        ...location,
        retention: Number(settings['backup.retention'] ?? 14),
        dailyEnabled: settings['backup.dailyEnabled'] !== false,
        dailyTime: String(settings['backup.dailyTime'] ?? '22:00'),
        lastRunAt: String(settings['backup.lastRunAt'] ?? ''),
        lastStatus: String(settings['backup.lastStatus'] ?? ''),
      };
    },
  });

  registry.add('backup.create', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'backup.manage',
    readOnlyAllowed: true,
    handler: async (ctx) => {
      const settings = ctx.settings.getAll();
      const location = backupLocation(String(settings['backup.location'] ?? ''), ctx.paths);
      const entry = await createBackup(ctx.db, ctx.paths, ctx.user, ctx.now(), { dir: location.dir, key: ctx.dbKey });
      const pruned = pruneBackups(ctx.db, Number(settings['backup.retention'] ?? 14));
      ctx.settings.update(
        { 'backup.lastRunAt': entry.at, 'backup.lastStatus': entry.integrityOk ? 'success' : 'integrity_failed' },
        ctx.user?.id ?? null,
      );
      ctx.broadcast('backup:created', entry);
      return { ...entry, pruned, location };
    },
  });

  registry.add('backup.preview', {
    input: z.object({ path: z.string().min(1).max(1000), recoveryKey: z.string().max(200).optional() }),
    output: unknownOutput,
    permission: 'backup.manage',
    readOnlyAllowed: true,
    handler: (ctx, input) => previewBackup(input.path, ctx.dbKey, input.recoveryKey),
  });

  registry.add('backup.restore', {
    input: z.object({
      path: z.string().min(1).max(1000),
      password: z.string().min(1).max(200),
      recoveryKey: z.string().max(200).optional(),
    }),
    output: unknownOutput,
    permission: 'backup.manage',
    write: true,
    manualTransaction: true,
    handler: async (ctx, input) => {
      if (!(await ctx.auth.verifyAdminPassword(ctx.user!.id, input.password))) throw new Error('INVALID_PASSWORD');
      const location = backupLocation(ctx.settings.getString('backup.location'), ctx.paths);
      return restoreBackup(ctx.db, ctx.paths, ctx.user!, input.path, ctx.now(), {
        dbKey: ctx.dbKey,
        dir: location.dir,
        recoveryKey: input.recoveryKey,
      });
    },
  });

  registry.add('backup.delete', {
    input: z.object({ path: z.string().min(1).max(1000) }),
    output: unknownOutput,
    permission: 'backup.manage',
    write: true,
    handler: (ctx, input) => {
      deleteBackupFile(ctx.db, ctx.user!, input.path, ctx.now());
      return { deleted: true };
    },
  });

  registry.add('data.reset', {
    input: z.object({
      password: z.string().min(1).max(200),
      confirmation: z.string().min(1).max(100),
    }),
    output: unknownOutput,
    permission: 'data.reset',
    write: true,
    manualTransaction: true,
    handler: async (ctx, input) => {
      if (input.confirmation.trim() !== 'تصفير البيانات') throw new Error('INVALID_CONFIRMATION');
      if (!(await ctx.auth.verifyAdminPassword(ctx.user!.id, input.password))) throw new Error('INVALID_PASSWORD');
      const location = backupLocation(ctx.settings.getString('backup.location'), ctx.paths);
      const result = await resetOperationalData(ctx.db, ctx.paths, ctx.user!, ctx.now(), { dir: location.dir, dbKey: ctx.dbKey });
      ctx.broadcast('data:reset', { backup: result.backup });
      return result;
    },
  });

  registry.add('system.cleanup', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'system.view',
    handler: (ctx) => cleanupTemp(ctx.paths, ctx.user!, ctx.now()),
  });

  registry.add('system.restart', {
    input: z.unknown().optional(),
    output: unknownOutput,
    permission: 'system.view',
    handler: () => {
      setTimeout(() => {
        app.relaunch();
        app.exit(0);
      }, 300);
      return { restarting: true };
    },
  });
}
