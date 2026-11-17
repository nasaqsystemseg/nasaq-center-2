// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { invoke, toast } = vi.hoisted(() => ({
  invoke: vi.fn().mockResolvedValue({ id: 1 }),
  toast: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

vi.mock('@/store/app', () => {
  const state = {
    bootstrap: {
      settings: { 'collection.exemptionType': 'both', 'collection.exemptionEnabled': true },
    },
    toast,
  };
  const useAppStore = (selector: (value: unknown) => unknown) => selector(state);
  (useAppStore as unknown as { getState: () => unknown }).getState = () => state;
  return { useAppStore };
});

import { ExemptionDialog } from './ExemptionDialog';

afterEach(() => {
  cleanup();
  invoke.mockClear();
  toast.mockClear();
});

const student = { id: 5, name: 'طالب الاختبار', code: 1001 };

describe('ExemptionDialog', () => {
  it('requires a reason before calling the service', () => {
    render(<ExemptionDialog open onClose={() => {}} student={student} />);
    fireEvent.click(screen.getByTestId('exemption-save'));
    expect(screen.getByText('السبب مطلوب (3 أحرف على الأقل)')).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('only offers end months after the chosen start month', () => {
    render(<ExemptionDialog open onClose={() => {}} student={student} />);
    fireEvent.change(screen.getByTestId('exemption-from'), { target: { value: '2027-01' } });
    const to = screen.getByTestId('exemption-to') as HTMLSelectElement;
    const values = Array.from(to.options).map((option) => option.value).filter(Boolean);
    expect(values[0]).toBe('2027-01');
    expect(values).not.toContain('2026-12');
  });

  it('creates a percent exemption with the entered month range', async () => {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    render(<ExemptionDialog open onClose={onClose} student={student} onCreated={onCreated} />);

    fireEvent.change(screen.getByTestId('exemption-type'), { target: { value: 'percent' } });
    fireEvent.change(screen.getByTestId('exemption-percent'), { target: { value: '20' } });
    fireEvent.change(screen.getByTestId('exemption-from'), { target: { value: '2027-01' } });
    fireEvent.change(screen.getByTestId('exemption-to'), { target: { value: '2027-03' } });
    fireEvent.change(screen.getByTestId('exemption-reason'), { target: { value: 'خصم أخوة' } });
    fireEvent.click(screen.getByTestId('exemption-save'));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith('exemptions.create', {
      studentId: 5,
      type: 'percent',
      percent: 20,
      fromMonth: '2027-01',
      toMonth: '2027-03',
      reason: 'خصم أخوة',
    }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith('success', 'تم تسجيل الإعفاء');
  });

  it('shows the computed range summary in Arabic', () => {
    render(<ExemptionDialog open onClose={() => {}} student={student} />);
    fireEvent.change(screen.getByTestId('exemption-from'), { target: { value: '2026-06' } });
    expect(screen.getByText(/يشمل: يونيو 2026 وما بعده/)).toBeTruthy();
  });
});
