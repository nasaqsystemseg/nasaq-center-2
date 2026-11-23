// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { askSensitive, playTone, settingBool, useSettingBool } from './settings';
import { useAppStore, type Bootstrap } from '@/store/app';

function seed(settings: Record<string, unknown>): void {
  useAppStore.setState({ bootstrap: { settings } as unknown as Bootstrap });
}

afterEach(() => {
  useAppStore.setState({ bootstrap: null });
  vi.restoreAllMocks();
});

describe('settingBool', () => {
  it('reads booleans and falls back for missing or non-boolean values', () => {
    seed({ 'system.sounds': false, 'attendance.allowLate': 'yes' });
    expect(settingBool('system.sounds', true)).toBe(false);
    expect(settingBool('attendance.allowLate', false)).toBe(false);
    expect(settingBool('missing.key', true)).toBe(true);
  });

  it('useSettingBool re-renders when the setting changes', () => {
    seed({ 'attendance.keypadEnabled': true });
    const { result } = renderHook(() => useSettingBool('attendance.keypadEnabled', true));
    expect(result.current).toBe(true);
    act(() => seed({ 'attendance.keypadEnabled': false }));
    expect(result.current).toBe(false);
  });
});

describe('playTone — system.sounds and attendance.soundsEnabled', () => {
  function audioSpy() {
    const start = vi.fn();
    const stop = vi.fn();
    const close = vi.fn();
    class FakeContext {
      currentTime = 0;
      destination = {};
      createOscillator() {
        return { type: '', frequency: { value: 0 }, connect: () => ({ connect: () => undefined }), start, stop };
      }
      createGain() {
        return {
          gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
          connect: () => ({ connect: () => undefined }),
        };
      }
      close = close;
    }
    vi.stubGlobal('AudioContext', FakeContext);
    return { start, close };
  }

  it('plays when both switches are ON', () => {
    seed({ 'system.sounds': true, 'attendance.soundsEnabled': true });
    const { start } = audioSpy();
    playTone('attendance');
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('stays silent when system.sounds is OFF', () => {
    seed({ 'system.sounds': false, 'attendance.soundsEnabled': true });
    const { start } = audioSpy();
    playTone('success');
    expect(start).not.toHaveBeenCalled();
  });

  it('silences attendance tones when attendance.soundsEnabled is OFF but keeps other tones', () => {
    seed({ 'system.sounds': true, 'attendance.soundsEnabled': false });
    const { start } = audioSpy();
    playTone('attendance');
    expect(start).not.toHaveBeenCalled();
    playTone('error');
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe('askSensitive — system.confirmSensitive', () => {
  it('asks for confirmation when the switch is ON and honours the answer', () => {
    seed({ 'system.confirmSensitive': true });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(askSensitive('أرشفة الطالب؟')).toBe(false);
    expect(confirm).toHaveBeenCalledWith('أرشفة الطالب؟');
  });

  it('skips the dialog and proceeds when the switch is OFF', () => {
    seed({ 'system.confirmSensitive': false });
    const confirm = vi.spyOn(window, 'confirm');
    expect(askSensitive('أرشفة الطالب؟')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
});
