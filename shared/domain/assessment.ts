/**
 * When an exam or a follow-up stops being offered in the score-entry selector.
 *
 * A record with a day and no time stays current until the end of that day.
 * With a time it expires at that minute. The record itself is never deleted:
 * its scores, reports and performance rows stay as they are.
 */
import { addDays, toLocalISO } from './time';

export function isValidAssessmentTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function assessmentEndsAt(date: string, time: string | null | undefined): string {
  // No time: the record is live through its whole day and ends at midnight
  // (the first second of the next day), not one second early at 23:59:59.
  return time && isValidAssessmentTime(time) ? `${date}T${time}:00` : `${addDays(date, 1)}T00:00:00`;
}

export function isAssessmentExpired(
  date: string,
  time: string | null | undefined,
  now: Date,
): boolean {
  return toLocalISO(now) >= assessmentEndsAt(date, time);
}
