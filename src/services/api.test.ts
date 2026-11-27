// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke, isOptimisticWriteChannel } from './api';
import { useAppStore, type Bootstrap } from '@/store/app';

type Envelope = { ok: true; data: unknown } | { ok: false; error: { code: string; message: string } };

function seed(settings: Record<string, unknown>): void {
  useAppStore.setState({ bootstrap: { settings } as unknown as Bootstrap, dataVersion: 0, adminPrompt: null });
}

function installApi(handler: (channel: string) => Envelope | Promise<Envelope>): void {
  (window as unknown as { api: { invoke: unknown } }).api = {
    invoke: vi.fn((channel: string) => Promise.resolve(handler(channel))),
  };
}

beforeEach(() => {
  useAppStore.setState({ bootstrap: null, dataVersion: 0, adminPrompt: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('invoke — system.instantRefresh', () => {
  it('bumps dataVersion after a write when the switch is ON', async () => {
    seed({ 'system.instantRefresh': true });
    installApi(() => ({ ok: true, data: null }));
    await invoke('students.update', { id: 1 });
    expect(useAppStore.getState().dataVersion).toBe(1);
  });

  it('does not bump dataVersion after a write when the switch is OFF', async () => {
    seed({ 'system.instantRefresh': false });
    installApi(() => ({ ok: true, data: null }));
    await invoke('students.update', { id: 1 });
    expect(useAppStore.getState().dataVersion).toBe(0);
  });

  it('never bumps on a read channel', async () => {
    seed({ 'system.instantRefresh': true });
    installApi(() => ({ ok: true, data: [] }));
    await invoke('students.list', { page: 1 });
    expect(useAppStore.getState().dataVersion).toBe(0);
  });
});

describe('write channels — optimistic bump', () => {
  it('knows which channels already bump locally (B-030)', () => {
    expect(isOptimisticWriteChannel('students.update')).toBe(true);
    expect(isOptimisticWriteChannel('students.moveGroup')).toBe(false);
    expect(isOptimisticWriteChannel('exams.enterScore')).toBe(false);
    expect(isOptimisticWriteChannel('students.list')).toBe(false);
  });
});

describe('invoke — general.preventWorkAfterClose unlock', () => {
  it('asks for the admin password on AFTER_HOURS and retries the same write once', async () => {
    seed({ 'system.instantRefresh': true });
    let attempts = 0;
    installApi((channel) => {
      if (channel === 'attendance.register') {
        attempts += 1;
        if (attempts === 1) return { ok: false, error: { code: 'AFTER_HOURS', message: 'بعد وقت العمل' } };
      }
      return { ok: true, data: 'registered' };
    });

    const pending = invoke('attendance.register', { code: 1001 });
    await vi.waitFor(() => expect(useAppStore.getState().adminPrompt).not.toBeNull());
    useAppStore.getState().resolveAdminPrompt('admin-password');
    await expect(pending).resolves.toBe('registered');

    const api = (window as unknown as { api: { invoke: ReturnType<typeof vi.fn> } }).api;
    expect(api.invoke.mock.calls.map((c) => c[0])).toEqual([
      'attendance.register',
      'auth.unlockAfterHours',
      'attendance.register',
    ]);
  });

  it('stops after one retry when the password is cancelled', async () => {
    seed({});
    installApi(() => ({ ok: false, error: { code: 'AFTER_HOURS', message: 'بعد وقت العمل' } }));

    const pending = invoke('attendance.register', { code: 1001 });
    await vi.waitFor(() => expect(useAppStore.getState().adminPrompt).not.toBeNull());
    useAppStore.getState().resolveAdminPrompt(null);
    await expect(pending).rejects.toMatchObject({ code: 'AFTER_HOURS' });
  });
});
