import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { loadPaymentContext, statusForStudent } from './paymentStatus';
import {
  calculateGroupScore,
  calculateStudentScore,
  type RiskLevel,
  type Trend,
} from '@shared/domain/score';
import { addDays, addMonths, endOfMonth, monthKeyOf, monthLabel, startOfMonth, todayDateOnly } from '@shared/domain/time';

export interface PerformanceFilters {
  gradeId?: number;
  groupId?: number;
  from?: string;
  to?: string;
  examId?: number;
  studentStatus?: 'active' | 'paused' | 'all';
  risk?: RiskLevel | 'all';
  /** Internal scope for incremental refresh; never accepted from IPC. */
  studentIds?: number[];
  /** Internal: stored rows do not contain the payment state, so the refresh skips that query. */
  skipPaymentState?: boolean;
}

interface StudentMetric {
  studentId: number;
  code: number;
  name: string;
  gradeId: number | null;
  gradeName: string | null;
  groupId: number | null;
  groupName: string | null;
  registeredAt: string;
  attendanceRate: number | null;
  present: number;
  absent: number;
  attendanceTotal: number;
  avgDegree: number | null;
  examCount: number;
  examPercents: number[];
  highAbsence: boolean;
  paymentState: string;
  score: number | null;
  risk: RiskLevel;
  riskReasons: string[];
  trend: Trend;
  stddev: number;
}

function rangeOf(filters: PerformanceFilters, now: Date): { from: string; to: string } {
  const to = filters.to ?? todayDateOnly(now);
  const from = filters.from ?? addDays(to, -29);
  return { from, to };
}

function previousRange(from: string, to: string): { from: string; to: string } {
  const days = Math.max(1, Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86_400_000) + 1);
  const prevTo = addDays(from, -1);
  return { from: addDays(prevTo, -days + 1), to: prevTo };
}

