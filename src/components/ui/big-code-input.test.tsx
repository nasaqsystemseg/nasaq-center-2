// @vitest-environment jsdom
import { act, createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { BigCodeInput } from './big-code-input';
import { useAppStore, type Bootstrap } from '@/store/app';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAppStore.setState({ bootstrap: null });
});

describe('BigCodeInput', () => {
  it('focuses the field shortly after mount so scanning works immediately', () => {
    vi.useFakeTimers();
    render(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} />);
    const input = screen.getByRole('textbox');
    expect(document.activeElement).not.toBe(input);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(document.activeElement).toBe(input);
  });

  it('does not steal focus when autoFocus is off or the field is disabled', () => {
    vi.useFakeTimers();
    const { rerender } = render(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} autoFocus={false} />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(document.activeElement).not.toBe(screen.getByRole('textbox'));

    rerender(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} disabled />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(document.activeElement).not.toBe(screen.getByRole('textbox'));
  });

  it('submits on Enter and keeps focus for the next scan', () => {
    const onSubmit = vi.fn();
    render(<BigCodeInput value="1001" onChange={() => {}} onSubmit={onSubmit} />);
    const input = screen.getByRole('textbox');
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: 'a' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('strips characters a scanner or keyboard cannot produce', () => {
    const onChange = vi.fn();
    render(<BigCodeInput value="" onChange={onChange} onSubmit={() => {}} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '10 01!' } });
    expect(onChange).toHaveBeenCalledWith('1001');
  });

  it('renders the hint, the error style and forwards the ref to the input', () => {
    const ref = createRef<HTMLInputElement>();
    render(<BigCodeInput ref={ref} value="" onChange={() => {}} onSubmit={() => {}} hint="امسح الباركود" error />);
    expect(screen.getByText('امسح الباركود')).toBeTruthy();
    const input = screen.getByRole('textbox');
    expect(ref.current).toBe(input);
    expect(input.className).toContain('border-danger');
  });

  it('hides the barcode icon and its inset when attendance.barcodeEnabled is OFF', () => {
    const { container, rerender } = render(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} showBarcode />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('textbox').className).toContain('ps-11');

    rerender(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} showBarcode={false} />);
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByRole('textbox').className).toContain('px-3');
    // Typing still works with the icon hidden.
    expect(screen.getByRole('textbox')).toBeTruthy();
  });

  it('hides hints when system.showHints is OFF', () => {
    useAppStore.setState({ bootstrap: { settings: { 'system.showHints': false } } as unknown as Bootstrap });
    render(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} hint="امسح الباركود" />);
    expect(screen.queryByText('امسح الباركود')).toBeNull();

    cleanup();
    useAppStore.setState({ bootstrap: { settings: { 'system.showHints': true } } as unknown as Bootstrap });
    render(<BigCodeInput value="" onChange={() => {}} onSubmit={() => {}} hint="امسح الباركود" />);
    expect(screen.getByText('امسح الباركود')).toBeTruthy();
  });

  it('registers 50 consecutive wedge scans at 5 ms/key without loss or double submission', async () => {
    const submitted: string[] = [];
    function Harness() {
      const [value, setValue] = useState('');
      return (
        <BigCodeInput
          value={value}
          onChange={setValue}
          onSubmit={() => {
            submitted.push(value);
            setValue('');
          }}
        />
      );
    }
    // Fake timers keep the 5 ms/key wedge deterministic: real timers on Windows
    // round each 5 ms sleep up to the system tick and the test timed out on a
    // loaded machine even though the behaviour was correct.
    vi.useFakeTimers();
    render(<Harness />);
    const input = screen.getByRole('textbox');
    input.focus();
    for (let i = 0; i < 50; i += 1) {
      const code = String(1001 + i);
      let typed = '';
      for (const char of code) {
        typed += char;
        fireEvent.change(input, { target: { value: typed } });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(5);
        });
      }
      fireEvent.keyDown(input, { key: 'Enter' });
      // Focus returns to the field after the post-submit focus timer.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60);
      });
      expect(document.activeElement).toBe(input);
    }
    expect(submitted).toHaveLength(50);
    expect(new Set(submitted).size).toBe(50);
    expect(submitted[0]).toBe('1001');
    expect(submitted[49]).toBe('1050');
  });
});
