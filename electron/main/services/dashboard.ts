import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import { loadPaymentContext, statusForStudent } from './paymentStatus';
import { addDays, formatDateShort, formatTime12, monthKeyOf, toLocalISO, todayDateOnly } from '@shared/domain/time';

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
  /** True when this user dismissed the alert (per user, never shared). */
  read: boolean;
}

/** Internal row before the viewer's read state is applied. */
type AlertDraft = Omit<AlertRow, 'read'>;

export interface AlertList {
  items: AlertRow[];
  /** Rows that match the request's filter, before `limit` is applied. */
  total: number;
  unread: number;
  /** Counts over the UNFILTERED set, so a tab badge can never undercount. */
  counts: { type: Record<AlertType, number>; priority: Record<AlertPriority, number> };
}

/** Server-side scope so one crowded type cannot push another out of the page. */
export interface AlertFilter {
  type?: AlertType;
  priority?: AlertPriority;
}

/** How far back a «returned after an absence» alert stays visible. */
export const RETURNED_ALERT_DAYS = 7;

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

/**
 * Alerts that a student came back but never made up the session he missed.
 *
 * The missed session is the previous session of the SAME group in the group's
 * timetable, not simply the previous attendance row: a cancelled session, a
 * gap, or a moved student must not create a false alert. An absence covered by
 * a finished makeup (type=makeup linked through makes_up_session_id) is silent.
 */
export function returnedAfterAbsence(db: DB, today: string): { studentId: number; name: string; missedSessionId: number; missedDate: string; groupName: string; attendedAt: string; makeupAttempts: number }[] {
  return db
    .prepare(
      `WITH last_present AS (
         SELECT a.student_id AS studentId, a.session_id AS sessionId,
                ROW_NUMBER() OVER (PARTITION BY a.student_id ORDER BY se.date DESC, se.start_time DESC, se.id DESC) AS rn
           FROM attendances a JOIN sessions se ON se.id = a.session_id
          WHERE a.cancelled_at IS NULL AND a.type='regular' AND a.status IN ('present','late')
            AND se.status != 'cancelled' AND se.group_id IS NOT NULL
            AND se.date BETWEEN ? AND ?
       )
       SELECT lp.studentId, st.name, miss.id AS missedSessionId, miss.date AS missedDate,
              grp.name AS groupName, cur.date || 'T' || cur.start_time || ':00' AS attendedAt,
              -- Every makeup ever recorded for this miss, cancelled ones included:
              -- creating then cancelling a makeup must make the alert new again.
              (SELECT COUNT(*) FROM attendances mk2
                WHERE mk2.makes_up_session_id = miss.id AND mk2.student_id = lp.studentId) AS makeupAttempts
         FROM last_present lp
         JOIN students st ON st.id = lp.studentId AND st.status='active'
         JOIN sessions cur ON cur.id = lp.sessionId
         JOIN sessions miss ON miss.id = (
           SELECT s2.id FROM sessions s2
            WHERE s2.group_id = cur.group_id AND s2.status != 'cancelled'
              AND (s2.date < cur.date
                OR (s2.date = cur.date AND (s2.start_time < cur.start_time
                  OR (s2.start_time = cur.start_time AND s2.id < cur.id))))
            ORDER BY s2.date DESC, s2.start_time DESC, s2.id DESC LIMIT 1)
         JOIN groups grp ON grp.id = miss.group_id
        WHERE lp.rn = 1
          AND EXISTS (SELECT 1 FROM attendances ab
                       WHERE ab.session_id = miss.id AND ab.student_id = lp.studentId
                         AND ab.status='absent' AND ab.cancelled_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM attendances mk
                           WHERE mk.makes_up_session_id = miss.id AND mk.student_id = lp.studentId
                             AND mk.type='makeup' AND mk.cancelled_at IS NULL AND mk.status IN ('present','late'))
        ORDER BY cur.date DESC, cur.start_time DESC, lp.studentId LIMIT 60`,
    )
    .all(addDays(today, -RETURNED_ALERT_DAYS), today) as {
    studentId: number;
    name: string;
    missedSessionId: number;
    missedDate: string;
    groupName: string;
    attendedAt: string;
    makeupAttempts: number;
  }[];
}

/**
 * Students whose last N sessions are all absences (SPEC 5.7: «غياب متكرر» is
 * consecutive sessions, not a 30-day count).
 */
export function consecutiveAbsences(db: DB, threshold: number): { studentId: number; name: string; run: number; lastDate: string }[] {
  return db
    .prepare(
      `WITH ordered AS (
         SELECT a.student_id AS studentId, a.status AS status, se.date AS date,
                ROW_NUMBER() OVER (PARTITION BY a.student_id ORDER BY se.date DESC, se.start_time DESC, se.id DESC) AS rn
           FROM attendances a JOIN sessions se ON se.id = a.session_id
           JOIN students st ON st.id = a.student_id AND st.status='active'
          WHERE a.cancelled_at IS NULL AND se.status != 'cancelled'
       ), runs AS (
         SELECT studentId, COALESCE(MIN(CASE WHEN status != 'absent' THEN rn END), MAX(rn) + 1) - 1 AS run
           FROM ordered GROUP BY studentId
       )
       SELECT r.studentId, st.name, r.run,
              (SELECT o.date FROM ordered o WHERE o.studentId = r.studentId AND o.rn = r.run) AS lastDate
         FROM runs r JOIN students st ON st.id = r.studentId
        WHERE r.run >= ? AND st.status='active'
        ORDER BY r.run DESC, lastDate DESC LIMIT 40`,
    )
    .all(threshold) as { studentId: number; name: string; run: number; lastDate: string }[];
}

