import { describe, expect, it } from 'vitest';
import { assessmentEndsAt, isAssessmentExpired, isValidAssessmentTime } from './assessment';

describe('assessment schedule (exam / follow-up time)', () => {
  it('accepts a real 24h time and refuses anything else', () => {
    expect(isValidAssessmentTime('09:30')).toBe(true);
    expect(isValidAssessmentTime('23:59')).toBe(true);
    expect(isValidAssessmentTime('24:00')).toBe(false);
    expect(isValidAssessmentTime('9:30')).toBe(false);
    expect(isValidAssessmentTime('12:60')).toBe(false);
    expect(isValidAssessmentTime('')).toBe(false);
  });

  it('expires at the given time on the same day', () => {
    const date = '2026-01-20';
    expect(assessmentEndsAt(date, '10:00')).toBe('2026-01-20T10:00:00');
    // One minute before the time: still listed.
    expect(isAssessmentExpired(date, '10:00', new Date(2026, 0, 20, 9, 59, 0))).toBe(false);
    // At and after the time: hidden from the selector.
    expect(isAssessmentExpired(date, '10:00', new Date(2026, 0, 20, 10, 0, 0))).toBe(true);
    expect(isAssessmentExpired(date, '10:00', new Date(2026, 0, 20, 10, 1, 0))).toBe(true);
  });

  it('keeps a record without a time visible for the whole day and hides it the next day', () => {
    const date = '2026-01-20';
    expect(assessmentEndsAt(date, null)).toBe('2026-01-21T00:00:00');
    expect(isAssessmentExpired(date, null, new Date(2026, 0, 20, 23, 59, 59))).toBe(false);
    expect(isAssessmentExpired(date, null, new Date(2026, 0, 21, 0, 0, 0))).toBe(true);
    // A future record is never expired.
    expect(isAssessmentExpired('2026-02-01', '08:00', new Date(2026, 0, 20, 10, 0, 0))).toBe(false);
  });
});
