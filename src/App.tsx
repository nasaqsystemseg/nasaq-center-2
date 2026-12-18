import { useCallback, useEffect, useState } from 'react';
import { invoke, isOptimisticWriteChannel } from '@/services/api';
import { useAppStore, type Bootstrap } from '@/store/app';
import { TitleBar } from '@/components/layout/TitleBar';
import { ToastHost } from '@/components/ui/toast';
import { Logo } from '@/components/ui/logo';
import { LoginScreen } from '@/screens/auth/LoginScreen';
import { SetupScreen } from '@/screens/auth/SetupScreen';
import { ActivationScreen } from '@/screens/auth/ActivationScreen';
import { LockScreen } from '@/screens/auth/LockScreen';
import { AppShell } from '@/components/layout/AppShell';

function shade(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean, 16);
  if (Number.isNaN(num)) return hex;
  const r = Math.max(0, Math.min(255, (num >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function applyTheme(bootstrap: Bootstrap | null): void {
  if (!bootstrap) return;
  const settings = bootstrap.settings;
  const mode = settings['theme.mode'] === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.toggle('dark', mode === 'dark');
  const scale = Number(settings['theme.fontScale'] ?? 100);
  document.documentElement.style.fontSize = `${Math.max(85, Math.min(125, scale))}%`;
  const primary = String(settings['theme.primary'] ?? '#2563EB');
  const secondary = String(settings['theme.secondary'] ?? '#10B981');
  const root = document.documentElement.style;
  root.setProperty('--color-primary-600', primary);
  root.setProperty('--color-primary-700', shade(primary, -18));
  root.setProperty('--color-primary-800', mode === 'dark' ? '#BFD3FF' : shade(primary, -45));
  root.setProperty('--color-primary-50', mode === 'dark' ? '#13213F' : '#EFF6FF');
  root.setProperty('--color-primary-100', mode === 'dark' ? '#1B2D55' : '#DBEAFE');
  root.setProperty('--color-secondary', secondary);
}

export function App() {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setBootstrap = useAppStore((s) => s.setBootstrap);
  const [booting, setBooting] = useState(true);
  const [fatal, setFatal] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = (await invoke<Bootstrap>('app.bootstrap')) as Bootstrap;
      setBootstrap(next);
      return next;
    } catch (error) {
      setFatal(error instanceof Error ? error.message : 'تعذر الاتصال بالتطبيق');
      return null;
    }
  }, [setBootstrap]);

  useEffect(() => {
    void refresh().finally(() => setBooting(false));
  }, [refresh]);

  useEffect(() => {
    if (bootstrap) applyTheme(bootstrap);
  }, [bootstrap]);

  useEffect(() => {
    const offs = [
      window.api.on('auth:changed', () => void refresh()),
      window.api.on('auth:locked', () => void refresh()),
      window.api.on('auth:unlocked', () => void refresh()),
      window.api.on('settings:changed', () => void refresh()),
      window.api.on('license:changed', () => void refresh()),
      // Main broadcasts every committed write; channels the renderer already
      // handled optimistically are skipped to avoid a double reload (B-030).
      window.api.on('data:changed', (payload) => {
        const channel = (payload as { channel?: string } | null)?.channel ?? '';
        if (isOptimisticWriteChannel(channel)) return;
        const state = useAppStore.getState();
        if (state.bootstrap?.settings['system.instantRefresh'] === false) return;
        state.bumpData();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [refresh]);

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-app">
        <TitleBar />
        <Logo variant="full" size="lg" className="animate-pulse" />
        <div className="text-xs text-ink-muted">جارٍ تجهيز نسق سنتر...</div>
      </div>
    );
  }

  if (fatal || !bootstrap) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-app text-center">
        <TitleBar />
        <div className="text-lg font-bold text-danger">تعذر تشغيل البرنامج</div>
        <div className="max-w-md text-xs text-ink-muted">{fatal ?? 'لم يتم استلام بيانات التشغيل'}</div>
        <button type="button" className="rounded-control bg-primary-600 px-4 py-2 text-sm font-bold text-white" onClick={() => void refresh()}>
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const { license, auth } = bootstrap;

  if (!auth.needsSetup && (license.status === 'not_activated' || license.status === 'invalid')) {
    return (
      <>
        <TitleBar />
        <ActivationScreen bootstrap={bootstrap} onBootstrap={setBootstrap} />
        <ToastHost />
      </>
    );
  }

  if (auth.needsSetup) {
    return (
      <>
        <TitleBar />
        <SetupScreen onBootstrap={setBootstrap} />
        <ToastHost />
      </>
    );
  }

  if (license.status === 'expired') {
    return (
      <>
        <TitleBar />
        <ActivationScreen bootstrap={bootstrap} onBootstrap={setBootstrap} canSkip />
        <ToastHost />
      </>
    );
  }

  if (auth.locked) {
    return (
      <>
        <TitleBar />
        <LockScreen
          onBootstrap={setBootstrap}
          onLogout={() => {
            void invoke('auth.logout').catch(() => undefined);
          }}
        />
        <ToastHost />
      </>
    );
  }

  if (!auth.authenticated) {
    return (
      <>
        <TitleBar />
        <LoginScreen onBootstrap={setBootstrap} />
        <ToastHost />
      </>
    );
  }

  return (
    <>
      <TitleBar />
      <AppShell />
      <ToastHost />
    </>
  );
}
