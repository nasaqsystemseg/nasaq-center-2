import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { loadPaymentContext, statusForStudent } from './paymentStatus';
import {
  calculateGroupScore,
  calculateStudentScore,
  combineAverages,
  type RiskLevel,
  type Trend,
  type AcademicShares,
} from '@shared/domain/score';
import { addDays, addMonths, endOfMonth, monthKeyOf, monthLabel, startOfMonth, todayDateOnly, toLocalISO, weekdayIndex } from '@shared/domain/time';

export interface PerformanceFilters {
  gradeId?: number;
  groupId?: number;
  from?: string;
  to?: string;
  examId?: number;
  studentStatus?: 'active' | 'paused' | 'all';
  risk?: RiskLevel | 'all';
  /** Smart filters of the Performance students table (owner improvement). */
  minAbsent?: number;
  maxDegree?: number;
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
  /** Follow-ups count towards the academic average (FEATURE-FOLLOWUPS). */
  followupAvg: number | null;
  followupCount: number;
  dailyAvg: number | null;
  weeklyAvg: number | null;
  dailyPercents: number[];
  weeklyPercents: number[];
  highAbsence: boolean;
  paymentState: string;
  score: number | null;
  risk: RiskLevel;
  riskReasons: string[];
  trend: Trend;
  stddev: number;
  /** Average of the later half of the scores minus the earlier half (null under 2 scores). */
  improvement: number | null;
}

/**
 * «أعلى تحسن»: one definition used by the students table. The scores are in
 * date order; a student with two scores improves by the difference, with more
 * scores by the later half's average minus the earlier half's average.
 */
function improvementOf(ordered: number[]): number | null {
  if (ordered.length < 2) return null;
  const mid = Math.floor(ordered.length / 2);
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  return Math.round((mean(ordered.slice(mid)) - mean(ordered.slice(0, mid))) * 10) / 10;
}

function rangeOf(filters: PerformanceFilters, now: Date): { from: string; to: string } {
  const to = filters.to ?? todayDateOnly(now);
  const from = filters.from ?? addDays(to, -29);
  return { from, to };
}

/**
 * The weights live in settings and are read in one place, so a saved score and
 * a live screen can never use different splits.
 */
