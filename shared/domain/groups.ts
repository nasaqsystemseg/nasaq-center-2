import { timeToMinutes } from './time';

export interface GroupSchedule {
  id: number;
  name: string;
  days: string[];
  startTime: string;
  endTime: string;
}

export interface ScheduleCandidate {
  days: string[];
  startTime: string;
  endTime: string;
}

/**
 * Returns the first group whose weekly schedule overlaps the candidate.
 *
 * Two sessions conflict only when they share at least one weekday AND their
 * time ranges overlap. Ranges that merely touch (one ends exactly when the
 * other starts) do not conflict. This is the single implementation used by the
 * service (enforcement) and by the form (naming the conflicting group).
 */
export function findScheduleConflict<T extends GroupSchedule>(
  groups: T[],
  candidate: ScheduleCandidate,
  excludeId?: number,
): T | null {
  const start = timeToMinutes(candidate.startTime);
  const end = timeToMinutes(candidate.endTime);
  for (const group of groups) {
    if (excludeId != null && group.id === excludeId) continue;
    if (!group.days.some((day) => candidate.days.includes(day))) continue;
    const groupStart = timeToMinutes(group.startTime);
    const groupEnd = timeToMinutes(group.endTime);
    if (start < groupEnd && end > groupStart) return group;
  }
  return null;
}
