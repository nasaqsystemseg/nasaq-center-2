import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, LockKeyhole, ShieldCheck, User, UserRound } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Keypad } from '@/components/ui/keypad';
import { invoke } from '@/services/api';
import { errorText } from '@/lib/format';
import { playTone } from '@/lib/settings';
import { useAppStore, type Bootstrap } from '@/store/app';

type Mode = 'secretary' | 'admin';

export function LoginScreen({ onBootstrap }: { onBootstrap: (b: Bootstrap) => void }) {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const [mode, setMode] = useState<Mode>('secretary');
  const [pin, setPin] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(bootstrap?.auth.lockoutSeconds ?? 0);
  const pinRef = useRef('');
  pinRef.current = pin;

  useEffect(() => {
    setSeconds(bootstrap?.auth.lockoutSeconds ?? 0);
  }, [bootstrap?.auth.lockoutSeconds]);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [seconds]);

  const pinLengths = bootstrap?.auth.pinLengths ?? [];
  const autoLength = pinLengths.length === 1 ? pinLengths[0] : null;

  const refreshLock = async () => {
    try {
      const next = (await invoke<Bootstrap>('app.bootstrap')) as Bootstrap;
      useAppStore.getState().setBootstrap(next);
      setSeconds(next.auth.lockoutSeconds);
    } catch {
      // keep the previous countdown
    }
  };

  const submitPin = async (value = pinRef.current) => {
    if (seconds > 0 || loading) return;
    if (value.length < 4) {
      setError('أدخل رمز PIN المكوّن من 4 أرقام على الأقل');
      playTone('error');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = (await invoke<Bootstrap>('auth.loginPin', { pin: value })) as Bootstrap;
      // SPEC 8.1: the login screen sounds right and wrong on the PIN pad.
      playTone('success');
      onBootstrap(next);
      // QA-ADV: a secretary who signs in while the old route is an admin page
      // must land on the dashboard, not on «لا توجد صلاحية».
      useAppStore.getState().navigate('dashboard');
    } catch (err) {
      playTone('error');
      setError(errorText(err));
      setPin('');
      await refreshLock();
    } finally {
      setLoading(false);
    }
  };

  const submitAdmin = async () => {
    if (seconds > 0 || loading) return;
    if (!username.trim() || !password) {
      setError('أدخل اسم المستخدم وكلمة المرور');
      playTone('error');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = (await invoke<Bootstrap>('auth.loginAdmin', { username: username.trim(), password })) as Bootstrap;
      playTone('success');
      onBootstrap(next);
      useAppStore.getState().navigate('dashboard');
    } catch (err) {
      playTone('error');
      setError(errorText(err));
      await refreshLock();
    } finally {
      setLoading(false);
    }
  };

  const onPinChange = (value: string) => {
    setError(null);
    setPin(value);
    if (autoLength && value.length === autoLength) {
      window.setTimeout(() => void submitPin(value), 120);
    }
  };

  return (
    <AuthLayout>
      <div className="overflow-hidden rounded-[18px] bg-surface shadow-[0_20px_60px_rgba(30,58,138,0.10)]">
        <div className="grid grid-cols-2 gap-1 border-b border-line/60 bg-[#F8FAFF] p-2">
          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setError(null);
            }}
            className={`flex h-12 items-center justify-center gap-2 rounded-[10px] border text-sm font-bold transition-all ${
              mode === 'admin'
                ? 'border-primary-700 bg-gradient-to-l from-primary-700 to-primary-600 text-white shadow-sm'
                : 'border-line bg-surface text-ink-body hover:border-primary-600/40'
            }`}
          >
            <ShieldCheck size={18} />
            أدمن
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('secretary');
              setError(null);
            }}
            className={`flex h-12 items-center justify-center gap-2 rounded-[10px] border text-sm font-bold transition-all ${
              mode === 'secretary'
                ? 'border-primary-700 bg-gradient-to-l from-primary-700 to-primary-600 text-white shadow-sm'
                : 'border-line bg-surface text-ink-body hover:border-primary-600/40'
            }`}
          >
            <UserRound size={18} />
            سكرتير
          </button>
        </div>

        {mode === 'secretary' ? (
          <div className="grid grid-cols-1 gap-8 p-7 md:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col justify-center gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-ink-strong">أهلًا بعودتك</h2>
                <p className="mt-1 text-xs leading-5 text-ink-muted">أدخل رمز PIN الخاص بك للبدء في تسجيل الحضور والتحصيل.</p>
              </div>
              <div className="rounded-[12px] border border-line/70 bg-app/60 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-body">
                  <LockKeyhole size={15} className="text-primary-700" />
                  رمز الدخول السريع
                </div>
                <div className="mt-3 flex h-12 items-center justify-center gap-3" dir="ltr">
                  {Array.from({ length: Math.max(4, pin.length, autoLength ?? 4) }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-3.5 w-3.5 rounded-full border-2 transition-colors ${
                        i < pin.length ? 'border-primary-700 bg-primary-700' : 'border-primary-600/40 bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                <ShieldCheck size={14} className="text-success" />
                يحفظ النظام جلستك تلقائيًا ويقفل الشاشة عند الخمول.
              </div>
            </div>

            <div>
              <div className="mb-2 text-center text-[13px] font-bold text-primary-700">أدخل رمز PIN</div>
              <Keypad
                value={pin}
                onChange={onPinChange}
                onSubmit={() => void submitPin()}
                order={(bootstrap?.settings['theme.keypadOrder'] as 'calc' | 'asc' | undefined) ?? 'calc'}
                maxLength={6}
                disabled={seconds > 0 || loading}
                className="mx-auto"
              />
            </div>

            {(error || seconds > 0) && (
              <div className="md:col-span-2">
                <div className="rounded-[10px] border border-danger-border bg-danger-bg px-3 py-2.5 text-center text-xs font-semibold text-danger">
                  {seconds > 0 ? `تم إيقاف المحاولات مؤقتًا — حاول بعد ${seconds} ثانية` : error}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 p-7 md:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col justify-center gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-ink-strong">دخول المدير</h2>
                <p className="mt-1 text-xs leading-5 text-ink-muted">استخدم حساب المدير للوصول إلى الإعدادات والتقارير والنسخ الاحتياطي.</p>
              </div>
              <Input
                label="اسم المستخدم"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="أدخل اسم المستخدم"
                icon={<User size={17} />}
                autoFocus
              />
              <div className="relative">
                <Input
                  label="كلمة المرور"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void submitAdmin()}
                  placeholder="أدخل كلمة المرور"
                  icon={<LockKeyhole size={17} />}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute bottom-[13px] start-3 text-ink-muted hover:text-ink-strong"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <Button size="lg" onClick={() => void submitAdmin()} loading={loading} disabled={seconds > 0} icon={<LockKeyhole size={17} />}>
                دخول
              </Button>
              {error && <div className="text-center text-xs font-semibold text-danger">{error}</div>}
              {seconds > 0 && (
                <div className="text-center text-xs font-semibold text-danger">تم إيقاف المحاولات مؤقتًا — حاول بعد {seconds} ثانية</div>
              )}
            </div>
            <div className="hidden flex-col items-center justify-center rounded-[14px] bg-gradient-to-b from-primary-50 to-white p-6 text-center md:flex">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary-100 text-primary-700">
                <ShieldCheck size={38} />
              </div>
              <div className="mt-3 text-sm font-bold text-ink-strong">صلاحيات محمية</div>
              <p className="mt-1 text-[11px] leading-5 text-ink-muted">
                كل عملية حساسة يتم التحقق من صلاحيتها داخل التطبيق وتسجيلها في سجل العمليات.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 text-center text-[11px] text-ink-faint">
        الدخول السريع للسكرتير بالرمز، وللمدير باسم المستخدم وكلمة المرور.
      </div>
    </AuthLayout>
  );
}
