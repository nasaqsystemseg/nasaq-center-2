// Load test for T-071: a realistic year-sized centre.
//
// Dataset: 5,000 students, 1,000 sessions, 100,000 attendances, 30,000 payments.
// Budgets are asserted, and the measured values are printed for the trace.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type DB } from '../electron/main/db/connection';
import { seedDefaults } from '../electron/main/db/seedDefaults';
import { SettingsService } from '../electron/main/services/settings';
import { listStudents } from '../electron/main/services/students';
import { archiveDays } from '../electron/main/services/archive';
import { registerAttendance } from '../electron/main/services/attendance';
import { recomputeAnalytics, refreshAnalytics } from '../electron/main/services/analytics';
import type { SessionUser } from '../electron/main/services/permissions';
import { normalizeArabic } from '../shared/domain/arabic';
import { addDays } from '../shared/domain/time';

const AT = new Date(2026, 0, 20, 10, 0, 0);
const KEY = 'c'.repeat(64);
const STUDENTS = 5000;
const SESSIONS = 1000;
const ATTENDANCE_PER_SESSION = 100;
const PAYMENT_MONTHS = ['2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12'];

const timings: Record<string, number> = {};
let root: string;
let db: DB;
let settings: SettingsService;

const admin: SessionUser = { id: 1, username: 'perf-admin', displayName: 'مدير الأداء', role: 'admin' };

function measure<T>(label: string, fn: () => T): T {
  const started = performance.now();
  const result = fn();
  timings[label] = Math.round(performance.now() - started);
  return result;
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-perf-'));
  db = openDatabase({ file: path.join(root, 'perf.db'), key: KEY });
  migrate(db);
  settings = new SettingsService(db, () => AT);
  seedDefaults(db, settings, { now: AT });
  db.prepare(
    `INSERT INTO users (id, username, display_name, role, password_hash, pin_hash, pin_length, status, created_at, updated_at)
     VALUES (1, 'perf-admin', 'مدير الأداء', 'admin', 'hash', NULL, NULL, 'active', ?, ?)`,
  ).run(AT.toISOString(), AT.toISOString());

  const insertStudent = db.prepare(
    `INSERT INTO students (code, name, name_normalized, phone, grade_id, status, registered_at)
     VALUES (?,?,?,?,?, 'active', '2025-01-01')`,
  );
  const insertAssignment = db.prepare(
    'INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)',
  );
  const insertGroup = db.prepare(
    `INSERT INTO groups (name, grade_id, days_json, start_time, end_time, capacity, status)
     VALUES (?,?,?,?,?,?, 'active')`,
  );

  db.transaction(() => {
    for (let g = 1; g <= 8; g += 1) {
      insertGroup.run(`مجموعة الأداء ${g}`, ((g - 1) % 6) + 1, '["sat","sun","mon","tue","wed","thu"]', '08:00', '10:00', 900);
    }
    for (let i = 0; i < STUDENTS; i += 1) {
      const code = 1001 + i;
      const name = `طالب الأداء ${code}`;
      const id = Number(insertStudent.run(code, name, normalizeArabic(name), `010${String(code).slice(-8)}`, (i % 6) + 1).lastInsertRowid);
      insertAssignment.run(id, (i % 8) + 1, '2025-01-01');
    }
  })();

  const insertSession = db.prepare(
    `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
     VALUES (?,?,?,?, 'regular', 0, 'finished', ?)`,
  );
  const insertAttendance = db.prepare(
    `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
     VALUES (?,?,?, 'regular', 0, ?)`,
  );
  const start = '2025-07-01';
  db.transaction(() => {
    for (let s = 0; s < SESSIONS; s += 1) {
      const group = (s % 8) + 1;
      const date = addDays(start, Math.floor(s / 8));
      const sessionId = Number(
        insertSession.run(group, date, `${String(8 + (s % 8)).padStart(2, '0')}:00`, `${String(9 + (s % 8)).padStart(2, '0')}:00`, `${date}T08:00:00`).lastInsertRowid,
      );
      for (let i = 0; i < ATTENDANCE_PER_SESSION; i += 1) {
        const studentId = ((s * 37 + i * 13) % STUDENTS) + 1;
        const status = i % 11 === 0 ? 'absent' : i % 7 === 0 ? 'late' : 'present';
        insertAttendance.run(studentId, sessionId, status, `${date}T08:00:00`);
      }
    }
  })();

  const insertPayment = db.prepare(
    `INSERT INTO payments (student_id, receipt_no, kind, period_month, amount_cents, created_by, created_at, status)
     VALUES (?,?, 'subscription', ?, 100000, 1, ?, 'active')`,
  );
  db.transaction(() => {
    let receipt = 1;
    for (let student = 1; student <= STUDENTS; student += 1) {
      for (const month of PAYMENT_MONTHS) {
        insertPayment.run(student, receipt, month, `${month}-05T10:00:00`);
        receipt += 1;
      }
    }
  })();
});

