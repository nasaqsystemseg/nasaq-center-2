import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Coins, ReceiptText, Wallet } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Stepper, Banner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { invoke, useQuery } from '@/services/api';
import { errorText, formatCode, formatMoney, monthLabel, parseMoneyToCents } from '@/lib/format';
import { settingBool, useSettingBool } from '@/lib/settings';
import { useAppStore, usePerm } from '@/store/app';
import { subscriptionCharges } from '@shared/domain/paymentStatus';
import { proratedAmountCents } from '@shared/domain/firstMonth';
import type { Exemption } from '@shared/types';

interface MonthsData {
  current: string;
  paid: string[];
  unpaid?: string[];
}

interface GradePrice {
  subscription: number;
  session: number;
}

interface PayResult {
  receiptNo: number;
  months: string[];
  sessionsCount: number;
  amountCents: number;
  paymentIds: number[];
}

export function PaymentDialog({
  open,
  onClose,
  student,
  onPaid,
}: {
  open: boolean;
  onClose: () => void;
  student: { id: number; name: string; code: number; gradeId: number | null; gradeName?: string | null } | null;
  onPaid?: (result: PayResult) => void;
}) {
  const canMoney = usePerm('money_view');
  const canCustom = usePerm('custom_amount');
  const toast = useAppStore((s) => s.toast);
  const receiptEnabled = useSettingBool('collection.printReceipt', false);
  const exemptionEnabled = useSettingBool('collection.exemptionEnabled', true);
  const settings = useAppStore((s) => s.bootstrap?.settings ?? {});
  const mode = settings['collection.mode'] === 'per_session' ? 'per_session' : 'monthly';
  const [monthsCount, setMonthsCount] = useState(1);
  const [sessionsCount, setSessionsCount] = useState(1);
  const [customAmount, setCustomAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [result, setResult] = useState<PayResult | null>(null);

  const { data: months, reload } = useQuery<MonthsData>(
    'payments.months',
    student ? { studentId: student.id, count: 12 } : undefined,
    [open, student?.id],
    Boolean(open && student),
  );
  const { data: price } = useQuery<GradePrice>(
    'grades.price',
    { id: student?.gradeId ?? 0 },
    [open, student?.gradeId],
    Boolean(open && student?.gradeId),
  );
  const { data: exemptions } = useQuery<Exemption[]>(
    'exemptions.list',
    { studentId: student?.id ?? 0 },
    [open, student?.id],
    Boolean(open && student && canMoney && exemptionEnabled),
  );
  // N-15: the first month may be prorated — the shown amount must match the charge.
  const { data: status } = useQuery<{ startMonth?: string; startMonthRatioBp?: number }>(
    'payments.status',
    { studentId: student?.id ?? 0 },
    [open, student?.id],
    Boolean(open && student),
  );

  useEffect(() => {
    if (!open) return;
    setMonthsCount(1);
    setSessionsCount(1);
    setCustomAmount('');
    setNote('');
    setError(null);
    setResult(null);
  }, [open, student?.id]);

  const unpaid = months?.unpaid ?? [];
  const selectedMonths = useMemo(() => unpaid.slice(0, monthsCount), [unpaid, monthsCount]);
  const firstMonthOverrides = useMemo(() => {
    const ratio = status?.startMonthRatioBp ?? 10000;
    if (!price || !status?.startMonth || ratio >= 10000) return {};
    const step = Number(settings['collection.prorateRounding'] ?? 100);
    return { [status.startMonth]: proratedAmountCents(price.subscription, ratio, step) };
  }, [price, status?.startMonth, status?.startMonthRatioBp, settings]);
  const charges = useMemo(
    () =>
      price
        ? subscriptionCharges(
            price.subscription,
            selectedMonths,
            exemptionEnabled ? (exemptions ?? []) : [],
            firstMonthOverrides,
          )
        : [],
    [price, selectedMonths, exemptions, exemptionEnabled, firstMonthOverrides],
  );
  const estimated = useMemo(() => {
    if (!price) return 0;
    if (mode === 'per_session') return price.session * sessionsCount;
    return charges.reduce((acc, charge) => acc + charge.amount, 0);
  }, [price, mode, sessionsCount, charges]);
  const discounted = charges.filter((charge) => charge.percent > 0);

  const customCents = customAmount.trim() ? parseMoneyToCents(customAmount) : null;

  const submit = async () => {
    if (!student || loading) return;
    setError(null);
    if (canCustom && customAmount.trim() && customCents == null) return setError('المبلغ المكتوب غير صحيح');
    if (mode === 'monthly' && selectedMonths.length === 0) return setError('لا توجد أشهر غير مدفوعة — الاشتراك مسدد بالكامل');
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        studentId: student.id,
        note: note.trim() || undefined,
        // N-04: one request id per attempt.
        requestId: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      };
      if (mode === 'per_session') payload.sessions = sessionsCount;
      else payload.months = Math.max(1, selectedMonths.length);
      if (canCustom && customCents != null) payload.customAmountCents = customCents;
      const response = (await invoke<PayResult>('payments.register', payload)) as PayResult;
      setResult(response);
      if (settingBool('system.instantRefresh', true)) reload();
      onPaid?.(response);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const printReceipt = async (mode: 'print' | 'pdf') => {
    if (!result || result.paymentIds.length === 0) return;
    setPrinting(true);
    try {
      const receipt = await invoke<{
        canceled: boolean;
        path: string | null;
        printed: boolean;
        failureReason: string | null;
      }>('payments.printReceipt', {
        paymentId: result.paymentIds[0],
        mode,
      });
      if (mode === 'pdf') {
        if (!receipt.canceled) toast('success', 'تم حفظ الإيصال');
        return;
      }
      if (receipt.printed) toast('success', 'تم إرسال الإيصال إلى الطابعة');
      else if (!receipt.failureReason || /cancel/i.test(receipt.failureReason)) toast('info', 'أُلغيت الطباعة');
      else toast('warning', `لم تتم الطباعة: ${receipt.failureReason}`);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setPrinting(false);
    }
  };

  if (!student) return null;

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={result ? 'تم تسجيل الدفع' : 'تسجيل دفعة اشتراك'}
      width={560}
      onConfirm={result ? onClose : () => void submit()}
      confirmLabel={result ? 'تم' : canMoney ? 'تسجيل الدفع' : 'تسجيل الدفع'}
      loading={loading}
      confirmDisabled={Boolean(result)}
    >
      <div className="mb-4 flex items-center justify-between rounded-[11px] border border-line bg-app/60 px-3 py-2.5">
        <div>
          <div className="text-sm font-bold text-ink-strong">{student.name}</div>
          <div className="mt-0.5 text-[11px] text-ink-muted">{student.gradeName ?? '—'} · كود {formatCode(student.code)}</div>
        </div>
        <Chip color="primary">{mode === 'per_session' ? 'دفع بالحصة' : 'اشتراك شهري'}</Chip>
      </div>

      {result ? (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success-bg text-success">
            <CheckCircle2 size={34} />
          </div>
          <div className="text-base font-bold text-ink-strong">تم تسجيل الدفعة بنجاح</div>
          <div className="text-xs text-ink-muted">رقم الإيصال #{result.receiptNo}</div>
          {canMoney && <div className="text-lg font-extrabold text-success">{formatMoney(result.amountCents)}</div>}
          {result.months.length > 0 && <div className="text-xs text-ink-muted">الأشهر: {result.months.map(monthLabel).join(' · ')}</div>}
          {result.sessionsCount > 0 && mode === 'per_session' && <div className="text-xs text-ink-muted">{result.sessionsCount} حصة</div>}
          {receiptEnabled && (
            <div className="mt-2 flex items-center gap-2">
              <Button variant="secondary" loading={printing} onClick={() => void printReceipt('print')} data-testid="payment-print-receipt">
                طباعة الإيصال
              </Button>
              <Button variant="ghost" loading={printing} onClick={() => void printReceipt('pdf')} data-testid="payment-receipt-pdf">
                حفظ PDF
              </Button>
            </div>
          )}
          <Button className="mt-2" variant="secondary" onClick={onClose}>
            إغلاق
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {mode === 'monthly' ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink-body">عدد الأشهر</span>
                <div data-testid="payment-months">
                  <Stepper value={monthsCount} onChange={setMonthsCount} min={1} max={12} />
                </div>
              </div>
              <div className="rounded-[11px] border border-line">
                <div className="grid grid-cols-4 gap-1.5 p-2">
                  {unpaid.slice(0, 12).map((month, i) => (
                    <div
                      key={month}
                      className={`rounded-[8px] px-2 py-1.5 text-center text-[11px] font-semibold ${
                        i < monthsCount ? 'bg-primary-50 text-primary-700' : 'bg-neutral-bg text-ink-muted'
                      }`}
                    >
                      {monthLabel(month)}
                    </div>
                  ))}
                  {unpaid.length === 0 && <div className="col-span-4 py-3 text-center text-xs text-success">كل الأشهر مسددة</div>}
                </div>
                {months?.paid && months.paid.length > 0 && (
                  <div className="border-t border-line px-3 py-2 text-[10px] text-ink-muted">مدفوع سابقًا: {months.paid.slice(-4).map(monthLabel).join(' · ')}</div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink-body">عدد الحصص</span>
              <Stepper value={sessionsCount} onChange={setSessionsCount} min={1} max={60} />
            </div>
          )}

          {canMoney && (
            <div className="flex items-center justify-between rounded-[11px] border border-primary-100 bg-primary-50/60 px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-primary-800">
                <Wallet size={15} />
                المبلغ المستحق
              </span>
              <span className="text-lg font-extrabold text-primary-800">{formatMoney(customCents ?? estimated)}</span>
            </div>
          )}

          {canMoney && discounted.length > 0 && (
            <div className="rounded-[9px] border border-purple-border bg-purple-bg/50 px-3 py-2 text-[11px] font-semibold text-purple">
              إعفاء مطبق: {discounted.map((charge) => `${monthLabel(charge.month)} — ${charge.percent}%`).join(' · ')}
            </div>
          )}

          {canCustom && (
            <Input
              label="مبلغ مخصص (اختياري)"
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value)}
              placeholder="اتركه فارغًا لاستخدام السعر المحدد"
              dir="ltr"
              className="text-left"
              icon={<Coins size={16} />}
            />
          )}
          <Input label="ملاحظة (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: دفع شهرين مقدمًا" icon={<ReceiptText size={16} />} />
          {error && <Banner tone="danger">{error}</Banner>}
          {!canMoney && (
            <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
              سيتم تسجيل المبلغ تلقائيًا حسب سعر الصف. لا تظهر المبالغ لحسابك.
            </div>
          )}
        </div>
      )}
    </Popup>
  );
}
