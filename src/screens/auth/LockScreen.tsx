import { useEffect, useState } from 'react';
import { Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Keypad } from '@/components/ui/keypad';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { invoke } from '@/services/api';
import { errorText } from '@/lib/format';
import { useAppStore, type Bootstrap } from '@/store/app';

export function LockScreen({ onBootstrap, onLogout }: { onBootstrap: (b: Bootstrap) => void; onLogout: () => void }) {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const role = bootstrap?.auth.user?.role ?? 'secretary';
  const keypadOrder = bootstrap?.settings['theme.keypadOrder'] === 'asc' ? 'asc' : 'calc';

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [seconds]);

  const unlock = async (value: string) => {
    if (loading || seconds > 0) return;
    setLoading(true);
    setError(null);
    try {
      const channel = role === 'admin' ? 'auth.unlockAdmin' : 'auth.unlockPin';
      const payload = role === 'admin' ? { username: bootstrap?.auth.user?.username ?? '', password: value } : { pin: value };
      const next = (await invoke<Bootstrap>(channel, payload)) as Bootstrap;
      onBootstrap(next);
    } catch (err) {
      setError(errorText(err));
      setPin('');
      try {
        const fresh = (await invoke<Bootstrap>('app.bootstrap')) as Bootstrap;
        setSeconds(fresh.auth.lockoutSeconds);
      } catch {
        // ignore
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="mx-auto max-w-[520px] rounded-[18px] bg-surface p-7 shadow-[0_20px_60px_rgba(30,58,138,0.10)]">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-50 text-primary-700">
            <LockKeyhole size={30} />
          </div>
          <h2 className="mt-3 text-xl font-extrabold text-ink-strong">الشاشة مقفولة</h2>
          <p className="mt-1 text-xs text-ink-muted">
            مرحبًا {bootstrap?.auth.user?.displayName} — أدخل {role === 'admin' ? 'كلمة المرور' : 'رمز PIN'} للمتابعة
          </p>
        </div>

        {role === 'admin' ? (
          <div className="mt-6 flex flex-col gap-3">
            <div className="relative">
              <Input
                label="كلمة المرور"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void unlock(password)}
                autoFocus
                icon={<LockKeyhole size={17} />}
              />
              <button
                type="button"
                aria-label="إظهار كلمة المرور"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute bottom-[13px] start-3 text-ink-muted"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <Button size="lg" fullWidth loading={loading} disabled={seconds > 0} onClick={() => void unlock(password)} icon={<LockKeyhole size={17} />}>
              فتح القفل
            </Button>
          </div>
        ) : (
          <div className="mt-6">
            <div className="mb-3 flex h-12 items-center justify-center gap-3 rounded-[10px] border border-line bg-app/60" dir="ltr">
              {Array.from({ length: 4 }).map((_, i) => (
                <span key={i} className={`h-3.5 w-3.5 rounded-full border-2 ${i < pin.length ? 'border-primary-700 bg-primary-700' : 'border-primary-600/40'}`} />
              ))}
            </div>
            <Keypad
              order={keypadOrder}
              value={pin}
              onChange={(value) => {
                setError(null);
                setPin(value);
                if (value.length === 4) window.setTimeout(() => void unlock(value), 120);
              }}
              onSubmit={() => void unlock(pin)}
              disabled={loading || seconds > 0}
              className="mx-auto"
            />
          </div>
        )}

        {(error || seconds > 0) && (
          <div className="mt-3 rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-center text-xs font-semibold text-danger">
            {seconds > 0 ? `حاول بعد ${seconds} ثانية` : error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-4">
          <button type="button" onClick={onLogout} className="text-xs font-semibold text-ink-muted hover:text-danger">
            تسجيل خروج
          </button>
          <span className="flex items-center gap-1 text-[10px] text-ink-faint">
            <ShieldCheck size={13} className="text-success" />
            جلسة محمية
          </span>
        </div>
      </div>
    </AuthLayout>
  );
}