export function listAlerts(
  db: DB,
  settings: SettingsService,
  now: Date,
  limit = 50,
  canMoney = false,
  viewerId: number | null = null,
  filter: AlertFilter = {},
): AlertList {
  void canMoney; // every user who may see the alerts page may see that a subscription is late
  const items: AlertDraft[] = [];
  const repeatedStudents = new Set<number>();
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
          // The month is part of the key: a dismissal of last month's lateness
          // must not silence this month's.
          id: `payment-${s.id}-${status.periodMonth}`,
          type: 'payment',
          priority: 'high',
          entityId: s.id,
          studentId: s.id,
          studentName: s.name,
          message: 'متأخر في سداد الاشتراك',
          at: null,
          action: 'collection',
        });
      } else if (status.state === 'due') {
        items.push({
          id: `due-${s.id}-${status.periodMonth}`,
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
    // SPEC 5.7: «غياب متكرر» = consecutive sessions and it is the high priority
    // one; «غياب عالٍ» = the 30-day count and it is a follow-up. A student gets
    // one absence alert, never two rows about the same situation.
    for (const r of consecutiveAbsences(db, settings.getNumber('attendance.consecutiveAbsenceThreshold'))) {
      repeatedStudents.add(r.studentId);
      items.push({
        id: `repeat-${r.studentId}-${r.run}`,
        type: 'absence',
        priority: 'high',
        entityId: r.studentId,
        studentId: r.studentId,
        studentName: r.name,
        message: `غاب ${r.run} حصص متتالية — آخرها ${r.lastDate ? formatDateShort(r.lastDate) : ''}`.trim(),
        at: r.lastDate ? `${r.lastDate}T00:00:00` : null,
        action: 'student',
      });
    }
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
      if (repeatedStudents.has(r.id)) continue;
      items.push({
        // The count is part of the key, so a higher count is a new alert.
        id: `absence-${r.id}-${r.absences}`,
        type: 'absence',
        priority: 'followup',
        entityId: r.id,
        studentId: r.id,
        studentName: r.name,
        message: `غاب ${r.absences} مرات خلال آخر 30 يومًا`,
        at: null,
        action: 'student',
      });
    }
    // The student came back but the missed session was never made up. Suppressed
    // only when a consecutive-absence alert already describes the same student.
    for (const r of returnedAfterAbsence(db, today)) {
      if (repeatedStudents.has(r.studentId)) continue;
      items.push({
        id: `returned-${r.studentId}-${r.missedSessionId}-${r.makeupAttempts}`,
        type: 'absence',
        priority: 'info',
        entityId: r.studentId,
        studentId: r.studentId,
        studentName: r.name,
        message: `حضر بعد غياب عن حصة «${r.groupName}» بتاريخ ${formatDateShort(r.missedDate)} ولم يُسجل تعويضًا`,
        at: r.attendedAt,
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

  // Two rows can never describe the same fact: one alert id per condition.
  const unique = new Map<string, AlertDraft>();
  for (const item of items) if (!unique.has(item.id)) unique.set(item.id, item);
  const priorityRank: Record<AlertPriority, number> = { high: 0, followup: 1, info: 2 };
  const sorted = [...unique.values()].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);
  const readKeys = readAlertKeys(db, viewerId);
  const rows: AlertRow[] = sorted.map((item) => ({ ...item, read: readKeys.has(item.id) }));
  const counts = {
    type: { payment: 0, absence: 0, handout: 0, group: 0, info: 0 } as Record<AlertType, number>,
    priority: { high: 0, followup: 0, info: 0 } as Record<AlertPriority, number>,
  };
  for (const row of rows) {
    counts.type[row.type] += 1;
    counts.priority[row.priority] += 1;
  }
  const scoped = rows.filter(
    (row) => (filter.type == null || row.type === filter.type) && (filter.priority == null || row.priority === filter.priority),
  );
  return {
    items: scoped.slice(0, limit),
    total: scoped.length,
    unread: scoped.filter((row) => !row.read).length,
    counts,
  };
}

function readAlertKeys(db: DB, userId: number | null): Set<string> {
  if (userId == null) return new Set();
  const rows = db.prepare('SELECT alert_key FROM alert_reads WHERE user_id=?').all(userId) as { alert_key: string }[];
  return new Set(rows.map((row) => row.alert_key));
}

export interface MarkReadResult {
  marked: number;
  unread: number;
}

/**
 * Read state is per user, so the secretary and the admin never share it and a
 * switch of account shows the new user's own state. `all` marks every alert the
 * user can see right now.
 */
export function markAlertsRead(
  db: DB,
  settings: SettingsService,
  userId: number,
  input: { ids?: string[]; all?: boolean },
  now: Date,
): MarkReadResult {
  const keys = input.all
    ? listAlerts(db, settings, now, 2000, true, userId).items.map((item) => item.id)
    : (input.ids ?? []).map((id) => id.trim()).filter(Boolean);
  const at = toLocalISO(now);
  const insert = db.prepare('INSERT OR IGNORE INTO alert_reads (user_id, alert_key, read_at) VALUES (?,?,?)');
  let marked = 0;
  db.transaction(() => {
    for (const key of [...new Set(keys)].slice(0, 2000)) {
      const result = insert.run(userId, key.slice(0, 120), at);
      if (result.changes > 0) marked += 1;
    }
    // A dismissed alert for a condition that no longer exists is dead weight.
    db.prepare('DELETE FROM alert_reads WHERE user_id=? AND read_at < ?').run(userId, addDays(todayDateOnly(now), -60));
  })();
  return { marked, unread: listAlerts(db, settings, now, 2000, true, userId).unread };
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
