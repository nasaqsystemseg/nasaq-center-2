import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { listUsers, createUser, updateUser, resetPin, resetPassword } from '../services/users';
import { permissionMatrix } from '../services/permissions';

export function registerUserHandlers(registry: IpcRegistry): void {
  registry.add('users.list', {
    input: z.unknown().optional(),
    output: z.unknown(),
    permission: 'users.manage',
    handler: (ctx) => listUsers(ctx.db),
  });

  registry.add('users.matrix', {
    input: z.object({ userId: z.number().int().positive() }),
    output: z.unknown(),
    permission: 'users.manage',
    handler: (ctx, input) => {
      const row = ctx.db.prepare('SELECT id, username, display_name AS displayName, role FROM users WHERE id=?').get(input.userId) as
        | { id: number; username: string; displayName: string; role: 'admin' | 'secretary' }
        | undefined;
      if (!row) throw new Error('NOT_FOUND:user');
      return permissionMatrix(ctx.db, row);
    },
  });

  registry.add('users.create', {
    input: z.object({
      username: z.string().min(3).max(40),
      displayName: z.string().min(2).max(120),
      role: z.enum(['admin', 'secretary']),
      password: z.string().min(6).max(200).optional(),
      pin: z.string().min(4).max(6).optional(),
      pinLength: z.number().int().min(4).max(6).optional(),
      permissions: z.array(z.string()).optional(),
    }),
    output: z.unknown(),
    permission: 'users.manage',
    handler: async (ctx, input) => {
      if (!ctx.user) throw new Error('NOT_AUTHENTICATED');
      return createUser(ctx.db, ctx.user, input, ctx.now());
    },
  });

  registry.add('users.update', {
    input: z.object({
      id: z.number().int().positive(),
      displayName: z.string().min(2).max(120).optional(),
      status: z.enum(['active', 'disabled']).optional(),
      permissions: z.array(z.string()).optional(),
    }),
    output: z.unknown(),
    permission: 'users.manage',
    write: true,
    handler: (ctx, input) => {
      if (!ctx.user) throw new Error('NOT_AUTHENTICATED');
      updateUser(ctx.db, ctx.user, input.id, input, ctx.now());
      return { updated: true };
    },
  });

  registry.add('users.resetPin', {
    input: z.object({ id: z.number().int().positive(), pin: z.string().min(4).max(6) }),
    output: z.unknown(),
    permission: 'users.manage',
    handler: async (ctx, input) => {
      if (!ctx.user) throw new Error('NOT_AUTHENTICATED');
      await resetPin(ctx.db, ctx.user, input.id, input.pin, ctx.now());
      return { updated: true };
    },
  });

  registry.add('users.resetPassword', {
    input: z.object({ id: z.number().int().positive(), password: z.string().min(6).max(200) }),
    output: z.unknown(),
    permission: 'users.manage',
    handler: async (ctx, input) => {
      if (!ctx.user) throw new Error('NOT_AUTHENTICATED');
      await resetPassword(ctx.db, ctx.user, input.id, input.password, ctx.now());
      return { updated: true };
    },
  });
}
