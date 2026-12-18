import type { DB } from '../db/connection';
import type { SessionUser } from './permissions';
import { writeLog } from './logs';
import { toLocalISO } from '@shared/domain/time';
import { isValidAssessmentTime } from '@shared/domain/assessment';

/**
 * A follow-up is the same record shape as an exam (FEATURE-FOLLOWUPS): one
 * table, one score table, one entry path. `'exam'` is the default and every row
 * created before the feature carries it, so legacy numbers never move.
 */
export type ExamKind = 'exam' | 'daily' | 'weekly';
export const EXAM_KINDS: readonly ExamKind[] = ['exam', 'daily', 'weekly'];

export function isFollowupKind(kind: string): kind is Exclude<ExamKind, 'exam'> {
  return kind === 'daily' || kind === 'weekly';
}

export interface ExamRow {
  id: number;
  name: string;
  kind: ExamKind;
  gradeId: number;
  gradeName: string;
  groupId: number | null;
  groupName: string | null;
  maxDegree: number;
  passDegree: number | null;
  date: string;
  time: string | null;
  createdAt: string;
  studentsCount: number;
  enteredCount: number;
  averagePercent: number | null;
  passRate: number | null;
}

export interface ExamInput {
  name: string;
  kind?: ExamKind;
  gradeId: number;
  groupId?: number | null;
  maxDegree: number;
  passDegree?: number | null;
  date: string;
  time?: string | null;
}

function examSelect(): string {
  return `SELECT e.id, e.name, e.kind, e.grade_id AS gradeId, g.name AS gradeName, e.group_id AS groupId, gr.name AS groupName,
            e.max_degree AS maxDegree, e.pass_degree AS passDegree, e.date, e.time, e.created_at AS createdAt,
            (SELECT COUNT(*) FROM students s WHERE s.grade_id=e.grade_id AND s.status='active'
              AND (e.group_id IS NULL OR EXISTS (SELECT 1 FROM student_group_assignments a
                WHERE a.student_id=s.id AND a.group_id=e.group_id AND a.to_date IS NULL))) AS studentsCount,
            (SELECT COUNT(*) FROM exam_scores es WHERE es.exam_id=e.id) AS enteredCount,
            (SELECT AVG(es.degree * 100.0 / e.max_degree) FROM exam_scores es WHERE es.exam_id=e.id) AS averagePercent,
            (SELECT AVG(CASE WHEN es.degree >= COALESCE(e.pass_degree, e.max_degree * 0.5) THEN 100.0 ELSE 0 END)
               FROM exam_scores es WHERE es.exam_id=e.id) AS passRate
     FROM exams e JOIN grades g ON g.id=e.grade_id LEFT JOIN groups gr ON gr.id=e.group_id`;
}

export function listExams(
  db: DB,
  query: { kind?: ExamKind; gradeId?: number; groupId?: number; from?: string; to?: string } = {},
): ExamRow[] {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (query.kind) {
    parts.push('e.kind=?');
    params.push(query.kind);
  }
  if (query.gradeId) {
    parts.push('e.grade_id=?');
    params.push(query.gradeId);
  }
  if (query.groupId) {
    parts.push('(e.group_id=? OR e.group_id IS NULL)');
    params.push(query.groupId);
  }
  if (query.from) {
    parts.push('e.date>=?');
    params.push(query.from);
  }
  if (query.to) {
    parts.push('e.date<=?');
    params.push(query.to);
  }
  return db
    .prepare(`${examSelect()}${parts.length ? ` WHERE ${parts.join(' AND ')}` : ''} ORDER BY e.date DESC, e.id DESC`)
    .all(...params) as ExamRow[];
}

export function getExam(db: DB, id: number): ExamRow {
  const row = db.prepare(`${examSelect()} WHERE e.id=?`).get(id) as ExamRow | undefined;
  if (!row) throw new Error('NOT_FOUND:exam');
  return row;
}

/**
 * The follow-up channels must never read an exam: a user with
 * `followups.view` and no `page.exams` could otherwise guess an exam id.
 */
export function getFollowup(db: DB, id: number): ExamRow {
  const row = getExam(db, id);
  if (!isFollowupKind(row.kind)) throw new Error('NOT_FOUND:followup');
  return row;
}

