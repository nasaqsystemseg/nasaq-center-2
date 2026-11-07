export type SessionStatus = 'upcoming' | 'running' | 'finished' | 'cancelled';
export type SessionKind = 'regular' | 'extra_linked' | 'extra_open';

const TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  upcoming: ['running', 'cancelled'],
  running: ['finished', 'cancelled'],
  finished: [],
  cancelled: [],
};

export function canTransition(from: SessionStatus, to: SessionStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: SessionStatus, to: SessionStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`INVALID_SESSION_TRANSITION:${from}->${to}`);
  }
}

/** Only sessions that can still accept fast registration. */
export function isOpenForAttendance(status: SessionStatus): boolean {
  return status === 'running';
}

/** Absences are generated only for rosters of regular / extra_linked sessions. */
export function shouldGenerateAbsences(kind: SessionKind, noRoster: boolean): boolean {
  return !noRoster && kind !== 'extra_open';
}

export function nextStudentCode(maxCode: number | null, initialCode = 1001): number {
  if (maxCode == null || maxCode < initialCode) return initialCode;
  return maxCode + 1;
}

/** Group sessions are generated on the configured weekdays, skipping weekly-off days. */
export function shouldGenerateSessionForDay(weekday: string, groupDays: string[], offDays: string[]): boolean {
  return groupDays.includes(weekday) && !offDays.includes(weekday);
}
