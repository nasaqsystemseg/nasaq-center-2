import { useEffect, useMemo, useState } from 'react';
import { BookMarked, CheckCircle2, PackageCheck, Wallet, XCircle } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Select, Input } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { Chip } from '@/components/ui/chip';
import { ReasonPopup } from '@/components/common/ReasonPopup';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatMoney, parseMoneyToCents } from '@/lib/format';
import type { HandoutRow } from '@shared/types';
import type { DepositType, ReservationMode } from '@shared/domain/handoutDeposit';

export interface HandoutTarget {
  id: number;
  name: string;
  code: number;
  gradeId: number | null;
  gradeName?: string | null;
}

type Action = 'reserve' | 'pay' | 'deliver';

const ACTION_META: Record<Action, { title: string; label: string; verb: string }> = {
  reserve: { title: 'حجز مذكرة', label: 'حجز المذكرة', verb: 'تم حجز المذكرة' },
  pay: { title: 'دفع مذكرة', label: 'تسجيل الدفع', verb: 'تم تسجيل دفع المذكرة' },
  deliver: { title: 'تسليم مذكرة', label: 'تسليم المذكرة', verb: 'تم تسليم المذكرة' },
};

/**
 * Static channel map: the reachability contract requires every IPC channel to
 * appear as a literal in the renderer, so the action buttons cannot build the
 * channel name dynamically.
 */
const ACTION_CHANNEL: Record<Action, 'handouts.reserve' | 'handouts.pay' | 'handouts.deliver'> = {
  reserve: 'handouts.reserve',
  pay: 'handouts.pay',
  deliver: 'handouts.deliver',
};

interface ModeInfo {
  mode: ReservationMode;
  depositType: DepositType | null;
  depositPercent: number | null;
  depositFixedCents: number | null;
}

interface StateInfo {
  state: 'none' | 'reserved' | 'paid' | 'delivered';
  mode: ReservationMode;
  priceCents: number;
  paidCents: number;
  remainingCents: number;
  depositCents: number;
}

const STATE_LABEL = {
  none: { label: 'لم يحجز', color: 'neutral' as const },
  reserved: { label: 'محجوز', color: 'warning' as const },
  paid: { label: 'مدفوع', color: 'success' as const },
  delivered: { label: 'تم التسليم', color: 'primary' as const },
};

