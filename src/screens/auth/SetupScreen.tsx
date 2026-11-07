import { useState } from 'react';
import { Building2, CheckCircle2, KeyRound, LockKeyhole, ShieldCheck, User } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { invoke } from '@/services/api';
import { errorText } from '@/lib/format';
import type { Bootstrap } from '@/store/app';

interface SetupResult extends Bootstrap {
  recoveryKey?: string | null;
}

export function SetupScreen({ onBootstrap }: { onBootstrap: (b: Bootstrap) => void }) {
  const [step, setStep] = useState(1);
  const [centerName, setCenterName] = useState('نسق سنتر');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState(false);
  const [pending, setPending] = useState<Bootstrap | null>(null);

  const submit = async () => {
    setError(null);
    if (centerName.trim().length < 2) return setError('اكتب اسم السنتر');
    if (displayName.trim().length < 2) return setError('اكتب اسم المدير');
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) return setError('اسم المستخدم يجب أن يكون 3 أحرف إنجليزية على الأقل');
    if (password.length < 6) return setError('كلمة المرور يجب ألا تقل عن 6 أحرف');
    if (password !== confirm) return setError('كلمتا المرور غير متطابقتين');
    setLoading(true);
    try {
      const result = (await invoke<SetupResult>('auth.setup', {
        username: username.trim(),
        password,
        displayName: displayName.trim(),
      })) as SetupResult;
      try {
        await invoke('settings.update', { values: { 'center.name': centerName.trim() } });
      } catch {
        // non-fatal: the default center name stays
      }
      const refreshed = (await invoke<Bootstrap>('app.bootstrap')) as Bootstrap;
      if (result.recoveryKey) {
        setRecoveryKey(result.recoveryKey);
        setPending(refreshed);
      } else {
        onBootstrap(refreshed);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  if (recoveryKey) {
    return (
      <AuthLayout>
        <div className="rounded-[18px] bg-surface p-8 shadow-[0_20px_60px_rgba(30,58,138,0.10)]">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-warning-bg text-warning">
              <KeyRound size={30} />
            </div>
            <h2 className="mt-3 text-xl font-extrabold text-ink-strong">مفتاح الاستعادة — اظهر مرة واحدة فقط</h2>
            <p className="mt-1 max-w-lg text-xs leading-6 text-ink-muted">
              احتفظ بهذا المفتاح في مكان آمن. ستحتاجه عند استعادة نسخة احتياطية على جهاز جديد. لا يمكن استعادته من داخل البرنامج بعد إغلاق هذه الشاشة.
            </p>
            <div className="mt-4 w-full select-all rounded-[12px] border-2 border-dashed border-primary-600/40 bg-primary-50/50 px-4 py-5 text-center font-mono text-[15px] font-bold tracking-wider text-primary-800" dir="ltr">
              {recoveryKey}
            </div>
            <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-ink-body">
              <input type="checkbox" checked={savedKey} onChange={(e) => setSavedKey(e.target.checked)} className="h-4 w-4 accent-[var(--color-primary-600)]" />
              نعم، حفظت المفتاح في مكان آمن
            </label>
            <Button className="mt-5" size="lg" disabled={!savedKey} onClick={() => pending && onBootstrap(pending)} icon={<CheckCircle2 size={18} />}>
              متابعة إلى البرنامج
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout wide>
      <div className="grid grid-cols-[0.85fr_1.15fr] overflow-hidden rounded-[18px] bg-surface shadow-[0_20px_60px_rgba(30,58,138,0.10)]">
        <div className="flex flex-col justify-between bg-gradient-to-b from-primary-800 to-primary-700 p-7 text-white">
          <div>
            <div className="text-[11px] font-bold tracking-widest text-primary-100">الخطوة {step} من 2</div>
            <h2 className="mt-2 text-2xl font-extrabold leading-relaxed">مرحبًا بك في نسق سنتر</h2>
            <p className="mt-2 text-xs leading-6 text-primary-100">
              إعداد أول مرة يستغرق دقيقة: اسم السنتر وحساب المدير. بعدها يمكنك إضافة السكرتير وصلاحياته.
            </p>
          </div>
          <div className="space-y-4">
            {[
              { icon: <Building2 size={18} />, title: 'بيانات السنتر', desc: 'الاسم والسنة الدراسية وإعدادات التشغيل' },
              { icon: <ShieldCheck size={18} />, title: 'حساب المدير', desc: 'صلاحيات كاملة وإدارة النسخ الاحتياطي' },
              { icon: <KeyRound size={18} />, title: 'مفتاح الاستعادة', desc: 'يظهر مرة واحدة بعد إنشاء الحساب' },
            ].map((item) => (
              <div key={item.title} className={`flex items-start gap-3 rounded-[12px] p-3 ${item.title === 'بيانات السنتر' && step === 1 ? 'bg-white/15' : ''}`}>
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">{item.icon}</div>
                <div>
                  <div className="text-xs font-bold">{item.title}</div>
                  <div className="mt-0.5 text-[10px] leading-4 text-primary-100">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="text-[10px] text-primary-100">التطبيق يعمل بدون إنترنت — بياناتك على هذا الجهاز فقط.</div>
        </div>

        <div className="p-7">
          {step === 1 ? (
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-lg font-extrabold text-ink-strong">بيانات السنتر</h3>
                <p className="mt-1 text-xs text-ink-muted">تظهر هذه البيانات في الترويسة والتقارير والإيصالات.</p>
              </div>
              <Input label="اسم السنتر" value={centerName} onChange={(e) => setCenterName(e.target.value)} icon={<Building2 size={17} />} autoFocus />
              <div className="rounded-[12px] border border-line bg-app/60 p-3 text-[11px] leading-5 text-ink-muted">
                يمكنك لاحقًا تعديل الشعار وأيام الإجازة ومواعيد العمل ونظام الدفع من صفحة الإعدادات.
              </div>
              <Button size="lg" fullWidth onClick={() => setStep(2)} disabled={centerName.trim().length < 2}>
                متابعة
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              <div>
                <h3 className="text-lg font-extrabold text-ink-strong">حساب المدير</h3>
                <p className="mt-1 text-xs text-ink-muted">هذا الحساب يدير المستخدمين والصلاحيات والنسخ الاحتياطي.</p>
              </div>
              <Input label="اسم المدير المعروض" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="مثال: أ. أحمد محمد" icon={<User size={17} />} autoFocus />
              <Input label="اسم المستخدم" value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} placeholder="ahmed" dir="ltr" className="text-left" />
              <div className="grid grid-cols-2 gap-3">
                <Input label="كلمة المرور" type="password" value={password} onChange={(e) => setPassword(e.target.value)} icon={<LockKeyhole size={16} />} />
                <Input label="تأكيد كلمة المرور" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} icon={<LockKeyhole size={16} />} />
              </div>
              {error && <div className="rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-xs font-semibold text-danger">{error}</div>}
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setStep(1)}>
                  رجوع
                </Button>
                <Button className="flex-1" size="lg" onClick={() => void submit()} loading={loading} icon={<CheckCircle2 size={18} />}>
                  إنشاء الحساب وبدء الاستخدام
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}
