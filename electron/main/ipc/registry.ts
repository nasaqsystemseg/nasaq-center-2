import type { z } from 'zod';
import type { DB } from '../db/connection';
import type { AuthService } from '../services/auth';
import type { SettingsService } from '../services/settings';
import type { LicenseService } from '../license/service';
import type { SessionUser } from '../services/permissions';
import { hasPermission } from '../services/permissions';
import type { PermissionKey } from '../../../shared/permissions';
import { isWithinWorkWindow } from '../../../shared/domain/time';
import { failure, success, type Envelope } from './errors';

export interface AppPaths {
  userData: string;
  dbFile: string;
  backupsDir: string;
  logsDir: string;
  keyFile: string;
  recoveryFile: string;
  exportsDir: string;
  tempDir: string;
}

export interface AppDeps {
  db: DB;
  auth: AuthService;
  settings: SettingsService;
  license: LicenseService;
  paths: AppPaths;
  /** SQLCipher key, used to open backup snapshots read-only for preview/verification. */
  dbKey: string;
  now: () => Date;
  broadcast: (event: string, payload: unknown) => void;
  version: string;
  /** Present only on the first run, so the setup screen can show it exactly once. */
  recoveryKey: string | null;
  /** Observes successful writes (analytics refresh, broadcasts); never fails the write. */
  afterWrite?: (channel: string, input: unknown) => void;
  /** Releases anything bound to the current connection before the soak run swaps it. */
  onRestart?: () => void;
}

export interface HandlerCtx extends AppDeps {
  user: SessionUser | null;
}

export interface ChannelDef<I, O> {
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  permission?: PermissionKey;
  public?: boolean;
  write?: boolean;
  /** Allowed even in read-only license mode (backup/export/license). */
  readOnlyAllowed?: boolean;
  /** Async handlers that need their own transaction (backup before delete, password re-check). */
  manualTransaction?: boolean;
  handler: (ctx: HandlerCtx, input: I) => O | Promise<O>;
}

type AnyChannel = ChannelDef<unknown, unknown>;

export class IpcRegistry {
  private readonly channels = new Map<string, AnyChannel>();

  constructor(private readonly deps: AppDeps) {}

  add<I, O>(name: string, def: ChannelDef<I, O>): void {
    if (this.channels.has(name)) throw new Error(`DUPLICATE_CHANNEL:${name}`);
    if (!def.public && !def.permission) throw new Error(`MISSING_PERMISSION:${name}`);
    this.channels.set(name, def as AnyChannel);
  }

  has(name: string): boolean {
    return this.channels.has(name);
  }

  list(): string[] {
    return [...this.channels.keys()].sort();
  }

  private assertGlobalGates(name: string, def: AnyChannel): void {
    const license = this.deps.license.status();
    if (license.status === 'not_activated') {
      if (!def.public && !name.startsWith('license.') && !name.startsWith('auth.')) {
        throw new Error('NOT_ACTIVATED');
      }
    }
    if (license.readOnly && def.write && !def.readOnlyAllowed) {
      throw new Error('LICENSE_READ_ONLY');
    }
    if (license.status === 'invalid' && def.write && !def.readOnlyAllowed) {
      throw new Error('LICENSE_READ_ONLY');
    }
  }

  /**
   * `general.preventWorkAfterClose`: secretaries cannot write outside the
   * center's work window. An admin keeps working, and a secretary can unlock a
   * single action with an admin password through `auth.unlockAfterHours`.
   */
  private assertWorkWindow(def: AnyChannel): void {
    if (!def.write) return;
    if (!this.deps.settings.getBool('general.preventWorkAfterClose')) return;
    const user = this.deps.auth.current;
    if (!user || user.role === 'admin') return;
    if (this.deps.auth.isAfterHoursUnlocked()) return;
    const now = this.deps.now();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const start = this.deps.settings.getString('center.workStart');
    const end = this.deps.settings.getString('center.workEnd');
    if (!isWithinWorkWindow(minutes, start, end)) throw new Error('AFTER_HOURS');
  }

  async invoke(name: string, raw: unknown): Promise<Envelope<unknown>> {
    const def = this.channels.get(name);
    if (!def) return failure('INVALID_CHANNEL');

    const auth = this.deps.auth;
    const publicAuthChannels = new Set([
      'auth.status',
      'auth.setup',
      'auth.loginAdmin',
      'auth.loginPin',
      'license.status',
      'license.activate',
      'app.bootstrap',
    ]);
    if (auth.locked && !publicAuthChannels.has(name) && name !== 'auth.unlockPin' && name !== 'auth.unlockAdmin' && name !== 'auth.logout') {
      return failure('LOCKED');
    }
    if (!def.public && !auth.current) return failure('NOT_AUTHENTICATED');
    if (def.permission && !hasPermission(this.deps.db, auth.current, def.permission)) {
      return failure('FORBIDDEN');
    }

    const parsed = def.input.safeParse(raw);
    if (!parsed.success) {
      console.warn(`[ipc] invalid input for ${name}:`, parsed.error.issues?.map((i) => i.message).join('; '));
      return failure('INVALID_INPUT');
    }

    try {
      this.assertGlobalGates(name, def);
      this.assertWorkWindow(def);
      const ctx: HandlerCtx = { ...this.deps, user: auth.current };
      const run = () => def.handler(ctx, parsed.data);
      const data = def.write && !def.manualTransaction ? this.deps.db.transaction(run)() : await run();
      const checked = def.output.safeParse(data);
      if (!checked.success) {
        console.error(`[ipc] invalid output for ${name}:`, checked.error.issues?.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
        return failure('INTERNAL');
      }
      if (def.write) {
        try {
          this.deps.afterWrite?.(name, parsed.data);
        } catch (hookError) {
          console.error(`[ipc] afterWrite hook failed for ${name}:`, hookError);
        }
        // The registry owns "this was a write"; the renderer must not have to
        // guess it from the channel name (B-030).
        try {
          this.deps.broadcast('data:changed', { channel: name });
        } catch (broadcastError) {
          console.error(`[ipc] data:changed broadcast failed for ${name}:`, broadcastError);
        }
      }
      auth.touch();
      return success(checked.data);
    } catch (error) {
      const code = (error instanceof Error ? error.message.split(':')[0] : undefined) ?? 'INTERNAL';
      if (code === 'INTERNAL' || !/^[A-Z_]+$/.test(code)) {
        console.error(`[ipc] ${name} failed:`, error);
        return failure('INTERNAL');
      }
      console.warn(`[ipc] ${name} rejected: ${code}`);
      return failure(code);
    }
  }
}
