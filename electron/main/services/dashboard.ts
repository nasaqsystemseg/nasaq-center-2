import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import { loadPaymentContext, statusForStudent } from './paymentStatus';
import { addDays, formatTime12, monthKeyOf, todayDateOnly } from '@shared/domain/time';

export type AlertType = 'payment' | 'absence' | 'handout' | 'group' | 'info';
export type AlertPriority = 'high' | 'followup' | 'info';

export interface AlertRow {
  id: string;
  type: AlertType;
  priority: AlertPriority;
  entityId: number;
  studentId: number | null;
  studentName: string;
  message: string;
  at: string | null;
  action: 'student' | 'collection' | 'handouts' | 'performance' | 'archive';
}

interface AttendanceStats {
  present: number;
  absent: number;
  total: number;
  rate: number | null;
}

function groupAttendance(db: DB, groupId: number, from: string, to: string): AttendanceStats {
  const row = db
    .prepare(
      `SELECT
         SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
         SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent,
         COUNT(*) AS total
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       WHERE se.group_id=? AND a.cancelled_at IS NULL AND se.date BETWEEN ? AND ?`,
    )
    .get(groupId, from, to) as { present: number | null; absent: number | null; total: number | null };
  const present = row.present ?? 0;
  const total = row.total ?? 0;
  return { present, absent: row.absent ?? 0, total, rate: total ? Math.round((present * 1000) / total) / 10 : null };
}

/** Attendance rate for a group over the last N days (all recorded attendance). */
export function groupAttendanceRate(db: DB, groupId: number, days = 30, now: Date = new Date()): number | null {
  const to = todayDateOnly(now);
  return groupAttendance(db, groupId, addDays(to, -days), to).rate;
}

export interface DashboardData {
  date: string;
  kpis: {
    presentToday: number;
    absentToday: number;
    latePaymentCount: number;
    highAbsenceCount: number;
    revenueTodayCents: number | null;
    paymentsToday: number;
  };
  comparison: { today: number; yesterday: number; diff: number };
  bestGroup: {
    groupId: number;
    name: string;
    gradeName: string;
    gradeShortName: string;
    attendanceRate: number | null;
    absenceRate: number | null;
    examAverage: number | null;
  } | null;
  daily: { date: string; present: number; absent: number; revenueCents: number | null; payments: number }[];
  alerts: AlertRow[];
  alertsTotal: number;
}

