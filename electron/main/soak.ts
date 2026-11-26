import { openDatabase, migrate } from './db/connection';
import { SettingsService } from './services/settings';
import { AuthService } from './services/auth';
import { LicenseService } from './license/service';
import { closeOrphanSessionsOnStartup } from './services/sessions';
import { AnalyticsRefreshScheduler } from './services/analyticsRefresh';
import type { AppDeps, IpcRegistry } from './ipc/registry';
import { addDays, todayDateOnly } from '@shared/domain/time';
import { zonedNow } from '@shared/domain/timezone';

type Envelope = { ok: true; data: unknown } | { ok: false; error: { code: string; message: string } };

export interface SoakOptions {
  days?: number;
  groups?: number;
  studentsPerGroup?: number;
}

export interface SoakResult {
  ok: boolean;
  days: number;
  groups: number;
  students: number;
  sessions: number;
  attendances: number;
  payments: number;
  cancellations: number;
  expenses: number;
  backups: number;
  restarts: number;
  integrity: string;
  invariants: Record<string, number>;
  errors: string[];
  heapStartMb: number;
  heapEndMb: number;
}

const DEVICE_ID = '0123456789abcdef01234567';

async function invoke(registry: IpcRegistry, name: string, payload: unknown = {}): Promise<Envelope> {
  return (await registry.invoke(name, payload)) as Envelope;
}

async function call<T>(registry: IpcRegistry, name: string, payload: unknown = {}): Promise<T> {
  const result = await invoke(registry, name, payload);
  if (!result.ok) throw new Error(`${name}:${result.error.code}:${result.error.message}`);
  return result.data as T;
}

/** Reopens the database the way a fresh app start would, keeping the same IPC deps object. */
function restart(deps: AppDeps): void {
  const user = deps.auth.current;
  // Anything bound to the connection being closed (the debounced analytics scheduler)
  // must let go first, exactly like the process would on exit.
  deps.onRestart?.();
  deps.db.close();
  const db = openDatabase({ file: deps.paths.dbFile, key: deps.dbKey });
  migrate(db);
  deps.db = db;
  deps.settings = new SettingsService(db);
  const auth = new AuthService(db, deps.settings);
  auth.current = user;
  deps.auth = auth;
  deps.license = new LicenseService(db);
  // The app rebuilt `now` around its old SettingsService; rebind it to the new one.
  deps.now = () => zonedNow(deps.settings.getString('general.timezone'));
  const scheduler = new AnalyticsRefreshScheduler({ db, settings: deps.settings, now: deps.now });
  deps.afterWrite = (channel, input) => scheduler.notifyFromWrite(channel, input);
  closeOrphanSessionsOnStartup(db, deps.now());
}

function count(db: AppDeps['db'], sql: string): number {
  return Number((db.prepare(sql).get() as { n: number }).n);
}

/**
 * Four-week scripted operation run through the real IPC registry: groups, students,
 * sessions, attendance, payments, cancellations, expenses, exams, reports and backups,
 * with one mid-session restart. Returns the invariant report instead of printing it.
 */
