import { useRef, useState } from 'react';
import { CheckCircle2, Copy, FileUp, KeyRound, Laptop, ShieldCheck } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Button } from '@/components/ui/button';
import { invoke } from '@/services/api';
import { errorText, formatDateShort, licenseFailureText } from '@/lib/format';
import type { Bootstrap } from '@/store/app';

const STATUS_LABEL: Record<string, string> = {
  not_activated: 'البرنامج غير مفعّل',
  active: 'الترخيص نشط',
  grace: 'فترة سماح',
  expired: 'انتهى الترخيص',
  invalid: 'الترخيص غير صالح',
};

export function ActivationScreen({
  bootstrap,
  onBootstrap,
  canSkip,
}: {
  bootstrap: Bootstrap;
  onBootstrap: (b: Bootstrap) => void;
  canSkip?: boolean;
}) {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const license = bootstrap.license;

  const activate = async () => {
    if (key.replace(/\s/g, '').length < 10) return setError('الصق مفتاح الترخيص أولًا');
    setLoading(true);
    setError(null);
    try {
      await invoke('license.activate', { key });
      const next = (await invoke<Bootstrap>('app.bootstrap')) as Bootstrap;
      onBootstrap(next);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const importFile = async (file: File) => {
    try {
      const text = await file.text();
      setKey(text.trim());
      setError(null);
    } catch {
      setError('تعذر قراءة الملف');
    }
  };

  const statusTone =
    license.status === 'active'
      ? 'bg-success-bg text-success border-success-border'
      : license.status === 'grace'
        ? 'bg-warning-bg text-warning border-warning-border'
        : 'bg-danger-bg text-danger border-danger-border';

  return (
    <AuthLayout>
      <div className="rounded-[18px] bg-surface p-7 shadow-[0_20px_60px_rgba(30,58,138,0.10)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-ink-strong">تفعيل نسق سنتر</h2>
            <p className="mt-1 text-xs leading-5 text-ink-muted">أرسل رقم الجهاز إلى مزوّد البرنامج لاستلام مفتاح التفعيل. التفعيل يتم مرة واحدة لكل جهاز.</p>
          </div>
          <div className={`rounded-[9px] border px-3 py-1.5 text-[11px] font-bold ${statusTone}`}>{STATUS_LABEL[license.status] ?? license.status}</div>
        </div>

        <div className="mt-5 rounded-[12px] border border-primary-100 bg-primary-50/60 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-primary-800">
            <Laptop size={16} />
            رقم هذا الجهاز
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 select-all rounded-[9px] border border-primary-200 bg-white px-3 py-2.5 text-center font-mono text-lg font-bold tracking-[0.18em] text-primary-800" dir="ltr">
              {license.deviceIdFormatted || license.deviceId}
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(license.deviceIdFormatted || license.deviceId);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}
              icon={copied ? <CheckCircle2 size={16} /> : <Copy size={16} />}
            >
              {copied ? 'تم النسخ' : 'نسخ'}
            </Button>
          </div>
          <div className="mt-2 text-[10px] leading-4 text-primary-700">رقم الجهاز ثابت لهذا الكمبيوتر ولا يتغير بإعادة تثبيت البرنامج.</div>
        </div>

        {license.status === 'grace' && license.expiresAt && (
          <div className="mt-4 rounded-[10px] border border-warning-border bg-warning-bg px-3 py-2.5 text-xs font-semibold text-warning">
            انتهى الترخيص — لديك فترة سماح حتى{' '}
            <bdi dir="ltr">{formatDateShort((license.graceEndsAt ?? '').slice(0, 10))}</bdi> ويعمل البرنامج بوضع القراءة فقط بعدها.
          </div>
        )}
        {license.failure && (
          <div className="mt-4 rounded-[10px] border border-danger-border bg-danger-bg px-3 py-2.5 text-xs font-semibold text-danger">
            {licenseFailureText(license.failure)}
          </div>
        )}

        <div className="mt-5">
          <label className="text-xs font-bold text-ink-body">مفتاح الترخيص</label>
          <textarea
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="NSQ1-XXXX-XXXX-XXXX-XXXX"
            dir="ltr"
            rows={4}
            className="mt-1.5 w-full resize-none rounded-[10px] border border-line bg-surface p-3 text-center font-mono text-sm tracking-wider text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-primary-600/30"
          />
          <div className="mt-1 text-[10px] text-ink-faint">المسافات والشرطات اختيارية — يمكنك لصق المفتاح كما وصل إليك.</div>
        </div>

        {error && <div className="mt-3 rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-xs font-semibold text-danger">{error}</div>}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button className="flex-1" size="lg" onClick={() => void activate()} loading={loading} icon={<KeyRound size={18} />}>
            تفعيل البرنامج
          </Button>
          <Button variant="secondary" size="lg" onClick={() => fileRef.current?.click()} icon={<FileUp size={17} />}>
            استيراد ملف <bdi dir="ltr">.nsqlic</bdi>
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".nsqlic,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }}
          />
        </div>

        {canSkip && license.status !== 'not_activated' && license.status !== 'invalid' && (
          <Button variant="ghost" className="mt-2 w-full" onClick={() => onBootstrap(bootstrap)}>
            متابعة إلى البرنامج
          </Button>
        )}

        <div className="mt-5 flex items-center justify-center gap-4 border-t border-line/60 pt-4 text-[10px] text-ink-muted">
          <span className="flex items-center gap-1"><ShieldCheck size={13} className="text-success" /> تحقق محلي بدون إنترنت</span>
          <span className="flex items-center gap-1"><Laptop size={13} /> مرتبط بالجهاز</span>
        </div>
      </div>
    </AuthLayout>
  );
}
