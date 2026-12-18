/**
 * Center timezone support. Every "now / today / month boundary" computation in
 * the main process goes through `zonedNow`, which returns a `Date` whose local
 * getters read the center's wall clock (not the OS clock). Storage stays a
 * naive local ISO string, exactly as SPEC 5.9 requires.
 */
import { pad2, toDateOnly } from './time';

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat | null>();

function formatterFor(timeZone: string): Intl.DateTimeFormat | null {
  if (formatters.has(timeZone)) return formatters.get(timeZone) ?? null;
  let fmt: Intl.DateTimeFormat | null = null;
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    fmt = null;
  }
  formatters.set(timeZone, fmt);
  return fmt;
}

export function isValidTimeZone(timeZone: string): boolean {
  return formatterFor(timeZone) !== null;
}

/** Wall-clock parts of `instant` in `timeZone`, or `null` for an unknown zone. */
export function zonedParts(timeZone: string, instant: Date = new Date()): ZonedParts | null {
  const fmt = formatterFor(timeZone);
  if (!fmt) return null;
  const parts = fmt.formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((part) => part.type === type);
    return found ? Number(found.value) : Number.NaN;
  };
  const year = value('year');
  const month = value('month');
  const day = value('day');
  const rawHour = value('hour');
  const minute = value('minute');
  const second = value('second');
  if ([year, month, day, rawHour, minute, second].some((n) => Number.isNaN(n))) return null;
  // Some ICU builds report midnight as 24 with hour12:false.
  const hour = rawHour === 24 ? 0 : rawHour;
  return { year, month, day, hour, minute, second };
}

/**
 * A `Date` whose local getters return the center wall clock. Constructing it
 * with the local `Date` constructor keeps `toLocalISO`/`toDateOnly` correct
 * regardless of the host machine's timezone.
 */
export function zonedNow(timeZone: string, instant: Date = new Date()): Date {
  const parts = zonedParts(timeZone, instant);
  if (!parts) return instant;
  return new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

/**
 * B-F: converts a stored UTC instant (`…Z`) to the centre's local ISO string.
 * Returns null when the value is not provably UTC or the zone is unknown — a
 * migration must skip such a row instead of guessing with the host clock.
 */
export function utcIsoToCentreLocalIso(timeZone: string, iso: string): string | null {
  if (!/Z$/.test(iso)) return null;
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = zonedParts(timeZone, instant);
  if (!parts) return null;
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}`;
}

export function zonedDateOnly(timeZone: string, instant: Date = new Date()): string {
  return toDateOnly(zonedNow(timeZone, instant));
}

export function zonedMonthKey(timeZone: string, instant: Date = new Date()): string {
  const d = zonedNow(timeZone, instant);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}
