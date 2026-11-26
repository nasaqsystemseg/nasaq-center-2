// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useAppStore, type Bootstrap } from '@/store/app';

/**
 * B-020 regression: closed panels must not ask main for rows keyed by id 0.
 * Before the fix `sessions.detail`, `sessions.edits`, `students.get` and
 * `grades.price` ran with `{ id: 0 }` on every mount, so the IPC layer logged a
 * validation error on every navigation.
 */
const h = vi.hoisted(() => ({ calls: [] as { channel: string; enabled: boolean }[] }));

vi.mock('@/services/api', () => ({
  useQuery: (channel: string, _payload: unknown, _deps: unknown[], enabled = true) => {
    h.calls.push({ channel, enabled });
    return { data: null, loading: false, error: null, reload: vi.fn() };
  },
  invoke: vi.fn(async () => null),
}));

const { SessionPanel } = await import('./groups/SessionPanel');
const { StudentPanel } = await import('./students/StudentPanel');
const { PaymentDialog } = await import('./payments/PaymentDialog');

function enabledFor(channel: string): boolean[] {
  return h.calls.filter((call) => call.channel === channel).map((call) => call.enabled);
}

beforeEach(() => {
  h.calls.length = 0;
  useAppStore.setState({
    bootstrap: { settings: {}, permissions: [], user: null, license: {} } as unknown as Bootstrap,
    toast: vi.fn(),
    navigate: vi.fn(),
  });
});

afterEach(() => cleanup());

describe('closed panels do not query with a zero id', () => {
  it('SessionPanel waits for a real session before loading its detail and edits', () => {
    render(<SessionPanel sessionId={null} open={false} onClose={() => {}} onChanged={() => {}} />);
    expect(enabledFor('sessions.detail')).toEqual([false]);
    expect(enabledFor('sessions.edits')).toEqual([false]);
  });

  it('StudentPanel waits for a real student before calling students.get', () => {
    render(
      <StudentPanel
        studentId={null}
        open={false}
        onClose={() => {}}
        onEdit={() => {}}
        onPay={() => {}}
        onArchive={() => {}}
      />,
    );
    expect(enabledFor('students.get')).toEqual([false]);
  });

  it('PaymentDialog waits for an open dialog with a student before pricing it', () => {
    render(<PaymentDialog open={false} onClose={() => {}} student={null} />);
    expect(enabledFor('grades.price')).toEqual([false]);
    expect(enabledFor('payments.months')).toEqual([false]);
  });
});
