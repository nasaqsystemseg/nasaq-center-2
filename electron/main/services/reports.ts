import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import { addMonths, endOfMonth, monthLabel, startOfMonth, toDateOnly } from '@shared/domain/time';
import { unpaidMonthsFrom } from '@shared/domain/paymentStatus';
import { loadPaymentContext, statusForStudent, type StudentPricing } from './paymentStatus';

export interface ReportFilters {
  month: string;
  compareMonth?: string;
  gradeId?: number;
  groupId?: number;
  compare?: boolean;
}

interface FinancialPeriod {
  revenue: number;
  subscriptionRevenue: number;
  handoutRevenue: number;
  expenses: number;
  profit: number;
  operationCount: number;
}

export interface ReportData {
  month: string;
  monthLabel: string;
  compareMonth: string | null;
  financial: {
    current: FinancialPeriod;
    previous: FinancialPeriod | null;
    growth: number | null;
    rows: { at: string; kind: string; amountCents: number; userName: string | null; note: string | null }[];
    quick: { topDay: { date: string; amount: number } | null; lowDay: { date: string; amount: number } | null; averageDaily: number; operationCount: number; averageTicket: number };
    distribution: { subscriptions: number; handouts: number };
  };
  attendance: {
    current: { present: number; absent: number; rate: number | null };
    previous: { present: number; absent: number; rate: number | null } | null;
    byDay: { date: string; present: number; absent: number }[];
    byGroup: { groupId: number; name: string; present: number; absent: number; rate: number | null }[];
  };
  students: {
    total: number;
    newCount: number;
    paused: number;
    previousTotal: number | null;
    growth: number | null;
    byGrade: { gradeId: number; name: string; count: number }[];
  };
  handouts: {
    reserved: number;
    paid: number;
    delivered: number;
    operations: number;
    previousOperations: number | null;
  };
  exams: {
    average: number | null;
    passRate: number | null;
    count: number;
    byExam: { examId: number; name: string; average: number | null; passRate: number | null }[];
  };
  /** Follow-ups are reported beside exams, never mixed into the exam numbers. */
  followups: {
    average: number | null;
    passRate: number | null;
    count: number;
    byFollowup: {
      followupId: number;
      name: string;
      kind: 'daily' | 'weekly';
      date: string;
      average: number | null;
      passRate: number | null;
    }[];
  };
  summary: {
    revenue: number;
    expenses: number;
    net: number;
    attendanceRate: number | null;
    students: number;
  };
  /**
   * Owner report 6: what is still owed right now — computed by the same single
   * payment-status rule as every screen, so it can never disagree with it.
   */
  receivables: {
    asOf: string;
    /** Students whose current month (or a past month) is not covered. */
    dueStudents: number;
    lateStudents: number;
    totalDueCents: number;
    topDebtors: { studentId: number; code: number; name: string; amountCents: number; state: string; arrearsMonths: number }[];
  };
}

function studentFilterSql(filters: ReportFilters, alias: string): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (filters.gradeId) {
    parts.push(`${alias}.grade_id=?`);
    params.push(filters.gradeId);
  }
  if (filters.groupId) {
    parts.push(
      `EXISTS (SELECT 1 FROM student_group_assignments sga WHERE sga.student_id=${alias}.id AND sga.group_id=? AND sga.to_date IS NULL)`,
    );
    params.push(filters.groupId);
  }
  return { sql: parts.length ? ` AND ${parts.join(' AND ')}` : '', params };
}

type Debtor = ReportData['receivables']['topDebtors'][number];

