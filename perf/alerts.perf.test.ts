// Alert feed at scale: 1k / 10k / 50k / 100k students.
//
// Each size gets its own temporary database under the OS temp folder (never the
// owner's profile). The measured values are printed so the release report can
// quote them, and a generous budget fails the run if a change makes the feed
// slower by an order of magnitude.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type DB } from '../electron/main/db/connection';
import { seedDefaults } from '../electron/main/db/seedDefaults';
import { SettingsService } from '../electron/main/services/settings';
import { consecutiveAbsences, listAlerts, returnedAfterAbsence } from '../electron/main/services/dashboard';
import { normalizeArabic } from '../shared/domain/arabic';

const AT = new Date(2026, 0, 20, 10, 0, 0);
const TODAY = '2026-01-20';
const SIZES = [1_000, 10_000, 50_000, 100_000];
const SESSIONS = 12;
const STUDENTS_PER_GROUP = 100;

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function daysBefore(days: number): string {
  const value = new Date(AT);
  value.setDate(value.getDate() - days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function measure<T>(fn: () => T): { ms: number; value: T } {
  const started = performance.now();
  const value = fn();
  return { ms: Math.round(performance.now() - started), value };
}

function build(students: number): { db: DB; settings: SettingsService; buildMs: number } {
  const started = performance.now();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `nasaq-alerts-perf-${students}-`));
  roots.push(root);
  const db = openDatabase({ file: path.join(root, 'perf.db') });
  migrate(db);
  const settings = new SettingsService(db, () => AT);
  seedDefaults(db, settings, { now: AT });
  db.prepare(
    `INSERT INTO users (id, username, display_name, role, password_hash, status, created_at, updated_at)
     VALUES (1,'admin','مدير','admin','h','active',?,?)`,
  ).run(AT.toISOString(), AT.toISOString());

  const groups = Math.max(1, Math.ceil(students / STUDENTS_PER_GROUP));
  const insertGroup = db.prepare(
    `INSERT INTO groups (id, name, grade_id, days_json, start_time, end_time, capacity, status)
     VALUES (?,?,'1','["sat"]','10:00','12:00',500,'active')`,
  );
  const insertStudent = db.prepare(
    `INSERT INTO students (id, code, name, name_normalized, grade_id, status, registered_at)
     VALUES (?,?,?,?,1,'active','2025-09-01')`,
  );
  const insertAssignment = db.prepare('INSERT INTO student_group_assignments (student_id, group_id, from_date) VALUES (?,?,?)');
  const insertSession = db.prepare(
    `INSERT INTO sessions (id, group_id, date, start_time, end_time, kind, no_roster, status, created_at)
     VALUES (?,?,?,'10:00','12:00','regular',0,'finished',?)`,
  );
  const insertAttendance = db.prepare(
    `INSERT INTO attendances (student_id, session_id, status, type, auto_generated, recorded_at)
     VALUES (?,?,?,'regular',0,?)`,
  );

  db.transaction(() => {
    for (let g = 1; g <= groups; g += 1) insertGroup.run(g, `مجموعة ${g}`);
    let sessionId = 0;
    const sessionsByGroup = new Map<number, number[]>();
    for (let g = 1; g <= groups; g += 1) {
      const ids: number[] = [];
      for (let s = 0; s < SESSIONS; s += 1) {
        sessionId += 1;
        insertSession.run(sessionId, g, daysBefore(2 + s * 3), AT.toISOString());
        ids.push(sessionId);
      }
      sessionsByGroup.set(g, ids);
    }
    for (let i = 1; i <= students; i += 1) {
      const group = ((i - 1) % groups) + 1;
      const name = `طالب ${i}`;
      insertStudent.run(i, 1000 + i, name, normalizeArabic(name));
      insertAssignment.run(i, group, '2025-09-01');
      const ids = sessionsByGroup.get(group)!;
      // Three rows: an early absence, a middle presence and the latest state.
      // Every tenth student is absent in every session (a repeated absence).
      const repeated = i % 10 === 0;
      insertAttendance.run(i, ids[0]!, 'absent', AT.toISOString());
      insertAttendance.run(i, ids[1]!, repeated ? 'absent' : 'present', AT.toISOString());
      insertAttendance.run(i, ids[2]!, repeated ? 'absent' : 'present', AT.toISOString());
    }
  })();
  return { db, settings, buildMs: Math.round(performance.now() - started) };
}

describe('alert feed at scale', () => {
  it.each(SIZES)('%i students', (students) => {
    const { db, settings, buildMs } = build(students);
    try {
      const consecutive = measure(() => consecutiveAbsences(db, settings.getNumber('attendance.consecutiveAbsenceThreshold')));
      const returned = measure(() => returnedAfterAbsence(db, TODAY));

      // Each kind on its own, so the slow part is named when a budget is missed.
      settings.update(
        { 'alerts.payment': false, 'alerts.absence': false, 'alerts.handouts': false, 'alerts.groupAttendance': false },
        1,
      );
      const empty = measure(() => listAlerts(db, settings, AT, 200, true, 1));

      settings.update({ 'alerts.payment': true, 'alerts.absence': false, 'alerts.handouts': false, 'alerts.groupAttendance': false }, 1);
      const payment = measure(() => listAlerts(db, settings, AT, 200, true, 1));

      settings.update({ 'alerts.payment': false, 'alerts.absence': true, 'alerts.handouts': false, 'alerts.groupAttendance': false }, 1);
      const absence = measure(() => listAlerts(db, settings, AT, 200, true, 1));

      settings.update({ 'alerts.payment': true, 'alerts.absence': true, 'alerts.handouts': true, 'alerts.groupAttendance': true }, 1);
      const all = measure(() => listAlerts(db, settings, AT, 200, true, 1));

      const heapMb = Math.round(process.memoryUsage().heapUsed / 1_048_576);
      console.log(
        JSON.stringify({
          students,
          buildMs,
          consecutiveMs: consecutive.ms,
          returnedMs: returned.ms,
          emptyMs: empty.ms,
          paymentMs: payment.ms,
          absenceMs: absence.ms,
          allMs: all.ms,
          alerts: all.value.total,
          highAbsence: consecutive.value.length,
          returned: returned.value.length,
          heapMb,
        }),
      );

      // Budgets. Measured on this host: 1k 56 ms, 10k 490 ms, 50k 2.8 s,
      // 100k 6.5 s. The ceiling leaves room for a slower machine while still
      // failing on a return of the per-student query pattern (~47 s at 100k).
      expect(all.value.total).toBeGreaterThan(0);
      expect(all.ms).toBeLessThan(10_000);
      expect(payment.ms).toBeLessThan(4_000);
      expect(consecutive.ms).toBeLessThan(6_000);
      expect(returned.ms).toBeLessThan(6_000);
    } finally {
      db.close();
    }
  });
});
