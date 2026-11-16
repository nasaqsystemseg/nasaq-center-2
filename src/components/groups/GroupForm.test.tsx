// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Group } from '@shared/types';

const invoke = vi.fn();
const groups: Group[] = [
  {
    id: 7,
    name: 'مجموعة الصباح',
    gradeId: 1,
    gradeName: 'الأول الثانوي',
    gradeShortName: 'أ ث',
    days: ['sun'],
    startTime: '10:00',
    endTime: '12:00',
    capacity: 20,
    status: 'active',
    studentsCount: 3,
    createdAt: '2026-01-01',
  },
];

vi.mock('@/services/api', () => ({
  invoke: (...args: unknown[]) => invoke(...args),
  useQuery: (channel: string) => ({
    data: channel === 'grades.list' ? [{ id: 1, name: 'الأول الثانوي' }] : groups,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock('@/store/app', () => ({
  useAppStore: (selector: (state: unknown) => unknown) => selector({ bootstrap: { settings: { 'groups.preventTimeConflict': true } } }),
}));

import { GroupForm } from './GroupForm';

afterEach(() => {
  cleanup();
  invoke.mockReset();
});

function fillBasics() {
  fireEvent.change(screen.getByTestId('group-name'), { target: { value: 'مجموعة جديدة' } });
  fireEvent.change(screen.getByTestId('group-grade'), { target: { value: '1' } });
  fireEvent.click(screen.getByTestId('group-day-mon'));
  fireEvent.change(screen.getByTestId('group-start'), { target: { value: '14:00' } });
  fireEvent.change(screen.getByTestId('group-end'), { target: { value: '16:00' } });
}

describe('GroupForm', () => {
  it('requires a grade and at least one day', () => {
    render(<GroupForm open onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByTestId('group-save'));
    expect(screen.getByText('اختر الصف')).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('names the conflicting group and never calls the backend', () => {
    render(<GroupForm open onClose={() => {}} onSaved={() => {}} />);
    fillBasics();
    fireEvent.change(screen.getByTestId('group-start'), { target: { value: '11:00' } });
    fireEvent.change(screen.getByTestId('group-end'), { target: { value: '13:00' } });
    fireEvent.click(screen.getByTestId('group-day-sun'));
    fireEvent.click(screen.getByTestId('group-save'));
    expect(screen.getByText(/مجموعة الصباح/)).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('creates the group with the chosen schedule', async () => {
    invoke.mockResolvedValueOnce({ ...groups[0], id: 9, name: 'مجموعة جديدة' });
    const onSaved = vi.fn();
    render(<GroupForm open onClose={() => {}} onSaved={onSaved} />);
    fillBasics();
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    expect(invoke).toHaveBeenCalledWith('groups.create', {
      name: 'مجموعة جديدة',
      gradeId: 1,
      days: ['mon'],
      startTime: '14:00',
      endTime: '16:00',
      capacity: 30,
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
