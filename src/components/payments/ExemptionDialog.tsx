import { useEffect, useMemo, useState } from 'react';
import { BadgePercent, ShieldCheck } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { invoke } from '@/services/api';
import { useAppStore } from '@/store/app';
import { errorText, formatCode, monthLabel } from '@/lib/format';
import { currentMonthKey } from '@shared/domain/time';

export type ExemptionType = 'full' | 'percent';

export function ExemptionDialog({
  open,
  onClose,
  student,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  student: { id: number; name: string; code: number } | null;
  onCreated?: () => void;
}) {
  const settings = useAppStore((s) => s.bootstrap?.settings ?? {});
  const configured = settings['collection.exemptionType'];
  const allowed: ExemptionType[] =
    configured === 'full' ? ['full'] : configured === 'percent' ? ['percent'] : ['full', 'percent'];
  const [type, setType] = useState<ExemptionType>(allowed[0] ?? 'full');
  const [percent, setPercent] = useState('50');
  const [fromMonth, setFromMonth] = useState(currentMonthKey(new Date()));
  const [toMonth, setToMonth] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Arabic month picker: a native month input would render «November 2026» in
  // the Chromium locale, which leaks English into an Arabic-only UI.
  const monthOptions = useMemo(() => {
    const base = new Date();
    const options: { value: string; label: string }[] = [];
    for (let offset = -6; offset <= 18; offset += 1) {
      const date = new Date(base.getFullYear(), base.getMonth() + offset, 1);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      options.push({ value: key, label: monthLabel(key) });
    }
    return options;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setType(allowed[0] ?? 'full');
    setPercent('50');
    setFromMonth(currentMonthKey(new Date()));
    setToMonth('');
    setReason('');
    setError(null);
  }, [open, student?.id]);

  if (!student) return null;

  const submit = async () => {
    setError(null);
    if (!fromMonth) return setError('اختر شهر البداية');
    if (toMonth && toMonth < fromMonth) return setError('شهر النهاية يجب أن يكون بعد شهر البداية');
    if (reason.trim().length < 3) return setError('السبب مطلوب (3 أحرف على الأقل)');
    const percentValue = type === 'percent' ? Number(percent) : null;
    if (type === 'percent' && (!Number.isInteger(percentValue) || percentValue! <= 0 || percentValue! >= 100)) {
      return setError('النسبة يجب أن تكون رقمًا صحيحًا بين 1 و99');
    }
    setLoading(true);
    try {
      await invoke('exemptions.create', {
        studentId: student.id,
        type,
        percent: percentValue,
        fromMonth,
        toMonth: toMonth || null,
        reason: reason.trim(),
      });
      useAppStore.getState().toast('success', 'تم تسجيل الإعفاء');
      onCreated?.();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Popup
      open={open}
      onClose={onClose}
      title="تسجيل إعفاء"
      width={520}
      onConfirm={() => void submit()}
      confirmLabel="تسجيل الإعفاء"
      confirmTestId="exemption-save"
      loading={loading}
    >
      <div className="mb-4 flex items-center justify-between rounded-[11px] border border-purple-border bg-purple-bg/50 px-3 py-2.5">
        <div>
          <div className="text-sm font-bold text-ink-strong">{student.name}</div>
          <div className="mt-0.5 text-[11px] text-ink-muted">كود {formatCode(student.code)}</div>
        </div>
        <ShieldCheck size={20} className="text-purple" />
      </div>

      <div className="flex flex-col gap-3">
        {allowed.length > 1 && (
          <Select
            label="نوع الإعفاء"
            value={type}
            onChange={(e) => setType(e.target.value as ExemptionType)}
            options={[
              { value: 'full', label: 'إعفاء كامل — لا يدفع شيئًا' },
              { value: 'percent', label: 'إعفاء بنسبة مئوية — خصم من الاشتراك' },
            ]}
            data-testid="exemption-type"
          />
        )}
        {type === 'percent' && (
          <Input
            label="نسبة الإعفاء %"
            type="number"
            min={1}
            max={99}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            icon={<BadgePercent size={16} />}
            data-testid="exemption-percent"
            dir="ltr"
            className="text-left"
          />
        )}
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="من شهر"
            value={fromMonth}
            onChange={(e) => setFromMonth(e.target.value)}
            options={monthOptions}
            data-testid="exemption-from"
          />
          <Select
            label="إلى شهر (اختياري)"
            value={toMonth}
            onChange={(e) => setToMonth(e.target.value)}
            options={monthOptions.filter((option) => option.value >= fromMonth)}
            placeholder="بدون نهاية — مفتوح"
            data-testid="exemption-to"
          />
        </div>
        {fromMonth && (
          <div className="text-[11px] text-ink-muted">
            يشمل: {monthLabel(fromMonth)}
            {toMonth ? ` حتى ${monthLabel(toMonth)}` : ' وما بعده'} · {type === 'full' ? 'إعفاء كامل' : `خصم ${percent || 0}%`}
          </div>
        )}
        <Textarea
          label="سبب الإعفاء"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="مثال: حالة اجتماعية — قرار الإدارة"
          data-testid="exemption-reason"
        />
        <div className="text-[10px] text-ink-faint">الإعفاء يُسجَّل باسمك في سجل العمليات، وإلغاؤه لاحقًا يتطلب سببًا.</div>
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Popup>
  );
}
