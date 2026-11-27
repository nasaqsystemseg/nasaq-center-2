// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Bootstrap } from '@/store/app';

vi.mock('@/services/api', () => {
  class ApiError extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return { invoke: vi.fn(), ApiError };
});

const { ActivationScreen } = await import('./ActivationScreen');

function bootstrap(failure: string | undefined): Bootstrap {
  return {
    version: '1.1.2',
    auth: {
      needsSetup: false,
      authenticated: false,
      locked: false,
      user: null,
      lockoutUntil: null,
      lockoutSeconds: 0,
      pinLengths: [],
    },
    license: {
      status: 'invalid',
      failure,
      deviceId: '0123456789abcdef01234567',
      deviceIdFormatted: '0123 4567 89AB CDEF 0123 4567',
      activatedAt: null,
      readOnly: true,
    },
    settings: {},
    permissions: [],
    deviceId: '0123 4567 89AB CDEF 0123 4567',
    needsSetup: false,
    user: null,
  } as unknown as Bootstrap;
}

describe('ActivationScreen — licence failure copy', () => {
  it('shows an Arabic explanation instead of the raw code (B-027)', () => {
    render(<ActivationScreen bootstrap={bootstrap('INVALID_SIGNATURE')} onBootstrap={() => {}} />);
    expect(screen.queryByText('INVALID_SIGNATURE')).toBeNull();
    expect(screen.getByText(/المفتاح غير صالح لهذا الإصدار/)).toBeTruthy();
  });

  it('explains a device mismatch in Arabic', () => {
    render(<ActivationScreen bootstrap={bootstrap('DEVICE_MISMATCH')} onBootstrap={() => {}} />);
    expect(screen.queryByText('DEVICE_MISMATCH')).toBeNull();
    expect(screen.getByText(/المفتاح صادر لجهاز آخر/)).toBeTruthy();
  });
});