function loadMetrics(db: DB, settings: SettingsService, filters: PerformanceFilters, now: Date): StudentMetric[] {
  const { from, to } = rangeOf(filters, now);
  const statusFilter = filters.studentStatus === 'all' ? "s.status!='archived'" : filters.studentStatus === 'paused' ? "s.status='paused'" : "s.status='active'";
  const params: unknown[] = [];
  const where: string[] = [statusFilter];
  if (filters.gradeId) {
    where.push('s.grade_id=?');
    params.push(filters.gradeId);
  }
  if (filters.groupId) {
    where.push('sga.group_id=?');
    params.push(filters.groupId);
  }
  if (filters.studentIds && filters.studentIds.length > 0) {
    where.push(`s.id IN (${filters.studentIds.map(() => '?').join(',')})`);
    params.push(...filters.studentIds);
  }
  const students = db
    .prepare(
      `SELECT s.id, s.code, s.name, s.grade_id AS gradeId, g.name AS gradeName, sga.group_id AS groupId, gr.name AS groupName,
              s.registered_at AS registeredAt
       FROM students s
       LEFT JOIN grades g ON g.id=s.grade_id
       LEFT JOIN student_group_assignments sga ON sga.student_id=s.id AND sga.to_date IS NULL
       LEFT JOIN groups gr ON gr.id=sga.group_id
       WHERE ${where.join(' AND ')} ORDER BY s.name_normalized`,
    )
    .all(...params) as {
    id: number;
    code: number;
    name: string;
    gradeId: number | null;
    gradeName: string | null;
    groupId: number | null;
    groupName: string | null;
    registeredAt: string;
  }[];

  const attendanceRows = db
    .prepare(
      `SELECT a.student_id AS studentId,
              SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,
              COUNT(*) AS total
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?
       GROUP BY a.student_id`,
    )
    .all(from, to) as { studentId: number; present: number; absent: number; total: number }[];
  const attendance = new Map(attendanceRows.map((r) => [r.studentId, r]));

  const examWhere = [
    `es.student_id IN (SELECT s.id FROM students s
       LEFT JOIN student_group_assignments sga ON sga.student_id=s.id AND sga.to_date IS NULL
       WHERE ${where.join(' AND ')})`,
    'e.date BETWEEN ? AND ?',
  ];
  const examParams: unknown[] = [...params, from, to];
  if (filters.examId) {
    examWhere.push('e.id=?');
    examParams.push(filters.examId);
  }
  const examRows = db
    .prepare(
      `SELECT es.student_id AS studentId, es.degree * 100.0 / e.max_degree AS percent
       FROM exam_scores es JOIN exams e ON e.id=es.exam_id
       WHERE ${examWhere.join(' AND ')} ORDER BY e.date, e.id`,
    )
    .all(...examParams) as { studentId: number; percent: number }[];
  const examMap = new Map<number, number[]>();
  for (const r of examRows) {
    const list = examMap.get(r.studentId) ?? [];
    list.push(r.percent);
    examMap.set(r.studentId, list);
  }

  const ctx = filters.skipPaymentState ? null : loadPaymentContext(db, settings);
  const highAbsenceThreshold = settings.getNumber('attendance.absenceThreshold');
  const config = {
    degreeWeight: settings.getNumber('analytics.degreeWeight') / 100,
    attendanceWeight: settings.getNumber('analytics.attendanceWeight') / 100,
    passPercent: settings.getNumber('exams.passPercent'),
    declinePoints: settings.getNumber('analytics.declinePoints'),
  };

  return students.map((s) => {
    const a = attendance.get(s.id);
    const attendanceRate = a && a.total > 0 ? Math.round((a.present * 1000) / a.total) / 10 : null;
    const percents = examMap.get(s.id) ?? [];
    const highAbsence = (a?.absent ?? 0) >= highAbsenceThreshold;
    const score = calculateStudentScore({
      examPercents: percents,
      attendanceRate,
      highAbsence,
      config,
    });
    const payment = ctx ? statusForStudent(ctx, { id: s.id, registeredAt: s.registeredAt, gradeId: s.gradeId }, now) : null;
    const stddev =
      percents.length < 2
        ? 0
        : Math.sqrt(
            percents.reduce((acc, p) => acc + (p - (score.avgDegreePct ?? 0)) ** 2, 0) / percents.length,
          );
    return {
      studentId: s.id,
      code: s.code,
      name: s.name,
      gradeId: s.gradeId,
      gradeName: s.gradeName,
      groupId: s.groupId,
      groupName: s.groupName,
      registeredAt: s.registeredAt,
      attendanceRate,
      present: a?.present ?? 0,
      absent: a?.absent ?? 0,
      attendanceTotal: a?.total ?? 0,
      avgDegree: score.avgDegreePct == null ? null : Math.round(score.avgDegreePct * 10) / 10,
      examCount: percents.length,
      examPercents: percents,
      highAbsence,
      paymentState: payment?.state ?? '',
      score: score.score,
      risk: score.risk,
      riskReasons: score.riskReasons,
      trend: score.trend,
      stddev: Math.round(stddev * 10) / 10,
    };
  });
}

function aggregate(metrics: StudentMetric[], settings: SettingsService): {
  avgDegree: number | null;
  passRate: number | null;
  passCount: number;
  scoreCount: number;
  attendanceRate: number | null;
  present: number;
  attendanceTotal: number;
  activeStudents: number;
} {
  const withScores = metrics.filter((m) => m.avgDegree != null);
  const passPercent = settings.getNumber('exams.passPercent');
  const passCount = withScores.filter((m) => m.avgDegree! >= passPercent).length;
  const present = metrics.reduce((acc, m) => acc + m.present, 0);
  const attendanceTotal = metrics.reduce((acc, m) => acc + m.attendanceTotal, 0);
  return {
    avgDegree: withScores.length ? Math.round((withScores.reduce((acc, m) => acc + m.avgDegree!, 0) / withScores.length) * 10) / 10 : null,
    passRate: withScores.length ? Math.round((passCount * 1000) / withScores.length) / 10 : null,
    passCount,
    scoreCount: withScores.length,
    attendanceRate: attendanceTotal ? Math.round((present * 1000) / attendanceTotal) / 10 : null,
    present,
    attendanceTotal,
    activeStudents: metrics.length,
  };
}

