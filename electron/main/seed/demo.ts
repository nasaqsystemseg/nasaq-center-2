import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db/connection';
import type { SettingsService } from '../services/settings';
import type { LicenseService } from '../license/service';
import type { AppPaths } from '../ipc/registry';
import { AuthService } from '../services/auth';
import { createUser } from '../services/users';
import { recomputeAnalytics } from '../services/analytics';
import { generateSessionsForRange } from '../services/groups';
import { writeLog } from '../services/logs';
import { normalizeArabic } from '@shared/domain/arabic';
import { applyPercent } from '@shared/domain/money';
import { SECRETARY_DEFAULTS } from '@shared/permissions';
import {
  addDays,
  addMonths,
  currentMonthKey,
  toDateOnly,
  toLocalISO,
  todayDateOnly,
} from '@shared/domain/time';
import { firstDueMonth } from '@shared/domain/paymentStatus';

export interface SeedDemoDeps {
  db: DB;
  settings: SettingsService;
  license: LicenseService;
  paths: AppPaths;
  version: string;
}

/** Demo credentials documented in docs/DECISIONS.md (demo databases only). */
export const DEMO_ADMIN = { username: 'admin', password: 'admin123', displayName: 'أحمد سامي' };
export const DEMO_SECRETARY = { username: 'secretary', pin: '1234', displayName: 'سكرتير السنتر' };

const SEED = 0x4e415341; // "NASA"

/** Deterministic PRNG (mulberry32) so every seed run produces identical data. */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const FIRST = [
  'أحمد', 'محمد', 'محمود', 'مصطفى', 'علي', 'حسن', 'حسين', 'يوسف', 'كريم', 'عمر',
  'خالد', 'سامي', 'إبراهيم', 'طارق', 'نور', 'زياد', 'مروان', 'أمير', 'آدم', 'ياسين',
  'سيف', 'رامي', 'هشام', 'شريف', 'عمرو', 'عادل', 'وليد', 'فارس', 'جمال', 'أنس',
];
const MIDDLE = [
  'محمد', 'أحمد', 'علي', 'حسن', 'إبراهيم', 'سامي', 'محمود', 'مصطفى', 'عبدالله', 'عبدالرحمن',
  'خالد', 'يوسف', 'هاني', 'سعيد', 'فتحي', 'رمضان', 'شعبان', 'عاطف', 'مجدي', 'صلاح',
];
const LAST = [
  'علي', 'حسن', 'إبراهيم', 'السيد', 'عبدالله', 'محمود', 'سليمان', 'الشامي', 'مصطفى', 'فؤاد',
  'رمضان', 'النجار', 'الشرقاوي', 'عبدالعزيز', 'حجازي', 'سالم', 'منصور', 'قاسم', 'البدري', 'الشريف',
  'زكي', 'عوض', 'سعد', 'مرسي', 'الجندي', 'الطحاوي', 'العدل', 'سيف', 'النور', 'الهلالي',
];

interface GroupSeed {
  name: string;
  gradeId: number;
  days: string[];
  startTime: string;
  endTime: string;
  capacity: number;
  students: number;
}

const GROUPS: GroupSeed[] = [
  { name: 'مجموعة 1', gradeId: 3, days: ['sun', 'tue'], startTime: '16:00', endTime: '18:00', capacity: 60, students: 50 },
  { name: 'مجموعة 2', gradeId: 3, days: ['mon', 'wed'], startTime: '16:00', endTime: '18:00', capacity: 60, students: 48 },
  { name: 'مجموعة 3', gradeId: 2, days: ['sat', 'tue'], startTime: '14:00', endTime: '16:00', capacity: 60, students: 46 },
  { name: 'مجموعة 4', gradeId: 2, days: ['sun', 'wed'], startTime: '14:00', endTime: '16:00', capacity: 60, students: 44 },
  { name: 'مجموعة 5', gradeId: 1, days: ['sat', 'mon'], startTime: '10:00', endTime: '12:00', capacity: 60, students: 44 },
  { name: 'مجموعة 6', gradeId: 1, days: ['tue', 'thu'], startTime: '10:00', endTime: '12:00', capacity: 60, students: 42 },
  { name: 'مجموعة 7', gradeId: 6, days: ['sun', 'tue'], startTime: '18:00', endTime: '20:00', capacity: 60, students: 42 },
  { name: 'مجموعة 8', gradeId: 6, days: ['mon', 'wed'], startTime: '18:00', endTime: '20:00', capacity: 60, students: 42 },
];

