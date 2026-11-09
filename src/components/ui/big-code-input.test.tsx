// @vitest-environment jsdom
import { act, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { BigCodeInput } from './big-code-input';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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
});