export function listAlerts(
  db: DB,
  settings: SettingsService,
  now: Date,
  limit = 50,
  canMoney = false,
): { items: AlertRow[]; total: number } {
  const items: AlertRow[] = [];
  const today = todayDateOnly(now);
  const absenceThreshold = settings.getNumber('attendance.absenceThreshold');
  const lateDays = settings.getNumber('handouts.reserveLateDays');
  const groupThreshold = settings.getNumber('analytics.riskAttendancePercent');

  if (settings.getBool('alerts.payment')) {
    const ctx = loadPaymentContext(db, settings);
    const students = db
      .prepare("SELECT id, name, registered_at AS registeredAt, grade_id AS gradeId FROM students WHERE status='active'")
      .all() as { id: number; name: string; registeredAt: string; gradeId: number }[];
    for (const s of students) {
      const status = statusForStudent(ctx, s, now);
      if (status.state === 'late') {
        items.push({
          id: `payment-${s.id}`,
          type: 'payment',
          priority: 'high',
          entityId: s.id,
          studentId: s.id,
          studentName: s.name,
          message: canMoney ? 'متأخر في سداد الاشتراك' : 'متأخر في سداد الاشتراك',
          at: null,
          action: 'collection',
        });
      } else if (status.state === 'due') {
        items.push({
          id: `due-${s.id}`,
          type: 'payment',
          priority: 'followup',
          entityId: s.id,
          studentId: s.id,
          studentName: s.name,
          message: 'الاشتراك مستحق هذا الشهر',
          at: null,
          action: 'collection',
        });
      }
    }
  }

  if (settings.getBool('alerts.absence')) {
    const thresholdDate = addDays(today, -30);
    const rows = db
      .prepare(
        `SELECT s.id, s.name, COUNT(*) AS absences
         FROM attendances a JOIN students s ON s.id=a.student_id
         JOIN sessions se ON se.id=a.session_id
         WHERE a.status='absent' AND a.cancelled_at IS NULL AND s.status='active' AND se.date>=?
         GROUP BY s.id HAVING COUNT(*) >= ? ORDER BY absences DESC LIMIT 40`,
      )
      .all(thresholdDate, absenceThreshold) as { id: number; name: string; absences: number }[];
    for (const r of rows) {
      items.push({
        id: `absence-${r.id}`,
        type: 'absence',
        priority: r.absences >= absenceThreshold + 2 ? 'high' : 'followup',
        entityId: r.id,
        studentId: r.id,
        studentName: r.name,
        message: `غاب ${r.absences} مرات خلال آخر 30 يومًا`,
        at: null,
        action: 'student',
      });
    }
  }

  if (settings.getBool('alerts.handouts')) {
    const rows = db
      .prepare(
        `SELECT o.id, o.student_id AS studentId, s.name, o.at, h.name AS handoutName
         FROM handout_operations o JOIN students s ON s.id=o.student_id JOIN handouts h ON h.id=o.handout_id
         WHERE o.action='reserve' AND o.status='reserved' AND o.cancelled_at IS NULL
           AND o.at <= ? AND s.status='active'
         ORDER BY o.at ASC LIMIT 20`,
      )
      .all(`${addDays(today, -lateDays)}T00:00:00`) as { id: number; studentId: number; name: string; at: string; handoutName: string }[];
    for (const r of rows) {
      items.push({
        id: `handout-${r.id}`,
        type: 'handout',
        priority: 'followup',
        entityId: r.id,
        studentId: r.studentId,
        studentName: r.name,
        message: `حجز مذكرة «${r.handoutName}» ولم يستلمها`,
        at: r.at,
        action: 'handouts',
      });
    }
  }

  if (settings.getBool('alerts.groupAttendance')) {
    const groups = db
      .prepare("SELECT id, name FROM groups WHERE status='active'")
      .all() as { id: number; name: string }[];
    for (const g of groups) {
      const stats = groupAttendance(db, g.id, addDays(today, -30), today);
      if (stats.total >= 10 && stats.rate != null && stats.rate < groupThreshold) {
        items.push({
          id: `group-${g.id}`,
          type: 'group',
          priority: 'followup',
          entityId: g.id,
          studentId: null,
          studentName: g.name,
          message: `نسبة حضور المجموعة ${stats.rate}% — أقل من الحد`,
          at: null,
          action: 'performance',
        });
      }
    }
  }

  if (settings.getBool('alerts.absence')) {
    const rows = db
      .prepare(
        `SELECT s.id, s.name, MAX(se.date) AS lastDate
         FROM attendances a JOIN students s ON s.id=a.student_id JOIN sessions se ON se.id=a.session_id
         WHERE a.status IN ('present','late') AND a.cancelled_at IS NULL AND s.status='active'
         GROUP BY s.id HAVING COUNT(*)=1 AND MAX(se.date) >= ?
         ORDER BY lastDate DESC LIMIT 10`,
      )
      .all(addDays(today, -7)) as { id: number; name: string; lastDate: string }[];
    for (const r of rows) {
      items.push({
        id: `first-${r.id}`,
        type: 'info',
        priority: 'info',
        entityId: r.id,
        studentId: r.id,
        studentName: r.name,
        message: 'أول مرة يحضر — متابعة أولية',
        at: r.lastDate,
        action: 'student',
      });
    }
  }

  const priorityRank: Record<AlertPriority, number> = { high: 0, followup: 1, info: 2 };
  items.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);
  return { items: items.slice(0, limit), total: items.length };
}