function revenueIn(db: DB, from: string, to: string): number {
  return (
    db
      .prepare(
        "SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status='active' AND substr(created_at,1,10) BETWEEN ? AND ?",
      )
      .get(from, to) as { n: number }
  ).n;
}

function delta(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null;
  return Math.round((current - previous) * 10) / 10;
}

function trendSeries(db: DB, filters: PerformanceFilters, settings: SettingsService, now: Date): { label: string; avgDegree: number | null; attendanceRate: number | null }[] {
  const { from, to } = rangeOf(filters, now);
  const months: string[] = [];
  let cursor = monthKeyOf(new Date(`${from}T00:00:00`));
  const end = monthKeyOf(new Date(`${to}T00:00:00`));
  for (let i = 0; i < 12 && cursor <= end; i += 1) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
  }
  return months.map((month) => {
    const mFrom = startOfMonth(month) < from ? from : startOfMonth(month);
    const mTo = endOfMonth(month) > to ? to : endOfMonth(month);
    const row = db
      .prepare(
        `SELECT AVG(es.degree * 100.0 / e.max_degree) AS avgPercent
         FROM exam_scores es JOIN exams e ON e.id=es.exam_id
         WHERE e.date BETWEEN ? AND ?`,
      )
      .get(mFrom, mTo) as { avgPercent: number | null };
    const attendance = db
      .prepare(
        `SELECT SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present, COUNT(*) AS total
         FROM attendances a JOIN sessions se ON se.id=a.session_id
         WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?`,
      )
      .get(mFrom, mTo) as { present: number | null; total: number | null };
    return {
      label: monthLabel(month),
      avgDegree: row.avgPercent == null ? null : Math.round(row.avgPercent * 10) / 10,
      attendanceRate: attendance.total ? Math.round(((attendance.present ?? 0) * 1000) / attendance.total) / 10 : null,
    };
  });
}

export interface PerformanceData {
  from: string;
  to: string;
  generatedAt: string;
  kpis: {
    avgDegree: number | null;
    passRate: number | null;
    passCount: number;
    scoreCount: number;
    attendanceRate: number | null;
    present: number;
    attendanceTotal: number;
    activeStudents: number;
    revenueCents: number | null;
    deltas: { avgDegree: number | null; passRate: number | null; attendanceRate: number | null; activeStudents: number | null; revenueCents: number | null };
  };
  trend: { label: string; avgDegree: number | null; attendanceRate: number | null }[];
  distribution: { band: string; count: number }[];
  scatter: { studentId: number; name: string; attendanceRate: number; avgDegree: number }[];
  groups: {
    groupId: number;
    name: string;
    gradeName: string;
    studentsCount: number;
    avgDegree: number | null;
    attendanceRate: number | null;
    stddev: number;
    score: number | null;
    risk: RiskLevel;
    trend: Trend;
  }[];
  exams: { examId: number; name: string; date: string; avgPercent: number | null; passRate: number | null; difficulty: 'easy' | 'medium' | 'hard' }[];
  students: StudentMetric[];
  /** When the background refresh last wrote the stored tables (T-111). */
  analytics: { updatedAt: string | null; students: number; groups: number };
  snapshot: {
    atRisk: { studentId: number; name: string; risk: RiskLevel }[];
    excellent: { studentId: number; name: string; score: number | null }[];
    groupsNeedAttention: { groupId: number; name: string; attendanceRate: number | null }[];
    commitment: { attendance: number | null; payments: number | null; handouts: number | null; total: number | null };
  };
  indicators: {
    atRisk: { studentId: number; name: string; code: number; reason: string; action: string }[];
    improving: { studentId: number; name: string; code: number; reason: string; action: string }[];
    quickWins: { studentId: number; name: string; code: number; reason: string; action: string }[];
  };
}

/**
 * Group aggregates derived from student metrics. One implementation feeds both
 * `performanceData` and the incremental refresh, so a stored row can never
 * disagree with the live screen.
 */
