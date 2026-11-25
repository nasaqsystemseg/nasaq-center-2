import { z } from 'zod';
import { app } from 'electron';
import type { IpcRegistry } from './registry';
import { hasPermission } from '../services/permissions';
import { dashboardData, listAlerts } from '../services/dashboard';
import { archiveDays, dayDetail, archiveMonthSummary } from '../services/archive';
import { performanceData, compareGroups, recomputeAnalytics } from '../services/analytics';
import { reportData } from '../services/reports';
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
    input: z.object({ limit: z.number().int().min(1).max(200).optional() }).optional(),
    output: unknownOutput,
    permission: 'page.dashboard',
    handler: (ctx, input) =>
      listAlerts(ctx.db, ctx.settings, ctx.now(), input?.limit ?? 100, hasPermission(ctx.db, ctx.user, 'money_view')),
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
      );
      if (hasPermission(ctx.db, ctx.user, 'money_view')) return data;
      return { ...data, kpis: { ...data.kpis, revenueCents: null, deltas: { ...data.kpis.deltas, revenueCents: null } } };
    },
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
      const data = reportData(ctx.db, ctx.settings, input, hasPermission(ctx.db, ctx.user, 'money_view'));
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
      };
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
