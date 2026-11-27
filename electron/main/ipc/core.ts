import { z } from 'zod';
import type { IpcRegistry, HandlerCtx } from './registry';
import { listLogs } from '../services/logs';
import { readLogoDataUrl } from '../services/logo';
import { effectivePermissions, hasPermission } from '../services/permissions';
import type { LicenseState } from '../license/service';

export interface PublicLicense {
  status: LicenseState['status'];
  failure?: LicenseState['failure'];
  deviceId: string;
  deviceIdFormatted: string;
  activatedAt: string | null;
  issuedAt?: string;
  expiresAt?: string;
  graceEndsAt?: string;
  daysLeft?: number;
  graceDaysLeft?: number;
  readOnly: boolean;
}

export function publicLicense(state: LicenseState): PublicLicense {
  return {
    status: state.status,
    failure: state.failure,
    deviceId: state.deviceId,
    deviceIdFormatted: state.deviceIdFormatted,
    activatedAt: state.activatedAt,
    issuedAt: state.issuedAt,
    expiresAt: state.expiresAt,
    graceEndsAt: state.graceEndsAt,
    daysLeft: state.daysLeft,
    graceDaysLeft: state.graceDaysLeft,
    readOnly: state.readOnly,
  };
}

export function buildBootstrap(ctx: HandlerCtx): Record<string, unknown> {
  const auth = ctx.auth.status();
  const license = publicLicense(ctx.license.status());
  const permissions = ctx.user ? effectivePermissions(ctx.db, ctx.user) : [];
  const settings = ctx.settings.getAll();
  const safeSettings: Record<string, unknown> = ctx.user
    ? settings
    : Object.fromEntries(
        Object.entries(settings).filter(([key]) =>
          key.startsWith('theme.') || key.startsWith('center.') || key.startsWith('general.') || key.startsWith('system.'),
        ),
      );
  return {
    version: ctx.version,
    auth,
    license,
    settings: safeSettings,
    // Printed cards and report/export headers use this; the stored value is
    // only a file name inside the profile folder.
    logoDataUrl: readLogoDataUrl(ctx.paths.userData, String(safeSettings['center.logoPath'] ?? '')),
    permissions,
    deviceId: license.deviceIdFormatted,
    needsSetup: auth.needsSetup,
    user: ctx.user,
  };
}

const emptyInput = z.unknown().optional();

