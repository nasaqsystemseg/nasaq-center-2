import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import { addMonths, endOfMonth, monthLabel, startOfMonth } from '@shared/domain/time';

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
  summary: {
    revenue: number;
    expenses: number;
    net: number;
    attendanceRate: number | null;
    students: number;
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

export function reportData(db: DB, settings: SettingsService, filters: ReportFilters, _canMoney: boolean): ReportData {
  const month = filters.month;
  const compareMonth = filters.compare ? (filters.compareMonth ?? addMonths(month, -1)) : null;
  const current = financialFor(db, month, filters);
  const previous = compareMonth ? financialFor(db, compareMonth, filters) : null;
  const growth = previous && previous.revenue > 0 ? Math.round(((current.revenue - previous.revenue) * 1000) / previous.revenue) / 10 : null;

  const rows = db
    .prepare(
      `SELECT p.created_at AS at, CASE p.kind WHEN 'subscription' THEN 'اشتراك' ELSE 'مذكرة' END AS kind,
              p.amount_cents AS amountCents, u.display_name AS userName, p.note
       FROM payments p LEFT JOIN users u ON u.id=p.created_by
       WHERE p.status='active' AND substr(p.created_at,1,7)=?
       UNION ALL
       SELECT e.created_at AS at, 'مصروف' AS kind, -e.amount_cents AS amountCents, u.display_name AS userName, e.note
       FROM expenses e LEFT JOIN users u ON u.id=e.created_by
       WHERE e.status='active' AND substr(e.date,1,7)=?
       ORDER BY at DESC LIMIT 100`,
    )
    .all(month, month) as { at: string; kind: string; amountCents: number; userName: string | null; note: string | null }[];

  const dayRows = db
    .prepare(
      `SELECT substr(created_at,1,10) AS date, SUM(amount_cents) AS amount FROM payments
       WHERE status='active' AND substr(created_at,1,7)=? GROUP BY substr(created_at,1,10)
       UNION ALL
       SELECT date, -SUM(amount_cents) AS amount FROM expenses
       WHERE status='active' AND substr(date,1,7)=? GROUP BY date`,
    )
    .all(month, month) as { date: string; amount: number }[];
  const revenueDays = dayRows.filter((d) => d.amount > 0);
  const topDay = revenueDays.sort((a, b) => b.amount - a.amount)[0] ?? null;
  const lowDay = [...revenueDays].sort((a, b) => a.amount - b.amount)[0] ?? null;
  const daysWithRevenue = revenueDays.length;
  const averageDaily = daysWithRevenue ? Math.round(current.revenue / daysWithRevenue) : 0;
  const averageTicket = current.operationCount ? Math.round(current.revenue / current.operationCount) : 0;

  const attendance = attendanceFor(db, month, filters);
  const previousAttendance = compareMonth ? attendanceFor(db, compareMonth, filters) : null;
  const dayAttendance = db
    .prepare(
      `SELECT se.date,
              SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ? GROUP BY se.date ORDER BY se.date`,
    )
    .all(startOfMonth(month), endOfMonth(month)) as { date: string; present: number | null; absent: number | null }[];
  const groupAttendance = db
    .prepare(
      `SELECT se.group_id AS groupId, COALESCE(g.name, 'حصة إضافية') AS name,
              SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       LEFT JOIN groups g ON g.id=se.group_id
       WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ? AND se.group_id IS NOT NULL
       GROUP BY se.group_id ORDER BY present DESC`,
    )
    .all(startOfMonth(month), endOfMonth(month)) as { groupId: number; name: string; present: number | null; absent: number | null }[];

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
  const previousTotal = compareMonth
    ? (db
        .prepare(
          `SELECT COUNT(*) AS n FROM students WHERE status!='archived' AND substr(registered_at,1,7)<=? ${studentWhere.length ? `AND ${studentWhere.join(' AND ')}` : ''}`,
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
       WHERE substr(e.date,1,7)=? GROUP BY e.id ORDER BY e.date`,
    )
    .all(month) as { examId: number; name: string; average: number | null; passRate: number | null }[];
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
    summary: {
      revenue: current.revenue,
      expenses: current.expenses,
      net: current.profit,
      attendanceRate: attendance.rate,
      students: total,
    },
  };
}

export function reportDefaults(now: Date = new Date()): { month: string } {
  return { month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` };
}