/** One list of every student with money still due; the report and its drill-down both read it. */
function debtorsFor(
  db: DB,
  settings: SettingsService,
  filters: ReportFilters,
  now: Date,
): { debtors: Debtor[]; late: number } {
  const scope = studentFilterSql(filters, 's');
  const rows = db
    .prepare(
      `SELECT s.id, s.code, s.name, s.registered_at, s.grade_id, s.billing_start_month,
              s.first_month_ratio_bp, s.first_month_method
       FROM students s WHERE s.status='active' AND s.deleted_at IS NULL${scope.sql}`,
    )
    .all(...scope.params) as {
    id: number;
    code: number;
    name: string;
    registered_at: string;
    grade_id: number | null;
    billing_start_month: string | null;
    first_month_ratio_bp: number | null;
    first_month_method: string | null;
  }[];
  if (rows.length === 0) return { debtors: [], late: 0 };
  const ctx = loadPaymentContext(
    db,
    settings,
    rows.map((row) => row.id),
  );
  const debtors: Debtor[] = [];
  let late = 0;
  for (const row of rows) {
    const pricing: StudentPricing = {
      id: row.id,
      registeredAt: row.registered_at,
      gradeId: row.grade_id,
      billingStartMonth: row.billing_start_month,
      firstMonthRatioBp: row.first_month_ratio_bp,
      firstMonthMethod: row.first_month_method,
    };
    const status = statusForStudent(ctx, pricing, now);
    if (status.state !== 'due' && status.state !== 'late') continue;
    if (status.state === 'late') late += 1;
    debtors.push({
      studentId: row.id,
      code: row.code,
      name: row.name,
      amountCents: status.amountDueCents,
      state: status.state,
      arrearsMonths: unpaidMonthsFrom(status.startMonth, status.periodMonth, status.paidMonths).length,
    });
  }
  debtors.sort((a, b) => b.amountCents - a.amountCents || b.arrearsMonths - a.arrearsMonths);
  return { debtors, late };
}

function receivablesFor(db: DB, settings: SettingsService, filters: ReportFilters, now: Date): ReportData['receivables'] {
  const { debtors, late } = debtorsFor(db, settings, filters, now);
  return {
    asOf: toDateOnly(now),
    dueStudents: debtors.length,
    lateStudents: late,
    totalDueCents: debtors.reduce((acc, row) => acc + row.amountCents, 0),
    topDebtors: debtors.slice(0, 10),
  };
}

function monthPaymentWhere(alias: string): string {
  return `${alias}.status='active' AND substr(${alias}.created_at,1,7)=?`;
}