function academicShares(settings: SettingsService): AcademicShares {
  return {
    examsShare: settings.getNumber('analytics.examsShare'),
    followupsShare: settings.getNumber('analytics.followupsShare'),
    dailyShare: settings.getNumber('analytics.dailyShare'),
    weeklyShare: settings.getNumber('analytics.weeklyShare'),
  };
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
  const scoreRows = db
    .prepare(
      `SELECT es.student_id AS studentId, e.kind, es.degree * 100.0 / e.max_degree AS percent
       FROM exam_scores es JOIN exams e ON e.id=es.exam_id
       WHERE ${examWhere.join(' AND ')} ORDER BY e.date, e.id`,
    )
    .all(...examParams) as { studentId: number; kind: 'exam' | 'daily' | 'weekly'; percent: number }[];
  interface KindLists {
    exam: number[];
    daily: number[];
    weekly: number[];
    /** Every percent in date order, used for trend and decline. */
    ordered: number[];
  }
  const scoreMap = new Map<number, KindLists>();
  for (const r of scoreRows) {
    const entry = scoreMap.get(r.studentId) ?? { exam: [], daily: [], weekly: [], ordered: [] };
    entry[r.kind].push(r.percent);
    entry.ordered.push(r.percent);
    scoreMap.set(r.studentId, entry);
  }

  const ctx = filters.skipPaymentState ? null : loadPaymentContext(db, settings);
  const highAbsenceThreshold = settings.getNumber('attendance.absenceThreshold');
  const shares = academicShares(settings);
  const config = {
    degreeWeight: settings.getNumber('analytics.degreeWeight') / 100,
    attendanceWeight: settings.getNumber('analytics.attendanceWeight') / 100,
    passPercent: settings.getNumber('exams.passPercent'),
    declinePoints: settings.getNumber('analytics.declinePoints'),
  };

  const metrics = students.map((s) => {
    const a = attendance.get(s.id);
    const attendanceRate = a && a.total > 0 ? Math.round((a.present * 1000) / a.total) / 10 : null;
    const lists = scoreMap.get(s.id) ?? { exam: [], daily: [], weekly: [], ordered: [] };
    const percents = lists.exam;
    const highAbsence = (a?.absent ?? 0) >= highAbsenceThreshold;
    const score = calculateStudentScore({
      examPercents: lists.exam,
      dailyPercents: lists.daily,
      weeklyPercents: lists.weekly,
      orderedPercents: lists.ordered,
      shares,
      attendanceRate,
      highAbsence,
      config,
    });
    const payment = ctx ? statusForStudent(ctx, { id: s.id, registeredAt: s.registeredAt, gradeId: s.gradeId }, now) : null;
    const stddev =
      lists.ordered.length < 2
        ? 0
        : Math.sqrt(
            lists.ordered.reduce((acc, p) => acc + (p - (score.avgDegreePct ?? 0)) ** 2, 0) / lists.ordered.length,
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
      followupAvg: score.followupAvgPct == null ? null : Math.round(score.followupAvgPct * 10) / 10,
      followupCount: lists.daily.length + lists.weekly.length,
      dailyAvg: score.dailyAvgPct == null ? null : Math.round(score.dailyAvgPct * 10) / 10,
      weeklyAvg: score.weeklyAvgPct == null ? null : Math.round(score.weeklyAvgPct * 10) / 10,
      dailyPercents: lists.daily,
      weeklyPercents: lists.weekly,
      highAbsence,
      paymentState: payment?.state ?? '',
      score: score.score,
      risk: score.risk,
      riskReasons: score.riskReasons,
      trend: score.trend,
      stddev: Math.round(stddev * 10) / 10,
      improvement: improvementOf(lists.ordered),
    };
  });
  // B-039: the «الخطر» filter was accepted by IPC but never applied, so a
  // chosen risk level changed nothing on screen. Apply it on the computed rows.
  return filters.risk && filters.risk !== 'all' ? metrics.filter((m) => m.risk === filters.risk) : metrics;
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
  followupAvg: number | null;
  followupCount: number;
} {
  const withScores = metrics.filter((m) => m.avgDegree != null);
  const percent = settings.getNumber('exams.passPercent');
  const passCount = withScores.filter((m) => m.avgDegree! >= percent).length;
  const present = metrics.reduce((acc, m) => acc + m.present, 0);
  const attendanceTotal = metrics.reduce((acc, m) => acc + m.attendanceTotal, 0);
  const withFollowups = metrics.filter((m) => m.followupAvg != null);
  return {
    avgDegree: withScores.length ? Math.round((withScores.reduce((acc, m) => acc + m.avgDegree!, 0) / withScores.length) * 10) / 10 : null,
    passRate: withScores.length ? Math.round((passCount * 1000) / withScores.length) / 10 : null,
    passCount,
    scoreCount: withScores.length,
    attendanceRate: attendanceTotal ? Math.round((present * 1000) / attendanceTotal) / 10 : null,
    present,
    attendanceTotal,
    activeStudents: metrics.length,
    followupAvg: withFollowups.length
      ? Math.round((withFollowups.reduce((acc, m) => acc + m.followupAvg!, 0) / withFollowups.length) * 10) / 10
      : null,
    followupCount: metrics.reduce((acc, m) => acc + m.followupCount, 0),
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
        `SELECT AVG(CASE WHEN e.kind='exam' THEN es.degree * 100.0 / e.max_degree END) AS examAvg,
                AVG(CASE WHEN e.kind='daily' THEN es.degree * 100.0 / e.max_degree END) AS dailyAvg,
                AVG(CASE WHEN e.kind='weekly' THEN es.degree * 100.0 / e.max_degree END) AS weeklyAvg
         FROM exam_scores es JOIN exams e ON e.id=es.exam_id
         WHERE e.date BETWEEN ? AND ?`,
      )
      .get(mFrom, mTo) as { examAvg: number | null; dailyAvg: number | null; weeklyAvg: number | null };
    const academic = combineAverages(row, academicShares(settings));
    const attendance = db
      .prepare(
        `SELECT SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present, COUNT(*) AS total
         FROM attendances a JOIN sessions se ON se.id=a.session_id
         WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?`,
      )
      .get(mFrom, mTo) as { present: number | null; total: number | null };
    return {
      label: monthLabel(month),
      avgDegree: academic.avgDegreePct == null ? null : Math.round(academic.avgDegreePct * 10) / 10,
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
    followupAvg: number | null;
    followupCount: number;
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
    followupAvg: number | null;
    attendanceRate: number | null;
    stddev: number;
    score: number | null;
    risk: RiskLevel;
    trend: Trend;
  }[];
  exams: { examId: number; name: string; date: string; avgPercent: number | null; passRate: number | null; difficulty: 'easy' | 'medium' | 'hard' }[];
  followups: {
    followupId: number;
    name: string;
    kind: 'daily' | 'weekly';
    date: string;
    avgPercent: number | null;
    passRate: number | null;
  }[];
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
      const examPercents = entry.metrics.flatMap((m) => m.examPercents);
      const dailyPercents = entry.metrics.flatMap((m) => m.dailyPercents);
      const weeklyPercents = entry.metrics.flatMap((m) => m.weeklyPercents);
      const score = calculateGroupScore({
        examPercents,
        dailyPercents,
        weeklyPercents,
        orderedPercents: [...examPercents, ...dailyPercents, ...weeklyPercents],
        shares: academicShares(settings),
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
        followupAvg: score.followupAvgPct == null ? null : Math.round(score.followupAvgPct * 10) / 10,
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

export interface PerformanceStudentRow {
  studentId: number;
  code: number;
  name: string;
  gradeName: string | null;
  groupId: number | null;
  groupName: string | null;
  score: number | null;
  avgDegree: number | null;
  attendanceRate: number | null;
  absent: number;
  risk: RiskLevel;
  trend: Trend;
  improvement: number | null;
}

export type PerformanceStudentSort =
  | 'score-desc'
  | 'score-asc'
  | 'degree-desc'
  | 'degree-asc'
  | 'attendance-desc'
  | 'attendance-asc'
  | 'improve-desc';

/**
 * One page of the Performance > Students table. The table used to ship every
 * student in `performance.data` (39 MB at 100k students); the screen now asks
 * for one page at a time, so the IPC payload stays small.
 */
export function performanceStudents(
  db: DB,
  settings: SettingsService,
  now: Date,
  filters: PerformanceFilters,
  query: { search?: string; sort?: PerformanceStudentSort; page?: number; pageSize?: number } = {},
): { items: PerformanceStudentRow[]; total: number; page: number; pageSize: number } {
  const pageSize = Math.min(Math.max(query.pageSize ?? 50, 1), 500);
  const page = Math.max(query.page ?? 1, 1);
  let rows = loadMetrics(db, settings, filters, now).map((m) => ({
    studentId: m.studentId,
    code: m.code,
    name: m.name,
    gradeName: m.gradeName,
    groupId: m.groupId,
    groupName: m.groupName,
    score: m.score,
    avgDegree: m.avgDegree,
    attendanceRate: m.attendanceRate,
    absent: m.absent,
    risk: m.risk,
    trend: m.trend,
    improvement: m.improvement,
  }));
  const term = (query.search ?? '').trim().toLowerCase();
  if (term) rows = rows.filter((row) => row.name.toLowerCase().includes(term) || String(row.code).includes(term));
  // Smart filters (SPEC 8.11): «غياب أكثر من N» and «درجة أقل من M».
  if (filters.minAbsent != null) rows = rows.filter((row) => row.absent > filters.minAbsent!);
  if (filters.maxDegree != null) {
    rows = rows.filter((row) => row.avgDegree != null && row.avgDegree < filters.maxDegree!);
  }
  const sort = query.sort ?? 'score-desc';
  rows.sort((a, b) => {
    switch (sort) {
      case 'score-asc':
        return (a.score ?? -1) - (b.score ?? -1);
      case 'degree-desc':
        return (b.avgDegree ?? -1) - (a.avgDegree ?? -1);
      case 'degree-asc':
        return (a.avgDegree ?? -1) - (b.avgDegree ?? -1);
      case 'attendance-desc':
        return (b.attendanceRate ?? -1) - (a.attendanceRate ?? -1);
      case 'attendance-asc':
        return (a.attendanceRate ?? -1) - (b.attendanceRate ?? -1);
      case 'improve-desc': {
        if (a.improvement == null && b.improvement == null) return 0;
        if (a.improvement == null) return 1;
        if (b.improvement == null) return -1;
        return b.improvement - a.improvement;
      }
      default:
        return (b.score ?? -1) - (a.score ?? -1);
    }
  });
  const total = rows.length;
  return { items: rows.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
}

export function performanceData(
  db: DB,
  settings: SettingsService,
  now: Date,
  filters: PerformanceFilters,
  canMoney: boolean,
  options: { omitStudents?: boolean } = {},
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
       WHERE e.kind='exam' AND e.date BETWEEN ? AND ? ${filters.examId ? 'AND e.id=?' : ''}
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

  const followupRows = db
    .prepare(
      `SELECT e.id AS followupId, e.name, e.kind, e.date,
              AVG(es.degree * 100.0 / e.max_degree) AS avgPercent,
              AVG(CASE WHEN es.degree >= COALESCE(e.pass_degree, e.max_degree*0.5) THEN 100.0 ELSE 0 END) AS passRate
       FROM exams e LEFT JOIN exam_scores es ON es.exam_id=e.id
       WHERE e.kind IN ('daily','weekly') AND e.date BETWEEN ? AND ?
       GROUP BY e.id ORDER BY e.date DESC, e.id DESC LIMIT 200`,
    )
    .all(from, to) as {
    followupId: number;
    name: string;
    kind: 'daily' | 'weekly';
    date: string;
    avgPercent: number | null;
    passRate: number | null;
  }[];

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
    generatedAt: toLocalISO(now),
    analytics: { updatedAt: analyticsUpdatedAt, students: storedStudents.n, groups: storedGroups.n },
    kpis: {
      avgDegree: current.avgDegree,
      passRate: current.passRate,
      passCount: current.passCount,
      scoreCount: current.scoreCount,
      followupAvg: current.followupAvg,
      followupCount: current.followupCount,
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
    // The scatter is one visual cloud; more than 2000 points cannot be told
    // apart on screen and made the payload several megabytes at 100k students.
    scatter: metrics
      .filter((m) => m.attendanceRate != null && m.avgDegree != null)
      .slice(0, 2000)
      .map((m) => ({ studentId: m.studentId, name: m.name, attendanceRate: m.attendanceRate!, avgDegree: m.avgDegree! })),
    groups,
    exams,
    followups: followupRows.map((row) => ({
      ...row,
      avgPercent: row.avgPercent == null ? null : Math.round(row.avgPercent * 10) / 10,
      passRate: row.passRate == null ? null : Math.round(row.passRate * 10) / 10,
    })),
    students: options.omitStudents ? [] : metrics,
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

export interface GroupDetail {
  groupId: number;
  name: string;
  gradeName: string;
  studentsCount: number;
  trend: { label: string; avgDegree: number | null; attendanceRate: number | null }[];
  comparison: {
    groupId: number;
    name: string;
    score: number | null;
    avgDegree: number | null;
    attendanceRate: number | null;
    current: boolean;
  }[];
  /** Best weekday/time for attendance in the range; null when there are no attended sessions. */
  bestTime: { weekday: number; startTime: string; rate: number; sessions: number } | null;
}

/**
 * Group details panel (SPEC 8.11): the group's monthly trend, its place among
 * the other groups in the same range, and the weekday/time its attendance is
 * highest. Reuses the single group aggregates so it can never disagree with
 * the groups table or the comparison tab.
 */
export function groupDetail(
  db: DB,
  settings: SettingsService,
  now: Date,
  groupId: number,
  fromInput?: string,
  toInput?: string,
): GroupDetail {
  const group = db
    .prepare(
      `SELECT gr.id, gr.name, g.name AS gradeName FROM groups gr JOIN grades g ON g.id=gr.grade_id WHERE gr.id=?`,
    )
    .get(groupId) as { id: number; name: string; gradeName: string } | undefined;
  if (!group) throw new Error('NOT_FOUND:group');
  const to = toInput ?? todayDateOnly(now);
  const from = fromInput ?? addDays(to, -29);
  const shares = academicShares(settings);

  const all = performanceData(db, settings, now, { from, to }, false, { omitStudents: true });
  const current = all.groups.find((row) => row.groupId === groupId);

  const months: string[] = [];
  let cursor = monthKeyOf(new Date(`${from}T00:00:00`));
  const end = monthKeyOf(new Date(`${to}T00:00:00`));
  for (let i = 0; i < 12 && cursor <= end; i += 1) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
  }
  const trend = months.map((month) => {
    const mFrom = startOfMonth(month) < from ? from : startOfMonth(month);
    const mTo = endOfMonth(month) > to ? to : endOfMonth(month);
    const row = db
      .prepare(
        `SELECT AVG(CASE WHEN e.kind='exam' THEN es.degree * 100.0 / e.max_degree END) AS examAvg,
                AVG(CASE WHEN e.kind='daily' THEN es.degree * 100.0 / e.max_degree END) AS dailyAvg,
                AVG(CASE WHEN e.kind='weekly' THEN es.degree * 100.0 / e.max_degree END) AS weeklyAvg
         FROM exam_scores es JOIN exams e ON e.id=es.exam_id
         JOIN student_group_assignments sga ON sga.student_id=es.student_id AND sga.to_date IS NULL AND sga.group_id=?
         WHERE e.date BETWEEN ? AND ?`,
      )
      .get(groupId, mFrom, mTo) as { examAvg: number | null; dailyAvg: number | null; weeklyAvg: number | null };
    const academic = combineAverages(row, shares);
    const attendance = db
      .prepare(
        `SELECT SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present, COUNT(*) AS total
         FROM attendances a JOIN sessions se ON se.id=a.session_id
         WHERE a.cancelled_at IS NULL AND se.date BETWEEN ? AND ? AND se.group_id=?`,
      )
      .get(mFrom, mTo, groupId) as { present: number | null; total: number | null };
    return {
      label: monthLabel(month),
      avgDegree: academic.avgDegreePct == null ? null : Math.round(academic.avgDegreePct * 10) / 10,
      attendanceRate: attendance.total ? Math.round(((attendance.present ?? 0) * 1000) / attendance.total) / 10 : null,
    };
  });

  const sessionRows = db
    .prepare(
      `SELECT se.date, se.start_time AS startTime,
              SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
       FROM sessions se JOIN attendances a ON a.session_id=se.id AND a.cancelled_at IS NULL
       WHERE se.group_id=? AND se.status!='cancelled' AND se.date BETWEEN ? AND ?
       GROUP BY se.id`,
    )
    .all(groupId, from, to) as { date: string; startTime: string; present: number | null; absent: number | null }[];
  const slots = new Map<string, { weekday: number; startTime: string; present: number; total: number; sessions: number }>();
  for (const row of sessionRows) {
    const present = row.present ?? 0;
    const total = present + (row.absent ?? 0);
    if (total === 0) continue;
    const weekday = weekdayIndex(row.date);
    const startTime = row.startTime.slice(0, 5);
    const key = `${weekday}|${startTime}`;
    const entry = slots.get(key) ?? { weekday, startTime, present: 0, total: 0, sessions: 0 };
    entry.present += present;
    entry.total += total;
    entry.sessions += 1;
    slots.set(key, entry);
  }
  let best: GroupDetail['bestTime'] = null;
  for (const entry of slots.values()) {
    const rate = Math.round((entry.present * 1000) / entry.total) / 10;
    if (
      best == null ||
      rate > best.rate ||
      (rate === best.rate && entry.sessions > best.sessions)
    ) {
      best = { weekday: entry.weekday, startTime: entry.startTime, rate, sessions: entry.sessions };
    }
  }

  // Every active group appears, even one with no students yet, so the list is
  // a real comparison against the other groups and not only scored ones.
  const groupList = db
    .prepare("SELECT id, name FROM groups WHERE status='active' ORDER BY name")
    .all() as { id: number; name: string }[];
  const byId = new Map(all.groups.map((row) => [row.groupId, row]));
  const comparisonIds = new Set<number>([...groupList.map((row) => row.id), groupId, ...all.groups.map((row) => row.groupId)]);
  const names = new Map(groupList.map((row) => [row.id, row.name]));
  const comparison = [...comparisonIds]
    .map((id) => {
      const row = byId.get(id);
      return {
        groupId: id,
        name: row?.name ?? names.get(id) ?? group.name,
        score: row?.score ?? null,
        avgDegree: row?.avgDegree ?? null,
        attendanceRate: row?.attendanceRate ?? null,
        current: id === groupId,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));

  return {
    groupId,
    name: group.name,
    gradeName: group.gradeName,
    studentsCount: current?.studentsCount ?? 0,
    trend,
    comparison,
    bestTime: best,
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
    `INSERT INTO analytics_students (student_id, avg_degree_pct, followup_avg_pct, attendance_rate, score, risk, risk_reasons, updated_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(student_id) DO UPDATE SET avg_degree_pct=excluded.avg_degree_pct, followup_avg_pct=excluded.followup_avg_pct,
       attendance_rate=excluded.attendance_rate, score=excluded.score, risk=excluded.risk,
       risk_reasons=excluded.risk_reasons, updated_at=excluded.updated_at`,
  );
  const upsertGroup = db.prepare(
    `INSERT INTO analytics_groups (group_id, avg_degree_pct, followup_avg_pct, attendance_rate, score, risk, risk_reasons, students_count, stddev, trend, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(group_id) DO UPDATE SET avg_degree_pct=excluded.avg_degree_pct, followup_avg_pct=excluded.followup_avg_pct,
       attendance_rate=excluded.attendance_rate, score=excluded.score, risk=excluded.risk,
       risk_reasons=excluded.risk_reasons, students_count=excluded.students_count,
       stddev=excluded.stddev, trend=excluded.trend, updated_at=excluded.updated_at`,
  );
  const at = toLocalISO(now);
  db.transaction(() => {
    for (const m of data.students) {
      upsertStudent.run(m.studentId, m.avgDegree, m.followupAvg, m.attendanceRate, m.score, m.risk, JSON.stringify(m.riskReasons), at);
    }
    for (const g of data.groups) {
      upsertGroup.run(g.groupId, g.avgDegree, g.followupAvg, g.attendanceRate, g.score, g.risk, JSON.stringify([]), g.studentsCount, g.stddev, g.trend, at);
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