function count(db: DB, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

function plusMinutes(dateOnly: string, time: string, minutes: number): string {
  const [y, m, d] = dateOnly.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh ?? 0, (mm ?? 0) + minutes, 0);
  return toLocalISO(date);
}

/**
 * Fills a fresh database with the deterministic dataset used for visual review,
 * demos and e2e tests. It refuses to touch a database that already contains
 * users or students, so it can never run against real center data.
 */
export async function seedDemo(deps: SeedDemoDeps): Promise<void> {
  const { db, settings, license, version } = deps;
  if (count(db, 'students') > 0 || count(db, 'users') > 0) {
    throw new Error('DEMO_SEED_REFUSES_NON_DEMO_DB');
  }

  const now = new Date();
  const today = todayDateOnly(now);
  const currentMonth = currentMonthKey(now);
  const prevMonth = addMonths(currentMonth, -1);
  const prev2Month = addMonths(currentMonth, -2);
  const rng = makeRng(SEED);
  const chance = (p: number): boolean => rng() < p;

  // ---- Users -------------------------------------------------------------
  const auth = new AuthService(db, settings, () => now);
  const adminSession = await auth.createFirstAdmin(DEMO_ADMIN);
  const secretary = await createUser(
    db,
    adminSession,
    {
      username: DEMO_SECRETARY.username,
      displayName: DEMO_SECRETARY.displayName,
      role: 'secretary',
      pin: DEMO_SECRETARY.pin,
      pinLength: 4,
      permissions: [...SECRETARY_DEFAULTS],
    },
    now,
  );
  const adminId = adminSession.id;
  const secretaryId = secretary.id;

  // ---- Groups ------------------------------------------------------------
  const insertGroup = db.prepare(
    'INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status) VALUES (?,?,?,?,?,?,?)',
  );
  const groupIds: number[] = [];
  for (const group of GROUPS) {
    const result = insertGroup.run(
      group.name,
      group.gradeId,
      JSON.stringify(group.days),
      group.startTime,
      group.endTime,
      group.capacity,
      'active',
    );
    groupIds.push(Number(result.lastInsertRowid));
  }

  // ---- Students ----------------------------------------------------------
  const insertStudent = db.prepare(
    `INSERT INTO students (code, name, name_normalized, phone, grade_id, status, photo_path, notes, registered_at, archived_at, archived_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const assign = db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)');
  const gradePrices = new Map<number, number>();
  for (const row of db.prepare('SELECT id, subscription_price_cents FROM grades').all() as {
    id: number;
    subscription_price_cents: number;
  }[]) {
    gradePrices.set(row.id, row.subscription_price_cents);
  }

  interface SeededStudent {
    id: number;
    code: number;
    gradeId: number;
    groupId: number;
    registeredDate: string;
    active: boolean;
  }
  const students: SeededStudent[] = [];
  let studentIndex = 0;
  // Demo data follows the per-grade numbering: each grade starts again at the
  // configured first number.
  const codeStart = settings.getNumber('students.codeStart') || 1001;
  const nextCodeByGrade = new Map<number, number>();

  for (let g = 0; g < GROUPS.length; g += 1) {
    const group = GROUPS[g]!;
    const groupId = groupIds[g]!;
    for (let k = 0; k < group.students; k += 1) {
      const i = studentIndex;
      const name = `${FIRST[i % FIRST.length]} ${MIDDLE[Math.floor(i / FIRST.length) % MIDDLE.length]} ${LAST[(i * 7 + g) % LAST.length]}`;
      const phone = i % 10 < 7 ? `010${String(20_000_000 + i * 137).slice(0, 8)}` : null;
      const status: 'active' | 'paused' | 'archived' = i % 89 === 17 ? 'paused' : i % 97 === 23 ? 'archived' : 'active';
      const daysAgo = i % 20 === 0 ? 4 : 40 + Math.floor(rng() * 110);
      const registered = new Date(now);
      registered.setDate(registered.getDate() - daysAgo);
      registered.setHours(9 + Math.floor(rng() * 10), Math.floor(rng() * 60), 0, 0);
      const registeredDate = toDateOnly(registered);
      const archivedAt = status === 'archived' ? toLocalISO(new Date(now.getTime() - 3 * 86_400_000)) : null;
      const code = nextCodeByGrade.get(group.gradeId) ?? codeStart;
      nextCodeByGrade.set(group.gradeId, code + 1);
      const result = insertStudent.run(
        code,
        name,
        normalizeArabic(name),
        phone,
        group.gradeId,
        status,
        null,
        i % 13 === 0 ? 'متابعة مستمرة مع ولي الأمر' : null,
        toLocalISO(registered),
        archivedAt,
        status === 'archived' ? adminId : null,
      );
      const studentId = Number(result.lastInsertRowid);
      assign.run(studentId, groupId, registeredDate);
      students.push({
        id: studentId,
        code,
        gradeId: group.gradeId,
        groupId,
        registeredDate,
        active: status === 'active',
      });
      studentIndex += 1;
    }
  }

  // ---- Sessions and attendance ------------------------------------------
  const firstDay = addDays(today, -56);
  const lastDay = addDays(today, 14);
  generateSessionsForRange(db, settings, firstDay, lastDay, { allowPast: true });

  const sessionRows = db
    .prepare('SELECT id, group_id, date, start_time, end_time FROM sessions ORDER BY date, start_time, id')
    .all() as { id: number; group_id: number; date: string; start_time: string; end_time: string }[];

  const membersByGroup = new Map<number, SeededStudent[]>();
  for (const student of students) {
    const list = membersByGroup.get(student.groupId) ?? [];
    list.push(student);
    membersByGroup.set(student.groupId, list);
  }

  const insertRoster = db.prepare('INSERT OR IGNORE INTO session_roster (session_id, student_id) VALUES (?,?)');
  const insertAttendance = db.prepare(
    `INSERT INTO attendances (student_id, session_id, status, type, makes_up_session_id, auto_generated, recorded_by, recorded_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const updateSession = db.prepare(
    'UPDATE sessions SET status=?, started_at=?, started_by=?, ended_at=?, ended_by=?, cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?',
  );

  let cancelledCount = 0;
  let makeupCounter = 0;
  for (const session of sessionRows) {
    const group = GROUPS.find((_, index) => groupIds[index] === session.group_id);
    if (!group) continue;
    const members = (membersByGroup.get(session.group_id) ?? []).filter(
      (student) => student.active && student.registeredDate <= session.date,
    );

    if (session.date < today) {
      // A few past sessions were cancelled by the admin before they started.
      if (cancelledCount < 3 && chance(0.012)) {
        cancelledCount += 1;
        updateSession.run(
          'cancelled',
          null,
          null,
          null,
          null,
          toLocalISO(new Date(`${session.date}T09:00:00`)),
          adminId,
          'إجازة عارضة',
          session.id,
        );
        continue;
      }

      for (const student of members) insertRoster.run(session.id, student.id);
      const startedAt = plusMinutes(session.date, session.start_time, 2 + Math.floor(rng() * 8));
      const endedAt = plusMinutes(session.date, session.end_time, Math.floor(rng() * 6));
      updateSession.run('finished', startedAt, secretaryId, endedAt, secretaryId, null, null, null, session.id);

      for (const student of members) {
        const roll = rng();
        const status = roll < 0.86 ? 'present' : roll < 0.92 ? 'late' : 'absent';
        const recordedAt =
          status === 'absent' ? endedAt : plusMinutes(session.date, session.start_time, 1 + Math.floor(rng() * 25));
        insertAttendance.run(
          student.id,
          session.id,
          status,
          'regular',
          null,
          status === 'absent' ? 1 : 0,
          status === 'absent' ? null : secretaryId,
          recordedAt,
        );
      }
    } else if (session.date === today) {
      for (const student of members) insertRoster.run(session.id, student.id);
      // Leave today's sessions upcoming so the demo starts from a clean state.
      updateSession.run('upcoming', null, null, null, null, null, null, null, session.id);
    }
  }

  // Extra open sessions with makeup attendance (linked to an absence).
  const extraInsert = db.prepare(
    `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, started_at, started_by, ended_at, ended_by, created_at)
     VALUES (?,?,?,?, 'extra_open', 1, 'finished', ?, ?, ?, ?, ?)`,
  );
  const absences = db
    .prepare(
      `SELECT a.id, a.student_id, a.session_id FROM attendances a
       JOIN sessions ss ON ss.id=a.session_id
       WHERE a.status='absent' AND a.cancelled_at IS NULL AND ss.date < ? ORDER BY a.id`,
    )
    .all(today) as { id: number; student_id: number; session_id: number }[];
  for (let i = 0; i < Math.min(12, absences.length); i += 1) {
    const absence = absences[i * 13] ?? absences[i];
    if (!absence) continue;
    const date = addDays(today, -(3 + (i % 20)));
    const start = '20:00';
    const end = '21:30';
    const startedAt = plusMinutes(date, start, 1);
    const endedAt = plusMinutes(date, end, 0);
    const result = extraInsert.run(
      null,
      date,
      start,
      end,
      startedAt,
      secretaryId,
      endedAt,
      secretaryId,
      toLocalISO(new Date(`${date}T12:00:00`)),
    );
    const sessionId = Number(result.lastInsertRowid);
    insertAttendance.run(
      absence.student_id,
      sessionId,
      'present',
      'makeup',
      absence.session_id,
      0,
      secretaryId,
      plusMinutes(date, start, 4 + makeupCounter),
    );
    makeupCounter += 1;
  }

  // ---- Payments and exemptions ------------------------------------------
  const insertPayment = db.prepare(
    `INSERT INTO payments (student_id, receipt_no, kind, period_month, sessions_count, unit_price_cents, amount_cents, is_custom, note, created_by, created_at, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?, 'active')`,
  );
  const insertExemption = db.prepare(
    `INSERT INTO exemptions (student_id, type, percent, from_month, to_month, reason, created_by, created_at, status)
     VALUES (?,?,?,?,?,?,?,?, 'active')`,
  );
  let receipt = 1;
  const activeStudents = students.filter((student) => student.active);

  const exemptionFull = new Set<number>();
  const exemptionPercent = new Map<number, number>();
  activeStudents.forEach((student, index) => {
    if (index % 47 === 0) {
      exemptionFull.add(student.id);
      insertExemption.run(
        student.id,
        'full',
        null,
        currentMonth,
        null,
        'إعفاء حالة اجتماعية',
        adminId,
        toLocalISO(new Date(`${currentMonth}-01T10:00:00`)),
      );
    } else if (index % 61 === 7) {
      exemptionPercent.set(student.id, 50);
      insertExemption.run(
        student.id,
        'percent',
        50,
        currentMonth,
        null,
        'خصم أخوة',
        adminId,
        toLocalISO(new Date(`${currentMonth}-01T10:00:00`)),
      );
    }
  });

  const todayDay = now.getDate();
  for (const student of activeStudents) {
    const price = gradePrices.get(student.gradeId) ?? 50_000;
    const startMonth = firstDueMonth(student.registeredDate, settings.getNumber('collection.startAfterDay') || 15);
    const percent = exemptionPercent.get(student.id) ?? 0;
    const months: { month: string; pay: boolean }[] = [];
    for (const month of [prev2Month, prevMonth]) {
      if (month >= startMonth) months.push({ month, pay: chance(0.92) });
    }
    if (currentMonth >= startMonth) {
      months.push({ month: currentMonth, pay: exemptionFull.has(student.id) ? false : chance(0.68) });
    }
    for (const entry of months) {
      if (!entry.pay) continue;
      const amount = entry.month === currentMonth ? applyPercent(price, percent) : price;
      const custom = chance(0.04);
      const [yy, mm] = entry.month.split('-').map(Number);
      const lastDay = new Date(yy ?? 2026, mm ?? 1, 0).getDate();
      const maxDay = entry.month === currentMonth ? Math.max(1, Math.min(todayDay, lastDay)) : lastDay;
      const day = 1 + Math.floor(rng() * maxDay);
      const createdAt = new Date(yy ?? 2026, (mm ?? 1) - 1, day, 10 + Math.floor(rng() * 9), Math.floor(rng() * 60), 0, 0);
      insertPayment.run(
        student.id,
        receipt,
        'subscription',
        entry.month,
        null,
        price,
        custom ? Math.max(0, amount - 5000) : amount,
        custom ? 1 : 0,
        custom ? 'خصم نقدي' : null,
        receipt % 7 === 0 ? adminId : secretaryId,
        toLocalISO(createdAt),
      );
      receipt += 1;
    }
  }

  // ---- Handouts ----------------------------------------------------------
  const handoutSeeds: { name: string; gradeId: number; categoryId: number; price: number }[] = [
    { name: 'مذكرة الشرح — الفصل الأول', gradeId: 3, categoryId: 1, price: 6000 },
    { name: 'مراجعة نهائية — 3ث', gradeId: 3, categoryId: 2, price: 5000 },
    { name: 'امتحان شامل — 3ث', gradeId: 3, categoryId: 3, price: 2500 },
    { name: 'مذكرة الشرح — الفصل الأول', gradeId: 2, categoryId: 1, price: 5500 },
    { name: 'مراجعة منتصف العام', gradeId: 2, categoryId: 2, price: 4500 },
    { name: 'امتحان شامل — 2ث', gradeId: 2, categoryId: 3, price: 2500 },
    { name: 'مذكرة الشرح — الفصل الأول', gradeId: 1, categoryId: 1, price: 5000 },
    { name: 'مراجعة نهائية — 1ث', gradeId: 1, categoryId: 2, price: 4000 },
    { name: 'امتحان شامل — 1ث', gradeId: 1, categoryId: 3, price: 2000 },
    { name: 'مذكرة الشرح — الفصل الأول', gradeId: 6, categoryId: 1, price: 5000 },
    { name: 'مراجعة نهائية — 3ع', gradeId: 6, categoryId: 2, price: 4000 },
    { name: 'امتحان شامل — 3ع', gradeId: 6, categoryId: 3, price: 2000 },
  ];
  const insertHandout = db.prepare(
    'INSERT INTO handouts (name, grade_id, category_id, price_cents, active, created_at) VALUES (?,?,?,?,1,?)',
  );
  const handouts: { id: number; gradeId: number; price: number }[] = [];
  for (const seed of handoutSeeds) {
    const result = insertHandout.run(seed.name, seed.gradeId, seed.categoryId, seed.price, new Date(`${prev2Month}-01T09:00:00`).toISOString());
    handouts.push({ id: Number(result.lastInsertRowid), gradeId: seed.gradeId, price: seed.price });
  }

  const insertHandoutOp = db.prepare(
    `INSERT INTO handout_operations (student_id, handout_id, action, payment_id, status, amount_cents, user_id, at)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const handoutCandidates = activeStudents.filter((_, index) => index % 7 === 0);
  for (let i = 0; i < handoutCandidates.length; i += 1) {
    const student = handoutCandidates[i]!;
    const options = handouts.filter((handout) => handout.gradeId === student.gradeId);
    const handout = options[i % options.length];
    if (!handout) continue;
    const roll = i % 5;
    const base = new Date(now.getTime() - (5 + (i % 40)) * 86_400_000);
    base.setHours(12 + (i % 8), (i * 7) % 60, 0, 0);
    const at = base.toISOString();
    if (roll === 0) {
      insertHandoutOp.run(student.id, handout.id, 'reserve', null, 'reserved', 0, secretaryId, at);
    } else {
      const payAt = base.toISOString();
      const payment = insertPayment.run(
        student.id,
        receipt,
        'handout',
        null,
        null,
        handout.price,
        handout.price,
        0,
        `مذكرة: ${handoutSeeds.find((h) => h.price === handout.price && h.gradeId === handout.gradeId)?.name ?? ''}`.trim(),
        secretaryId,
        payAt,
      );
      receipt += 1;
      const paymentId = Number(payment.lastInsertRowid);
      insertHandoutOp.run(student.id, handout.id, 'pay', paymentId, 'paid', handout.price, secretaryId, payAt);
      if (roll >= 3) {
        const deliveredAt = new Date(base.getTime() + (1 + (i % 3)) * 86_400_000).toISOString();
        insertHandoutOp.run(student.id, handout.id, 'deliver', paymentId, 'delivered', handout.price, secretaryId, deliveredAt);
      }
    }
  }

  // ---- Expenses ----------------------------------------------------------
  const insertExpense = db.prepare(
    `INSERT INTO expenses (category_id, amount_cents, note, date, created_by, created_at, status, cancelled_at, cancelled_by, cancel_reason)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  );
  const expenseNotes = [
    'إيجار مقر السنتر',
    'فاتورة كهرباء الشهر',
    'شراء أقلام ودفاتر',
    'مرتبات مساعدين',
    'صيانة أجهزة التكييف',
    'طباعة مذكرات',
    'مياه ومستلزمات نظافة',
    'إنترنت السنتر',
    'شراء حبر طابعة',
    'مصروفات متنوعة',
  ];
  for (let i = 0; i < 22; i += 1) {
    const date = addDays(today, -(3 + i * 3));
    const categoryId = (i % 5) + 1;
    const amount = 15_000 + Math.floor(rng() * 120_000);
    const createdAt = new Date(`${date}T${String(9 + (i % 10)).padStart(2, '0')}:${String((i * 11) % 60).padStart(2, '0')}:00`).toISOString();
    const cancelled = i === 18;
    insertExpense.run(
      categoryId,
      amount,
      expenseNotes[i % expenseNotes.length],
      date,
      i % 4 === 0 ? adminId : secretaryId,
      createdAt,
      cancelled ? 'cancelled' : 'active',
      cancelled ? createdAt : null,
      cancelled ? adminId : null,
      cancelled ? 'خطأ في تسجيل المبلغ' : null,
    );
  }

  // ---- Exams and scores --------------------------------------------------
  const insertExam = db.prepare(
    'INSERT INTO exams (name, grade_id, group_id, max_degree, pass_degree, date, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
  );
  const insertScore = db.prepare(
    'INSERT INTO exam_scores (exam_id, student_id, degree, entered_by, entered_at) VALUES (?,?,?,?,?)',
  );
  const examNames = ['امتحان الشهر الأول', 'امتحان الشهر الثاني', 'امتحان نصف العام', 'امتحان شامل'];
  for (let g = 0; g < GROUPS.length; g += 1) {
    const group = GROUPS[g]!;
    const groupId = groupIds[g]!;
    const date = addDays(today, -(6 + g * 4));
    const result = insertExam.run(
      examNames[g % examNames.length],
      group.gradeId,
      groupId,
      100,
      50,
      date,
      adminId,
      new Date(`${date}T08:00:00`).toISOString(),
    );
    const examId = Number(result.lastInsertRowid);
    const members = students.filter((student) => student.active && student.groupId === groupId);
    for (const student of members) {
      if (!chance(0.9)) continue;
      const degree = Math.round(30 + rng() * 70);
      insertScore.run(
        examId,
        student.id,
        degree,
        secretaryId,
        new Date(`${date}T${String(10 + (student.id % 8)).padStart(2, '0')}:30:00`).toISOString(),
      );
    }
  }

  // ---- Follow-ups (daily and weekly) ------------------------------------
  const insertFollowup = db.prepare(
    `INSERT INTO exams (name, kind, grade_id, group_id, max_degree, pass_degree, date, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  );
  const followupSamples: { name: string; kind: 'daily' | 'weekly'; maxDegree: number; offset: number }[] = [
    { name: 'متابعة الواجب', kind: 'daily', maxDegree: 10, offset: 2 },
    { name: 'كويز الحصة', kind: 'daily', maxDegree: 10, offset: 4 },
    { name: 'تقييم الأسبوع', kind: 'weekly', maxDegree: 20, offset: 8 },
  ];
  for (let g = 0; g < GROUPS.length; g += 1) {
    const group = GROUPS[g]!;
    const groupId = groupIds[g]!;
    const members = students.filter((student) => student.active && student.groupId === groupId);
    for (const item of followupSamples) {
      const date = addDays(today, -(item.offset + g));
      const result = insertFollowup.run(
        item.name,
        item.kind,
        group.gradeId,
        groupId,
        item.maxDegree,
        item.maxDegree / 2,
        date,
        adminId,
        new Date(`${date}T08:30:00`).toISOString(),
      );
      const followupId = Number(result.lastInsertRowid);
      for (const student of members) {
        if (!chance(0.85)) continue;
        insertScore.run(
          followupId,
          student.id,
          Math.round(item.maxDegree * (0.4 + rng() * 0.6) * 10) / 10,
          secretaryId,
          new Date(`${date}T09:00:00`).toISOString(),
        );
      }
    }
  }

  // ---- Logs --------------------------------------------------------------
  const logAt = new Date(now.getTime() - 3_600_000).toISOString();
  writeLog(db, { action: 'auth.login', entity: 'users', entityId: adminId, details: { role: 'admin' }, userId: adminId, at: logAt });
  writeLog(db, {
    action: 'auth.login',
    entity: 'users',
    entityId: secretaryId,
    details: { role: 'secretary' },
    userId: secretaryId,
    at: new Date(now.getTime() - 1_800_000).toISOString(),
  });

  // ---- Analytics, license, meta -----------------------------------------
  recomputeAnalytics(db, settings, adminSession, now);

  try {
    if (license.status().status === 'not_activated') {
      const licenseFile = path.resolve(process.cwd(), 'docs', 'dev', 'test-license.txt');
      if (fs.existsSync(licenseFile)) {
        license.activate(fs.readFileSync(licenseFile, 'utf8').trim(), adminId);
      }
    }
  } catch {
    // A test license is bound to a specific device; the activation screen stays available.
  }

  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  meta.run('demo.seededAt', now.toISOString());
  meta.run('demo.version', version);
  writeLog(db, {
    action: 'seed.demo',
    entity: 'demo',
    entityId: null,
    details: { students: students.length, groups: GROUPS.length, sessions: sessionRows.length, month: currentMonth, seed: SEED },
    userId: adminId,
    at: now.toISOString(),
  });
}
