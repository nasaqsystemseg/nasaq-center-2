import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Info,
  ReceiptText,
  Search,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { BigCodeInput } from '@/components/ui/big-code-input';
import { Keypad } from '@/components/ui/keypad';
import { Stepper, Banner, EmptyState } from '@/components/ui/feedback';
import { Select } from '@/components/ui/input';
import { HandoutDialog } from '@/components/handouts/HandoutDialog';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatMoney, formatTime12, monthLabel } from '@/lib/format';
import { playTone, useSettingBool } from '@/lib/settings';
import type { Exemption, Grade, PaymentOperation, StudentDetail, StudentListItem } from '@shared/types';
import { subscriptionCharges } from '@shared/domain/paymentStatus';
import { proratedAmountCents } from '@shared/domain/firstMonth';

interface PaymentStatusData {
  state: 'paid' | 'due' | 'late' | 'exempt' | 'not_due';
  stateForSecretary?: string;
  amountDueCents: number;
  amountPaidCents: number;
  exemptionPercent: number;
  periodMonth: string;
  startMonth?: string;
  startMonthRatioBp?: number;
  /** N-06: unpaid past months that block a clean «paid» status. */
  arrearsMonths?: number;
  arrears?: string[];
  /** Money already recorded per month, so a partial payment shows only the rest. */
  paidByMonth?: Record<string, number>;
}

interface MonthsData {
  current: string;
  paid: string[];
  unpaid?: string[];
}

interface PayResult {
  receiptNo: number;
  months: string[];
  sessionsCount: number;
  amountCents: number;
}

type HandoutAction = 'reserve' | 'pay' | 'deliver';

const STATE_META = {
  paid: { label: 'مدفوع', color: 'success' as const, icon: <CheckCircle2 size={16} /> },
  due: { label: 'مستحق', color: 'warning' as const, icon: <AlertCircle size={16} /> },
  late: { label: 'متأخر — اضغط لتسجيل الدفع', color: 'danger' as const, icon: <AlertCircle size={16} /> },
  exempt: { label: 'معفي', color: 'purple' as const, icon: <Info size={16} /> },
  // N-11: the subscription has not started yet — never shown as paid.
  not_due: { label: 'غير مستحق بعد', color: 'info' as const, icon: <Info size={16} /> },
};

