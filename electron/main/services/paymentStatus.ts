import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import {
  getPaymentStatus,
  type ExemptionRow,
  type PaymentRow,
  type PaymentStatus,
} from '@shared/domain/paymentStatus';
import {
  firstMonthCharge,
  proratedAmountCents,
  type FirstMonthCharge,
  type FirstMonthSettings,
} from '@shared/domain/firstMonth';
import { daysInMonth, monthKeyOf, parseDateOnly } from '@shared/domain/time';

export interface StudentPricing {
  id: number;
  registeredAt: string;
  gradeId: number | null;
  /** Frozen first month (N-15); null means the settings rule applies. */
  billingStartMonth?: string | null;
  firstMonthRatioBp?: number | null;
  firstMonthMethod?: string | null;
}

interface PaymentDbRow {
  student_id: number;
  kind: 'subscription' | 'handout';
  period_month: string | null;
  sessions_count: number | null;
  amount_cents: number;
  status: 'active' | 'cancelled';
  list_price_cents: number | null;
  ratio_bp: number | null;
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
  /** N-15: the first-month charge for one student (cached per price/schedule). */
  firstMonthFor: (student: StudentPricing, subscriptionPriceCents: number) => FirstMonthCharge | null;
}

/** The five `collection.*` keys that drive the first-month rule (REPAIR_PHASE8 §5). */
export function readFirstMonthSettings(settings: SettingsService): FirstMonthSettings {
  const mode = settings.getString('collection.lateJoinMode');
  const method = settings.getString('collection.prorateMethod');
  return {
    mode: mode === 'next_month' || mode === 'full' ? mode : 'prorate',
    method: method === 'daily' || method === 'sessions' ? method : 'half',
    fullMonthUntilDay: settings.getNumber('collection.fullMonthUntilDay'),
    nextMonthAfterDay: settings.getNumber('collection.nextMonthAfterDay'),
    roundingCents: settings.getNumber('collection.prorateRounding'),
    legacyStartAfterDay: settings.getNumber('collection.startAfterDay'),
  };
}

