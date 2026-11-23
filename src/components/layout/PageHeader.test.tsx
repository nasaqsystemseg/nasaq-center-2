// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useAppStore, type Bootstrap } from '@/store/app';

const useQuery = vi.fn();
vi.mock('@/services/api', () => ({
  useQuery: (...args: unknown[]) => useQuery(...args),
  invoke: vi.fn(),
}));

const { AlertsBell } = await import('./PageHeader');

function seed(settings: Record<string, unknown>): void {
  useAppStore.setState({
    bootstrap: { settings, permissions: ['page.dashboard'] } as unknown as Bootstrap,
    dataVersion: 0,
  });
}

beforeEach(() => {
  useQuery.mockReturnValue({ data: { items: [], total: 0 }, loading: false, error: null, reload: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AlertsBell — general.liveAlerts', () => {
  it('polls the feed every 60 s when the switch is ON', () => {
    vi.useFakeTimers();
    const bumpData = vi.fn();
    useAppStore.setState({ bumpData });
    seed({ 'general.liveAlerts': true, 'system.instantRefresh': true });
    render(<AlertsBell />);
    expect(bumpData).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(bumpData).toHaveBeenCalledTimes(1);
  });

  it('does not poll when the switch is OFF', () => {
    vi.useFakeTimers();
    const bumpData = vi.fn();
    useAppStore.setState({ bumpData });
    seed({ 'general.liveAlerts': false, 'system.instantRefresh': true });
    render(<AlertsBell />);
    vi.advanceTimersByTime(180_000);
    expect(bumpData).not.toHaveBeenCalled();
  });
});
