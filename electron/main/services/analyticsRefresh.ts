import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import { refreshAnalytics, type AnalyticsRefreshResult, type AnalyticsScope } from './analytics';

/**
 * Debounced background refresh of the analytics tables (T-111, SPEC 5.8).
 *
 * A write that can change attendance/payment/exam aggregates notifies the
 * scheduler; the first notification starts a short timer and every further
 * notification inside the window is merged into the same run. When the timer
 * fires the affected students (and their groups) are recomputed in one
 * transaction. An unknown scope falls back to the full recompute, which stays
 * reachable from the UI as well.
 */
export const ANALYTICS_REFRESH_DELAY_MS = 3000;

/** Channels whose writes can change a stored analytics row. */
const RELEVANT_PREFIXES = [
  'attendance.',
  'payments.',
  'exemptions.',
  'exams.',
  'sessions.',
  'handouts.',
  'students.',
  'groups.',
  'grades.',
];

function isRelevant(channel: string): boolean {
  return (
    RELEVANT_PREFIXES.some((prefix) => channel.startsWith(prefix)) ||
    channel === 'settings.update' ||
    channel === 'data.reset' ||
    channel === 'backup.restore'
  );
}

/**
 * Map a successful write to the rows it can affect. Everything that cannot be
 * attributed to specific students (settings, restores, bulk day operations)
 * returns `{all:true}` so correctness never depends on a partial guess.
 */
export function resolveAnalyticsScope(db: DB, channel: string, input: unknown): AnalyticsScope | null {
  if (!isRelevant(channel)) return null;
  const payload = (input ?? {}) as Record<string, unknown>;
  const positive = (value: unknown): number | null =>
    typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
  const ids = new Set<number>();
  const add = (id: number | null | undefined): void => {
    if (id) ids.add(id);
  };

  add(positive(payload.studentId));
  if (Array.isArray(payload.studentIds)) for (const value of payload.studentIds) add(positive(value));

  const code = positive(payload.code);
  if (code) {
    // A code can exist in more than one grade; refresh every student that holds
    // it rather than guessing which one the write touched.
    const rows = db.prepare('SELECT id FROM students WHERE code=?').all(code) as { id: number }[];
    for (const row of rows) add(row.id);
  }

  // Edits/cancellations address an attendance row, not a student.
  if (channel.startsWith('attendance.') && positive(payload.id)) {
    const row = db.prepare('SELECT student_id AS studentId FROM attendances WHERE id=?').get(positive(payload.id)) as
      | { studentId: number }
      | undefined;
    add(row?.studentId);
  }

  // Session channels address the whole roster of the session's group.
  const sessionId = positive(payload.sessionId) ?? (channel.startsWith('sessions.') ? positive(payload.id) : null);
  if (sessionId) {
    const roster = db
      .prepare(
        `SELECT DISTINCT sga.student_id AS id
         FROM sessions se JOIN student_group_assignments sga ON sga.group_id=se.group_id AND sga.to_date IS NULL
         WHERE se.id=? AND se.group_id IS NOT NULL`,
      )
      .all(sessionId) as { id: number }[];
    for (const row of roster) add(row.id);
    const recorded = db.prepare('SELECT DISTINCT student_id AS id FROM attendances WHERE session_id=?').all(sessionId) as {
      id: number;
    }[];
    for (const row of recorded) add(row.id);
  }

  if (ids.size === 0) return { all: true };
  return { studentIds: [...ids] };
}

export interface AnalyticsRefreshOptions {
  db: DB;
  settings: SettingsService;
  now: () => Date;
  delayMs?: number;
  onResult?: (result: AnalyticsRefreshResult) => void;
  onError?: (error: unknown) => void;
}

export class AnalyticsRefreshScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly studentIds = new Set<number>();
  private all = false;
  private disposed = false;
  private lastResult: AnalyticsRefreshResult | null = null;

  constructor(private readonly options: AnalyticsRefreshOptions) {}

  get pendingCount(): number {
    return this.all ? -1 : this.studentIds.size;
  }

  get result(): AnalyticsRefreshResult | null {
    return this.lastResult;
  }

  /** Called after any successful write; irrelevant channels are ignored. */
  notifyFromWrite(channel: string, input: unknown): void {
    const scope = resolveAnalyticsScope(this.options.db, channel, input);
    if (scope) this.notify(scope);
  }

  notify(scope: AnalyticsScope): void {
    if (this.disposed) return;
    if (scope.all || !scope.studentIds?.length) {
      this.all = true;
    } else {
      for (const id of scope.studentIds) this.studentIds.add(id);
    }
    if (this.timer) return; // a pending run already covers this change
    const delay = this.options.delayMs ?? ANALYTICS_REFRESH_DELAY_MS;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, delay);
    this.timer.unref?.();
  }

  /** Runs the pending refresh now (tests, backup restore, app quit). */
  flush(): AnalyticsRefreshResult | null {
    if (!this.all && this.studentIds.size === 0) return null;
    const scope: AnalyticsScope = this.all ? { all: true } : { studentIds: [...this.studentIds] };
    this.all = false;
    this.studentIds.clear();
    try {
      const result = refreshAnalytics(this.options.db, this.options.settings, this.options.now(), scope, null);
      this.lastResult = result;
      this.options.onResult?.(result);
      return result;
    } catch (error) {
      // A background refresh must never take down the app or a finished write.
      console.error('[analytics] background refresh failed', error);
      this.options.onError?.(error);
      return null;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.studentIds.clear();
    this.all = false;
  }
}
