import { describe, expect, it } from 'vitest';
import { isValidTimeZone, zonedDateOnly, zonedMonthKey, zonedNow, zonedParts } from './timezone';

const CAIRO = 'Africa/Cairo';
const RIYADH = 'Asia/Riyadh';

describe('zonedParts / zonedNow', () => {
  it('rolls to the next day at Cairo midnight', () => {
    // 22:30 UTC is 00:30 on 21 January in Cairo (UTC+2 in winter).
    const instant = new Date(Date.UTC(2026, 0, 20, 22, 30, 0));
    expect(zonedDateOnly(CAIRO, instant)).toBe('2026-01-21');
    const parts = zonedParts(CAIRO, instant);
    expect(parts).toMatchObject({ year: 2026, month: 1, day: 21, hour: 0, minute: 30 });
  });

  it('rolls the month at the Cairo month boundary', () => {
    // 22:15 UTC on 31 January is 00:15 on 1 February in Cairo.
    const instant = new Date(Date.UTC(2026, 0, 31, 22, 15, 0));
    expect(zonedMonthKey(CAIRO, instant)).toBe('2026-02');
    expect(zonedDateOnly(CAIRO, instant)).toBe('2026-02-01');
  });

  it('keeps the previous month just before Cairo midnight', () => {
    const instant = new Date(Date.UTC(2026, 0, 31, 21, 45, 0)); // 23:45 Cairo on 31 Jan
    expect(zonedMonthKey(CAIRO, instant)).toBe('2026-01');
    expect(zonedDateOnly(CAIRO, instant)).toBe('2026-01-31');
  });

  it('returns wall-clock dates for different center zones', () => {
    // 21:00 UTC on 10 January is 23:00 in Cairo (UTC+2) and 00:00 on 11 January in Riyadh (UTC+3).
    // June cannot be used here: Egypt observes DST then, so both zones share UTC+3.
    const instant = new Date(Date.UTC(2026, 0, 10, 21, 0, 0));
    expect(zonedDateOnly(CAIRO, instant)).toBe('2026-01-10');
    expect(zonedNow(RIYADH, instant).getHours()).toBe(0);
    expect(zonedDateOnly(RIYADH, instant)).toBe('2026-01-11');
  });

  it('uses the host clock when the zone is unknown', () => {
    const instant = new Date(2026, 3, 5, 12, 34, 56);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(zonedParts('Not/AZone', instant)).toBeNull();
    expect(zonedNow('Not/AZone', instant)).toBe(instant);
  });

  it('recognises the two zones offered in Settings', () => {
    expect(isValidTimeZone(CAIRO)).toBe(true);
    expect(isValidTimeZone(RIYADH)).toBe(true);
  });
});
