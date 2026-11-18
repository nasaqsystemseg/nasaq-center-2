import { useEffect, useMemo, useState } from 'react';
import { BookMarked, CheckCircle2, PackageCheck, Wallet } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Select, Input } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatMoney, parseMoneyToCents } from '@/lib/format';
import type { HandoutRow } from '@shared/types';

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
  const toast = useAppStore((s) => s.toast);
  const canMoney = usePerm('money_view');
  const canCustom = usePerm('custom_amount');

  const { data: handouts } = useQuery<HandoutRow[]>('handouts.list', { includeInactive: false }, [open]);

  useEffect(() => {
    if (!open) return;
    setAction(initialAction);
    setHandoutId('');
    setCustomAmount('');
    setError(null);
    setDone(false);
  }, [open, initialAction, student?.id]);

  const available = useMemo(
    () => (handouts ?? []).filter((h) => !student?.gradeId || h.gradeId === student.gradeId),
    [handouts, student?.gradeId],
  );
  const selected = available.find((h) => h.id === Number(handoutId));
  const amount = customAmount.trim() ? parseMoneyToCents(customAmount) : selected?.priceCents ?? 0;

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
      toast('success', ACTION_META[action].verb);
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  if (!student) return null;
  const meta = ACTION_META[action];

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={done ? meta.verb : meta.title}
      confirmLabel={done ? 'تم' : meta.label}
      onConfirm={done ? onClose : () => void submit()}
      loading={loading}
      confirmDisabled={done || !selected}
      width={520}
    >
      <div className="mb-4 flex items-center justify-between rounded-[11px] border border-line bg-app/60 px-3 py-2.5">
        <div>
          <div className="text-sm font-bold text-ink-strong">{student.name}</div>
          <div className="mt-0.5 text-[11px] text-ink-muted">{student.gradeName ?? '—'} · كود {student.code}</div>
        </div>
        <BookMarked size={20} className="text-primary-700" />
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

          {action === 'pay' && canMoney && selected && (
            <div className="flex items-center justify-between rounded-[11px] border border-primary-100 bg-primary-50/60 px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-primary-800">
                <Wallet size={15} />
                المبلغ
              </span>
              <span className="text-lg font-extrabold text-primary-800">{formatMoney(amount ?? selected.priceCents)}</span>
            </div>
          )}
          {action === 'pay' && canCustom && (
            <Input
              label="مبلغ مخصص (اختياري)"
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value)}
              placeholder="اتركه فارغًا لسعر المذكرة"
              dir="ltr"
              className="text-left"
            />
          )}
          {error && <Banner tone="danger">{error}</Banner>}
        </div>
      )}
    </Popup>
  );
}
