import { useAppStore } from '@/store/app';

export type ToneKind = 'success' | 'error' | 'attendance' | 'warning';

function settings(): Record<string, unknown> {
  return useAppStore.getState().bootstrap?.settings ?? {};
}

export function settingBool(key: string, fallback: boolean): boolean {
  const value = settings()[key];
  return typeof value === 'boolean' ? value : fallback;
}

export function settingString(key: string, fallback: string): string {
  const value = settings()[key];
  return typeof value === 'string' && value !== '' ? value : fallback;
}

export function settingNumber(key: string, fallback: number): number {
  const value = settings()[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Reactive number setting for components. */
export function useSettingNumber(key: string, fallback: number): number {
  return useAppStore((s) => {
    const value = s.bootstrap?.settings[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  });
}

/** Reactive boolean setting for components. */
export function useSettingBool(key: string, fallback: boolean): boolean {
  return useAppStore((s) => {
    const value = s.bootstrap?.settings[key];
    return typeof value === 'boolean' ? value : fallback;
  });
}

/** Reactive string setting for components. */
export function useSettingString(key: string, fallback: string): string {
  return useAppStore((s) => {
    const value = s.bootstrap?.settings[key];
    return typeof value === 'string' && value !== '' ? value : fallback;
  });
}

/**
 * THE single tone player. `system.sounds` gates every tone; attendance tones
 * additionally require `attendance.soundsEnabled`. Audio never blocks a write.
 */
export function playTone(kind: ToneKind = 'success'): void {
  if (!settingBool('system.sounds', true)) return;
  if (kind === 'attendance' && !settingBool('attendance.soundsEnabled', true)) return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const frequency = kind === 'error' ? 320 : kind === 'warning' ? 560 : 880;
    const duration = kind === 'error' ? 0.24 : 0.16;
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + duration + 0.01);
    window.setTimeout(() => void ctx.close(), 400);
  } catch {
    // audio is a nicety, never block the action
  }
}

/**
 * One-off admin password prompt. Resolves with the password or `null` when the
 * user cancels; `AppShell` renders the dialog.
 */
export function askAdminPassword(title: string, description: string): Promise<string | null> {
  return useAppStore.getState().askAdminPassword(title, description);
}

/**
 * `system.confirmSensitive` guards plain confirmations (archive, end/cancel a
 * session, disable a user). Reason-based cancellations and data reset never use
 * this helper, so they stay mandatory even when the setting is OFF.
 */
export function askSensitive(message: string): boolean {
  if (!settingBool('system.confirmSensitive', true)) return true;
  return window.confirm(message);
}
