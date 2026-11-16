import { describe, expect, it } from 'vitest';
import { findScheduleConflict, type GroupSchedule } from './groups';

const groups: GroupSchedule[] = [
  { id: 1, name: 'أ', days: ['sun', 'tue'], startTime: '10:00', endTime: '12:00' },
  { id: 2, name: 'ب', days: ['mon'], startTime: '14:00', endTime: '16:00' },
];

describe('findScheduleConflict', () => {
  it('detects an overlap on a shared day', () => {
    expect(findScheduleConflict(groups, { days: ['sun'], startTime: '11:00', endTime: '13:00' })?.id).toBe(1);
  });

  it('ignores the same time on a different day', () => {
    expect(findScheduleConflict(groups, { days: ['wed'], startTime: '11:00', endTime: '13:00' })).toBeNull();
  });

  it('treats touching ranges as free', () => {
    expect(findScheduleConflict(groups, { days: ['sun'], startTime: '08:00', endTime: '10:00' })).toBeNull();
    expect(findScheduleConflict(groups, { days: ['sun'], startTime: '12:00', endTime: '13:00' })).toBeNull();
  });

  it('excludes the group being edited', () => {
    expect(findScheduleConflict(groups, { days: ['sun'], startTime: '10:00', endTime: '12:00' }, 1)).toBeNull();
  });
});
