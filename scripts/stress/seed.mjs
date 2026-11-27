#!/usr/bin/env node
/**
 * Stress fixture builder for the real Electron app.
 *
 * It never touches the user's profile: everything lives under
 * `artifacts/stress/profile`. The database is the app's own SQLCipher file with
 * the key the app will read from `nasaq.key` (plain mode, test-only), and the
 * rows below are data only — every tested operation goes through the running
 * app's IPC layer.
 *
 *   node scripts/stress/seed.mjs --init          create key + profile folders
 *   node scripts/stress/seed.mjs --seed 100000   insert groups/students/...
 *   node scripts/stress/seed.mjs --stats
 *   node scripts/stress/seed.mjs --expire        make the stored licence expired
 *   node scripts/stress/seed.mjs --clock-ahead   simulate a backwards clock
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { hash as argonHash, Algorithm } from '@node-rs/argon2';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3-multiple-ciphers');

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PROFILE = path.join(ROOT, 'artifacts', 'stress', 'profile');
const KEY_FILE = path.join(PROFILE, 'nasaq.key');
const DB_FILE = path.join(PROFILE, 'nasaq.db');
const ADMIN = { username: 'stressadmin', password: 'stress-2026', displayName: 'مدير الضغط' };

const FIRST = ['أحمد', 'محمد', 'محمود', 'مصطفى', 'إبراهيم', 'يوسف', 'عمر', 'خالد', 'سعيد', 'حسن', 'حسين', 'علي', 'كريم', 'طارق', 'وليد', 'مروان', 'سارة', 'منى', 'فاطمة', 'عائشة', 'مريم', 'نور', 'هبة', 'دعاء', 'رنا', 'سلمى', 'ياسمين', 'شيماء', 'أمنية', 'إسراء'];
const LAST = ['عبدالله', 'عبدالرحمن', 'السيد', 'الشريف', 'حسنين', 'منصور', 'فؤاد', 'رمضان', 'شعبان', 'الجندي', 'الألفي', 'بدوي', 'سليمان', 'قاسم', 'زكي', 'فهمي', 'سامي', 'نبيل', 'رشاد', 'عوض'];

function pad(n, width = 2) {
  return String(n).padStart(width, '0');
}

function dateOnly(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function normalizeArabic(input) {
  return input
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function keyForTest() {
  fs.mkdirSync(PROFILE, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    const stored = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
    return Buffer.from(stored.data, 'base64').toString('utf8');
  }
  const key = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(KEY_FILE, JSON.stringify({ mode: 'plain', data: Buffer.from(key, 'utf8').toString('base64') }));
  return key;
}

export function openAppDb(key) {
  const db = new Database(DB_FILE);
  db.pragma(`key='${key}'`);
  db.pragma('busy_timeout = 15000');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return db;
}

function init() {
  keyForTest();
  fs.mkdirSync(path.join(PROFILE, 'backups'), { recursive: true });
  fs.mkdirSync(path.join(PROFILE, 'logs'), { recursive: true });
  fs.mkdirSync(path.join(PROFILE, 'temp'), { recursive: true });
  console.log('PROFILE_READY ' + PROFILE);
}

async function seed(total) {
  const key = keyForTest();
  const db = openAppDb(key);
  const version = Number(db.pragma('user_version', { simple: true }) ?? 0);
  if (version < 4) throw new Error(`schema not initialised (user_version=${version}); launch the app once first`);
  if (!db.prepare('SELECT 1 FROM grades LIMIT 1').get()) throw new Error('defaults missing; launch the app once first');

  const grades = db.prepare('SELECT id FROM grades ORDER BY id').all().map((g) => g.id);
  const already = db.prepare('SELECT COUNT(*) AS n FROM students').get().n;
  if (already > 100) {
    console.log(`SEED_SKIPPED students=${already}`);
    return stats(db);
  }

  const started = Date.now();
  const now = new Date();
  const at = now.toISOString();
  const today = dateOnly(now);
  const passwordHash = await argonHash(ADMIN.password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const insertStudent = db.prepare(
    `INSERT INTO students (code, name, name_normalized, phone, grade_id, status, notes, registered_at)
     VALUES (?,?,?,?,?, 'active', NULL, ?)`,
  );
  const insertAssignment = db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)');
  const insertPayment = db.prepare(
    `INSERT INTO payments (student_id, receipt_no, kind, period_month, unit_price_cents, amount_cents, is_custom, note, created_by, created_at, status)
     VALUES (?,?, 'subscription', ?, 25000, ?, 0, NULL, 1, ?, 'active')`,
  );

  const seedAll = db.transaction(() => {
    db.prepare('DELETE FROM users').run();
    db.prepare(
      `INSERT INTO users (username, display_name, role, password_hash, status, created_at, updated_at)
       VALUES (?,?, 'admin', ?, 'active', ?, ?)`,
    ).run(ADMIN.username, ADMIN.displayName, passwordHash, at, at);

    const insertGroup = db.prepare(
      `INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status, created_at)
       VALUES (?,?,?,?,?,?, 'active', ?)`,
    );
    const daySets = [
      ['sun', 'mon', 'tue', 'wed', 'thu'],
      ['sat', 'sun', 'mon', 'tue', 'wed'],
      ['mon', 'tue', 'wed', 'thu', 'fri'],
      ['sun', 'tue', 'thu'],
      ['sat', 'mon', 'wed'],
      ['sun', 'mon', 'tue', 'wed', 'thu', 'sat'],
    ];
    const groupIds = [];
    for (let i = 0; i < 500; i += 1) {
      const grade = grades[i % grades.length];
      const startHour = 8 + (i % 12);
      const result = insertGroup.run(
        `مجموعة ${i + 1}`,
        grade,
        JSON.stringify(daySets[i % daySets.length]),
        `${pad(startHour)}:00`,
        `${pad(startHour + 2)}:00`,
        250,
        today,
      );
      groupIds.push(Number(result.lastInsertRowid));
    }

    const n = total;
    for (let i = 0; i < n; i += 1) {
      const code = 1001 + i;
      const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]} ${LAST[(i * 13) % LAST.length]}`;
      // A group belongs to one grade; its members must carry the same grade or
      // the app refuses every move/exam/handout operation (stress fixture only).
      const groupIndex = i % groupIds.length;
      const grade = grades[groupIndex % grades.length];
      const phone = `010${String(i).padStart(8, '0')}`;
      const registeredAt = dateOnly(addDays(now, -(i % 360)));
      const studentId = Number(insertStudent.run(code, name, normalizeArabic(name), phone, grade, registeredAt).lastInsertRowid);
      const group = groupIds[groupIndex];
      insertAssignment.run(studentId, group, registeredAt);
      if (i % 3 === 0) {
        insertPayment.run(studentId, 1 + i, today.slice(0, 7), 25000, at);
      }
    }

    db.prepare("INSERT INTO meta (key,value) VALUES ('payments.nextReceipt',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(n + 10));

    // 300 full exemptions in the current month.
    const insertExemption = db.prepare(
      `INSERT INTO exemptions (student_id, type, percent, from_month, to_month, reason, created_by, created_at, status)
       VALUES (?, 'full', NULL, ?, NULL, 'اختبار الضغط', 1, ?, 'active')`,
    );
    const ids = db.prepare('SELECT id FROM students ORDER BY id LIMIT 300').all();
    for (const row of ids) insertExemption.run(row.id, today.slice(0, 7), at);

    // Sessions: yesterday (finished), today (upcoming) and tomorrow for every group.
    const insertSession = db.prepare(
      `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, started_at, ended_at, created_at)
       VALUES (?,?,?,?, 'regular', 0, ?, ?, ?, ?)`,
    );
    const insertRoster = db.prepare('INSERT OR IGNORE INTO session_roster (session_id, student_id) VALUES (?,?)');
    const groupRows = db.prepare('SELECT id, start_time, end_time FROM groups ORDER BY id').all();
    const members = new Map();
    const memberStmt = db.prepare('SELECT student_id FROM student_group_assignments WHERE group_id=? AND to_date IS NULL ORDER BY student_id LIMIT 200');
    for (const group of groupRows) members.set(group.id, memberStmt.all(group.id).map((r) => r.student_id));

    const todaySessionIds = [];
    for (const group of groupRows) {
      const yesterday = Number(
        insertSession.run(group.id, dateOnly(addDays(now, -1)), group.start_time, group.end_time, 'finished', at, at, at).lastInsertRowid,
      );
      const todayId = Number(
        insertSession.run(group.id, today, group.start_time, group.end_time, 'upcoming', null, null, at).lastInsertRowid,
      );
      insertSession.run(group.id, dateOnly(addDays(now, 1)), group.start_time, group.end_time, 'upcoming', null, null, at);
      todaySessionIds.push(todayId);
      for (const studentId of members.get(group.id) ?? []) {
        insertRoster.run(todayId, studentId);
        insertRoster.run(yesterday, studentId);
      }
    }

    // Attendance for yesterday's finished sessions.
    const insertAttendance = db.prepare(
      `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_by, recorded_at)
       VALUES (?,?,?, 'regular', 0, 1, ?)`,
    );
    const finished = db.prepare("SELECT id FROM sessions WHERE status='finished' ORDER BY id LIMIT 500").all();
    for (const session of finished) {
      const roster = db.prepare('SELECT student_id FROM session_roster WHERE session_id=? LIMIT 100').all(session.id);
      for (const row of roster) {
        const status = row.student_id % 5 === 0 ? 'absent' : row.student_id % 11 === 0 ? 'late' : 'present';
        insertAttendance.run(row.student_id, session.id, status, at);
      }
    }

    // Exams and scores.
    const insertExam = db.prepare(
      `INSERT INTO exams (name, grade_id, group_id, max_degree, pass_degree, date, created_by, created_at)
       VALUES (?,?, NULL, 100, 50, ?, 1, ?)`,
    );
    const insertScore = db.prepare('INSERT INTO exam_scores (exam_id, student_id, degree, entered_by, entered_at) VALUES (?,?,?,1,?)');
    for (let g = 0; g < grades.length; g += 1) {
      for (let e = 0; e < 10; e += 1) {
        const examId = Number(insertExam.run(`امتحان ${g + 1}-${e + 1}`, grades[g], dateOnly(addDays(now, -20 + e)), at).lastInsertRowid);
        const scored = db
          .prepare('SELECT id FROM students WHERE grade_id=? ORDER BY id LIMIT 400')
          .all(grades[g]);
        for (const row of scored) insertScore.run(examId, row.id, 40 + ((row.id * 7) % 61), at);
      }
    }

    // Handouts and a few operations.
    const category = db.prepare('SELECT id FROM handout_categories LIMIT 1').get()?.id;
    if (category) {
      const insertHandout = db.prepare(
        'INSERT INTO handouts (name, grade_id, category_id, price_cents, active, created_at) VALUES (?,?,?,?,1,?)',
      );
      const insertOp = db.prepare(
        `INSERT INTO handout_operations (student_id, handout_id, action, status, amount_cents, user_id, at)
         VALUES (?,?, 'reserve', 'reserved', ?, 1, ?)`,
      );
      for (let h = 0; h < 20; h += 1) {
        const handoutGrade = grades[h % grades.length];
        const handoutId = Number(insertHandout.run(`مذكرة ${h + 1}`, handoutGrade, category, 5000 + h * 250, at).lastInsertRowid);
        const first = db.prepare('SELECT id FROM students WHERE grade_id=? ORDER BY id LIMIT 25').all(handoutGrade);
        for (const row of first) insertOp.run(row.id, handoutId, 1000, at);
      }
    }

    // Expenses.
    const expenseCategory = db.prepare('SELECT id FROM expense_categories LIMIT 1').get()?.id;
    if (expenseCategory) {
      const insertExpense = db.prepare(
        `INSERT INTO expenses (category_id, amount_cents, note, date, created_by, created_at, status)
         VALUES (?,?,?,?,1,?, 'active')`,
      );
      for (let i = 0; i < 500; i += 1) {
        insertExpense.run(expenseCategory, 1000 + i * 10, `مصروف ${i + 1}`, dateOnly(addDays(now, -(i % 60))), at);
      }
    }
  });

  seedAll();
  const ms = Date.now() - started;
  db.pragma('wal_checkpoint(TRUNCATE)');
  const summary = stats(db);
  console.log(`SEED_OK ms=${ms} ${JSON.stringify(summary)}`);
  db.close();
  return summary;
}

function stats(db) {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return {
    students: count('students'),
    groups: count('groups'),
    assignments: count('student_group_assignments'),
    sessions: count('sessions'),
    roster: count('session_roster'),
    attendances: count('attendances'),
    payments: count('payments'),
    exams: count('exams'),
    scores: count('exam_scores'),
    handouts: count('handouts'),
    expenses: count('expenses'),
    dbBytes: fs.statSync(DB_FILE).size,
  };
}

function expire() {
  const db = openAppDb(keyForTest());
  db.prepare('DELETE FROM licenses').run();
  db.prepare("DELETE FROM meta WHERE key='license.lastSeen'").run();
  console.log('LICENCE_CLEARED');
  db.close();
}

function clockReset() {
  const db = openAppDb(keyForTest());
  db.prepare("DELETE FROM meta WHERE key='license.lastSeen'").run();
  console.log('CLOCK_RESET');
  db.close();
}

function clockAhead() {
  const db = openAppDb(keyForTest());
  const future = new Date(Date.now() + 2 * 86_400_000).toISOString();
  db.prepare("INSERT INTO meta (key,value) VALUES ('license.lastSeen',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(future);
  console.log('CLOCK_AHEAD ' + future);
  db.close();
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const [, , command, argument] = process.argv;
  if (command === '--init') init();
  else if (command === '--seed') {
    await seed(Number(argument ?? 100_000));
  } else if (command === '--stats') {
    const db = openAppDb(keyForTest());
    console.log(JSON.stringify(stats(db), null, 2));
    db.close();
  } else if (command === '--expire') expire();
  else if (command === '--clock-ahead') clockAhead();
  else if (command === '--clock-reset') clockReset();
  else {
    console.error('usage: seed.mjs --init|--seed [n]|--stats|--expire|--clock-ahead');
    process.exit(2);
  }
}
