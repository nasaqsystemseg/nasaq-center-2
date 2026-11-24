import { describe, expect, it } from 'vitest';
import { formatDateShort, formatDateTime, formatTime } from './time';

describe('date and time formats (general.dateFormat / general.timeFormat)', () => {
  it('formats dates as YYYY/MM/DD by default and DD/MM/YYYY on request', () => {
    expect(formatDateShort('2026-03-09')).toBe('2026/03/09');
    expect(formatDateShort('2026-03-09', 'DD/MM/YYYY')).toBe('09/03/2026');
  });

  it('formats times as Arabic 12h by default and 24h on request', () => {
    expect(formatTime('14:05')).toBe('02:05 م');
    expect(formatTime('14:05', '24h')).toBe('14:05');
    expect(formatTime('09:30', '24h')).toBe('09:30');
    expect(formatTime('2026-03-09T00:00:00', '24h')).toBe('00:00');
  });

  it('applies both formats to a date-time value', () => {
    expect(formatDateTime('2026-03-09T13:07:00', { dateFormat: 'DD/MM/YYYY', timeFormat: '24h' })).toBe('09/03/2026 13:07');
    expect(formatDateTime('2026-03-09T13:07:00')).toBe('2026/03/09 01:07 م');
  });

  it('keeps a date-only value free of a time part', () => {
    expect(formatDateTime('2026-03-09', { timeFormat: '24h' })).toBe('2026/03/09');
  });
});