export function CollectionScreen() {
  const toast = useAppStore((s) => s.toast);
  const canMoney = usePerm('money_view');
  const canPay = usePerm('collection.register_payment');
  const canHandout = usePerm('handouts.reserve');
  const keypadEnabled = useSettingBool('attendance.keypadEnabled', true);
  const exemptionEnabled = useSettingBool('collection.exemptionEnabled', true);
  // Owner report 2: operation buttons beside the keypad instead of a dropdown.
  const operationButtons = useSettingBool('collection.operationButtons', true);
  const settings = useAppStore((s) => s.bootstrap?.settings ?? {});
  const mode = settings['collection.mode'] === 'per_session' ? 'per_session' : 'monthly';
  // Owner report 11: the keypad order setting must reach the collection keypad.
  const keypadOrder = settings['theme.keypadOrder'] === 'asc' ? 'asc' : 'calc';

  const [gradeId, setGradeId] = useState('');
  const [code, setCode] = useState('');
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [monthsCount, setMonthsCount] = useState(1);
  const [sessionsCount, setSessionsCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<PayResult | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [showOps, setShowOps] = useState(false);
  const [handoutStudent, setHandoutStudent] = useState<{ id: number; name: string; code: number; gradeId: number | null; gradeName?: string | null; action: HandoutAction } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: price } = useQuery<{ subscription: number; session: number }>('grades.price', { id: Number(gradeId) || 1 }, [gradeId], Boolean(gradeId));
  const { data: months, reload: reloadMonths } = useQuery<MonthsData>(
    'payments.months',
    student ? { studentId: student.id, count: 12 } : undefined,
    [student?.id],
    Boolean(student),
  );
  const { data: status, reload: reloadStatus } = useQuery<PaymentStatusData>(
    'payments.status',
    { studentId: student?.id ?? 1 },
    [student?.id],
    Boolean(student),
  );
  const { data: roster, reload: reloadRoster } = useQuery<{ items: StudentListItem[]; total: number }>(
    'students.list',
    { gradeId: Number(gradeId) || undefined, q: rosterSearch || undefined, status: 'active', pageSize: 20 },
    [gradeId, rosterSearch],
  );
  const { data: recent, reload: reloadRecent } = useQuery<PaymentOperation[]>('payments.recent', { limit: 7 }, []);
  const { data: exemptions } = useQuery<Exemption[]>(
    'exemptions.list',
    { studentId: student?.id ?? 0 },
    [student?.id],
    Boolean(student && canMoney && exemptionEnabled),
  );

  const resetFocus = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  useEffect(() => {
    resetFocus();
  }, [gradeId, resetFocus]);

  const unpaid = months?.unpaid ?? [];
  const selectedMonths = useMemo(() => unpaid.slice(0, monthsCount), [unpaid, monthsCount]);
  // N-15: the first month may be prorated; the preview must match what is charged.
  const firstMonthOverrides = useMemo(() => {
    if (!price || !status?.startMonth || status.startMonthRatioBp == null || status.startMonthRatioBp >= 10000) return {};
    const step = Number(settings['collection.prorateRounding'] ?? 100);
    return { [status.startMonth]: proratedAmountCents(price.subscription, status.startMonthRatioBp, step) };
  }, [price, status?.startMonth, status?.startMonthRatioBp, settings]);
  const charges = useMemo(() => {
    if (!price) return [];
    const list = subscriptionCharges(
      price.subscription,
      selectedMonths,
      exemptionEnabled ? (exemptions ?? []) : [],
      firstMonthOverrides,
    );
    // A month that already carries money shows only what is still owed, so the
    // estimate equals the amount that will be recorded.
    const paid = status?.paidByMonth ?? {};
    return list.map((charge) => ({ ...charge, amount: Math.max(0, charge.amount - (paid[charge.month] ?? 0)) }));
  }, [price, selectedMonths, exemptions, exemptionEnabled, firstMonthOverrides, status?.paidByMonth]);
  const estimated = useMemo(() => {
    if (!price) return 0;
    if (mode === 'per_session') return price.session * sessionsCount;
    return charges.reduce((acc, charge) => acc + charge.amount, 0);
  }, [price, mode, sessionsCount, charges]);
  const discounted = charges.filter((charge) => charge.percent > 0);

  const state = status?.state ?? null;
  // N-12: the start month can be paid in advance while the student is `not_due`.
  const canRegister = Boolean(student && status && state !== 'paid' && state !== 'exempt' && canPay);
  const canAdvance = Boolean(student && status && state === 'paid' && canPay && unpaid.length > 0);
  const statusMeta = state ? STATE_META[state] : null;

  const lookup = async (value = code) => {
    setLookupError(null);
    if (!value.trim()) return;
    // Scanning a code before choosing the class resolves the student's own class,
    // so collection keeps the «امسح وامشِ» flow (the price still comes from it).
    if (!gradeId) {
      try {
        const detail = await invoke<StudentDetail>('students.get', { code: Number(value) });
        setGradeId(String(detail.gradeId));
        setStudent(detail);
        setCode(String(detail.code));
        setMonthsCount(1);
        setSessionsCount(1);
        setLastReceipt(null);
        toast('info', `تم اختيار صف الطالب: ${detail.gradeName}`);
      } catch (err) {
        setStudent(null);
        setLookupError(errorText(err));
      }
      return;
    }
    try {
      // Codes repeat per grade, so the lookup carries the selected grade.
      const detail = await invoke<StudentDetail>('students.get', { code: Number(value), gradeId: Number(gradeId) });
      if (detail.gradeId !== Number(gradeId)) {
        setStudent(null);
        setLookupError('الطالب مش من الصف المختار');
        return;
      }
      setStudent(detail);
      setMonthsCount(1);
      setSessionsCount(1);
      setLastReceipt(null);
      setCode(String(detail.code));
    } catch (err) {
      setStudent(null);
      // The code exists in another grade: the collection wording is clearer
      // than the generic «الكود غير موجود».
      setLookupError((err as { code?: string })?.code === 'NOT_FOUND' ? 'الطالب مش من الصف المختار' : errorText(err));
    }
  };

  const submitCode = () => {
    if (busy) return;
    if (student && String(student.code) === code.trim()) {
      if (canRegister) void register();
      return;
    }
    void lookup();
  };

  const register = async (advance = false) => {
    if (!student || busy) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        studentId: student.id,
        // N-04: one request id per attempt, so a double Enter cannot pay twice.
        requestId: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      };
      if (mode === 'per_session') payload.sessions = sessionsCount;
      else payload.months = Math.max(1, selectedMonths.length);
      if (advance) payload.advance = true;
      const result = await invoke<PayResult>('payments.register', payload);
      playTone('success');
      setLastReceipt(result);
      setStudent(null);
      setCode('');
      setLookupError(null);
      reloadRoster();
      reloadRecent();
      reloadMonths();
      reloadStatus();
      toast('success', `تم تسجيل الدفعة — إيصال #${result.receiptNo}`);
      resetFocus();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const selectStudent = async (row: StudentListItem) => {
    setCode(String(row.code));
    setLookupError(null);
    try {
      const detail = await invoke<StudentDetail>('students.get', { id: row.id });
      setStudent(detail);
      setMonthsCount(1);
      setSessionsCount(1);
      setLastReceipt(null);
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const openHandout = (action: HandoutAction) => {
    if (!student) return;
    setHandoutStudent({
      id: student.id,
      name: student.name,
      code: student.code,
      gradeId: student.gradeId,
      gradeName: student.gradeName,
      action,
    });
    setShowOps(false);
  };

  return (
    <>
      <PageHeader
        subtitle="تحصيل الاشتراكات والمستحقات"
        actions={
          <div className="w-[230px]">
            <Select
              value={gradeId}
              onChange={(e) => {
                setGradeId(e.target.value);
                setStudent(null);
                setCode('');
                setLookupError(null);
              }}
              options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))}
              placeholder="اختر الصف"
              aria-label="الصف"
            />
          </div>
        }
      />

      {!gradeId && (
        <Banner tone="warning" className="mb-3" icon={<AlertCircle size={16} />}>
اختر الصف أو اكتب كود الطالب ليُختار صفه تلقائيًا — السعر مرتبط بالصف.
        </Banner>
      )}

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[215px_minmax(0,1fr)_310px]">
        <div className="flex flex-col gap-3">
          <Card>
            <CardHeader title="إرشادات سريعة" />
            <GuideRow color="danger" icon={<AlertCircle size={16} />} title="متأخر عن الدفع" text="اضغط لتسجيل الدفع" />
            <GuideRow color="success" icon={<CheckCircle2 size={16} />} title="مدفوع" text="لا يمكن تسجيل دفع" />
            <GuideRow color="purple" icon={<Info size={16} />} title="معفي (أدمن فقط)" text="لا يمكن تسجيل دفع" />
          </Card>
          {canMoney && (
            <Card className="p-4">
              <div className="text-[11px] font-semibold text-ink-muted">سعر الصف</div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xs text-ink-body">اشتراك شهري</span>
                <b className="num text-sm text-ink-strong">{formatMoney(price?.subscription ?? 0)}</b>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xs text-ink-body">سعر الحصة</span>
                <b className="num text-sm text-ink-strong">{formatMoney(price?.session ?? 0)}</b>
              </div>
            </Card>
          )}
          {lastReceipt && (
            <Card className="border-success-border bg-success-bg/40 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-success">
                <CheckCircle2 size={14} />
                آخر إيصال #{lastReceipt.receiptNo}
              </div>
              {canMoney && <div className="mt-1 text-lg font-extrabold text-success">{formatMoney(lastReceipt.amountCents)}</div>}
              <div className="text-[10px] text-ink-muted">{lastReceipt.months.map(monthLabel).join(' · ') || `${lastReceipt.sessionsCount} حصة`}</div>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Card className={`p-4 ${statusMeta?.color === 'danger' ? 'border-danger-border' : statusMeta?.color === 'warning' ? 'border-warning-border' : ''}`}>
            {student ? (
              <div className="animate-fade">
                <div className="flex items-start gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-neutral-bg text-ink-faint">
                    <UserRound size={30} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-extrabold text-ink-strong">{student.name}</h2>
                      <PaymentChip
                      state={
                        canMoney
                          ? (state ?? student.payment.state)
                          : ((status?.stateForSecretary as 'paid' | 'due' | 'late' | 'not_due' | undefined) ?? student.payment.stateForSecretary)
                      }
                    />
                    </div>
                    <div className="mt-1 text-[11px] text-ink-muted">
                      الكود: <b className="num text-ink-strong">{formatCode(student.code)}</b> · {student.gradeName ?? '—'} · {student.groupName ?? 'بدون مجموعة'}
                    </div>
                  </div>
                  {canMoney && state && state !== 'paid' && state !== 'exempt' && state !== 'not_due' && (
                    <div className="text-left">
                      <div className="text-[10px] text-ink-muted">المتبقي</div>
                      <div className="num text-lg font-extrabold text-danger">{formatMoney(status?.amountDueCents ?? 0)}</div>
                    </div>
                  )}
                </div>
                {statusMeta && (
                  <div
                    className={`mt-3 flex items-center gap-2 rounded-[9px] border px-3 py-2 text-[11px] font-semibold ${
                      statusMeta.color === 'danger'
                        ? 'border-danger-border bg-danger-bg text-danger'
                        : statusMeta.color === 'warning'
                          ? 'border-warning-border bg-warning-bg text-warning'
                          : statusMeta.color === 'purple'
                            ? 'border-purple-border bg-purple-bg text-purple'
                            : statusMeta.color === 'info'
                              ? 'border-primary-100 bg-info-bg text-primary-700'
                              : 'border-success-border bg-success-bg text-success'
                    }`}
                  >
                    {statusMeta.icon}
                    {canMoney ? statusMeta.label : state === 'late' ? 'متأخر — اضغط لتسجيل الدفع' : statusMeta.label}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-[112px] flex-col items-center justify-center gap-1 text-center">
                <Users size={28} className="text-ink-faint" />
                <div className="text-xs font-semibold text-ink-body">اكتب كود الطالب أو امسحه</div>
                <div className="text-[10px] text-ink-muted">سيظهر كارت الطالب وحالة الدفع هنا</div>
              </div>
            )}
          </Card>

          <div className="flex items-start gap-2.5">
            <div className="flex-1">
              <BigCodeInput
                ref={inputRef}
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setLookupError(null);
                }}
                onSubmit={submitCode}
                placeholder="اكتب كود الطالب..."
                error={Boolean(lookupError)}
                hint={lookupError ?? (gradeId ? 'اضغط Enter بعد إدخال الكود' : 'اكتب الكود ليُختار صف الطالب تلقائيًا')}
                autoFocus
              />
            </div>
            <div className="flex w-[170px] flex-col gap-1.5">
                              <Button
                size="xl"
                className="h-code rounded-control"
                icon={<CreditCard size={22} />}
                onClick={() => (student ? void register() : submitCode())}
                loading={busy}
                disabled={!gradeId || busy || (student != null && !canRegister)}
              >
                تسجيل دفع
              </Button>
              <span className="text-center text-[10px] text-ink-muted">{mode === 'per_session' ? 'حسب عدد الحصص' : 'حسب عدد الأشهر'}</span>
            </div>
          </div>

          <div className="flex items-stretch gap-3">
            {/* The keypad sits directly under the code field (start/right) and
                the side panel under the pay button, as in the reference. */}
            {keypadEnabled && (
              <div className="flex flex-1 flex-col justify-center rounded-card border border-line bg-surface p-3 shadow-card">
                <Keypad
                  value={code}
                  onChange={(next) => {
                    setCode(next);
                    setLookupError(null);
                  }}
                  onSubmit={submitCode}
                  order={keypadOrder}
                />
              </div>
            )}
            <div className={`flex flex-col gap-2 ${keypadEnabled ? 'w-[310px] shrink-0' : 'flex-1'}`}>
              <Card className="flex-1 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-ink-body">{mode === 'per_session' ? 'عدد الحصص' : 'عدد الأشهر'}</span>
                  {mode === 'per_session' ? (
                    <Stepper value={sessionsCount} onChange={setSessionsCount} min={1} max={60} />
                  ) : (
                    <Stepper value={monthsCount} onChange={setMonthsCount} min={1} max={Math.max(1, unpaid.length || 1)} />
                  )}
                </div>
                {mode === 'monthly' && unpaid.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {unpaid.slice(0, 8).map((month, i) => (
                      <span
                        key={month}
                        className={`rounded-[6px] px-1.5 py-1 text-[10px] font-semibold ${
                          i < monthsCount ? 'bg-primary-50 text-primary-700' : 'bg-neutral-bg text-ink-muted'
                        }`}
                      >
                        {monthLabel(month)}
                      </span>
                    ))}
                  </div>
                )}
                {mode === 'monthly' && student && unpaid.length === 0 && <div className="text-[10px] text-success">كل الأشهر مسددة</div>}
                {canMoney && (
                  <div className="mt-2 flex items-center justify-between border-t border-line/60 pt-2">
                    <span className="text-[10px] text-ink-muted">الإجمالي المتوقع</span>
                    <b className="num text-sm text-primary-800">{formatMoney(estimated)}</b>
                  </div>
                )}
                {canMoney && discounted.length > 0 && (
                  <div className="mt-1 text-[10px] font-semibold text-purple">
                    إعفاء مطبق: {discounted.map((charge) => `${monthLabel(charge.month)} — ${charge.percent}%`).join(' · ')}
                  </div>
                )}
              </Card>

              {operationButtons && (
                <div className="flex flex-col gap-1.5" data-testid="collection-operation-buttons">
                  <Button
                    variant="secondary"
                    fullWidth
                    icon={<BookMarked size={14} className="text-warning" />}
                    disabled={!student || !canHandout}
                    onClick={() => openHandout('reserve')}
                  >
                    حجز مذكرة
                  </Button>
                  <Button
                    variant="secondary"
                    fullWidth
                    icon={<Wallet size={14} className="text-purple" />}
                    disabled={!student || !canHandout}
                    onClick={() => openHandout('pay')}
                  >
                    دفع مذكرة
                  </Button>
                </div>
              )}

              {!operationButtons && (
              <div className="relative">
                <Button
                  variant="secondary"
                  fullWidth
                  iconEnd={<ChevronDown size={14} />}
                  onClick={() => setShowOps((v) => !v)}
                  disabled={!student}
                  aria-haspopup="menu"
                  aria-expanded={showOps}
                >
                  عمليات أخرى
                </Button>
                {showOps && student && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setShowOps(false)} />
                    <div className="absolute start-0 top-11 z-40 w-full overflow-hidden rounded-[10px] border border-line bg-surface py-1 shadow-popup">
                      {canHandout && (
                        <>
                          <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-right text-[11px] text-ink-body hover:bg-primary-50" onClick={() => openHandout('reserve')}>
                            <BookMarked size={14} className="text-warning" />
                            حجز مذكرة
                          </button>
                          <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-right text-[11px] text-ink-body hover:bg-primary-50" onClick={() => openHandout('pay')}>
                            <Wallet size={14} className="text-purple" />
                            دفع مذكرة
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
              )}

              {student && status && (
                <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[10px] leading-5 text-primary-700">
                  {status.state === 'not_due'
                    ? `غير مستحق بعد — يبدأ الاشتراك ${monthLabel(status.startMonth ?? status.periodMonth)}، ويمكن دفعه مقدمًا.`
                    : status.state === 'paid'
                      ? 'الاشتراك مسدد — لا يمكن تسجيل دفع جديد لنفس الشهر.'
                      : status.state === 'exempt'
                        ? 'الطالب معفي من الاشتراك حسب الإعفاء المسجل.'
                        : `المستحق الحالي: ${monthLabel(status.periodMonth)}`}
                  {(status.arrearsMonths ?? 0) > 0 && (
                    <div className="mt-1 font-bold text-danger">
                      متأخرات: {(status.arrears ?? []).map(monthLabel).join(' · ')}
                    </div>
                  )}
                </div>
              )}
              {canAdvance && (
                <Button variant="secondary" fullWidth disabled={busy} onClick={() => void register(true)}>
                  دفع الشهر القادم مقدمًا
                </Button>
              )}
              {!canMoney && <div className="text-center text-[10px] text-ink-muted">سيتم تسجيل المبلغ تلقائيًا حسب سعر الصف</div>}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h3 className="text-sm font-bold text-ink-strong">طلاب الصف</h3>
              <Chip color="primary" size="sm">{roster?.total ?? 0}</Chip>
            </div>
            <div className="p-3">
              <div className="relative">
                <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="ابحث عن طالب..."
                  className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                />
              </div>
            </div>
            <div className="max-h-[330px] overflow-y-auto">
              {(roster?.items ?? []).map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => void selectStudent(row)}
                  className={`flex w-full items-center justify-between gap-2 border-b border-line/50 px-4 py-2.5 text-right hover:bg-primary-50/40 ${
                    student?.id === row.id ? 'bg-primary-50/60' : ''
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-ink-body">{row.name}</span>
                    <span className="num block text-[9px] text-ink-faint">({formatCode(row.code)})</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${row.payment.state === 'paid' ? 'bg-success' : row.payment.state === 'due' ? 'bg-warning' : 'bg-danger'}`} />
                    <PaymentChip state={row.payment.state} size="sm" />
                  </span>
                </button>
              ))}
              {(roster?.items ?? []).length === 0 && <EmptyState title="لا يوجد طلاب" description={gradeId ? 'لا يوجد طلاب مطابقون' : 'اختر الصف لعرض الطلاب'} />}
            </div>
          </Card>

          <Card>
            <CardHeader title="آخر عمليات التحصيل" icon={<ReceiptText size={15} className="text-primary-700" />} />
            {(recent ?? []).map((op) => (
              <div key={`${op.recordType}-${op.id}`} className="flex items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-[10px] last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-semibold text-ink-body">{op.studentName}</div>
                  <div className="num text-[9px] text-ink-faint">({op.studentCode}) · {formatTime12(op.at)}</div>
                </div>
                <Chip size="sm" color={op.status === 'cancelled' ? 'danger' : op.operationType === 'subscription' ? 'success' : 'purple'}>
                  {op.status === 'cancelled' ? 'ملغي' : op.operationType === 'subscription' ? 'اشتراك' : 'مذكرة'}
                </Chip>
              </div>
            ))}
            {(recent ?? []).length === 0 && <div className="px-3 py-5 text-center text-[10px] text-ink-muted">لا توجد عمليات بعد</div>}
          </Card>
        </div>
      </div>

      <HandoutDialog
        open={handoutStudent != null}
        student={handoutStudent}
        initialAction={handoutStudent?.action}
        onClose={() => {
          setHandoutStudent(null);
          resetFocus();
        }}
        onDone={() => {
          reloadRoster();
          reloadRecent();
        }}
      />
    </>
  );
}

function GuideRow({ color, icon, title, text }: { color: 'danger' | 'success' | 'purple'; icon: React.ReactNode; title: string; text: string }) {
  const styles = {
    danger: 'bg-danger-bg text-danger',
    success: 'bg-success-bg text-success',
    purple: 'bg-purple-bg text-purple',
  };
  return (
    <div className="flex items-center gap-2 border-b border-line/50 px-3 py-2.5 last:border-0">
      <span className={`flex h-8 w-8 items-center justify-center rounded-full ${styles[color]}`}>{icon}</span>
      <div>
        <div className="text-[11px] font-bold text-ink-strong">{title}</div>
        <div className="text-[10px] text-ink-muted">{text}</div>
      </div>
    </div>
  );
}
