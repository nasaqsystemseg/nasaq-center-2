import { useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Clock3, Search, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Popup } from '@/components/ui/popup';
import { Banner } from '@/components/ui/feedback';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatTime12 } from '@/lib/format';
import type { AttendanceRow, StudentListItem } from '@shared/types';

const STATUS_LABEL = { present: 'حضر', absent: 'غاب', late: 'متأخر' } as const;
const STATUS_COLOR = { present: 'success', absent: 'danger', late: 'warning' } as const;

/**
 * Per-registration edit actions for a finished (or running) session.
 * Status changes go through `attendance.update`; cancellation is admin-only,
 * requires a reason and never deletes the row.
 */
export function EditAttendanceDialog({
  row,
  open,
  onClose,
  onChanged,
  allowLate,
}: {
  row: AttendanceRow | null;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  allowLate: boolean;
}) {
  const toast = useAppStore((s) => s.toast);
  const isAdmin = useAppStore((s) => s.bootstrap?.user?.role === 'admin');
  const [busy, setBusy] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) {
      setReasonOpen(false);
      setReason('');
    }
  }, [open, row?.id]);

  const change = async (status: 'present' | 'absent' | 'late') => {
    if (!row) return;
    setBusy(true);
    try {
      await invoke('attendance.update', { id: row.id, status, reason: 'تعديل الحالة من شاشة الحضور' });
      toast('success', `تم تحديث حالة ${row.name} إلى «${STATUS_LABEL[status]}»`);
      onChanged();
      onClose();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!row) return;
    if (reason.trim().length < 3) {
      toast('warning', 'اكتب سبب إلغاء التسجيل');
      return;
    }
    setBusy(true);
    try {
      await invoke('attendance.cancel', { id: row.id, reason: reason.trim() });
      toast('success', 'تم إلغاء التسجيل — يمكن تسجيل الطالب من جديد');
      onChanged();
      onClose();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popup
      open={open && row != null}
      onClose={onClose}
      title="إجراءات التسجيل"
      cancelLabel="إغلاق"
      width={430}
    >
      {row && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 rounded-[9px] bg-neutral-bg/60 px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-ink-strong">{row.name}</div>
              <div className="num text-[10px] text-ink-muted">
                كود {formatCode(row.code)} · {row.recordedAt ? formatTime12(row.recordedAt) : '—'}
              </div>
            </div>
            <Chip color={STATUS_COLOR[row.status]} size="sm">
              {STATUS_LABEL[row.status]}
            </Chip>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Button
              variant={row.status === 'present' ? 'success' : 'secondary'}
              size="sm"
              icon={<CheckCircle2 size={14} />}
              disabled={busy || row.status === 'present'}
              onClick={() => void change('present')}
            >
              حاضر
            </Button>
            <Button
              variant={row.status === 'absent' ? 'danger' : 'secondary'}
              size="sm"
              icon={<XCircle size={14} />}
              disabled={busy || row.status === 'absent'}
              onClick={() => void change('absent')}
            >
              غائب
            </Button>
            <Button
              variant={row.status === 'late' ? 'warning' : 'secondary'}
              size="sm"
              icon={<Clock3 size={14} />}
              disabled={busy || !allowLate || row.status === 'late'}
              title={allowLate ? undefined : 'تسجيل «متأخر» مقفول من الإعدادات'}
              onClick={() => void change('late')}
            >
              متأخر
            </Button>
          </div>

          <Banner tone="info">كل تعديل يُسجل باسمك والوقت ويظهر في سجل التعديلات.</Banner>

          {isAdmin && !reasonOpen && (
            <Button
              variant="danger"
              size="sm"
              icon={<Ban size={14} />}
              disabled={busy}
              onClick={() => setReasonOpen(true)}
            >
              إلغاء التسجيل
            </Button>
          )}

          {isAdmin && reasonOpen && (
            <div className="flex flex-col gap-2 rounded-[9px] border border-danger-border bg-danger-bg/40 p-3">
              <div className="text-[11px] font-semibold text-danger">
                إلغاء التسجيل لا يحذفه — يبقى في السجل بسبب الإلغاء ومن قام به.
              </div>
              <Textarea
                data-testid="attendance-cancel-reason"
                label="سبب الإلغاء *"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: سُجل بالخطأ"
              />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setReasonOpen(false)}>
                  رجوع
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  loading={busy}
                  data-testid="attendance-cancel-confirm"
                  onClick={() => void cancel()}
                >
                  تأكيد الإلغاء
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Popup>
  );
}

/**
 * Adds a missing registration to a finished/running session. Students can be
 * found by code or by name (when the user may browse the students page).
 */
export function AddAttendanceDialog({
  sessionId,
  open,
  onClose,
  onAdded,
}: {
  sessionId: number | null;
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const toast = useAppStore((s) => s.toast);
  const canSearch = usePerm('page.students');
  const canMakeup = usePerm('attendance.makeup');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<StudentListItem | null>(null);
  const [type, setType] = useState<'present' | 'makeup'>('present');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setQ('');
      setSelected(null);
      setType('present');
    }
  }, [open]);

  const searchEnabled = open && canSearch && q.trim().length >= 2;
  const { data } = useQuery<{ items: StudentListItem[] }>(
    'students.list',
    { q, pageSize: 8, status: 'active' },
    [q, open],
    searchEnabled,
  );
  const results = useMemo(() => (selected ? [] : data?.items ?? []), [data, selected]);
  const typedCode = /^\d{3,}$/.test(q.trim()) ? Number(q.trim()) : null;

  const submit = async () => {
    const code = selected?.code ?? typedCode;
    if (!sessionId || !code) {
      toast('warning', 'اختر طالبًا أو اكتب كودًا صحيحًا');
      return;
    }
    if (type === 'makeup' && !canMakeup) {
      toast('warning', 'لا تملك صلاحية تسجيل التعويض');
      return;
    }
    setBusy(true);
    try {
      await invoke('attendance.add', {
        sessionId,
        code,
        status: 'present',
        type: type === 'makeup' ? 'makeup' : 'regular',
        reason: 'إضافة تسجيل بعد نهاية الحصة',
      });
      toast('success', `تمت إضافة تسجيل ${selected?.name ?? `الطالب ${code}`}`);
      onAdded();
      onClose();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popup
      open={open}
      onClose={onClose}
      title="إضافة تسجيل"
      confirmLabel="إضافة التسجيل"
      confirmTestId="attendance-add-confirm"
      confirmDisabled={busy || (!selected && !typedCode)}
      onConfirm={() => void submit()}
      loading={busy}
      width={470}
    >
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <Input
            data-testid="attendance-add-search"
            label={canSearch ? 'ابحث بالاسم أو الكود' : 'كود الطالب'}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSelected(null);
            }}
            placeholder={canSearch ? 'اسم الطالب أو كوده...' : 'مثال: 1001'}
            className="pe-9"
            autoFocus
          />
        </div>

        {selected && (
          <div className="flex items-center justify-between gap-2 rounded-[9px] border border-primary-600/30 bg-primary-50/50 px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-ink-strong">{selected.name}</div>
              <div className="num text-[10px] text-ink-muted">
                كود {formatCode(selected.code)} · {selected.gradeName ?? '—'}
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
              تغيير
            </Button>
          </div>
        )}

        {!selected && results.length > 0 && (
          <div className="max-h-[220px] overflow-y-auto rounded-[9px] border border-line">
            {results.map((student) => (
              <button
                key={student.id}
                type="button"
                onClick={() => setSelected(student)}
                className="flex w-full items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-right last:border-0 hover:bg-primary-50/50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-ink-body">{student.name}</span>
                  <span className="block text-[10px] text-ink-muted">{student.gradeName ?? '—'}</span>
                </span>
                <span className="num shrink-0 text-[10px] font-bold text-ink-muted">{formatCode(student.code)}</span>
              </button>
            ))}
          </div>
        )}

        {!selected && canSearch && q.trim().length >= 2 && results.length === 0 && (
          <div className="rounded-[9px] bg-neutral-bg/60 px-3 py-2 text-center text-[11px] text-ink-muted">
            لا يوجد طالب مطابق — أو اكتب الكود ثم أضف التسجيل.
          </div>
        )}

        <Select
          data-testid="attendance-add-type"
          label="نوع التسجيل"
          value={type}
          onChange={(e) => setType(e.target.value as 'present' | 'makeup')}
          options={[
            { value: 'present', label: 'حضور عادي' },
            ...(canMakeup ? [{ value: 'makeup', label: 'تعويض' }] : []),
          ]}
        />

        <Banner tone="info">التسجيل المضاف بعد نهاية الحصة يُسجل في سجل التعديلات باسمك.</Banner>
      </div>
    </Popup>
  );
}

