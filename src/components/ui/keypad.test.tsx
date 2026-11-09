// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypad } from './keypad';

afterEach(cleanup);

describe('Keypad', () => {
  it('appends digits in calculator order and reports the new value', () => {
    const onChange = vi.fn();
    render(<Keypad value="12" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '7' }));
    expect(onChange).toHaveBeenCalledWith('127');
    const labels = screen.getAllByRole('button').map((b) => b.textContent);
    expect(labels.slice(0, 3)).toEqual(['7', '8', '9']);
  });

  it('switches to ascending order when requested', () => {
    render(<Keypad value="" onChange={() => {}} order="asc" />);
    const labels = screen.getAllByRole('button').map((b) => b.textContent);
    expect(labels.slice(0, 3)).toEqual(['1', '2', '3']);
  });

  it('deletes the last digit with the backspace key', () => {
    const onChange = vi.fn();
    render(<Keypad value="123" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'مسح' }));
    expect(onChange).toHaveBeenCalledWith('12');
  });

  it('submits from the confirm key', () => {
    const onSubmit = vi.fn();
    render(<Keypad value="1234" onChange={() => {}} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('ignores presses beyond maxLength and while disabled', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Keypad value="123456" onChange={onChange} maxLength={6} />);
    fireEvent.click(screen.getByRole('button', { name: '7' }));
    expect(onChange).not.toHaveBeenCalled();

    rerender(<Keypad value="12" onChange={onChange} disabled />);
    fireEvent.click(screen.getByRole('button', { name: '7' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