function financialFor(db: DB, month: string, filters: ReportFilters): FinancialPeriod {
  const payParams: unknown[] = [];
  let payStudentJoin = '';
  if (filters.gradeId || filters.groupId) {
    payStudentJoin = 'JOIN students s ON s.id=p.student_id';
    if (filters.gradeId) {
      payStudentJoin += ' AND s.grade_id=?';
      payParams.push(filters.gradeId);
    }
    if (filters.groupId) {
      payStudentJoin += ' AND EXISTS (SELECT 1 FROM student_group_assignments sga WHERE sga.student_id=s.id AND sga.group_id=? AND sga.to_date IS NULL)';
      payParams.push(filters.groupId);
    }
  }
  // Placeholders follow SQL order: the join filters come before the month filter.
  payParams.push(month);
  const revenue = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN p.kind='subscription' THEN p.amount_cents ELSE 0 END),0) AS subscription,
              COALESCE(SUM(CASE WHEN p.kind='handout' THEN p.amount_cents ELSE 0 END),0) AS handout,
              COUNT(*) AS n
       FROM payments p ${payStudentJoin} WHERE ${monthPaymentWhere('p')}`,
    )
    .get(...payParams) as { subscription: number; handout: number; n: number };
  const expenses = db
    .prepare(`SELECT COALESCE(SUM(amount_cents),0) AS n FROM expenses WHERE status='active' AND substr(date,1,7)=?`)
    .get(month) as { n: number };
  return {
    revenue: revenue.subscription + revenue.handout,
    subscriptionRevenue: revenue.subscription,
    handoutRevenue: revenue.handout,
    expenses: expenses.n,
    profit: revenue.subscription + revenue.handout - expenses.n,
    operationCount: revenue.n,
  };
}

function attendanceFor(db: DB, month: string, filters: ReportFilters): { present: number; absent: number; rate: number | null } {
  const params: unknown[] = [startOfMonth(month), endOfMonth(month)];
  const parts: string[] = [];
  if (filters.groupId) {
    parts.push('se.group_id=?');
    params.push(filters.groupId);
  }
  if (filters.gradeId) {
    parts.push('EXISTS (SELECT 1 FROM students st WHERE st.id=a.student_id AND st.grade_id=?)');
    params.push(filters.gradeId);
  }
  const row = db
    .prepare(
      `SELECT SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       WHERE a.cancelled_at IS NULL AND se.status!='cancelled' AND se.date BETWEEN ? AND ?
       ${parts.length ? `AND ${parts.join(' AND ')}` : ''}`,
    )
    .get(...params) as { present: number | null; absent: number | null };
  const present = row.present ?? 0;
  const absent = row.absent ?? 0;
  const total = present + absent;
  return { present, absent, rate: total ? Math.round((present * 1000) / total) / 10 : null };
}

export function reportData(
  db: DB,
  settings: SettingsService,
  filters: ReportFilters,
  _canMoney: boolean,
  now: Date = new Date(),
): ReportData {
  const month = filters.month;
  const compareMonth = filters.compare ? (filters.compareMonth ?? addMonths(month, -1)) : null;
  const current = financialFor(db, month, filters);
  const previous = compareMonth ? financialFor(db, compareMonth, filters) : null;
  const growth = previous && previous.revenue > 0 ? Math.round(((current.revenue - previous.revenue) * 1000) / previous.revenue) / 10 : null;

  // Owner report 6: the grade/group filter must reach the movement list too,
  // not only the totals.
  const scope = studentFilterSql(filters, 's');
  const rows = db
    .prepare(
      `SELECT p.created_at AS at, CASE p.kind WHEN 'subscription' THEN 'اشتراك' ELSE 'مذكرة' END AS kind,
              p.amount_cents AS amountCents, u.display_name AS userName, p.note
       FROM payments p ${scope.sql ? 'JOIN students s ON s.id=p.student_id' : ''} LEFT JOIN users u ON u.id=p.created_by
       WHERE p.status='active' AND substr(p.created_at,1,7)=?${scope.sql}
       UNION ALL
       SELECT e.created_at AS at, 'مصروف' AS kind, -e.amount_cents AS amountCents, u.display_name AS userName, e.note
       FROM expenses e LEFT JOIN users u ON u.id=e.created_by
       WHERE e.status='active' AND substr(e.date,1,7)=?
       ORDER BY at DESC LIMIT 100`,
    )
    .all(month, ...scope.params, month) as { at: string; kind: string; amountCents: number; userName: string | null; note: string | null }[];

  const dayRows = db
    .prepare(
      `SELECT substr(p.created_at,1,10) AS date, SUM(p.amount_cents) AS amount FROM payments p
       ${scope.sql ? 'JOIN students s ON s.id=p.student_id' : ''}
       WHERE p.status='active' AND substr(p.created_at,1,7)=?${scope.sql} GROUP BY substr(p.created_at,1,10)
       UNION ALL
       SELECT date, -SUM(amount_cents) AS amount FROM expenses
       WHERE status='active' AND substr(date,1,7)=? GROUP BY date`,
    )
    .all(month, ...scope.params, month) as { date: string; amount: number }[];
  const revenueDays = dayRows.filter((d) => d.amount > 0);
  const topDay = revenueDays.sort((a, b) => b.amount - a.amount)[0] ?? null;
  const lowDay = [...revenueDays].sort((a, b) => a.amount - b.amount)[0] ?? null;
  const daysWithRevenue = revenueDays.length;
  const averageDaily = daysWithRevenue ? Math.round(current.revenue / daysWithRevenue) : 0;
  const averageTicket = current.operationCount ? Math.round(current.revenue / current.operationCount) : 0;

  const attendance = attendanceFor(db, month, filters);
  const previousAttendance = compareMonth ? attendanceFor(db, compareMonth, filters) : null;
  // The same grade/group filters the headline attendance figure uses, so the
  // daily and per-group tables can never contradict it.
  const attendanceParts: string[] = [];
  const attendanceParams: unknown[] = [];
  if (filters.groupId) {
    attendanceParts.push('se.group_id=?');
    attendanceParams.push(filters.groupId);
  }
  if (filters.gradeId) {
    attendanceParts.push('EXISTS (SELECT 1 FROM students st WHERE st.id=a.student_id AND st.grade_id=?)');
    attendanceParams.push(filters.gradeId);
  }
  const attendanceFilter = attendanceParts.length ? ` AND ${attendanceParts.join(' AND ')}` : '';
  const dayAttendance = db
    .prepare(
      `SELECT se.date,
              SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?${attendanceFilter} GROUP BY se.date ORDER BY se.date`,
    )
    .all(startOfMonth(month), endOfMonth(month), ...attendanceParams) as { date: string; present: number | null; absent: number | null }[];
  const groupAttendance = db
    .prepare(
      `SELECT se.group_id AS groupId, COALESCE(g.name, 'حصة إضافية') AS name,
              SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       LEFT JOIN groups g ON g.id=se.group_id
       WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ? AND se.group_id IS NOT NULL${attendanceFilter}
       GROUP BY se.group_id ORDER BY present DESC`,
    )
    .all(startOfMonth(month), endOfMonth(month), ...attendanceParams) as { groupId: number; name: string; present: number | null; absent: number | null }[];

  const studentWhere: string[] = [];
  const studentParams: unknown[] = [];
  if (filters.gradeId) {
    studentWhere.push('grade_id=?');
    studentParams.push(filters.gradeId);
  }
  if (filters.groupId) {
    studentWhere.push('EXISTS (SELECT 1 FROM student_group_assignments sga WHERE sga.student_id=students.id AND sga.group_id=? AND sga.to_date IS NULL)');
    studentParams.push(filters.groupId);
  }
  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM students ${studentWhere.length ? `WHERE ${studentWhere.join(' AND ')} AND status!='archived'` : "WHERE status!='archived'"}`).get(...studentParams) as { n: number }
  ).n;
  const newCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM students WHERE status!='archived' AND substr(registered_at,1,7)=? ${studentWhere.length ? `AND ${studentWhere.join(' AND ')}` : ''}`,
      )
      .get(month, ...studentParams) as { n: number }
  ).n;
  const paused = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM students WHERE status='paused' ${studentWhere.length ? `AND ${studentWhere.join(' AND ')}` : ''}`)
      .get(...studentParams) as { n: number }
  ).n;
  // One definition of “students at that point”: still registered, not archived,
  // and not deleted — the same base the current total uses.
  const previousTotal = compareMonth
    ? (db
        .prepare(
          `SELECT COUNT(*) AS n FROM students WHERE status!='archived' AND deleted_at IS NULL AND substr(registered_at,1,7)<=? ${studentWhere.length ? `AND ${studentWhere.join(' AND ')}` : ''}`,
        )
        .get(compareMonth, ...studentParams) as { n: number }).n
    : null;
  const byGrade = db
    .prepare(
      `SELECT g.id AS gradeId, g.name, COUNT(s.id) AS count FROM grades g
       LEFT JOIN students s ON s.grade_id=g.id AND s.status!='archived'
       GROUP BY g.id ORDER BY g.sort`,
    )
    .all() as { gradeId: number; name: string; count: number }[];

  const handoutRow = db
    .prepare(
      `SELECT SUM(CASE WHEN action='reserve' THEN 1 ELSE 0 END) AS reserved,
              SUM(CASE WHEN action='pay' THEN 1 ELSE 0 END) AS paid,
              SUM(CASE WHEN action='deliver' THEN 1 ELSE 0 END) AS delivered,
              COUNT(*) AS operations
       FROM handout_operations WHERE cancelled_at IS NULL AND substr(at,1,7)=?`,
    )
    .get(month) as { reserved: number | null; paid: number | null; delivered: number | null; operations: number };
  const previousHandouts = compareMonth
    ? (db
        .prepare("SELECT COUNT(*) AS n FROM handout_operations WHERE cancelled_at IS NULL AND substr(at,1,7)=?")
        .get(compareMonth) as { n: number }).n
    : null;

  const examRows = db
    .prepare(
      `SELECT e.id AS examId, e.name, AVG(es.degree * 100.0 / e.max_degree) AS average,
              AVG(CASE WHEN es.degree >= COALESCE(e.pass_degree, e.max_degree*0.5) THEN 100.0 ELSE 0 END) AS passRate
       FROM exams e LEFT JOIN exam_scores es ON es.exam_id=e.id
       WHERE e.kind='exam' AND substr(e.date,1,7)=? GROUP BY e.id ORDER BY e.date`,
    )
    .all(month) as { examId: number; name: string; average: number | null; passRate: number | null }[];
  const followupRows = db
    .prepare(
      `SELECT e.id AS followupId, e.name, e.kind, e.date,
              AVG(es.degree * 100.0 / e.max_degree) AS average,
              AVG(CASE WHEN es.degree >= COALESCE(e.pass_degree, e.max_degree*0.5) THEN 100.0 ELSE 0 END) AS passRate
       FROM exams e LEFT JOIN exam_scores es ON es.exam_id=e.id
       WHERE e.kind IN ('daily','weekly') AND substr(e.date,1,7)=?
       GROUP BY e.id ORDER BY e.date, e.id`,
    )
    .all(month) as {
    followupId: number;
    name: string;
    kind: 'daily' | 'weekly';
    date: string;
    average: number | null;
    passRate: number | null;
  }[];
  const withFollowups = followupRows.filter((row) => row.average != null);
  const followupAverage = withFollowups.length
    ? Math.round((withFollowups.reduce((a, row) => a + (row.average ?? 0), 0) / withFollowups.length) * 10) / 10
    : null;
  const followupPassRate = withFollowups.length
    ? Math.round((withFollowups.reduce((a, row) => a + (row.passRate ?? 0), 0) / withFollowups.length) * 10) / 10
    : null;
  const withScores = examRows.filter((e) => e.average != null);
  const examAverage = withScores.length ? Math.round((withScores.reduce((a, e) => a + (e.average ?? 0), 0) / withScores.length) * 10) / 10 : null;
  const examPassRate = withScores.length
    ? Math.round((withScores.reduce((a, e) => a + (e.passRate ?? 0), 0) / withScores.length) * 10) / 10
    : null;

  return {
    month,
    monthLabel: monthLabel(month),
    compareMonth,
    financial: {
      current,
      previous,
      growth,
      rows,
      quick: {
        topDay: topDay ? { date: topDay.date, amount: topDay.amount } : null,
        lowDay: lowDay ? { date: lowDay.date, amount: lowDay.amount } : null,
        averageDaily,
        operationCount: current.operationCount,
        averageTicket,
      },
      distribution: { subscriptions: current.subscriptionRevenue, handouts: current.handoutRevenue },
    },
    attendance: {
      current: attendance,
      previous: previousAttendance,
      byDay: dayAttendance.map((d) => ({ date: d.date, present: d.present ?? 0, absent: d.absent ?? 0 })),
      byGroup: groupAttendance.map((g) => ({
        ...g,
        present: g.present ?? 0,
        absent: g.absent ?? 0,
        rate: (g.present ?? 0) + (g.absent ?? 0) > 0 ? Math.round(((g.present ?? 0) * 1000) / ((g.present ?? 0) + (g.absent ?? 0))) / 10 : null,
      })),
    },
    students: {
      total,
      newCount,
      paused,
      previousTotal,
      growth: previousTotal != null && previousTotal > 0 ? Math.round(((total - previousTotal) * 1000) / previousTotal) / 10 : null,
      byGrade,
    },
    handouts: {
      reserved: handoutRow.reserved ?? 0,
      paid: handoutRow.paid ?? 0,
      delivered: handoutRow.delivered ?? 0,
      operations: handoutRow.operations,
      previousOperations: previousHandouts,
    },
    exams: {
      average: examAverage,
      passRate: examPassRate,
      count: withScores.length,
      byExam: examRows.map((e) => ({
        ...e,
        average: e.average == null ? null : Math.round(e.average * 10) / 10,
        passRate: e.passRate == null ? null : Math.round(e.passRate * 10) / 10,
      })),
    },
    followups: {
      average: followupAverage,
      passRate: followupPassRate,
      count: withFollowups.length,
      byFollowup: followupRows.map((row) => ({
        ...row,
        average: row.average == null ? null : Math.round(row.average * 10) / 10,
        passRate: row.passRate == null ? null : Math.round(row.passRate * 10) / 10,
      })),
    },
    summary: {
      revenue: current.revenue,
      expenses: current.expenses,
      net: current.profit,
      attendanceRate: attendance.rate,
      students: total,
    },
    receivables: receivablesFor(db, settings, filters, now),
  };
}