export function registerCoreHandlers(registry: IpcRegistry): void {
  registry.add('app.bootstrap', {
    input: emptyInput,
    output: z.unknown(),
    public: true,
    handler: (ctx) => buildBootstrap(ctx),
  });

  registry.add('auth.status', {
    input: emptyInput,
    output: z.unknown(),
    public: true,
    handler: (ctx) => buildBootstrap(ctx),
  });

  registry.add('auth.setup', {
    input: z.object({
      username: z.string().min(3).max(40),
      password: z.string().min(6).max(200),
      displayName: z.string().min(2).max(120),
      centerName: z.string().min(2).max(120).optional(),
    }),
    output: z.unknown(),
    public: true,
    handler: async (ctx, input) => {
      if (!ctx.auth.needsSetup()) throw new Error('SETUP_ALREADY_DONE');
      const user = await ctx.auth.createFirstAdmin(input);
      if (input.centerName) {
        ctx.settings.update({ 'center.name': input.centerName.trim() }, user.id);
      }
      // Deliberately no auth:changed broadcast: it would unmount the setup
      // screen before it can show the one-time recovery key.
      return { ...buildBootstrap({ ...ctx, user }), recoveryKey: ctx.recoveryKey };
    },
  });

  registry.add('auth.loginAdmin', {
    input: z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200) }),
    output: z.unknown(),
    public: true,
    handler: async (ctx, input) => {
      await ctx.auth.loginAdmin(input.username, input.password);
      ctx.broadcast('auth:changed', { user: ctx.auth.current });
      return buildBootstrap({ ...ctx, user: ctx.auth.current });
    },
  });

  registry.add('auth.loginPin', {
    input: z.object({ pin: z.string().min(4).max(6) }),
    output: z.unknown(),
    public: true,
    handler: async (ctx, input) => {
      await ctx.auth.loginPin(input.pin);
      ctx.broadcast('auth:changed', { user: ctx.auth.current });
      return buildBootstrap({ ...ctx, user: ctx.auth.current });
    },
  });

  registry.add('auth.unlockPin', {
    input: z.object({ pin: z.string().min(4).max(6) }),
    output: z.unknown(),
    public: true,
    handler: async (ctx, input) => {
      await ctx.auth.unlockWithPin(input.pin);
      ctx.broadcast('auth:unlocked', {});
      return buildBootstrap({ ...ctx, user: ctx.auth.current });
    },
  });

  registry.add('auth.unlockAdmin', {
    input: z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200) }),
    output: z.unknown(),
    public: true,
    handler: async (ctx, input) => {
      await ctx.auth.unlockWithAdmin(input.username, input.password);
      ctx.broadcast('auth:unlocked', {});
      return buildBootstrap({ ...ctx, user: ctx.auth.current });
    },
  });

  registry.add('auth.logout', {
    input: emptyInput,
    output: z.unknown(),
    public: true,
    handler: (ctx) => {
      ctx.auth.logout();
      ctx.broadcast('auth:changed', { user: null });
      return buildBootstrap({ ...ctx, user: null });
    },
  });

  // A secretary outside the work window (general.preventWorkAfterClose) can
  // unlock one action with an admin password; the unlock lives 15 minutes in
  // memory and is never persisted.
  registry.add('auth.unlockAfterHours', {
    input: z.object({ password: z.string().min(1).max(200) }),
    output: z.object({ unlocked: z.boolean() }),
    // Any signed-in user can request the unlock; the admin password is the gate.
    permission: 'page.dashboard',
    handler: async (ctx, input) => {
      const unlocked = await ctx.auth.unlockAfterHours(input.password);
      if (!unlocked) throw new Error('INVALID_CREDENTIALS');
      return { unlocked: true };
    },
  });

  registry.add('auth.lock', {
    input: emptyInput,
    output: z.unknown(),
    public: true,
    handler: (ctx) => {
      ctx.auth.lock();
      ctx.broadcast('auth:locked', {});
      return ctx.auth.status();
    },
  });

  registry.add('license.status', {
    input: emptyInput,
    output: z.unknown(),
    public: true,
    handler: (ctx) => publicLicense(ctx.license.status()),
  });

  registry.add('license.get', {
    input: emptyInput,
    output: z.unknown(),
    public: true,
    handler: (ctx) => {
      if (ctx.user && !hasPermission(ctx.db, ctx.user, 'license.manage')) throw new Error('FORBIDDEN:license.manage');
      return ctx.license.status();
    },
  });

  registry.add('license.activate', {
    input: z.object({ key: z.string().min(10).max(4000) }),
    output: z.unknown(),
    public: true,
    readOnlyAllowed: true,
    handler: (ctx, input) => {
      const current = ctx.license.status();
      if (current.status !== 'not_activated' && !hasPermission(ctx.db, ctx.user, 'license.manage')) {
        throw new Error('FORBIDDEN:license.manage');
      }
      const state = ctx.license.activate(input.key, ctx.user?.id ?? null);
      ctx.broadcast('license:changed', publicLicense(state));
      return publicLicense(state);
    },
  });

  registry.add('settings.get', {
    input: emptyInput,
    output: z.unknown(),
    permission: 'page.settings',
    handler: (ctx) => ctx.settings.getAll(),
  });

  registry.add('settings.update', {
    input: z.object({ values: z.record(z.string(), z.unknown()) }),
    output: z.unknown(),
    permission: 'settings.manage',
    write: true,
    handler: (ctx, input) => {
      const result = ctx.settings.update(input.values, ctx.user?.id ?? null);
      ctx.broadcast('settings:changed', input.values);
      return result;
    },
  });

  registry.add('settings.reset', {
    input: emptyInput,
    output: z.unknown(),
    permission: 'settings.manage',
    write: true,
    handler: (ctx) => {
      ctx.settings.reset(ctx.user?.id ?? null);
      ctx.broadcast('settings:changed', ctx.settings.getAll());
      return ctx.settings.getAll();
    },
  });

  registry.add('logs.list', {
    input: z
      .object({
        limit: z.number().int().min(1).max(500).optional(),
        offset: z.number().int().min(0).optional(),
        entity: z.string().max(60).optional(),
        entityId: z.string().max(60).optional(),
      })
      .optional(),
    output: z.unknown(),
    permission: 'settings.manage',
    handler: (ctx, input) => listLogs(ctx.db, input ?? {}),
  });
}
