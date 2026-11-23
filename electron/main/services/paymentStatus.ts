import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import {
  getPaymentStatus,
  type ExemptionRow,
  type PaymentRow,
  type PaymentStatus,
} from '@shared/domain/paymentStatus';

export interface StudentPricing {
  id: number;
  registeredAt: string;
  gradeId: number | null;
}

interface PaymentDbRow {
  student_id: number;
  kind: 'subscription' | 'handout';
  period_month: string | null;
  sessions_count: number | null;
  amount_cents: number;
  status: 'active' | 'cancelled';
}

interface ExemptionDbRow {
  student_id: number;
  type: 'full' | 'percent';
  percent: number | null;
  from_month: string;
  to_month: string | null;
  status: 'active' | 'cancelled';
}

export interface PaymentContext {
  mode: 'monthly' | 'per_session';
  graceDays: number;
  debtSessions: number;
  startAfterDay: number;
  /** `collection.exemptionEnabled` OFF ignores stored exemptions without deleting them. */
  exemptionsEnabled: boolean;
  prices: Map<number, { subscription: number; session: number }>;
  payments: Map<number, PaymentRow[]>;
  exemptions: Map<number, ExemptionRow[]>;
  attendanceCounts: Map<number, number>;
}

/** Loads everything needed for many students in a few queries (never one query per row). */
export function loadPaymentContext(db: DB, settings: SettingsService, studentIds?: number[]): PaymentContext {
  const mode = settings.getString('collection.mode') === 'per_session' ? 'per_session' : 'monthly';
  const scoped = studentIds != null && studentIds.length > 0;
  const filter = scoped ? ` AND student_id IN (${studentIds.map(() => '?').join(',')})` : '';
  const scopeArgs = scoped ? studentIds : [];

  const grades = db.prepare('SELECT id, subscription_price_cents, session_price_cents FROM grades').all() as {
    id: number;
    subscription_price_cents: number;
    session_price_cents: number;
  }[];
  const prices = new Map(grades.map((g) => [g.id, { subscription: g.subscription_price_cents, session: g.session_price_cents }]));

  const paymentRows = db
    .prepare(
      `SELECT student_id, kind, period_month, sessions_count, amount_cents, status
       FROM payments WHERE kind='subscription'${filter}`,
    )
    .all(...scopeArgs) as PaymentDbRow[];
  const payments = new Map<number, PaymentRow[]>();
  for (const row of paymentRows) {
    const list = payments.get(row.student_id) ?? [];
    list.push({
      kind: row.kind,
      periodMonth: row.period_month,
      sessionsCount: row.sessions_count,
      amountCents: row.amount_cents,
      status: row.status,
    });
    payments.set(row.student_id, list);
  }

  const exemptionRows = db
    .prepare(`SELECT student_id, type, percent, from_month, to_month, status FROM exemptions WHERE 1=1${filter}`)
    .all(...scopeArgs) as ExemptionDbRow[];
  const exemptions = new Map<number, ExemptionRow[]>();
  for (const row of exemptionRows) {
    const list = exemptions.get(row.student_id) ?? [];
    list.push({
      type: row.type,
      percent: row.percent,
      fromMonth: row.from_month,
      toMonth: row.to_month,
      status: row.status,
    });
    exemptions.set(row.student_id, list);
  }

  // `collection.exemptionEnabled` OFF ignores every stored exemption (nothing is
  // deleted) so status and discounted prices return to the plain price.
  const exemptionsEnabled = settings.getBool('collection.exemptionEnabled');
  if (!exemptionsEnabled) exemptions.clear();

  const attendanceRows =
    mode === 'per_session'
      ? (db
          .prepare(
            `SELECT student_id, COUNT(*) AS n FROM attendances
             WHERE cancelled_at IS NULL AND status IN ('present','late')${filter}
             GROUP BY student_id`,
          )
          .all(...scopeArgs) as { student_id: number; n: number }[])
      : [];
  const attendanceCounts = new Map(attendanceRows.map((r) => [r.student_id, r.n]));

  return {
    mode,
    graceDays: settings.getNumber('collection.graceDays'),
    debtSessions: settings.getNumber('collection.debtSessions'),
    startAfterDay: settings.getNumber('collection.startAfterDay'),
    exemptionsEnabled,
    prices,
    payments,
    exemptions,
    attendanceCounts,
  };
}

export function statusForStudent(ctx: PaymentContext, student: StudentPricing, now: Date): PaymentStatus {
  const price = student.gradeId != null ? ctx.prices.get(student.gradeId) : undefined;
  return getPaymentStatus({
    mode: ctx.mode,
    now,
    registeredAt: student.registeredAt,
    subscriptionPriceCents: price?.subscription ?? 0,
    sessionPriceCents: price?.session ?? 0,
    graceDays: ctx.graceDays,
    debtSessions: ctx.debtSessions,
    startAfterDay: ctx.startAfterDay,
    payments: ctx.payments.get(student.id) ?? [],
    exemptions: ctx.exemptions.get(student.id) ?? [],
    attendanceCount: ctx.attendanceCounts.get(student.id) ?? 0,
  });
}

/** Convenience for a single student; callers that render lists must use the bulk context. */
export function paymentStatusForStudent(db: DB, settings: SettingsService, studentId: number, now: Date): PaymentStatus {
  const student = db.prepare('SELECT id, registered_at AS registeredAt, grade_id AS gradeId FROM students WHERE id=?').get(studentId) as
    | StudentPricing
    | undefined;
  if (!student) throw new Error('NOT_FOUND:student');
  return statusForStudent(loadPaymentContext(db, settings), student, now);
}