export function createExam(db: DB, actor: SessionUser, input: ExamInput, now: Date): ExamRow {
  if (!input.name.trim()) throw new Error('INVALID_NAME');
  const kind: ExamKind = input.kind ?? 'exam';
  if (!EXAM_KINDS.includes(kind)) throw new Error('INVALID_KIND');
  if (!(input.maxDegree > 0)) throw new Error('INVALID_DEGREE');
  if (input.passDegree != null && (input.passDegree < 0 || input.passDegree > input.maxDegree)) {
    throw new Error('INVALID_DEGREE');
  }
  const time = input.time?.trim() ? input.time.trim() : null;
  if (time && !isValidAssessmentTime(time)) throw new Error('INVALID_TIME');
  const grade = db.prepare('SELECT id FROM grades WHERE id=?').get(input.gradeId);
  if (!grade) throw new Error('NOT_FOUND:grade');
  if (input.groupId) {
    const group = db.prepare('SELECT id FROM groups WHERE id=?').get(input.groupId);
    if (!group) throw new Error('NOT_FOUND:group');
  }
  const result = db
    .prepare(
      `INSERT INTO exams (name, kind, grade_id, group_id, max_degree, pass_degree, date, time, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      input.name.trim(),
      kind,
      input.gradeId,
      input.groupId ?? null,
      input.maxDegree,
      input.passDegree ?? null,
      input.date,
      time,
      actor.id,
      toLocalISO(now),
    );
  writeLog(db, {
    action: kind === 'exam' ? 'exams.create' : 'followups.create',
    entity: 'exams',
    entityId: Number(result.lastInsertRowid),
    details: { ...input, kind },
    userId: actor.id,
    at: toLocalISO(now),
  });
  return getExam(db, Number(result.lastInsertRowid));
}

export interface ExamRosterRow {
  studentId: number;
  code: number;
  name: string;
  groupId: number | null;
  groupName: string | null;
  degree: number | null;
  percent: number | null;
  enteredAt: string | null;
}

export function examRoster(db: DB, examId: number): { exam: ExamRow; students: ExamRosterRow[] } {
  const exam = getExam(db, examId);
  const rows = db
    .prepare(
      `SELECT s.id AS studentId, s.code, s.name, sga.group_id AS groupId, gr.name AS groupName,
              es.degree, CASE WHEN es.degree IS NULL THEN NULL ELSE es.degree * 100.0 / ? END AS percent,
              es.entered_at AS enteredAt
       FROM students s
       LEFT JOIN student_group_assignments sga ON sga.student_id=s.id AND sga.to_date IS NULL
       LEFT JOIN groups gr ON gr.id=sga.group_id
       LEFT JOIN exam_scores es ON es.exam_id=? AND es.student_id=s.id
       WHERE s.status='active' AND s.grade_id=?
         ${exam.groupId != null ? 'AND sga.group_id=?' : ''}
       ORDER BY s.name_normalized, s.id`,
    )
    .all(...(exam.groupId != null
      ? [exam.maxDegree, exam.id, exam.gradeId, exam.groupId]
      : [exam.maxDegree, exam.id, exam.gradeId])) as ExamRosterRow[];
  return { exam, students: rows };
}

/**
 * Codes repeat per grade, so the exam grade answers first. A number that only
 * another grade uses is still returned, and the grade check below turns it into
 * «الطالب من صف دراسي مختلف» instead of a misleading «غير موجود».
 */
function resolveExamStudent(
  db: DB,
  gradeId: number,
  code: number,
): { id: number; code: number; name: string; grade_id: number | null } | undefined {
  const inGrade = db
    .prepare('SELECT id, code, name, grade_id FROM students WHERE code=? AND grade_id=? AND status=\'active\' AND deleted_at IS NULL')
    .get(code, gradeId) as { id: number; code: number; name: string; grade_id: number | null } | undefined;
  if (inGrade) return inGrade;
  const other = db
    .prepare('SELECT id, code, name, grade_id FROM students WHERE code=? AND status=\'active\' AND deleted_at IS NULL LIMIT 2')
    .all(code) as { id: number; code: number; name: string; grade_id: number | null }[];
  return other.length === 1 ? other[0] : undefined;
}

export function enterExamScore(
  db: DB,
  actor: SessionUser,
  examId: number,
  studentLookup: { code?: number; studentId?: number },
  degree: number,
  now: Date,
  canEdit: boolean,
): { studentId: number; code: number; name: string; degree: number; percent: number; updated: boolean } {
  const exam = getExam(db, examId);
  if (!Number.isFinite(degree) || degree < 0 || degree > exam.maxDegree) throw new Error('DEGREE_OUT_OF_RANGE');
  const student =
    studentLookup.studentId != null
      ? (db.prepare('SELECT id, code, name, grade_id FROM students WHERE id=? AND status=\'active\'').get(studentLookup.studentId) as
          | { id: number; code: number; name: string; grade_id: number | null }
          | undefined)
      : resolveExamStudent(db, exam.gradeId, studentLookup.code!);
  if (!student) throw new Error('STUDENT_NOT_FOUND');
  if (student.grade_id !== exam.gradeId) throw new Error('GRADE_MISMATCH');
  if (exam.groupId != null) {
    const inGroup = db
      .prepare('SELECT 1 FROM student_group_assignments WHERE student_id=? AND group_id=? AND to_date IS NULL')
      .get(student.id, exam.groupId);
    if (!inGroup) throw new Error('GROUP_MISMATCH');
  }
  const existing = db.prepare('SELECT id FROM exam_scores WHERE exam_id=? AND student_id=?').get(examId, student.id) as
    | { id: number }
    | undefined;
  if (existing && !canEdit) throw new Error('DUPLICATE_SCORE');
  const at = toLocalISO(now);
  let updated = false;
  db.transaction(() => {
    if (existing) {
      db.prepare('UPDATE exam_scores SET degree=?, entered_by=?, updated_at=? WHERE id=?').run(degree, actor.id, at, existing.id);
      updated = true;
    } else {
      db.prepare(
        'INSERT INTO exam_scores (exam_id, student_id, degree, entered_by, entered_at) VALUES (?,?,?,?,?)',
      ).run(examId, student.id, degree, actor.id, at);
    }
    writeLog(db, {
      action: `${exam.kind === 'exam' ? 'exams' : 'followups'}.score.${existing ? 'update' : 'enter'}`,
      entity: 'exam_scores',
      entityId: existing?.id ?? null,
      details: { examId, studentId: student.id, degree },
      userId: actor.id,
      at,
    });
  })();
  return {
    studentId: student.id,
    code: student.code,
    name: student.name,
    degree,
    percent: Math.round((degree * 1000) / exam.maxDegree) / 10,
    updated,
  };
}

export function recentExamScores(db: DB, examId: number, limit = 8): {
  studentId: number;
  name: string;
  code: number;
  degree: number;
  percent: number;
  at: string;
}[] {
  const exam = getExam(db, examId);
  const rows = db
    .prepare(
      `SELECT es.student_id AS studentId, s.name, s.code, es.degree, es.entered_at AS at
       FROM exam_scores es JOIN students s ON s.id=es.student_id
       WHERE es.exam_id=? ORDER BY es.entered_at DESC, es.id DESC LIMIT ?`,
    )
    .all(examId, limit) as { studentId: number; name: string; code: number; degree: number; at: string }[];
  return rows.map((r) => ({ ...r, percent: Math.round((r.degree * 1000) / exam.maxDegree) / 10 }));
}

export function examSummary(db: DB, examId: number): {
  maxDegree: number;
  average: number | null;
  averagePercent: number | null;
  entered: number;
  total: number;
  passRate: number | null;
  lastAt: string | null;
} {
  const exam = getExam(db, examId);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS entered, AVG(degree) AS average,
              AVG(CASE WHEN degree >= COALESCE(?, ?*0.5) THEN 100.0 ELSE 0 END) AS passRate,
              MAX(entered_at) AS lastAt
       FROM exam_scores WHERE exam_id=?`,
    )
    .get(exam.passDegree, exam.maxDegree, examId) as {
    entered: number;
    average: number | null;
    passRate: number | null;
    lastAt: string | null;
  };
  // The exam roster is the grade, narrowed to the exam group when it has one
  // (SPEC 5.8): the entry counter and the roster must agree.
  const total =
    exam.groupId != null
      ? (
          db
            .prepare(
              `SELECT COUNT(*) AS n FROM students s WHERE s.grade_id=? AND s.status='active'
               AND EXISTS (SELECT 1 FROM student_group_assignments a WHERE a.student_id=s.id AND a.group_id=? AND a.to_date IS NULL)`,
            )
            .get(exam.gradeId, exam.groupId) as { n: number }
        ).n
      : (db.prepare("SELECT COUNT(*) AS n FROM students WHERE grade_id=? AND status='active'").get(exam.gradeId) as { n: number }).n;
  return {
    maxDegree: exam.maxDegree,
    average: row.average,
    averagePercent: row.average == null ? null : Math.round((row.average * 1000) / exam.maxDegree) / 10,
    entered: row.entered,
    total,
    passRate: row.passRate == null ? null : Math.round(row.passRate * 10) / 10,
    lastAt: row.lastAt,
  };
}

export function examStudentHistory(
  db: DB,
  studentId: number,
  limit = 12,
  kind: ExamKind = 'exam',
): {
  id: number;
  name: string;
  kind: ExamKind;
  date: string;
  degree: number;
  maxDegree: number;
  percent: number;
}[] {
  return db
    .prepare(
      `SELECT e.id, e.name, e.kind, e.date, es.degree, e.max_degree AS maxDegree,
              ROUND(es.degree * 100.0 / e.max_degree, 1) AS percent
       FROM exam_scores es JOIN exams e ON e.id=es.exam_id
       WHERE es.student_id=? AND e.kind=? ORDER BY e.date DESC, e.id DESC LIMIT ?`,
    )
    .all(studentId, kind, limit) as {
    id: number;
    name: string;
    kind: ExamKind;
    date: string;
    degree: number;
    maxDegree: number;
    percent: number;
  }[];
}
