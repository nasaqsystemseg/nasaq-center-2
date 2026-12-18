import type { DB } from '../db/connection';
import { monthLabel } from '@shared/domain/time';

export type SheetMark = 'present' | 'absent' | 'late' | 'makeup';

export interface GroupSheetSession {
  id: number;
  date: string;
  startTime: string;
  status: 'upcoming' | 'running' | 'finished';
}

export interface GroupSheetRow {
  studentId: number;
  code: number;
  name: string;
  phone: string | null;
  /** One entry per session, in the same order as `sessions`. */
  marks: (SheetMark | null)[];
  present: number;
  absent: number;
  late: number;
  makeup: number;
  rate: number | null;
}

export interface GroupMonthSheet {
  group: { id: number; name: string; gradeName: string; days: string[]; startTime: string; endTime: string };
  month: string;
  monthLabel: string;
  sessions: GroupSheetSession[];
  rows: GroupSheetRow[];
}

/**
 * One monthly attendance sheet for a group: every session in the month and one
 * row per student, so the same numbers can be printed, exported, or compared.
 * Students who left the group but attended inside the month still appear.
 */
export function groupMonthSheet(db: DB, groupId: number, month: string): GroupMonthSheet {
  const group = db
    .prepare(
      `SELECT gr.id, gr.name, gr.days_json, gr.start_time, gr.end_time, g.name AS grade_name
       FROM groups gr JOIN grades g ON g.id=gr.grade_id WHERE gr.id=?`,
    )
    .get(groupId) as
    | { id: number; name: string; days_json: string; start_time: string; end_time: string; grade_name: string }
    | undefined;
  if (!group) throw new Error('NOT_FOUND:group');

  let days: string[] = [];
  try {
    const parsed = JSON.parse(group.days_json);
    if (Array.isArray(parsed)) days = parsed.filter((d): d is string => typeof d === 'string');
  } catch {
    days = [];
  }

  const sessions = db
    .prepare(
      `SELECT id, date, start_time AS startTime, status FROM sessions
       WHERE group_id=? AND substr(date,1,7)=? AND status!='cancelled'
       ORDER BY date, start_time, id`,
    )
    .all(groupId, month) as GroupSheetSession[];

  const studentRows = db
    .prepare(
      `SELECT s.id, s.code, s.name, s.phone
       FROM students s
       WHERE s.deleted_at IS NULL AND s.status!='archived' AND (
         EXISTS (SELECT 1 FROM student_group_assignments a WHERE a.student_id=s.id AND a.group_id=? AND a.to_date IS NULL)
         OR EXISTS (
           SELECT 1 FROM attendances a JOIN sessions se ON se.id=a.session_id
           WHERE a.student_id=s.id AND a.cancelled_at IS NULL AND se.group_id=? AND substr(se.date,1,7)=?
         )
       )
       ORDER BY s.code`,
    )
    .all(groupId, groupId, month) as { id: number; code: number; name: string; phone: string | null }[];

  const attendanceRows = db
    .prepare(
      `SELECT a.student_id AS studentId, a.session_id AS sessionId, a.status, a.type
       FROM attendances a JOIN sessions se ON se.id=a.session_id
       WHERE se.group_id=? AND substr(se.date,1,7)=? AND a.cancelled_at IS NULL AND se.status!='cancelled'`,
    )
    .all(groupId, month) as { studentId: number; sessionId: number; status: 'present' | 'absent' | 'late'; type: 'regular' | 'makeup' }[];

  const markMap = new Map<string, SheetMark>();
  for (const row of attendanceRows) {
    const mark: SheetMark =
      row.status === 'absent' ? 'absent' : row.type === 'makeup' ? 'makeup' : row.status === 'late' ? 'late' : 'present';
    markMap.set(`${row.studentId}|${row.sessionId}`, mark);
  }

  // A month without sessions has no sheet to print; listing names with empty
  // marks would look like a month where every student was absent.
  const rows = sessions.length === 0 ? [] : studentRows.map((student) => {
    const marks = sessions.map((session) => markMap.get(`${student.id}|${session.id}`) ?? null);
    const present = marks.filter((m) => m === 'present' || m === 'makeup').length;
    const absent = marks.filter((m) => m === 'absent').length;
    const late = marks.filter((m) => m === 'late').length;
    const makeup = marks.filter((m) => m === 'makeup').length;
    const marked = present + absent + late;
    return {
      studentId: student.id,
      code: student.code,
      name: student.name,
      phone: student.phone,
      marks,
      present,
      absent,
      late,
      makeup,
      rate: marked > 0 ? Math.round((present * 1000) / marked) / 10 : null,
    };
  });

  return {
    group: {
      id: group.id,
      name: group.name,
      gradeName: group.grade_name,
      days,
      startTime: group.start_time,
      endTime: group.end_time,
    },
    month,
    monthLabel: monthLabel(month),
    sessions,
    rows,
  };
}