/** Bulk pricing context: a few queries, never one query per row. */
function buildFirstMonthResolver(db: DB, settings: SettingsService) {
  const config: FirstMonthSettings = readFirstMonthSettings(settings);
  const offDays = settings.getArray<string>('center.offDays');
  const cache = new Map<string, FirstMonthCharge>();
  const scheduleCache = new Map<number, { days: string[]; cancelled: string[] }>();
  const studentSchedule = new Map<number, { groupId: number | null; days: string[] }>();
  // Cancelled dates belong to the GROUP, not to the student. They used to be
  // read once per student, which cost two queries per student on every alert
  // scan (27 s at 100,000 students). Now one query serves the whole run.
  const cancelledByGroup = new Map<number, string[]>();
  let staticLoaded = false;

  /**
   * Two queries for the whole run instead of two per student. The per-student
   * form did 200,000 queries on a 100,000-student database, which is what made
   * the alert scan and the dashboard take tens of seconds.
   */
  const loadStatic = (): void => {
    if (staticLoaded) return;
    staticLoaded = true;
    const rows = db
      .prepare(
        `SELECT a.student_id AS studentId, a.group_id AS groupId, gr.days_json AS daysJson
           FROM student_group_assignments a LEFT JOIN groups gr ON gr.id=a.group_id
          WHERE a.to_date IS NULL
          ORDER BY a.id DESC`,
      )
      .all() as { studentId: number; groupId: number | null; daysJson: string | null }[];
    for (const row of rows) {
      // The newest open assignment wins, the same rule the single-row query used.
      if (studentSchedule.has(row.studentId)) continue;
      let days: string[] = [];
      try {
        const parsed = row.daysJson ? JSON.parse(row.daysJson) : [];
        days = Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === 'string') : [];
      } catch {
        days = [];
      }
      studentSchedule.set(row.studentId, { groupId: row.groupId, days });
    }
    const cancelledRows = db
      .prepare("SELECT group_id AS groupId, date FROM sessions WHERE status='cancelled'")
      .all() as { groupId: number | null; date: string }[];
    for (const row of cancelledRows) {
      if (row.groupId == null) continue;
      const list = cancelledByGroup.get(row.groupId) ?? [];
      if (!list.includes(row.date)) list.push(row.date);
      cancelledByGroup.set(row.groupId, list);
    }
  };

  const scheduleFor = (studentId: number): { days: string[]; cancelled: string[] } => {
    const known = scheduleCache.get(studentId);
    if (known) return known;
    loadStatic();
    const entry = studentSchedule.get(studentId) ?? { groupId: null, days: [] };
    // Cancelled dates only matter for the `sessions` method of this one group.
    const cancelled = entry.groupId != null ? (cancelledByGroup.get(entry.groupId) ?? []) : [];
    const value = { days: entry.days, cancelled };
    scheduleCache.set(studentId, value);
    return value;
  };

  return (student: StudentPricing, subscriptionPriceCents: number): FirstMonthCharge | null => {
    if (student.gradeId == null) return null;
    if (student.billingStartMonth) {
      // Frozen at registration: later settings changes never move it.
      const ratioBp = student.firstMonthRatioBp ?? 10000;
      const startMonth = student.billingStartMonth;
      const registeredMonth = monthKeyOf(parseDateOnly(student.registeredAt));
      const fromDay = registeredMonth === startMonth ? parseDateOnly(student.registeredAt).getDate() : 1;
      const method = (student.firstMonthMethod ?? 'full') as FirstMonthCharge['method'];
      return {
        startMonth,
        deferred: false,
        ratioBp,
        listPriceCents: subscriptionPriceCents,
        // B-E: a full first month keeps the exact list price; only a prorated
        // amount is rounded to the configured step.
        amountCents:
          ratioBp >= 10000
            ? subscriptionPriceCents
            : proratedAmountCents(subscriptionPriceCents, ratioBp, config.roundingCents),
        method: ratioBp >= 10000 ? 'full' : method === 'full' ? 'half' : method,
        fromDay,
        toDay: daysInMonth(startMonth),
      };
    }
    const key = `${student.id}|${student.registeredAt}|${subscriptionPriceCents}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const schedule = scheduleFor(student.id);
    const charge = firstMonthCharge({
      registeredAt: student.registeredAt,
      monthPriceCents: subscriptionPriceCents,
      settings: config,
      groupDays: schedule.days,
      offDays,
      cancelledDates: schedule.cancelled,
    });
    cache.set(key, charge);
    return charge;
  };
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
      `SELECT student_id, kind, period_month, sessions_count, amount_cents, status, list_price_cents, ratio_bp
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
      listPriceCents: row.list_price_cents,
      ratioBp: row.ratio_bp,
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
    firstMonthFor: buildFirstMonthResolver(db, settings),
  };
}

export function statusForStudent(ctx: PaymentContext, student: StudentPricing, now: Date): PaymentStatus {
  const price = student.gradeId != null ? ctx.prices.get(student.gradeId) : undefined;
  const charge = ctx.firstMonthFor(student, price?.subscription ?? 0);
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
    billingStartMonth: charge?.startMonth ?? student.billingStartMonth ?? null,
    startMonthAmountCents: charge && !charge.deferred ? charge.amountCents : null,
    startMonthRatioBp: charge?.ratioBp ?? null,
  });
}

/** Convenience for a single student; callers that render lists must use the bulk context. */
export function paymentStatusForStudent(db: DB, settings: SettingsService, studentId: number, now: Date): PaymentStatus {
  const student = db
    .prepare(
      `SELECT id, registered_at AS registeredAt, grade_id AS gradeId, billing_start_month AS billingStartMonth,
              first_month_ratio_bp AS firstMonthRatioBp, first_month_method AS firstMonthMethod
       FROM students WHERE id=?`,
    )
    .get(studentId) as StudentPricing | undefined;
  if (!student) throw new Error('NOT_FOUND:student');
  return statusForStudent(loadPaymentContext(db, settings, [studentId]), student, now);
}