function groupRows(metrics: StudentMetric[], settings: SettingsService): PerformanceData['groups'] {
  const passPercent = settings.getNumber('exams.passPercent');
  const groupMap = new Map<
    number,
    { name: string; gradeName: string; metrics: StudentMetric[]; trends: Trend[]; stddevs: number[] }
  >();
  for (const m of metrics) {
    if (m.groupId == null) continue;
    const entry = groupMap.get(m.groupId) ?? { name: m.groupName ?? '', gradeName: m.gradeName ?? '', metrics: [], trends: [], stddevs: [] };
    entry.metrics.push(m);
    entry.trends.push(m.trend);
    entry.stddevs.push(m.stddev);
    groupMap.set(m.groupId, entry);
  }
  return [...groupMap.entries()]
    .map(([groupId, entry]) => {
      const agg = aggregate(entry.metrics, settings);
      const percents = entry.metrics.flatMap((m) => m.examPercents);
      const score = calculateGroupScore({
        examPercents: percents,
        attendanceRate: agg.attendanceRate,
        studentsCount: entry.metrics.length,
        attendanceRiskPercent: settings.getNumber('analytics.riskAttendancePercent'),
        config: {
          degreeWeight: settings.getNumber('analytics.degreeWeight') / 100,
          attendanceWeight: settings.getNumber('analytics.attendanceWeight') / 100,
          passPercent,
          declinePoints: settings.getNumber('analytics.declinePoints'),
        },
      });
      return {
        groupId,
        name: entry.name,
        gradeName: entry.gradeName,
        studentsCount: entry.metrics.length,
        avgDegree: agg.avgDegree,
        attendanceRate: agg.attendanceRate,
        stddev: entry.stddevs.length
          ? Math.round((entry.stddevs.reduce((a, b) => a + b, 0) / entry.stddevs.length) * 10) / 10
          : 0,
        score: score.score,
        risk: score.risk,
        trend: score.trend,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

export function performanceData(
  db: DB,
  settings: SettingsService,
  now: Date,
  filters: PerformanceFilters,
  canMoney: boolean,
): PerformanceData {
  const { from, to } = rangeOf(filters, now);
  const metrics = loadMetrics(db, settings, filters, now);
  const current = aggregate(metrics, settings);
  const prevRange = previousRange(from, to);
  // The previous period is only compared on degrees/attendance/pass counts, so
  // it must not compute a payment state for every student (twice the work).
  const previous = aggregate(
    loadMetrics(db, settings, { ...filters, from: prevRange.from, to: prevRange.to, skipPaymentState: true }, now),
    settings,
  );
  const revenue = canMoney ? revenueIn(db, from, to) : null;
  const previousRevenue = canMoney ? revenueIn(db, prevRange.from, prevRange.to) : null;

  const passPercent = settings.getNumber('exams.passPercent');
  const bandCount = (min: number, max: number) =>
    metrics.filter((m) => m.avgDegree != null && m.avgDegree >= min && m.avgDegree < max).length;
  const distribution = [
    { band: 'ممتاز', count: bandCount(90, 101) },
    { band: 'جيد جدًا', count: bandCount(75, 90) },
    { band: 'جيد', count: bandCount(60, 75) },
    { band: 'مقبول', count: bandCount(passPercent, 60) },
    { band: 'ضعيف', count: metrics.filter((m) => m.avgDegree != null && m.avgDegree < passPercent).length },
  ];

  const groups = groupRows(metrics, settings);

  const examRows = db
    .prepare(
      `SELECT e.id AS examId, e.name, e.date,
              AVG(es.degree * 100.0 / e.max_degree) AS avgPercent,
              AVG(CASE WHEN es.degree >= COALESCE(e.pass_degree, e.max_degree*0.5) THEN 100.0 ELSE 0 END) AS passRate
       FROM exams e LEFT JOIN exam_scores es ON es.exam_id=e.id
       WHERE e.date BETWEEN ? AND ? ${filters.examId ? 'AND e.id=?' : ''}
       GROUP BY e.id ORDER BY e.date DESC`,
    )
    .all(...(filters.examId ? [from, to, filters.examId] : [from, to])) as {
    examId: number;
    name: string;
    date: string;
    avgPercent: number | null;
    passRate: number | null;
  }[];
  const exams = examRows.map((e) => ({
    ...e,
    avgPercent: e.avgPercent == null ? null : Math.round(e.avgPercent * 10) / 10,
    passRate: e.passRate == null ? null : Math.round(e.passRate * 10) / 10,
    difficulty: (e.avgPercent == null ? 'medium' : e.avgPercent >= 75 ? 'easy' : e.avgPercent >= 50 ? 'medium' : 'hard') as
      | 'easy'
      | 'medium'
      | 'hard',
  }));

  const commitmentAttendance = current.present;
  const commitmentTotal = current.attendanceTotal;
  // `loadMetrics` already computed the shared payment state for each row; do
  // not repeat that rule a second time for all 100k students.
  let paid = 0;
  for (const m of metrics) {
    if (m.paymentState === 'paid' || m.paymentState === 'exempt') paid += 1;
  }
  const paymentCount = metrics.length;
  const handoutCounts = db.prepare(
    `SELECT SUM(CASE WHEN action='deliver' AND cancelled_at IS NULL THEN 1 ELSE 0 END) AS delivered,
            COUNT(DISTINCT CASE WHEN action='reserve' THEN id END) AS reserved
     FROM handout_operations WHERE at BETWEEN ? AND ?`,
  ).get(`${from}T00:00:00`, `${to}T23:59:59`) as { delivered: number | null; reserved: number | null };
  const attendancePct = commitmentTotal ? Math.round((commitmentAttendance * 1000) / commitmentTotal) / 10 : null;
  const paymentPct = paymentCount ? Math.round((paid * 1000) / paymentCount) / 10 : null;
  const handoutPct = handoutCounts.reserved ? Math.round(((handoutCounts.delivered ?? 0) * 1000) / handoutCounts.reserved) / 10 : null;
  const parts = [attendancePct, paymentPct, handoutPct].filter((x): x is number => x != null);
  const totalCommitment = parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 10) / 10 : null;

  const atRisk = metrics.filter((m) => m.risk === 'red');
  const improving = metrics.filter((m) => m.trend === 'up');
  const quickWins = metrics.filter((m) => m.risk !== 'green' && (m.attendanceRate ?? 0) >= 80 && (m.avgDegree ?? 0) < passPercent);

  const storedStudents = db.prepare('SELECT COUNT(*) AS n, MAX(updated_at) AS at FROM analytics_students').get() as {
    n: number;
    at: string | null;
  };
  const storedGroups = db.prepare('SELECT COUNT(*) AS n, MAX(updated_at) AS at FROM analytics_groups').get() as {
    n: number;
    at: string | null;
  };
  const analyticsUpdatedAt = [storedStudents.at, storedGroups.at].filter((value): value is string => !!value).sort().at(-1) ?? null;

  return {
    from,
    to,
    generatedAt: now.toISOString(),
    analytics: { updatedAt: analyticsUpdatedAt, students: storedStudents.n, groups: storedGroups.n },
    kpis: {
      avgDegree: current.avgDegree,
      passRate: current.passRate,
      passCount: current.passCount,
      scoreCount: current.scoreCount,
      attendanceRate: current.attendanceRate,
      present: current.present,
      attendanceTotal: current.attendanceTotal,
      activeStudents: current.activeStudents,
      revenueCents: revenue,
      deltas: {
        avgDegree: delta(current.avgDegree, previous.avgDegree),
        passRate: delta(current.passRate, previous.passRate),
        attendanceRate: delta(current.attendanceRate, previous.attendanceRate),
        activeStudents: delta(current.activeStudents, previous.activeStudents),
        revenueCents: delta(revenue, previousRevenue),
      },
    },
    trend: trendSeries(db, filters, settings, now),
    distribution,
    scatter: metrics
      .filter((m) => m.attendanceRate != null && m.avgDegree != null)
      .map((m) => ({ studentId: m.studentId, name: m.name, attendanceRate: m.attendanceRate!, avgDegree: m.avgDegree! })),
    groups,
    exams,
    students: metrics,
    snapshot: {
      atRisk: atRisk.slice(0, 6).map((m) => ({ studentId: m.studentId, name: m.name, risk: m.risk })),
      excellent: metrics
        .filter((m) => (m.score ?? 0) >= 85)
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
        .slice(0, 5)
        .map((m) => ({ studentId: m.studentId, name: m.name, score: m.score })),
      groupsNeedAttention: groups.filter((g) => g.risk !== 'green').slice(0, 5).map((g) => ({ groupId: g.groupId, name: g.name, attendanceRate: g.attendanceRate })),
      commitment: {
        attendance: attendancePct,
        payments: paymentPct,
        handouts: handoutPct,
        total: totalCommitment,
      },
    },
    indicators: {
      atRisk: atRisk.slice(0, 20).map((m) => ({
        studentId: m.studentId,
        name: m.name,
        code: m.code,
        reason: [m.highAbsence ? 'غياب عالٍ' : '', (m.avgDegree ?? 100) < passPercent ? 'درجات منخفضة' : '', m.trend === 'down' ? 'تراجع مستمر' : '']
          .filter(Boolean)
          .join(' + '),
        action: 'تواصل مع ولي الأمر',
      })),
      improving: improving.slice(0, 20).map((m) => ({
        studentId: m.studentId,
        name: m.name,
        code: m.code,
        reason: 'تحسن في الدرجات والحضور',
        action: 'متابعة خاصة',
      })),
      quickWins: quickWins.slice(0, 20).map((m) => ({
        studentId: m.studentId,
        name: m.name,
        code: m.code,
        reason: 'حضور جيد ودرجات قريبة من النجاح',
        action: 'مراجعة قصيرة',
      })),
    },
  };
}

export function compareGroups(
  db: DB,
  settings: SettingsService,
  now: Date,
  from: string,
  to: string,
  groupA: number,
  groupB: number,
): {
  a: { groupId: number; name: string; avgDegree: number | null; attendanceRate: number | null; score: number | null };
  b: { groupId: number; name: string; avgDegree: number | null; attendanceRate: number | null; score: number | null };
  exams: { name: string; aAvg: number | null; bAvg: number | null }[];
} {
  const build = (groupId: number) => {
    const data = performanceData(db, settings, now, { from, to, groupId }, false);
    const g = data.groups[0];
    const name = (db.prepare('SELECT name FROM groups WHERE id=?').get(groupId) as { name: string } | undefined)?.name ?? '';
    return { groupId, name, avgDegree: g?.avgDegree ?? null, attendanceRate: g?.attendanceRate ?? null, score: g?.score ?? null };
  };
  const examRows = db
    .prepare(
      `SELECT e.id, e.name,
              AVG(CASE WHEN sga.group_id=? THEN es.degree * 100.0 / e.max_degree END) AS aAvg,
              AVG(CASE WHEN sga.group_id=? THEN es.degree * 100.0 / e.max_degree END) AS bAvg
       FROM exams e JOIN exam_scores es ON es.exam_id=e.id
       JOIN students s ON s.id=es.student_id
       LEFT JOIN student_group_assignments sga ON sga.student_id=s.id AND sga.to_date IS NULL
       WHERE e.date BETWEEN ? AND ?
       GROUP BY e.id ORDER BY e.date`,
    )
    .all(groupA, groupB, from, to) as { id: number; name: string; aAvg: number | null; bAvg: number | null }[];
  return {
    a: build(groupA),
    b: build(groupB),
    exams: examRows.map((e) => ({
      name: e.name,
      aAvg: e.aAvg == null ? null : Math.round(e.aAvg * 10) / 10,
      bAvg: e.bAvg == null ? null : Math.round(e.bAvg * 10) / 10,
    })),
  };
}

/** The analytics tables always describe this window, so live and stored rows use the same range. */
export const ANALYTICS_WINDOW_DAYS = 90;

function analyticsFrom(now: Date): string {
  return addDays(todayDateOnly(now), -ANALYTICS_WINDOW_DAYS);
}

function writeAnalyticsRows(
  db: DB,
  data: { students: StudentMetric[]; groups: PerformanceData['groups'] },
  now: Date,
  actorId: number | null,
  action: 'analytics.recompute' | 'analytics.refresh',
  mode: 'full' | 'incremental',
): void {
  const upsertStudent = db.prepare(
    `INSERT INTO analytics_students (student_id, avg_degree_pct, attendance_rate, score, risk, risk_reasons, updated_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(student_id) DO UPDATE SET avg_degree_pct=excluded.avg_degree_pct, attendance_rate=excluded.attendance_rate,
       score=excluded.score, risk=excluded.risk, risk_reasons=excluded.risk_reasons, updated_at=excluded.updated_at`,
  );
  const upsertGroup = db.prepare(
    `INSERT INTO analytics_groups (group_id, avg_degree_pct, attendance_rate, score, risk, risk_reasons, students_count, stddev, trend, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(group_id) DO UPDATE SET avg_degree_pct=excluded.avg_degree_pct, attendance_rate=excluded.attendance_rate,
       score=excluded.score, risk=excluded.risk, risk_reasons=excluded.risk_reasons, students_count=excluded.students_count,
       stddev=excluded.stddev, trend=excluded.trend, updated_at=excluded.updated_at`,
  );
  const at = now.toISOString();
  db.transaction(() => {
    for (const m of data.students) {
      upsertStudent.run(m.studentId, m.avgDegree, m.attendanceRate, m.score, m.risk, JSON.stringify(m.riskReasons), at);
    }
    for (const g of data.groups) {
      upsertGroup.run(g.groupId, g.avgDegree, g.attendanceRate, g.score, g.risk, JSON.stringify([]), g.studentsCount, g.stddev, g.trend, at);
    }
    writeLog(db, {
      action,
      entity: 'analytics',
      entityId: null,
      details: { mode, students: data.students.length, groups: data.groups.length },
      userId: actorId,
      at,
    });
  })();
}

/** Full recompute, used by the UI button, the demo seed and the soak run. */
export function recomputeAnalytics(
  db: DB,
  settings: SettingsService,
  actor: SessionUser | null,
  now: Date,
): { students: number; groups: number } {
  const data = performanceData(db, settings, now, { from: analyticsFrom(now) }, false);
  writeAnalyticsRows(db, data, now, actor?.id ?? null, 'analytics.recompute', 'full');
  return { students: data.students.length, groups: data.groups.length };
}

export interface AnalyticsScope {
  /** Recompute every student (unknown scope, settings change, restore). */
  all?: boolean;
  studentIds?: number[];
  groupIds?: number[];
}

export interface AnalyticsRefreshResult {
  mode: 'full' | 'incremental';
  students: number;
  groups: number;
  durationMs: number;
}

/**
 * Refresh the analytics tables. With a known scope only the affected students
 * and the groups that contain them are recomputed (the background path); an
 * unknown or empty scope falls back to the same full recompute the button uses.
 */
export function refreshAnalytics(
  db: DB,
  settings: SettingsService,
  now: Date,
  scope: AnalyticsScope,
  actorId: number | null = null,
): AnalyticsRefreshResult {
  const started = performance.now();
  const from = analyticsFrom(now);
  const ids = [...new Set(scope.studentIds ?? [])].filter((id) => Number.isInteger(id) && id > 0);
  const explicitGroups = [...new Set(scope.groupIds ?? [])].filter((id) => Number.isInteger(id) && id > 0);

  if (scope.all || (ids.length === 0 && explicitGroups.length === 0)) {
    const data = performanceData(db, settings, now, { from }, false);
    writeAnalyticsRows(db, data, now, actorId, 'analytics.refresh', 'full');
    return {
      mode: 'full',
      students: data.students.length,
      groups: data.groups.length,
      durationMs: Math.round(performance.now() - started),
    };
  }

  // Stored rows never include the payment state, so neither query loads it.
  const students = ids.length > 0 ? loadMetrics(db, settings, { from, studentIds: ids, skipPaymentState: true }, now) : [];
  const groupIds = new Set<number>(explicitGroups);
  for (const m of students) if (m.groupId != null) groupIds.add(m.groupId);
  const groupMetrics = [...groupIds].flatMap((groupId) =>
    loadMetrics(db, settings, { from, groupId, skipPaymentState: true }, now),
  );
  const groups = groupRows(groupMetrics, settings);

  writeAnalyticsRows(db, { students, groups }, now, actorId, 'analytics.refresh', 'incremental');
  return {
    mode: 'incremental',
    students: students.length,
    groups: groups.length,
    durationMs: Math.round(performance.now() - started),
  };
}