/** Admin-only cancellation with a mandatory reason, used by the archive quick action. */
export function CancelAttendanceDialog({
  rows,
  open,
  onClose,
  onChanged,
}: {
  rows: AttendanceRow[];
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useAppStore((s) => s.toast);
  const [id, setId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const active = useMemo(() => rows.filter((r) => !r.cancelledAt), [rows]);

  useEffect(() => {
    if (open) {
      setId('');
      setReason('');
    }
  }, [open]);

  const submit = async () => {
    if (!id) {
      toast('warning', 'اختر التسجيل المطلوب إلغاؤه');
      return;
    }
    if (reason.trim().length < 3) {
      toast('warning', 'اكتب سبب الإلغاء');
      return;
    }
    setBusy(true);
    try {
      await invoke('attendance.cancel', { id: Number(id), reason: reason.trim() });
      toast('success', 'تم إلغاء التسجيل');
      onChanged();
      onClose();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popup
      open={open}
      onClose={onClose}
      title="إلغاء تسجيل"
      confirmLabel="تأكيد الإلغاء"
      danger
      confirmTestId="attendance-cancel-confirm"
      confirmDisabled={busy || !id || reason.trim().length < 3}
      onConfirm={() => void submit()}
      loading={busy}
      width={460}
    >
      <div className="flex flex-col gap-3">
        <Banner tone="warning">
          لا حذف نهائي: يبقى التسجيل في السجل بحالة «ملغي» مع السبب ومن قام به.
        </Banner>
        <Select
          data-testid="attendance-cancel-row"
          label="التسجيل"
          value={id}
          onChange={(e) => setId(e.target.value)}
          options={active.map((row) => ({ value: String(row.id), label: `${row.name} (${formatCode(row.code)})` }))}
          placeholder={active.length === 0 ? 'لا توجد تسجيلات نشطة' : 'اختر التسجيل'}
        />
        <Textarea
          data-testid="attendance-cancel-reason"
          label="سبب الإلغاء *"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="مثال: سُجل بالخطأ"
        />
      </div>
    </Popup>
  );
}
