// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useAppStore } from '@/store/app';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  playTone: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
}));

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  h.ApiError = actual.ApiError;
  return { ...actual, invoke: h.invoke, useQuery: () => ({ data: null, loading: false, error: null, reload: vi.fn() }) };
});
vi.mock('@/lib/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/settings')>();
  return { ...actual, playTone: h.playTone };
});
vi.mock('./AuthLayout', () => ({ AuthLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

const { LoginScreen } = await import('./LoginScreen');

const bootstrap = { auth: { lockoutSeconds: 0, pinLengths: [] }, settings: {} };

beforeEach(() => {
  h.invoke.mockReset();
  h.playTone.mockReset();
  useAppStore.setState({ bootstrap: null, navigate: vi.fn() });
});

afterEach(() => {
  cleanup();
});

describe('login screen sound (SPEC 8.1)', () => {
  it('sounds an error on an incomplete admin sign-in without calling the backend', () => {
    render(<LoginScreen onBootstrap={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'أدمن' }));
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));
    expect(h.playTone).toHaveBeenCalledWith('error');
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('sounds an error when the credentials are refused', async () => {
    h.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'auth.loginAdmin') throw new h.ApiError('INVALID_CREDENTIALS', 'INVALID_CREDENTIALS');
      return bootstrap;
    });
    render(<LoginScreen onBootstrap={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'أدمن' }));
    fireEvent.change(screen.getByLabelText('اسم المستخدم'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'wrong-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));
    await waitFor(() => expect(h.playTone).toHaveBeenCalledWith('error'));
    expect(await screen.findByText('بيانات الدخول غير صحيحة')).toBeTruthy();
  });

  it('sounds a success tone on a successful sign-in', async () => {
    h.invoke.mockResolvedValue(bootstrap);
    const onBootstrap = vi.fn();
    render(<LoginScreen onBootstrap={onBootstrap} />);
    fireEvent.click(screen.getByRole('button', { name: 'أدمن' }));
    fireEvent.change(screen.getByLabelText('اسم المستخدم'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'right-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));
    await waitFor(() => expect(onBootstrap).toHaveBeenCalledWith(bootstrap));
    expect(h.playTone).toHaveBeenCalledWith('success');
  });
});
