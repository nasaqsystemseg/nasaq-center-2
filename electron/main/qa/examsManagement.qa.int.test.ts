import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { IpcRegistry, type AppPaths } from '../ipc/registry';
import { registerHandlers } from '../ipc/handlers';
import { updateUser } from '../services/users';
import { createExam, enterExamScore } from '../services/exams';
import { isAssessmentExpired } from '../../../shared/domain/assessment';

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

let f: Fixture;
let dir: string;
let auth: AuthService;
let registry: IpcRegistry;

function paths(root: string): AppPaths {
  return {
    userData: root,
    dbFile: path.join(root, 'nasaq.db'),
    backupsDir: path.join(root, 'backups'),
    logsDir: path.join(root, 'logs'),
    keyFile: path.join(root, 'nasaq.key'),
    recoveryFile: path.join(root, 'nasaq.recovery'),
    exportsDir: path.join(root, 'exports'),
    tempDir: path.join(root, 'temp'),
  };
}

interface Ok<T> {
  ok: true;
  data: T;
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-exams-qa-'));
  auth = new AuthService(f.db, f.settings, () => AT);
  const license = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
  license.activate(TEST_KEY, 1);
  registry = new IpcRegistry({
    db: f.db,
    auth,
    settings: f.settings,
    license,
    paths: paths(dir),
    dbKey: 'test',
    now: () => AT,
    broadcast: () => {},
    version: '1.0.0',
    recoveryKey: 'recovery',
  });
  registerHandlers(registry);
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function createExamVia(payload: Record<string, unknown>): Promise<{ id: number; time: string | null }> {
  const res = await registry.invoke('exams.create', payload);
  if (!res.ok) throw new Error(`create failed: ${res.error.code}`);
  return (res as Ok<{ id: number; time: string | null }>).data;
}

describe('exams management — kinds stay apart on every channel', () => {
  it('lists, creates and reads exams, daily follow-ups and weekly follow-ups separately', async () => {
    const exam = await createExamVia({ name: 'امتحان الجبر', gradeId: 1, maxDegree: 100, date: '2026-01-21', time: '09:30' });
    const dailyRes = await registry.invoke('followups.create', {
      kind: 'daily',
      name: 'واجب التفاضل',
      gradeId: 1,
      maxDegree: 10,
      date: '2026-01-21',
      time: '14:00',
    });
    expect(dailyRes).toMatchObject({ ok: true, data: { kind: 'daily', time: '14:00' } });
    const dailyId = (dailyRes as Ok<{ id: number }>).data.id;
    const weeklyRes = await registry.invoke('followups.create', {
      kind: 'weekly',
      name: 'تقييم الأسبوع',
      gradeId: 1,
      maxDegree: 20,
      date: '2026-01-22',
    });
    const weeklyId = (weeklyRes as Ok<{ id: number }>).data.id;

    const exams = await registry.invoke('exams.list', {});
    expect((exams as Ok<{ id: number; kind: string }[]>).data).toMatchObject([{ id: exam.id, kind: 'exam', time: '09:30' }]);
    const daily = await registry.invoke('followups.list', { kind: 'daily' });
    expect((daily as Ok<{ id: number }[]>).data.map((row) => row.id)).toEqual([dailyId]);
    const weekly = await registry.invoke('followups.list', { kind: 'weekly' });
    expect((weekly as Ok<{ id: number }[]>).data.map((row) => row.id)).toEqual([weeklyId]);

    // A follow-up channel cannot open an exam and vice versa, even with the id.
    expect(await registry.invoke('followups.roster', { id: exam.id })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await registry.invoke('followups.summary', { id: exam.id })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await registry.invoke('followups.enterScore', { examId: exam.id, code: 1001, degree: 5 })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    // The exams channels read the record by id; the kind badge is what separates it.
    expect(((await registry.invoke('exams.get', { id: weeklyId })) as Ok<{ kind: string }>).data.kind).toBe('weekly');
    expect(await registry.invoke('exams.roster', { id: dailyId })).toMatchObject({ ok: true });
  });

  it('stores the student history per kind and never mixes a follow-up into exam history', async () => {
    const exam = await createExamVia({ name: 'امتحان', gradeId: 1, maxDegree: 100, date: '2026-01-10' });
    const dailyId = ((
      await registry.invoke('followups.create', { kind: 'daily', name: 'يومية', gradeId: 1, maxDegree: 10, date: '2026-01-11' })
    ) as Ok<{ id: number }>).data.id;
    await registry.invoke('exams.enterScore', { examId: exam.id, code: 1001, degree: 70 });
    await registry.invoke('followups.enterScore', { examId: dailyId, code: 1001, degree: 9 });

    const history = await registry.invoke('exams.studentHistory', { id: f.students[0]!.id, kind: 'exam' });
    expect((history as Ok<{ kind: string; degree: number }[]>).data).toMatchObject([{ kind: 'exam', degree: 70 }]);
    const followHistory = await registry.invoke('exams.studentHistory', { id: f.students[0]!.id, kind: 'daily' });
    expect((followHistory as Ok<{ kind: string; degree: number }[]>).data).toMatchObject([{ kind: 'daily', degree: 9 }]);
  });
});

describe('exams management — time validation and storage', () => {
  it('trims the time, accepts the day edges and refuses every malformed shape', () => {
    const ok = (time: string | null) =>
      createExam(f.db, f.admin, { name: 'ت', gradeId: 1, maxDegree: 10, date: '2026-01-21', time }, AT);
    expect(ok(' 10:30 ').time).toBe('10:30');
    expect(ok('').time).toBeNull();
    expect(ok('   ').time).toBeNull();
    expect(ok(null).time).toBeNull();
    expect(ok('00:00').time).toBe('00:00');
    expect(ok('23:59').time).toBe('23:59');

    for (const bad of ['24:00', '09:60', '9:05', '10:05:00', '10.30', '10-30', 'م', '10:5']) {
      expect(() => ok(bad), bad).toThrow('INVALID_TIME');
    }
  });

  it('rejects a malformed time at the IPC boundary before it reaches the service', async () => {
    for (const bad of ['9:05', '24:00', '09:60', '09:30:00']) {
      expect(
        await registry.invoke('exams.create', { name: 'خطأ', gradeId: 1, maxDegree: 10, date: '2026-01-21', time: bad }),
        bad,
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
      expect(
        await registry.invoke('followups.create', { kind: 'daily', name: 'خطأ', gradeId: 1, maxDegree: 10, date: '2026-01-21', time: bad }),
        bad,
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    }
    const missingTime = await createExamVia({ name: 'بلا وقت', gradeId: 1, maxDegree: 10, date: '2026-01-21' });
    expect(missingTime.time).toBeNull();
    const nullTime = await createExamVia({ name: 'وقت فارغ', gradeId: 1, maxDegree: 10, date: '2026-01-21', time: null });
    expect(nullTime.time).toBeNull();
  });

  it('refuses an unknown grade or group when creating with a time', async () => {
    expect(await registry.invoke('exams.create', { name: 'صف', gradeId: 99, maxDegree: 10, date: '2026-01-21', time: '10:00' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    expect(
      await registry.invoke('exams.create', { name: 'مجموعة', gradeId: 1, groupId: 99, maxDegree: 10, date: '2026-01-21', time: '10:00' }),
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });
});

describe('exams management — the expiry boundary matrix', () => {
  const at = (y: number, m: number, d: number, h = 0, mi = 0, s = 0) => new Date(y, m - 1, d, h, mi, s);

  it('ends at the exact minute of the time, or at 23:59:59 without one', () => {
    // With a time: visible one second before, expired at the minute and after.
    const timed = { date: '2026-03-10', time: '10:00' };
    expect(isAssessmentExpired(timed.date, timed.time, at(2026, 3, 10, 9, 59, 59))).toBe(false);
    expect(isAssessmentExpired(timed.date, timed.time, at(2026, 3, 10, 10, 0, 0))).toBe(true);
    expect(isAssessmentExpired(timed.date, timed.time, at(2026, 3, 10, 10, 0, 1))).toBe(true);

    // Without a time: visible all day, expired at the first second of tomorrow.
    expect(isAssessmentExpired('2026-03-10', null, at(2026, 3, 10, 23, 59, 59))).toBe(false);
    expect(isAssessmentExpired('2026-03-10', null, at(2026, 3, 11, 0, 0, 0))).toBe(true);

    // 23:59 as an explicit time ends one minute earlier than no time.
    expect(isAssessmentExpired('2026-03-10', '23:59', at(2026, 3, 10, 23, 59, 0))).toBe(true);
    expect(isAssessmentExpired('2026-03-10', null, at(2026, 3, 10, 23, 59, 30))).toBe(false);

    // Midnight as an explicit time expires at the start of its own day.
    expect(isAssessmentExpired('2026-03-10', '00:00', at(2026, 3, 10, 0, 0, 0))).toBe(true);
    expect(isAssessmentExpired('2026-03-10', '00:00', at(2026, 3, 9, 23, 59, 59))).toBe(false);
  });

  it('handles a leap day and a year boundary without drifting', () => {
    expect(isAssessmentExpired('2028-02-29', null, at(2028, 2, 29, 23, 59, 59))).toBe(false);
    expect(isAssessmentExpired('2028-02-29', null, at(2028, 3, 1, 0, 0, 0))).toBe(true);
    expect(isAssessmentExpired('2028-02-29', '12:00', at(2028, 2, 29, 11, 59, 59))).toBe(false);
    expect(isAssessmentExpired('2028-02-29', '12:00', at(2028, 2, 29, 12, 0, 0))).toBe(true);

    expect(isAssessmentExpired('2026-12-31', '23:50', at(2026, 12, 31, 23, 49, 59))).toBe(false);
    expect(isAssessmentExpired('2026-12-31', '23:50', at(2026, 12, 31, 23, 50, 0))).toBe(true);
    expect(isAssessmentExpired('2026-12-31', null, at(2027, 1, 1, 0, 0, 0))).toBe(true);
  });

  it('applies the same rule to created exams, daily and weekly follow-ups', async () => {
    const exam = await createExamVia({ name: 'ا', gradeId: 1, maxDegree: 10, date: '2026-01-21', time: '08:45' });
    const daily = (await registry.invoke('followups.create', {
      kind: 'daily',
      name: 'ي',
      gradeId: 1,
      maxDegree: 10,
      date: '2026-01-21',
      time: '08:45',
    })) as Ok<{ id: number }>;
    const weekly = (await registry.invoke('followups.create', {
      kind: 'weekly',
      name: 'أ',
      gradeId: 1,
      maxDegree: 10,
      date: '2026-01-21',
    })) as Ok<{ id: number }>;
    const rows = [exam, { ...daily.data, time: '08:45' }, { ...weekly.data, time: null }];
    for (const row of rows) {
      expect(isAssessmentExpired('2026-01-21', row.time, at(2026, 1, 21, 8, 44, 59))).toBe(false);
      if (row.time) expect(isAssessmentExpired('2026-01-21', row.time, at(2026, 1, 21, 8, 45, 0))).toBe(true);
      else expect(isAssessmentExpired('2026-01-21', row.time, at(2026, 1, 21, 23, 59, 59))).toBe(false);
    }
  });
});

describe('exams management — an expired exam stays fully manageable', () => {
  it('lists, reads, scores, corrects and summarizes an expired exam', async () => {
    const expired = await createExamVia({ name: 'امتحان قديم', gradeId: 1, maxDegree: 20, date: '2025-01-05', time: '09:00' });
    expect(isAssessmentExpired('2025-01-05', '09:00', AT)).toBe(true);

    // The list still returns it: only the score-entry selector hides expired rows.
    const list = await registry.invoke('exams.list', {});
    expect((list as Ok<{ id: number }[]>).data.map((row) => row.id)).toContain(expired.id);
    expect(((await registry.invoke('exams.get', { id: expired.id })) as Ok<{ id: number }>).data.id).toBe(expired.id);

    // Admin enters the first score.
    const first = await registry.invoke('exams.enterScore', { examId: expired.id, code: 1001, degree: 15 });
    expect(first).toMatchObject({ ok: true, data: { degree: 15, percent: 75, updated: false } });

    // A secretary who may enter but not edit cannot overwrite it.
    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['page.exams', 'exams.enter'] }, AT);
    auth.current = f.secretary;
    expect(await registry.invoke('exams.enterScore', { examId: expired.id, code: 1001, degree: 16 })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_SCORE' },
    });

    // With exams.edit the correction goes through and is flagged as an update.
    updateUser(f.db, f.admin, f.secretary.id, { permissions: ['page.exams', 'exams.enter', 'exams.edit'] }, AT);
    expect(await registry.invoke('exams.enterScore', { examId: expired.id, code: 1001, degree: 16 })).toMatchObject({
      ok: true,
      data: { degree: 16, percent: 80, updated: true },
    });

    const summary = (await registry.invoke('exams.summary', { id: expired.id })) as Ok<{
      entered: number;
      average: number;
      averagePercent: number;
      passRate: number;
      total: number;
    }>;
    expect(summary.data).toMatchObject({ entered: 1, average: 16, averagePercent: 80, passRate: 100, total: 2 });
    const recent = (await registry.invoke('exams.recent', { examId: expired.id })) as Ok<{ degree: number }[]>;
    expect(recent.data[0]!.degree).toBe(16);
  });
});

describe('exams management — hard scenarios (grades, groups, paused, degrees)', () => {
  it('resolves a code shared by two grades through the exam grade, and refuses a student of the other grade', async () => {
    // Grade 2 gets a student with the same code 1001 as grade 1's first student.
    const other = f.insertStudent(1001, 'سلمى كمال', 2, null);
    const exam1 = await createExamVia({ name: 'امتحان صف 1', gradeId: 1, maxDegree: 100, date: '2026-01-21' });
    const exam2 = await createExamVia({ name: 'امتحان صف 2', gradeId: 2, maxDegree: 100, date: '2026-01-21' });

    const first = await registry.invoke('exams.enterScore', { examId: exam1.id, code: 1001, degree: 60 });
    expect(first).toMatchObject({ ok: true, data: { studentId: f.students[0]!.id, name: 'أحمد محمد علي' } });
    const second = await registry.invoke('exams.enterScore', { examId: exam2.id, code: 1001, degree: 90 });
    expect(second).toMatchObject({ ok: true, data: { studentId: other.id, name: 'سلمى كمال' } });
    // The other student's row is untouched.
    const roster2 = (await registry.invoke('exams.roster', { id: exam2.id })) as Ok<{
      students: { code: number; degree: number | null; name: string }[];
    }>;
    const row = roster2.data.students.find((s) => s.name === 'سلمى كمال')!;
    expect(row.degree).toBe(90);

    // A grade-2 code that exists nowhere in grade 1 is refused as the wrong grade.
    const stranger = f.insertStudent(2001, 'يوسف طارق', 2, null);
    expect(await registry.invoke('exams.enterScore', { examId: exam1.id, code: 2001, degree: 50 })).toMatchObject({
      ok: false,
      error: { code: 'GRADE_MISMATCH' },
    });
    expect(await registry.invoke('exams.enterScore', { examId: exam1.id, studentId: stranger.id, degree: 50 })).toMatchObject({
      ok: false,
      error: { code: 'GRADE_MISMATCH' },
    });
  });

  it('honours the exam group on roster and entry, and skips paused students', async () => {
    const g2 = ((
      await registry.invoke('groups.create', {
        name: 'مجموعة ب',
        gradeId: 1,
        days: ['sun', 'mon'],
        startTime: '14:00',
        endTime: '16:00',
        capacity: 20,
      })
    ) as Ok<{ id: number }>).data;
    const karim = f.insertStudent(1005, 'كريم سامي', 1, g2.id);
    f.db.prepare("UPDATE students SET status='paused' WHERE id=?").run(f.students[1]!.id);

    const groupExam = await createExamVia({ name: 'امتحان مجموعة 1', gradeId: 1, groupId: 1, maxDegree: 10, date: '2026-01-21' });
    const roster = (await registry.invoke('exams.roster', { id: groupExam.id })) as Ok<{ students: { code: number }[] }>;
    expect(roster.data.students.map((s) => s.code)).toEqual([1001]);

    // Karim exists in the grade but not in the exam group.
    expect(await registry.invoke('exams.enterScore', { examId: groupExam.id, code: 1005, degree: 5 })).toMatchObject({
      ok: false,
      error: { code: 'GROUP_MISMATCH' },
    });
    expect(await registry.invoke('exams.enterScore', { examId: groupExam.id, studentId: karim.id, degree: 5 })).toMatchObject({
      ok: false,
      error: { code: 'GROUP_MISMATCH' },
    });
    // The paused student is no longer part of the exam roster or entry.
    expect(await registry.invoke('exams.enterScore', { examId: groupExam.id, code: 1002, degree: 5 })).toMatchObject({
      ok: false,
      error: { code: 'STUDENT_NOT_FOUND' },
    });
    const summary = (await registry.invoke('exams.summary', { id: groupExam.id })) as Ok<{ total: number }>;
    expect(summary.data.total).toBe(1);

    // A grade-wide exam includes Karim and excludes grade 2.
    const allExam = await createExamVia({ name: 'امتحان الصف كله', gradeId: 1, maxDegree: 10, date: '2026-01-22' });
    const allRoster = (await registry.invoke('exams.roster', { id: allExam.id })) as Ok<{ students: { code: number }[] }>;
    expect(allRoster.data.students.map((s) => s.code).sort()).toEqual([1001, 1005]);
    expect(await registry.invoke('exams.enterScore', { examId: allExam.id, code: 1005, degree: 10 })).toMatchObject({
      ok: true,
      data: { code: 1005 },
    });
  });

  it('checks degree and pass-degree edges on a 1000-point exam with decimal scores', async () => {
    expect(() => createExam(f.db, f.admin, { name: 'صفر', gradeId: 1, maxDegree: 0, date: '2026-01-21' }, AT)).toThrow('INVALID_DEGREE');
    expect(() =>
      createExam(f.db, f.admin, { name: 'نجاح أكبر', gradeId: 1, maxDegree: 10, passDegree: 11, date: '2026-01-21' }, AT),
    ).toThrow('INVALID_DEGREE');

    const exam = createExam(f.db, f.admin, { name: 'درجة كبيرة', gradeId: 1, maxDegree: 1000, passDegree: 600, date: '2026-01-21' }, AT);
    // Lowest and highest allowed scores pass the range check.
    expect(enterExamScore(f.db, f.admin, exam.id, { code: 1001 }, 0, AT, false).percent).toBe(0);
    expect(enterExamScore(f.db, f.admin, exam.id, { code: 1002 }, 1000, AT, false).percent).toBe(100);
    for (const bad of [-0.5, 1000.01, 1500, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => enterExamScore(f.db, f.admin, exam.id, { code: 1001 }, bad, AT, true), String(bad)).toThrow('DEGREE_OUT_OF_RANGE');
    }

    // Decimal degree keeps one-decimal percent rounding.
    const third = createExam(f.db, f.admin, { name: 'كسور', gradeId: 1, maxDegree: 3, date: '2026-01-22' }, AT);
    expect(enterExamScore(f.db, f.admin, third.id, { code: 1001 }, 1, AT, false).percent).toBe(33.3);
    expect(enterExamScore(f.db, f.admin, third.id, { code: 1002 }, 2, AT, false).percent).toBe(66.7);

    // Pass degree 600: 599 fails, 600 passes on a fresh exam.
    const edges = createExam(f.db, f.admin, { name: 'حدود النجاح', gradeId: 1, maxDegree: 1000, passDegree: 600, date: '2026-01-23' }, AT);
    enterExamScore(f.db, f.admin, edges.id, { code: 1001 }, 599, AT, false);
    enterExamScore(f.db, f.admin, edges.id, { code: 1002 }, 600, AT, false);
    auth.current = f.admin;
    const summary = (await registry.invoke('exams.summary', { id: edges.id })) as Ok<{ passRate: number; entered: number }>;
    expect(summary.data).toMatchObject({ entered: 2, passRate: 50 });
  });
});
