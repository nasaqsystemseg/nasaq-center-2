import { describe, expect, it } from 'vitest';
import { isWithinWorkWindow } from './time';

describe('isWithinWorkWindow', () => {
  it('accepts a time inside a same-day window', () => {
    expect(isWithinWorkWindow(9 * 60, '09:00', '22:00')).toBe(true);
    expect(isWithinWorkWindow(21 * 60 + 59, '09:00', '22:00')).toBe(true);
  });

  it('rejects a time outside a same-day window', () => {
    expect(isWithinWorkWindow(8 * 60 + 59, '09:00', '22:00')).toBe(false);
    expect(isWithinWorkWindow(22 * 60, '09:00', '22:00')).toBe(false);
    expect(isWithinWorkWindow(0, '09:00', '22:00')).toBe(false);
  });

  it('handles an overnight window', () => {
    expect(isWithinWorkWindow(23 * 60, '20:00', '02:00')).toBe(true);
    expect(isWithinWorkWindow(60, '20:00', '02:00')).toBe(true);
    expect(isWithinWorkWindow(12 * 60, '20:00', '02:00')).toBe(false);
  });

  it('treats an empty window as always open', () => {
    expect(isWithinWorkWindow(3 * 60, '10:00', '10:00')).toBe(true);
  });
});
