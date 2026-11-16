import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import { createGrade, getGrade, gradePrice, listGrades, updateGrade } from './grades';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

describe('grades', () => {
  it('seeds the six grades in sort order with their prices', () => {
    const grades = listGrades(f.db);
    expect(grades).toHaveLength(6);
    expect(grades.map((g) => g.shortName)).toEqual(['1ث', '2ث', '3ث', '1ع', '2ع', '3ع']);
    expect(grades[0]).toMatchObject({ subscriptionPriceCents: 50000, sessionPriceCents: 5000, active: true });
  });

  it('creates and updates a grade with an audit trail', () => {
    const created = createGrade(
      f.db,
      f.admin,
      { name: 'الصف الرابع', shortName: '4ث', subscriptionPriceCents: 70000, sessionPriceCents: 7000, sort: 7 },
      AT,
    );
    expect(getGrade(f.db, created.id)?.name).toBe('الصف الرابع');
    updateGrade(f.db, f.admin, created.id, { subscriptionPriceCents: 75000 }, AT);
    expect(gradePrice(f.db, created.id)).toEqual({ subscription: 75000, session: 7000 });
    const logs = f.db.prepare("SELECT action, entity_id FROM logs WHERE action LIKE 'grades.%'").all() as {
      action: string;
      entity_id: string;
    }[];
    expect(logs.map((l) => l.action)).toEqual(['grades.create', 'grades.update']);
    expect(logs.map((l) => Number(l.entity_id))).toEqual([created.id, created.id]);
  });

  it('hides inactive grades from the default list but keeps them addressable', () => {
    updateGrade(f.db, f.admin, 6, { active: false }, AT);
    expect(listGrades(f.db).some((g) => g.id === 6)).toBe(false);
    expect(listGrades(f.db, true).some((g) => g.id === 6)).toBe(true);
    expect(getGrade(f.db, 6)?.active).toBe(false);
  });

  it('refuses to deactivate a grade that still has students or active groups', () => {
    expect(() => updateGrade(f.db, f.admin, 2, { active: false }, AT)).toThrow('GRADE_IN_USE');
    expect(() => updateGrade(f.db, f.admin, 1, { active: false }, AT)).toThrow('GRADE_IN_USE');
    expect(getGrade(f.db, 2)?.active).toBe(true);
    expect(getGrade(f.db, 1)?.active).toBe(true);
  });

  it('requires a positive price for the active billing mode only', () => {
    expect(() =>
      createGrade(f.db, f.admin, { name: 'بلا سعر', shortName: 'ب س', subscriptionPriceCents: 0, sessionPriceCents: 6000 }, AT, 'monthly'),
    ).toThrow('INVALID_PRICE');
    expect(() =>
      createGrade(f.db, f.admin, { name: 'بلا سعر', shortName: 'ب س', subscriptionPriceCents: 60000, sessionPriceCents: 0 }, AT, 'per_session'),
    ).toThrow('INVALID_PRICE');
    const session = createGrade(
      f.db,
      f.admin,
      { name: 'بالجلسة', shortName: 'ب ج', subscriptionPriceCents: 0, sessionPriceCents: 6000 },
      AT,
      'per_session',
    );
    expect(session.sessionPriceCents).toBe(6000);
    expect(session.subscriptionPriceCents).toBe(0);
  });

  it('counts active groups per grade for the deactivation message', () => {
    const grade = listGrades(f.db).find((g) => g.id === 1)!;
    expect(grade.groupsCount).toBe(1);
    const empty = listGrades(f.db).find((g) => g.id === 6)!;
    expect(empty.groupsCount).toBe(0);
  });

  it('counts non-archived students per grade', () => {
    const grade = listGrades(f.db).find((g) => g.id === 1)!;
    expect(grade.studentsCount).toBe(2);
  });

  it('rejects invalid prices and names', () => {
    expect(() =>
      createGrade(f.db, f.admin, { name: 'x', shortName: 'x', subscriptionPriceCents: -1, sessionPriceCents: 0 }, AT),
    ).toThrow();
    expect(() => gradePrice(f.db, 999)).toThrow('NOT_FOUND:grade');
  });
});