export function HandoutDialog({
  open,
  onClose,
  student,
  initialAction = 'reserve',
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  student: HandoutTarget | null;
  initialAction?: Action;
  onDone?: () => void;
}) {
  const [action, setAction] = useState<Action>(initialAction);
  const [handoutId, setHandoutId] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const toast = useAppStore((s) => s.toast);
  const canMoney = usePerm('money_view');
  const canCustom = usePerm('custom_amount');
  const canCancel = usePerm('payments.cancel');

  const { data: handouts } = useQuery<HandoutRow[]>('handouts.list', { includeInactive: false }, [open]);
  const { data: modeInfo } = useQuery<ModeInfo>('handouts.mode', undefined, [open]);
  const { data: stateInfo, reload: reloadState } = useQuery<StateInfo>(
    'handouts.state',
    { studentId: student?.id ?? 0, handoutId: Number(handoutId) || 0 },
    [open, student?.id, handoutId],
    open && !!student && Number(handoutId) > 0,
  );

  useEffect(() => {
    if (!open) return;
    setAction(initialAction);
    setHandoutId('');
    setCustomAmount('');
    setError(null);
    setDone(false);
    setCancelOpen(false);
  }, [open, initialAction, student?.id]);

  const available = useMemo(
    () => (handouts ?? []).filter((h) => !student?.gradeId || h.gradeId === student.gradeId),
    [handouts, student?.gradeId],
  );
  const selected = available.find((h) => h.id === Number(handoutId));
  const mode = modeInfo?.mode ?? 'none';
  const remaining = stateInfo?.remainingCents ?? selected?.priceCents ?? 0;
  const amount = customAmount.trim() ? parseMoneyToCents(customAmount) : remaining;

  const reserveLabel = mode === 'full' ? 'حجز ودفع كامل' : mode === 'deposit' ? 'حجز بعربون' : 'حجز المذكرة';

  const submit = async () => {
    if (!student || !selected) return setError('اختر المذكرة أولًا');
    if (action === 'pay' && canCustom && customAmount.trim() && amount == null) return setError('المبلغ المكتوب غير صحيح');
    setLoading(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { studentId: student.id, handoutId: selected.id };
      if (action === 'pay' && canCustom && customAmount.trim() && amount != null) payload.customAmountCents = amount;
      await invoke(ACTION_CHANNEL[action], payload);
      setDone(true);
      toast('success', action === 'reserve' && mode === 'full' ? 'تم حجز المذكرة ودفع كامل السعر' : ACTION_META[action].verb);
      reloadState();
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const cancelReservation = async (reason: string) => {
    if (!student || !selected) return;
    setCancelBusy(true);
    try {
      await invoke('handouts.cancel', { studentId: student.id, handoutId: selected.id, reason });
      toast('success', 'تم إلغاء الحجز');
      setCancelOpen(false);
      reloadState();
      onDone?.();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setCancelOpen(false);
    } finally {
      setCancelBusy(false);
    }
  };

  if (!student) return null;
  const meta = ACTION_META[action];
  const title = done ? meta.verb : action === 'reserve' ? reserveLabel : meta.title;
  const confirmLabel = done ? 'تم' : action === 'reserve' ? reserveLabel : meta.label;
  const stateMeta = stateInfo ? STATE_LABEL[stateInfo.state] : null;

  return (
    <>
      <Popup
        open={open}
        onClose={onClose}
        title={title}
        confirmLabel={confirmLabel}
        onConfirm={done ? onClose : () => void submit()}
        loading={loading}
        confirmDisabled={!done && !selected}
        width={520}
      >
        <div className="mb-4 flex items-center justify-between rounded-[11px] border border-line bg-app/60 px-3 py-2.5">
          <div>
            <div className="text-sm font-bold text-ink-strong">{student.name}</div>
            <div className="mt-0.5 text-[11px] text-ink-muted">{student.gradeName ?? '—'} · كود {formatCode(student.code)}</div>
          </div>
          {stateMeta ? <Chip color={stateMeta.color} size="sm">{stateMeta.label}</Chip> : <BookMarked size={20} className="text-primary-700" />}
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success-bg text-success">
              <CheckCircle2 size={34} />
            </div>
            <div className="text-base font-bold text-ink-strong">{meta.verb}</div>
            <div className="text-xs text-ink-muted">{selected?.name}</div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              {(['reserve', 'pay', 'deliver'] as Action[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setAction(key);
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-[9px] border px-2 py-2 text-[11px] font-semibold ${
                    action === key ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-ink-muted'
                  }`}
                >
                  {key === 'reserve' ? <BookMarked size={14} /> : key === 'pay' ? <Wallet size={14} /> : <PackageCheck size={14} />}
                  {key === 'reserve' ? 'حجز' : key === 'pay' ? 'دفع' : 'تسليم'}
                </button>
              ))}
            </div>

            <Select
              label="المذكرة"
              value={handoutId}
              onChange={(e) => setHandoutId(e.target.value)}
              placeholder="اختر المذكرة"
              options={available.map((h) => ({
                value: h.id,
                label: `${h.name} — ${h.categoryName}${canMoney ? ` · ${formatMoney(h.priceCents)}` : ''}`,
              }))}
            />
            {available.length === 0 && <Banner tone="warning">لا توجد مذكرات متاحة لهذا الصف. أضف مذكرة من شاشة المذكرات.</Banner>}

            {action === 'reserve' && canMoney && selected && mode === 'deposit' && (
              <div className="rounded-[11px] border border-warning-border bg-warning-bg/50 px-3 py-2.5 text-[11px] leading-5 text-warning">
                يُحصَّل عربون <b className="num">{formatMoney(stateInfo?.depositCents ?? 0)}</b> الآن، ويتبقى{' '}
                <b className="num">{formatMoney(Math.max(0, selected.priceCents - (stateInfo?.depositCents ?? 0)))}</b> عند الدفع.
              </div>
            )}
            {action === 'reserve' && canMoney && selected && mode === 'full' && (
              <div className="rounded-[11px] border border-primary-100 bg-primary-50/60 px-3 py-2.5 text-[11px] leading-5 text-primary-800">
                نمط الحجز «دفع كامل»: سيُحصَّل كامل السعر <b className="num">{formatMoney(selected.priceCents)}</b> مع الحجز.
              </div>
            )}

            {action === 'pay' && canMoney && selected && (
              <div className="flex flex-col gap-1.5 rounded-[11px] border border-primary-100 bg-primary-50/60 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-primary-800">
                    <Wallet size={15} />
                    المتبقي
                  </span>
                  <span className="text-lg font-extrabold text-primary-800 num">{formatMoney(amount ?? remaining)}</span>
                </div>
                {(stateInfo?.paidCents ?? 0) > 0 && (
                  <div className="text-[10px] text-primary-700">
                    المدفوع سابقًا <span className="num">{formatMoney(stateInfo?.paidCents ?? 0)}</span> من{' '}
                    <span className="num">{formatMoney(stateInfo?.priceCents ?? selected.priceCents)}</span>
                  </div>
                )}
              </div>
            )}
            {action === 'pay' && canCustom && (
              <Input
                label="مبلغ مخصص (اختياري)"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="اتركه فارغًا لسداد المتبقي"
                dir="ltr"
                className="text-left"
              />
            )}
            {error && <Banner tone="danger">{error}</Banner>}
            {canCancel && stateInfo && stateInfo.state !== 'none' && stateInfo.state !== 'delivered' && (
              <button
                type="button"
                data-testid="handout-cancel"
                className="flex items-center justify-center gap-1.5 rounded-[9px] border border-danger-border px-3 py-2 text-[11px] font-semibold text-danger hover:bg-danger-bg"
                onClick={() => setCancelOpen(true)}
              >
                <XCircle size={14} />
                إلغاء الحجز
              </button>
            )}
          </div>
        )}
      </Popup>

      <ReasonPopup
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="إلغاء حجز المذكرة"
        label="سبب الإلغاء"
        confirmLabel="إلغاء الحجز"
        hint="يُلغى الحجز وأي عربون مدفوع، ولا يُحذف أي سجل."
        loading={cancelBusy}
        onConfirm={(reason) => void cancelReservation(reason)}
      />
    </>
  );
}