export async function runSoak(deps: AppDeps, registry: IpcRegistry, options: SoakOptions = {}): Promise<SoakResult> {
  const days = options.days ?? 28;
  const groupCount = options.groups ?? 8;
  const perGroup = options.studentsPerGroup ?? 20;
  const errors: string[] = [];
  const heapStartMb = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
  let restarts = 0;
  let restarted = false;
  let attendances = 0;
  let payments = 0;
  let cancellations = 0;
  let expenses = 0;
  let backups = 0;
  let sessionCount = 0;

  const today = todayDateOnly(new Date());
  const start = addDays(today, -(days - 1));
  const month = today.slice(0, 7);

  await call(registry, 'auth.setup', {
    username: 'soak-admin',
    password: 'soak-password-2026',
    displayName: 'مدير المحاكاة',
  });
  // Keep the simulated centre's backups inside its throwaway profile.
  await call(registry, 'settings.update', { values: { 'backup.location': deps.paths.backupsDir } });

  const groups: { id: number; gradeId: number; students: { id: number; code: number }[] }[] = [];
  for (let i = 0; i < groupCount; i += 1) {
    const gradeId = (i % 6) + 1;
    // Distinct slots: the service rejects overlapping groups on shared days.
    const startHour = 8 + i;
    const group = await call<{ id: number }>(registry, 'groups.create', {
      name: `مجموعة المحاكاة ${i + 1}`,
      gradeId,
      days: ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'],
      startTime: `${String(startHour).padStart(2, '0')}:00`,
      endTime: `${String(startHour + 1).padStart(2, '0')}:00`,
      capacity: perGroup + 5,
    });
    const students: { id: number; code: number }[] = [];
    for (let s = 0; s < perGroup; s += 1) {
      const created = await call<{ student: { id: number; code: number } }>(registry, 'students.create', {
        name: `طالب محاكاة ${i + 1}-${s + 1}`,
        gradeId,
        groupId: group.id,
        registeredAt: start,
      });
      students.push({ id: created.student.id, code: created.student.code });
    }
    groups.push({ id: group.id, gradeId, students });
  }

  await call(registry, 'groups.generateSessions', { from: start, to: today, allowPast: true });
  const categories = await call<{ id: number }[]>(registry, 'expenses.categories');
  const categoryId = categories[0]?.id ?? 1;

  for (let day = 0; day < days; day += 1) {
    const date = addDays(start, day);
    const sessions = await call<{ id: number; groupId: number | null; status: string }[]>(registry, 'sessions.list', {
      date,
    });
    for (const session of sessions) {
      if (session.status === 'cancelled') continue;
      const group = groups.find((g) => g.id === session.groupId);
      if (!group) continue;
      // Restart once, at the first active session on or after the midpoint: pinning it to
      // one calendar day fails whenever that day is a weekly off day with no sessions.
      const restartHere = !restarted && day >= Math.floor(days / 2);
      await call(registry, 'sessions.start', { id: session.id });
      const take = Math.min(10, group.students.length);
      for (let i = 0; i < take; i += 1) {
        const student = group.students[(day + i) % group.students.length]!;
        try {
          await call(registry, 'attendance.register', { sessionId: session.id, code: student.code });
          attendances += 1;
        } catch (error) {
          errors.push(String(error));
        }
      }
      if (restartHere) {
        // Leave the session running, then reopen the database like a crash + fresh start.
        restart(deps);
        restarted = true;
        restarts += 1;
      } else {
        await call(registry, 'sessions.end', { id: session.id });
      }
      sessionCount += 1;
    }

    // One payment per student spread across the month, with periodic cancellations.
    const group = groups[day % groups.length]!;
    const student = group.students[day % group.students.length]!;
    try {
      const payment = await call<{ paymentIds: number[] }>(registry, 'payments.register', {
        studentId: student.id,
        months: 1,
      });
      payments += 1;
      if (day % 7 === 3 && payment.paymentIds[0]) {
        await call(registry, 'payments.cancel', { id: payment.paymentIds[0], reason: 'إلغاء ضمن المحاكاة' });
        cancellations += 1;
      }
    } catch (error) {
      const message = String(error);
      if (!message.includes('ALREADY_PAID')) errors.push(message);
    }

    if (day % 3 === 0) {
      const expense = await call<{ id: number }>(registry, 'expenses.create', {
        categoryId,
        amountCents: 5000 + day * 100,
        note: `مصروف محاكاة ${day + 1}`,
        date,
      });
      expenses += 1;
      if (day % 9 === 0) {
        await call(registry, 'expenses.cancel', { id: expense.id, reason: 'إلغاء ضمن المحاكاة' });
        cancellations += 1;
      }
    }

    if (day % 7 === 6) {
      await call(registry, 'backup.create');
      backups += 1;
    }
  }

  // Exams and scores for the analytics path.
  const exam = await call<{ id: number }>(registry, 'exams.create', {
    name: 'امتحان المحاكاة',
    gradeId: 1,
    maxDegree: 100,
    passDegree: 50,
    date: today,
  });
  const gradeOne = groups.filter((g) => g.gradeId === 1).flatMap((g) => g.students);
  for (let i = 0; i < gradeOne.length; i += 1) {
    await call(registry, 'exams.enterScore', { examId: exam.id, code: gradeOne[i]!.code, degree: 50 + (i % 51) });
  }

  const report = await call<{ financial: { current: { revenue: number } } }>(registry, 'reports.data', { month });
  const activeRevenue = count(
    deps.db,
    "SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status='active' AND substr(created_at,1,7)='" + month + "'",
  );
  await call(registry, 'performance.recompute');
  await call(registry, 'dashboard.get');

  const invariants: Record<string, number> = {
    duplicateActiveAttendance: count(
      deps.db,
      `SELECT COUNT(*) AS n FROM (
         SELECT session_id, student_id FROM attendances WHERE cancelled_at IS NULL
         GROUP BY session_id, student_id HAVING COUNT(*) > 1)`,
    ),
    paymentsCancelledWithoutReason: count(
      deps.db,
      "SELECT COUNT(*) AS n FROM payments WHERE status='cancelled' AND (cancel_reason IS NULL OR TRIM(cancel_reason)='')",
    ),
    expensesCancelledWithoutReason: count(
      deps.db,
      "SELECT COUNT(*) AS n FROM expenses WHERE status='cancelled' AND (cancel_reason IS NULL OR TRIM(cancel_reason)='')",
    ),
    attendanceCancelledWithoutReason: count(
      deps.db,
      "SELECT COUNT(*) AS n FROM attendances WHERE cancelled_at IS NOT NULL AND (cancel_reason IS NULL OR TRIM(cancel_reason)='')",
    ),
    sessionsCancelledWithoutReason: count(
      deps.db,
      "SELECT COUNT(*) AS n FROM sessions WHERE status='cancelled' AND (cancel_reason IS NULL OR TRIM(cancel_reason)='')",
    ),
    revenueMismatch: Math.abs(report.financial.current.revenue - activeRevenue),
  };
  const integrity = String(deps.db.pragma('integrity_check', { simple: true }));
  const heapEndMb = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);

  return {
    ok: errors.length === 0 && integrity === 'ok' && Object.values(invariants).every((n) => n === 0),
    days,
    groups: groups.length,
    students: groups.reduce((sum, g) => sum + g.students.length, 0),
    sessions: sessionCount,
    attendances,
    payments,
    cancellations,
    expenses,
    backups,
    restarts,
    integrity,
    invariants,
    errors,
    heapStartMb,
    heapEndMb,
  };
}

export { DEVICE_ID };