function attendanceCountForDate(db: DB, date: string): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM attendances a JOIN sessions se ON se.id=a.session_id
         WHERE se.date=? AND a.cancelled_at IS NULL AND a.status IN ('present','late') AND se.status != 'cancelled'`,
      )
      .get(date) as { n: number }
  ).n;
}

export function dashboardData(db: DB, settings: SettingsService, now: Date, canMoney: boolean): DashboardData {
  const today = todayDateOnly(now);
  const yesterday = addDays(today, -1);
  const ctx = loadPaymentContext(db, settings);
  const students = db
    .prepare("SELECT id, name, registered_at AS registeredAt, grade_id AS gradeId FROM students WHERE status='active'")
    .all() as { id: number; name: string; registeredAt: string; gradeId: number }[];
  let latePaymentCount = 0;
  for (const s of students) if (statusForStudent(ctx, s, now).state === 'late') latePaymentCount += 1;

  const highAbsenceCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM (
           SELECT s.id FROM attendances a JOIN students s ON s.id=a.student_id JOIN sessions se ON se.id=a.session_id
           WHERE a.status='absent' AND a.cancelled_at IS NULL AND s.status='active' AND se.date >= ?
           GROUP BY s.id HAVING COUNT(*) >= ?
         )`,
      )
      .get(addDays(today, -30), settings.getNumber('attendance.absenceThreshold')) as { n: number }
  ).n;

  const absentToday = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM attendances a JOIN sessions se ON se.id=a.session_id
         WHERE se.date=? AND a.status='absent' AND a.cancelled_at IS NULL AND se.status != 'cancelled'`,
      )
      .get(today) as { n: number }
  ).n;

  const todayCount = attendanceCountForDate(db, today);
  const yesterdayCount = attendanceCountForDate(db, yesterday);
  const revenueToday = canMoney
    ? (db
        .prepare(
          "SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status='active' AND substr(created_at,1,10)=?",
        )
        .get(today) as { n: number }).n
    : null;
  const paymentsToday = (
    db.prepare('SELECT COUNT(*) AS n FROM payments WHERE status=\'active\' AND substr(created_at,1,10)=?').get(today) as { n: number }
  ).n;

  const groups = db
    .prepare("SELECT g.id, g.name, g.grade_id AS gradeId, gr.name AS gradeName, gr.short_name AS gradeShortName FROM groups g JOIN grades gr ON gr.id=g.grade_id WHERE g.status='active'")
    .all() as { id: number; name: string; gradeId: number; gradeName: string; gradeShortName: string }[];
  let bestGroup: DashboardData['bestGroup'] = null;
  let bestRate = -1;
  for (const g of groups) {
    const stats = groupAttendance(db, g.id, addDays(today, -30), today);
    if (stats.total === 0 || stats.rate == null) continue;
    if (stats.rate > bestRate) {
      bestRate = stats.rate;
      const examAvg = db
        .prepare(
          `SELECT AVG(es.degree * 100.0 / e.max_degree) AS n FROM exam_scores es JOIN exams e ON e.id=es.exam_id
           WHERE e.group_id=?`,
        )
        .get(g.id) as { n: number | null };
      bestGroup = {
        groupId: g.id,
        name: g.name,
        gradeName: g.gradeName,
        gradeShortName: g.gradeShortName,
        attendanceRate: stats.rate,
        absenceRate: Math.round((100 - stats.rate) * 10) / 10,
        examAverage: examAvg.n == null ? null : Math.round(examAvg.n * 10) / 10,
      };
    }
  }

  const daily: DashboardData['daily'] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const counts = db
      .prepare(
        `SELECT
           SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present,
           SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) AS absent
         FROM attendances a JOIN sessions se ON se.id=a.session_id
         WHERE se.date=? AND a.cancelled_at IS NULL AND se.status!='cancelled'`,
      )
      .get(date) as { present: number | null; absent: number | null };
    const pay = db
      .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS total FROM payments WHERE status='active' AND substr(created_at,1,10)=?")
      .get(date) as { n: number; total: number };
    daily.push({
      date,
      present: counts.present ?? 0,
      absent: counts.absent ?? 0,
      revenueCents: canMoney ? pay.total : null,
      payments: pay.n,
    });
  }

  const alerts = listAlerts(db, settings, now, 5, canMoney);
  return {
    date: today,
    kpis: {
      presentToday: todayCount,
      absentToday,
      latePaymentCount,
      highAbsenceCount,
      revenueTodayCents: revenueToday,
      paymentsToday,
    },
    comparison: { today: todayCount, yesterday: yesterdayCount, diff: todayCount - yesterdayCount },
    bestGroup,
    daily,
    alerts: alerts.items,
    alertsTotal: alerts.total,
  };
}

/** Small helper used by dashboard cards to label the time of the next session. */
export function nextSessionLabel(db: DB, now: Date): { id: number; time: string; groupName: string } | null {
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const row = db
    .prepare(
      `SELECT se.id, se.start_time AS startTime, COALESCE(g.name, 'حصة إضافية') AS groupName
       FROM sessions se LEFT JOIN groups g ON g.id=se.group_id
       WHERE se.date=? AND se.status='upcoming' AND se.start_time >= ?
       ORDER BY se.start_time LIMIT 1`,
    )
    .get(todayDateOnly(now), time) as { id: number; startTime: string; groupName: string } | undefined;
  return row ? { id: row.id, time: formatTime12(row.startTime), groupName: row.groupName } : null;
}

export function dashboardMonth(_db: DB): string {
  return monthKeyOf(new Date());
}