export type DrilldownKind =
  | 'revenue'
  | 'expenses'
  | 'profit'
  | 'attendance-present'
  | 'attendance-absent'
  | 'students-all'
  | 'students-new'
  | 'students-paused'
  | 'handouts-reserved'
  | 'handouts-paid'
  | 'handouts-delivered'
  | 'handouts-operations'
  | 'exam-scores'
  | 'followup-scores'
  | 'receivables';

export interface DrilldownFilters extends ReportFilters {
  kind: DrilldownKind;
  examId?: number;
}

export interface DrilldownRow {
  name: string;
  code: number | null;
  groupName: string | null;
  gradeName: string | null;
  at: string | null;
  label: string | null;
  amountCents: number | null;
  count: number | null;
  degree: number | null;
  maxDegree: number | null;
  percent: number | null;
  note: string | null;
}

export interface DrilldownResult {
  kind: DrilldownKind;
  title: string;
  total: number;
  rows: DrilldownRow[];
}

function drillRow(partial: Partial<DrilldownRow> & { name: string }): DrilldownRow {
  return {
    code: null,
    groupName: null,
    gradeName: null,
    at: null,
    label: null,
    amountCents: null,
    count: null,
    degree: null,
    maxDegree: null,
    percent: null,
    note: null,
    ...partial,
  };
}

