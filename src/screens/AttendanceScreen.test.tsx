// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useAppStore, type Bootstrap } from '@/store/app';

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  queries: {} as Record<string, unknown>,
}));

vi.mock('@/services/api', () => ({
  useQuery: (channel: string) => ({ data: h.queries[channel] ?? null, loading: false, error: null, reload: vi.fn() }),
  invoke: h.invoke,
}));

const { AttendanceScreen } = await import('./AttendanceScreen');

const session = {
  id: 7,
  groupId: 1,
  groupName: 'مجموعة أ',
  gradeName: 'الصف الأول',
  gradeShortName: 'أول',
  date: '2026-01-20',
  startTime: '10:00',
  endTime: '12:00',
  kind: 'regular' as const,
  status: 'running' as const,
  rosterCount: 1,
  presentCount: 0,
  absentCount: 0,
  makeupCount: 0,
  cancelReason: null,
  startedAt: '2026-01-20T10:00:00',
  endedAt: null,
};

const detail = {
  ...session,
  noRoster: false,
  groupDays: ['mon'],
  roster: [],
  attendances: [],
};

const card = {
  studentId: 1,
  code: 1001,
  name: 'أحمد محمد',
  gradeId: 1,
  gradeName: 'الصف الأول',
  groupId: 1,
  groupName: 'مجموعة أ',
  inSession: true,
  inGroup: true,
  paymentState: 'late',
  paymentStateForSecretary: 'late',
  amountDueCents: 50000,
  hasReservedHandout: false,
  alreadyRegistered: false,
  warnings: [],
};

function seed(settings: Record<string, unknown>, permissions: string[]): void {
  useAppStore.setState({
    bootstrap: { settings, permissions } as unknown as Bootstrap,
    toast: vi.fn(),
    navigate: vi.fn(),
  });
}

beforeEach(() => {
  h.queries['sessions.list'] = [session];
  h.queries['sessions.detail'] = detail;
  h.queries['alerts.list'] = { items: [], total: 0 };
  h.invoke.mockImplementation((channel: string) => {
    if (channel === 'attendance.card') return Promise.resolve(card);
    return Promise.resolve(null);
  });
});

afterEach(() => {
  cleanup();
  h.invoke.mockReset();
});

describe('AttendanceScreen — attendance.keypadEnabled', () => {
  it('renders the on-screen keypad when the switch is ON', () => {
    seed({ 'attendance.keypadEnabled': true, 'system.instantRefresh': true }, ['attendance.register']);
    render(<AttendanceScreen />);
    expect(screen.getByRole('button', { name: '7' })).toBeTruthy();
  });

  it('hides the on-screen keypad when the switch is OFF', () => {
    seed({ 'attendance.keypadEnabled': false, 'system.instantRefresh': true }, ['attendance.register']);
    render(<AttendanceScreen />);
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();
  });
});

describe('AttendanceScreen — collection.payFromAttendance', () => {
  async function typeLateStudent(): Promise<void> {
    fireEvent.change(screen.getByPlaceholderText('اكتب كود الطالب أو امسحه...'), { target: { value: '1001' } });
    await waitFor(() => expect(screen.getByText('أحمد محمد')).toBeTruthy());
  }

  it('offers the quick-pay action when the switch is ON', async () => {
    seed({ 'collection.payFromAttendance': true, 'system.instantRefresh': true }, [
      'attendance.register',
      'collection.register_payment',
      'money_view',
    ]);
    render(<AttendanceScreen />);
    await typeLateStudent();
    expect(screen.getByRole('button', { name: 'دفع سريع' })).toBeTruthy();
  });

  it('hides the quick-pay action when the switch is OFF', async () => {
    seed({ 'collection.payFromAttendance': false, 'system.instantRefresh': true }, [
      'attendance.register',
      'collection.register_payment',
      'money_view',
    ]);
    render(<AttendanceScreen />);
    await typeLateStudent();
    expect(screen.queryByRole('button', { name: 'دفع سريع' })).toBeNull();
  });
});