afterAll(() => {
  try {
    db.close();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('load budgets — 5k students / 100k attendances / 30k payments', () => {
  it('lists the first page of students within 500 ms', () => {
    const page = measure('students.list', () =>
      listStudents(db, settings, { status: 'active', page: 1, pageSize: 50 }, AT),
    );
    expect(page.total).toBe(STUDENTS);
    expect(page.items).toHaveLength(50);
    expect(timings['students.list']!).toBeLessThan(500);
  });

  it('searches by Arabic name and by code within 100 ms', () => {
    measure('students.searchName', () => listStudents(db, settings, { q: 'طالب الأداء 2500', page: 1, pageSize: 50 }, AT));
    measure('students.searchCode', () => listStudents(db, settings, { q: '2500', page: 1, pageSize: 50 }, AT));
    expect(timings['students.searchName']!).toBeLessThan(100);
    expect(timings['students.searchCode']!).toBeLessThan(100);
  });

  it('loads a busy archive month within 400 ms', () => {
    const days = measure('archive.month', () => archiveDays(db, '2025-09'));
    expect(days.length).toBeGreaterThan(20);
    expect(timings['archive.month']!).toBeLessThan(400);
  });

  it('registers attendance in under 150 ms per scan', () => {
    const session = Number(
      db
        .prepare(
          `INSERT INTO sessions (group_id, date, start_time, end_time, kind, no_roster, status, created_at)
           VALUES (NULL, '2026-01-20', '18:00', '19:00', 'extra_open', 1, 'running', ?)`,
        )
        .run(AT.toISOString()).lastInsertRowid,
    );
    const runs = 50;
    const started = performance.now();
    for (let i = 0; i < runs; i += 1) {
      registerAttendance(db, settings, admin, { sessionId: session, code: 1001 + i }, AT);
    }
    timings['attendance.register'] = Math.round(((performance.now() - started) / runs) * 10) / 10;
    expect(timings['attendance.register']!).toBeLessThan(150);
  });

  it('recomputes full analytics within 20 seconds', () => {
    const result = measure('analytics.full', () => recomputeAnalytics(db, settings, admin, AT));
    expect(result.students).toBe(STUDENTS);
    expect(timings['analytics.full']!).toBeLessThan(20_000);
  });

  it('refreshes the students touched by one write within 300 ms', () => {
    const result = measure('analytics.incremental', () =>
      refreshAnalytics(db, settings, AT, { studentIds: [1, 2, 3, 4, 5] }, 1),
    );
    expect(result.mode).toBe('incremental');
    expect(result.students).toBe(5);
    expect(timings['analytics.incremental']!).toBeLessThan(300);
  });

  it('prints the measured budgets', () => {
    console.log('PERF_TIMINGS:' + JSON.stringify(timings));
    expect(Object.keys(timings)).toHaveLength(7);
  });
});