const DRILL_LIMIT = 200;

/**
 * SPEC 8.12 «Drill Down بالضغط على أي رقم»: every headline number of the report
 * opens the records behind it. Each query uses the same filters and rules as the
 * report number it belongs to, so the panel can never disagree with the card.
 */
export function reportDrilldown(
  db: DB,
  settings: SettingsService,
  filters: DrilldownFilters,
  now: Date = new Date(),
): DrilldownResult {
  const month = filters.month;
  const scope = studentFilterSql(filters, 's');
  const from = startOfMonth(month);
  const to = endOfMonth(month);

  const paymentRows = (): DrilldownRow[] => {
    const rows = db
      .prepare(
        `SELECT s.name, s.code, g.name AS gradeName,
                (SELECT gr.name FROM student_group_assignments a LEFT JOIN groups gr ON gr.id=a.group_id
                  WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS groupName,
                p.created_at AS at, CASE p.kind WHEN 'subscription' THEN 'اشتراك' ELSE 'مذكرة' END AS label,
                p.amount_cents AS amountCents, p.note
         FROM payments p JOIN students s ON s.id=p.student_id LEFT JOIN grades g ON g.id=s.grade_id
         WHERE p.status='active' AND substr(p.created_at,1,7)=?${scope.sql}
         ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      )
      .all(month, ...scope.params, DRILL_LIMIT) as Omit<DrilldownRow, 'count' | 'degree' | 'maxDegree' | 'percent'>[];
    return rows.map((row) => drillRow(row));
  };
  const paymentCount = (): number =>
    (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM payments p JOIN students s ON s.id=p.student_id
           WHERE p.status='active' AND substr(p.created_at,1,7)=?${scope.sql}`,
        )
        .get(month, ...scope.params) as { n: number }
    ).n;
  const expenseRows = (): DrilldownRow[] => {
    const rows = db
      .prepare(
        `SELECT COALESCE(c.name, 'مصروف') AS name, e.created_at AS at, 'مصروف' AS label,
                e.amount_cents AS amountCents, e.note
         FROM expenses e LEFT JOIN expense_categories c ON c.id=e.category_id
         WHERE e.status='active' AND substr(e.date,1,7)=? ORDER BY e.created_at DESC, e.id DESC LIMIT ?`,
      )
      .all(month, DRILL_LIMIT) as { name: string; at: string; label: string; amountCents: number; note: string | null }[];
    return rows.map((row) => drillRow(row));
  };
  const expenseCount = (): number =>
    (db.prepare("SELECT COUNT(*) AS n FROM expenses WHERE status='active' AND substr(date,1,7)=?").get(month) as { n: number }).n;

  switch (filters.kind) {
    case 'revenue':
      return { kind: filters.kind, title: 'الإيرادات', total: paymentCount(), rows: paymentRows() };
    case 'expenses':
      return { kind: filters.kind, title: 'المصروفات', total: expenseCount(), rows: expenseRows() };
    case 'profit': {
      const rows = [...paymentRows(), ...expenseRows()].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
      return {
        kind: filters.kind,
        title: 'صافي الربح — الإيرادات والمصروفات',
        total: paymentCount() + expenseCount(),
        rows: rows.slice(0, DRILL_LIMIT),
      };
    }
    case 'attendance-present':
    case 'attendance-absent': {
      const present = filters.kind === 'attendance-present';
      const parts: string[] = [];
      const params: unknown[] = [from, to];
      if (filters.groupId) {
        parts.push('se.group_id=?');
        params.push(filters.groupId);
      }
      if (filters.gradeId) {
        parts.push('s.grade_id=?');
        params.push(filters.gradeId);
      }
      const extra = parts.length ? ` AND ${parts.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT s.name, s.code, g.name AS gradeName,
                  (SELECT gr.name FROM student_group_assignments a LEFT JOIN groups gr ON gr.id=a.group_id
                    WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS groupName,
                  SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
                  SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
           FROM attendances a JOIN sessions se ON se.id=a.session_id JOIN students s ON s.id=a.student_id
           LEFT JOIN grades g ON g.id=s.grade_id
           WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?${extra}
           GROUP BY a.student_id
           HAVING ${present ? 'present' : 'absent'} > 0
           ORDER BY ${present ? 'present' : 'absent'} DESC, s.name_normalized, s.id LIMIT ?`,
        )
        .all(...params, DRILL_LIMIT) as {
        name: string;
        code: number;
        gradeName: string | null;
        groupName: string | null;
        present: number;
        absent: number;
      }[];
      const total = (
        db
          .prepare(
            `SELECT COUNT(*) AS n FROM (
               SELECT a.student_id FROM attendances a JOIN sessions se ON se.id=a.session_id JOIN students s ON s.id=a.student_id
               WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?${extra}
               GROUP BY a.student_id
               HAVING SUM(CASE WHEN a.status ${present ? "IN ('present','late')" : "= 'absent'"} THEN 1 ELSE 0 END) > 0)`,
          )
          .get(...params) as { n: number }
      ).n;
      return {
        kind: filters.kind,
        title: present ? 'طلاب لهم حضور' : 'طلاب لهم غياب',
        total,
        rows: rows.map((row) =>
          drillRow({
            name: row.name,
            code: row.code,
            gradeName: row.gradeName,
            groupName: row.groupName,
            count: present ? row.present : row.absent,
          }),
        ),
      };
    }
    case 'students-all':
    case 'students-new':
    case 'students-paused': {
      const extra: string[] = [];
      const params: unknown[] = [];
      if (filters.kind === 'students-new') {
        extra.push('substr(s.registered_at,1,7)=?');
        params.push(month);
      }
      if (filters.kind === 'students-paused') extra.push("s.status='paused'");
      const where = `s.status!='archived' AND s.deleted_at IS NULL${scope.sql}${extra.length ? ` AND ${extra.join(' AND ')}` : ''}`;
      const rows = db
        .prepare(
          `SELECT s.name, s.code, g.name AS gradeName,
                  (SELECT gr.name FROM student_group_assignments a LEFT JOIN groups gr ON gr.id=a.group_id
                    WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS groupName,
                  s.status, s.registered_at AS at
           FROM students s LEFT JOIN grades g ON g.id=s.grade_id
           WHERE ${where} ORDER BY s.name_normalized, s.id LIMIT ?`,
        )
        .all(...scope.params, ...params, DRILL_LIMIT) as {
        name: string;
        code: number;
        gradeName: string | null;
        groupName: string | null;
        status: string;
        at: string;
      }[];
      const total = (db.prepare(`SELECT COUNT(*) AS n FROM students s WHERE ${where}`).get(...scope.params, ...params) as { n: number }).n;
      return {
        kind: filters.kind,
        title: filters.kind === 'students-new' ? 'طلاب جدد هذا الشهر' : filters.kind === 'students-paused' ? 'طلاب متوقفون' : 'كل الطلاب',
        total,
        rows: rows.map((row) =>
          drillRow({
            name: row.name,
            code: row.code,
            gradeName: row.gradeName,
            groupName: row.groupName,
            at: row.at,
            label: row.status === 'paused' ? 'موقوف' : 'نشط',
          }),
        ),
      };
    }
    case 'handouts-reserved':
    case 'handouts-paid':
    case 'handouts-delivered':
    case 'handouts-operations': {
      const action = filters.kind === 'handouts-reserved' ? 'reserve' : filters.kind === 'handouts-paid' ? 'pay' : filters.kind === 'handouts-delivered' ? 'deliver' : null;
      const where = `o.cancelled_at IS NULL AND substr(o.at,1,7)=?${action ? ' AND o.action=?' : ''}`;
      const params: unknown[] = action ? [month, action] : [month];
      const rows = db
        .prepare(
          `SELECT s.name, s.code, g.name AS gradeName, h.name AS handoutName, o.action, o.at,
                  o.amount_cents AS amountCents
           FROM handout_operations o JOIN students s ON s.id=o.student_id JOIN handouts h ON h.id=o.handout_id
           LEFT JOIN grades g ON g.id=s.grade_id
           WHERE ${where} ORDER BY o.at DESC, o.id DESC LIMIT ?`,
        )
        .all(...params, DRILL_LIMIT) as {
        name: string;
        code: number;
        gradeName: string | null;
        handoutName: string;
        action: 'reserve' | 'pay' | 'deliver';
        at: string;
        amountCents: number;
      }[];
      const total = (db.prepare(`SELECT COUNT(*) AS n FROM handout_operations o WHERE ${where}`).get(...params) as { n: number }).n;
      const actionLabel = { reserve: 'حجز', pay: 'دفع', deliver: 'تسليم' } as const;
      const titles = {
        'handouts-reserved': 'حجوزات المذكرات',
        'handouts-paid': 'مدفوعات المذكرات',
        'handouts-delivered': 'تسليمات المذكرات',
        'handouts-operations': 'عمليات المذكرات',
      } as const;
      return {
        kind: filters.kind,
        title: titles[filters.kind],
        total,
        rows: rows.map((row) =>
          drillRow({
            name: row.name,
            code: row.code,
            gradeName: row.gradeName,
            at: row.at,
            label: `${actionLabel[row.action]} — ${row.handoutName}`,
            amountCents: row.amountCents,
          }),
        ),
      };
    }
    case 'exam-scores':
    case 'followup-scores': {
      if (filters.examId == null) throw new Error('INVALID_INPUT');
      const exam = db
        .prepare(
          `SELECT e.id, e.name, e.date, e.max_degree AS maxDegree FROM exams e WHERE e.id=?`,
        )
        .get(filters.examId) as { id: number; name: string; date: string; maxDegree: number } | undefined;
      if (!exam) throw new Error(filters.kind === 'exam-scores' ? 'NOT_FOUND:exam' : 'NOT_FOUND:followup');
      const kindRow = db.prepare('SELECT kind FROM exams WHERE id=?').get(filters.examId) as { kind: string };
      const isExam = kindRow.kind === 'exam';
      if ((filters.kind === 'exam-scores') !== isExam) {
        throw new Error(filters.kind === 'exam-scores' ? 'NOT_FOUND:exam' : 'NOT_FOUND:followup');
      }
      const rows = db
        .prepare(
          `SELECT s.name, s.code, g.name AS gradeName,
                  (SELECT gr.name FROM student_group_assignments a LEFT JOIN groups gr ON gr.id=a.group_id
                    WHERE a.student_id=s.id AND a.to_date IS NULL ORDER BY a.id DESC LIMIT 1) AS groupName,
                  es.degree, es.entered_at AS at
           FROM exam_scores es JOIN students s ON s.id=es.student_id LEFT JOIN grades g ON g.id=s.grade_id
           WHERE es.exam_id=? ORDER BY s.name_normalized, s.id LIMIT ?`,
        )
        .all(filters.examId, DRILL_LIMIT) as {
        name: string;
        code: number;
        gradeName: string | null;
        groupName: string | null;
        degree: number;
        at: string;
      }[];
      const total = (db.prepare('SELECT COUNT(*) AS n FROM exam_scores WHERE exam_id=?').get(filters.examId) as { n: number }).n;
      return {
        kind: filters.kind,
        title: `${exam.name} — ${exam.date}`,
        total,
        rows: rows.map((row) =>
          drillRow({
            name: row.name,
            code: row.code,
            gradeName: row.gradeName,
            groupName: row.groupName,
            at: row.at,
            degree: row.degree,
            maxDegree: exam.maxDegree,
            percent: Math.round((row.degree * 1000) / exam.maxDegree) / 10,
          }),
        ),
      };
    }
    case 'receivables': {
      const { debtors } = debtorsFor(db, settings, filters, now);
      const grades = new Map<number, string>();
      const rows = debtors.slice(0, DRILL_LIMIT).map((row) =>
        drillRow({
          name: row.name,
          code: row.code,
          label: row.state === 'late' ? 'متأخر' : 'مستحق',
          amountCents: row.amountCents,
          count: row.arrearsMonths,
          note: grades.get(row.studentId) ?? null,
        }),
      );
      return { kind: filters.kind, title: 'المستحقات والمتبقي', total: debtors.length, rows };
    }
  }
}

export function reportDefaults(now: Date = new Date()): { month: string } {
  return { month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` };
}
