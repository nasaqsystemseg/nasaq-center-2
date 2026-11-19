import { describe, expect, it } from 'vitest';
import { depositFor, isValidDeposit, remainingFor } from './handoutDeposit';

describe('handout deposit rules', () => {
  it('computes a percent deposit rounded to the piaster', () => {
    expect(depositFor(20000, 'percent', 25, 0)).toBe(5000);
    expect(depositFor(15001, 'percent', 25, 0)).toBe(3750);
    expect(depositFor(999, 'percent', 33, 0)).toBe(330);
  });

  it('uses the fixed amount when the type is fixed', () => {
    expect(depositFor(20000, 'fixed', 25, 3000)).toBe(3000);
  });

  it('never exceeds the price and never goes below zero', () => {
    expect(depositFor(20000, 'fixed', 25, 999999)).toBe(20000);
    expect(depositFor(20000, 'fixed', 25, -500)).toBe(0);
    expect(depositFor(0, 'percent', 25, 0)).toBe(0);
  });

  it('accepts only a strictly partial deposit', () => {
    expect(isValidDeposit(5000, 20000)).toBe(true);
    expect(isValidDeposit(0, 20000)).toBe(false);
    expect(isValidDeposit(20000, 20000)).toBe(false);
    expect(isValidDeposit(5000, 0)).toBe(false);
    expect(isValidDeposit(12.5, 20000)).toBe(false);
  });

  it('computes the remaining balance without going negative', () => {
    expect(remainingFor(20000, 5000)).toBe(15000);
    expect(remainingFor(20000, 20000)).toBe(0);
    expect(remainingFor(20000, 25000)).toBe(0);
  });
});
