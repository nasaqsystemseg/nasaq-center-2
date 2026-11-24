/**
 * Time rules: stored as 24h local ISO strings ("YYYY-MM-DDTHH:mm:ss") or date-only
 * ("YYYY-MM-DD"); displayed as Arabic 12h with ص/م and Latin digits. Weekday names
 * are always computed, never typed.
 */

export const ARABIC_WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

export const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalISO(date: Date): string {
  return `${toDateOnly(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function nowLocalISO(): string {
  return toLocalISO(new Date());
}

export function parseDateOnly(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function parseLocalISO(value: string): Date {
  const date = value.slice(0, 10);
  const time = value.length > 10 ? value.slice(11, 19) : '00:00:00';
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm, ss] = time.split(':').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, ss ?? 0);
}

export function addDays(dateOnly: string, days: number): string {
  const d = parseDateOnly(dateOnly);
  d.setDate(d.getDate() + days);
  return toDateOnly(d);
}

export function addMonths(monthKey: string, months: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y ?? 1970, (m ?? 1) - 1 + months, 1);
  return monthKeyOf(d);
}

export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function monthKey(dateOnly: string): string {
  return dateOnly.slice(0, 7);
}

export function currentMonthKey(now: Date = new Date()): string {
  return monthKeyOf(now);
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${ARABIC_MONTHS[(m ?? 1) - 1]} ${y}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y ?? 1970, m ?? 1, 0).getDate();
}

export function weekdayIndex(dateOnly: string): number {
  return parseDateOnly(dateOnly).getDay();
}

export function weekdayName(dateOnly: string): string {
  return ARABIC_WEEKDAYS[weekdayIndex(dateOnly)] ?? '';
}

export function weekdayKey(dateOnly: string): WeekdayKey {
  return WEEKDAY_KEYS[weekdayIndex(dateOnly)] ?? 'sun';
}

export type DateFormat = 'YYYY/MM/DD' | 'DD/MM/YYYY';
export type TimeFormat = '12h' | '24h';

export interface DateTimeFormatOptions {
  dateFormat?: string;
  timeFormat?: string;
}

/** 12h Arabic clock (`ص`/`م`) — the product default. */
export function formatTime12(value: string): string {
  const time = value.length > 10 ? value.slice(11, 16) : value.slice(0, 5);
  const [hhRaw, mmRaw] = time.split(':').map(Number);
  const hh = hhRaw ?? 0;
  const mm = mmRaw ?? 0;
  const suffix = hh < 12 ? 'ص' : 'م';
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${pad2(hour12)}:${pad2(mm)} ${suffix}`;
}

/** Honours `general.timeFormat`: 12h (default) or 24h. */
export function formatTime(value: string, format: string = '12h'): string {
  if (format !== '24h') return formatTime12(value);
  const time = value.length > 10 ? value.slice(11, 16) : value.slice(0, 5);
  const [hhRaw, mmRaw] = time.split(':').map(Number);
  return `${pad2(hhRaw ?? 0)}:${pad2(mmRaw ?? 0)}`;
}

export function formatDateLong(dateOnly: string, withYear = true): string {
  const d = parseDateOnly(dateOnly);
  const base = `${ARABIC_WEEKDAYS[d.getDay()]} ${d.getDate()} ${ARABIC_MONTHS[d.getMonth()]}`;
  return withYear ? `${base} ${d.getFullYear()}` : base;
}

/** Honours `general.dateFormat`: `YYYY/MM/DD` (default) or `DD/MM/YYYY`. */
export function formatDateShort(dateOnly: string, format: string = 'YYYY/MM/DD'): string {
  const d = parseDateOnly(dateOnly);
  if (format === 'DD/MM/YYYY') return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}

export function formatDateTime(value: string, options: DateTimeFormatOptions = {}): string {
  if (!value) return '';
  const date = value.slice(0, 10);
  const time = value.length > 10 ? value.slice(11, 16) : '';
  const short = formatDateShort(date, options.dateFormat);
  return time ? `${short} ${formatTime(time, options.timeFormat)}` : short;
}

export function todayDateOnly(now: Date = new Date()): string {
  return toDateOnly(now);
}

export function startOfMonth(month: string): string {
  return `${month}-01`;
}

export function endOfMonth(month: string): string {
  return `${month}-${pad2(daysInMonth(month))}`;
}

export function compareDate(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function daysBetween(from: string, to: string): number {
  const ms = parseDateOnly(to).getTime() - parseDateOnly(from).getTime();
  return Math.round(ms / 86_400_000);
}

/** Parses "HH:mm" or "HH:mm:ss" into minutes since midnight. */
export function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/**
 * True when `minutes` falls inside the work window. A window whose end is
 * earlier than its start is an overnight shift (e.g. 20:00 → 02:00); an empty
 * window (start === end) means "always open".
 */
export function isWithinWorkWindow(minutes: number, start: string, end: string): boolean {
  const from = timeToMinutes(start);
  const to = timeToMinutes(end);
  if (from === to) return true;
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

export function isValidTime(value: string): boolean {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/.exec(value);
  return !!m;
}

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseDateOnly(value);
  return toDateOnly(d) === value;
}

export function isValidMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
