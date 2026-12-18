import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookMarked,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  PencilLine,
  Phone,
  ShieldCheck,
  User,
  Wallet,
  Archive,
} from 'lucide-react';
import { SidePanel } from '@/components/ui/side-panel';
import { Tabs } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, ProgressRing, Skeleton } from '@/components/ui/feedback';
import { BarChartBox } from '@/components/ui/charts';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatDateShort, formatDateTime, formatMoney, monthLabel, percent, scoreChipColor } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import type { Exemption, StudentDetail } from '@shared/types';
import { ReasonPopup } from '@/components/common/ReasonPopup';
import { ExemptionDialog } from '@/components/payments/ExemptionDialog';
import { StudentAvatar } from '@/components/students/StudentAvatar';

const TABS = [
  { key: 'data', label: 'البيانات', icon: <User size={16} /> },
  { key: 'attendance', label: 'الحضور', icon: <CalendarCheck size={16} /> },
  { key: 'payments', label: 'المدفوعات', icon: <CreditCard size={16} /> },
  { key: 'handouts', label: 'المذكرات', icon: <BookMarked size={16} /> },
  { key: 'exams', label: 'الدرجات', icon: <ClipboardList size={16} /> },
  { key: 'charts', label: 'الشارتات', icon: <BarChart3 size={16} /> },
];

const STATUS_CHIP = {
  active: { color: 'success' as const, label: 'نشط' },
  paused: { color: 'warning' as const, label: 'موقوف' },
  archived: { color: 'neutral' as const, label: 'مؤرشف' },
};

export function StudentPanel({
  studentId,
  open,
  onClose,
  onEdit,
  onPay,
  onArchive,
  onChanged,
  contextChip,
}: {
  studentId: number | null;
  open: boolean;
  onClose: () => void;
  /** Attendance screen: «حالة الطالب في هذه الحصة» above the tabs. */
  contextChip?: { color: 'success' | 'warning' | 'danger' | 'purple' | 'neutral' | 'primary'; label: string } | null;
  onEdit: (student: StudentDetail) => void;
  onPay: (student: StudentDetail) => void;
  onArchive: (student: StudentDetail) => void;
  onChanged?: () => void;
}) {
  const [tab, setTab] = useState('data');
  const [editingNotes, setEditingNotes] = useState(false);
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [cancelPaymentId, setCancelPaymentId] = useState<number | null>(null);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [exemptionOpen, setExemptionOpen] = useState(false);
  const [cancelExemptionId, setCancelExemptionId] = useState<number | null>(null);
  const [cancelExemptionOpen, setCancelExemptionOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const canMoney = usePerm('money_view');
  const canEdit = usePerm('students.edit');
  const canPay = usePerm('collection.register_payment');
  const canArchive = usePerm('students.archive');
  const canCancelPayment = usePerm('payments.cancel');
  const canManageExemptions = usePerm('exemptions.manage');
  const canViewExams = usePerm('page.exams');
  const canViewFollowups = usePerm('followups.view');
  const settings = useAppStore((s) => s.bootstrap?.settings ?? {});
  const exemptionEnabled = settings['collection.exemptionEnabled'] !== false;
  const toast = useAppStore((s) => s.toast);

  const { data, loading, error, reload } = useQuery<StudentDetail>(
    'students.get',
    { id: studentId ?? 0 },
    [studentId, open],
    Boolean(open && studentId),
  );
  const { data: exemptions, reload: reloadExemptions } = useQuery<Exemption[]>(
    'exemptions.list',
    { studentId: studentId ?? 0 },
    [studentId, open, tab],
    Boolean(open && studentId && canManageExemptions && exemptionEnabled && tab === 'payments'),
  );
  const { data: examHistory } = useQuery<StudentDetail['exams']>(
    'exams.studentHistory',
    { id: studentId ?? 0 },
    [studentId, open, tab],
    Boolean(open && studentId && canViewExams && tab === 'exams'),
  );
  const { data: dailyHistory } = useQuery<StudentDetail['exams']>(
    'followups.studentHistory',
    { id: studentId ?? 0, kind: 'daily' },
    [studentId, open, tab],
    Boolean(open && studentId && canViewFollowups && tab === 'exams'),
  );
  const { data: weeklyHistory } = useQuery<StudentDetail['exams']>(
    'followups.studentHistory',
    { id: studentId ?? 0, kind: 'weekly' },
    [studentId, open, tab],
    Boolean(open && studentId && canViewFollowups && tab === 'exams'),
  );
  const followupAverage = (rows: StudentDetail['exams'] | null | undefined): number | null =>
    rows && rows.length > 0 ? Math.round((rows.reduce((sum, row) => sum + row.percent, 0) / rows.length) * 10) / 10 : null;

  // `system.instantRefresh` OFF: panels reload only from the header button.
  const reloadAfterWrite = () => {
    if (settingBool('system.instantRefresh', true)) reload();
  };
  const reloadExemptionsAfterWrite = () => {
    if (settingBool('system.instantRefresh', true)) reloadExemptions();
  };

  useEffect(() => {
    if (open) {
      setTab('data');
      setEditingNotes(false);
    }
  }, [open, studentId]);

  useEffect(() => {
    if (data) setNotes(data.notes ?? '');
  }, [data]);

  const saveNotes = async () => {
    if (!data) return;
    setSavingNotes(true);
    try {
      await invoke('students.update', { id: data.id, notes: notes.trim() || null });
      toast('success', 'تم حفظ الملاحظات');
      setEditingNotes(false);
      reloadAfterWrite();
      onChanged?.();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setSavingNotes(false);
    }
  };

  const status = data ? STATUS_CHIP[data.status] : null;
  // The degrees tab lists exams only; follow-ups have their own log below it so
  // a student's daily/weekly record is never invisible to the owner.
  const examRows = (examHistory ?? data?.exams ?? []).filter((row) => row.kind === 'exam');

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      width={460}
      title={data?.name ?? 'بطاقة الطالب'}
      subtitle={data ? `كود: ${formatCode(data.code)} · ${data.gradeName ?? 'بدون صف'}${data.groupName ? ` · ${data.groupName}` : ''}` : 'جارٍ التحميل...'}
      headerExtra={status ? <Chip color={status.color}>{status.label}</Chip> : null}
    >
      {loading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-36" />
          <Skeleton className="h-24" />
        </div>
      )}
      {!loading && error && <ErrorState message={errorText(error)} onRetry={reload} />}
      {!loading && data && (
        <div className="-mt-2">
          {contextChip && (
            <div className="mb-3 flex" data-testid="panel-session-status">
              <Chip color={contextChip.color} size="sm">
                {contextChip.label}
              </Chip>
            </div>
          )}
          <Tabs items={TABS} value={tab} onChange={setTab} className="mb-4" />

          {tab === 'data' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <StudentAvatar studentId={data.id} photoPath={data.photoPath} name={data.name} size={56} testId="panel-photo-img" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-ink-strong">{data.name}</div>
                  <div className="num mt-0.5 text-[11px] text-ink-muted">كود {formatCode(data.code)}</div>
                </div>
              </div>
              <Card>
                <CardHeader title="البيانات الأساسية" />
                <div className="grid grid-cols-2 gap-x-4 gap-y-4 p-4">
                  <Info label="الاسم الكامل" value={data.name} />
                  <Info label="الكود" value={formatCode(data.code)} />
                  <Info label="الصف" value={data.gradeName ?? '—'} />
                  <Info label="المجموعة" value={data.groupName ?? '—'} />
                  <Info label="تاريخ التسجيل" value={formatDateShort(data.registeredAt.slice(0, 10))} />
                  <Info label="الموبايل" value={data.phone ?? '—'} icon={<Phone size={12} />} />
                  <Info label="حالة الاشتراك" value={<PaymentChip state={data.payment.state} size="sm" />} />
                  <Info label="نسبة الحضور" value={percent(data.attendanceRate)} />
                </div>
                {canMoney && (
                  <div className="flex items-center justify-between border-t border-line/60 px-4 py-2.5 text-xs">
                    <span className="text-ink-muted">المستحق الحالي</span>
                    <b className={data.payment.amountDueCents > 0 ? 'text-danger' : 'text-success'}>{formatMoney(data.payment.amountDueCents)}</b>
                  </div>
                )}
              </Card>

              <Card>
                <CardHeader
                  title="ملاحظات"
                  action={
                    canEdit ? (
                      <button type="button" onClick={() => setEditingNotes((v) => !v)} className="text-ink-muted hover:text-primary-700" aria-label="تعديل الملاحظات">
                        <PencilLine size={15} />
                      </button>
                    ) : null
                  }
                />
                <div className="p-4">
                  {editingNotes ? (
                    <div className="flex flex-col gap-2">
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={3}
                        className="w-full resize-none rounded-[9px] border border-line bg-surface p-2.5 text-xs text-ink-body focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                      />
                      <div className="flex gap-2">
                        <Button size="sm" loading={savingNotes} onClick={() => void saveNotes()}>
                          حفظ
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setEditingNotes(false)}>
                          إلغاء
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs leading-6 text-ink-muted">{data.notes || 'لا توجد ملاحظات'}</p>
                  )}
                </div>
              </Card>

              <div className="grid grid-cols-3 gap-2">
                <QuickAction label="تعديل البيانات" icon={<PencilLine size={19} />} tone="primary" disabled={!canEdit} onClick={() => onEdit(data)} />
                <QuickAction label="تسجيل دفع" icon={<Wallet size={19} />} tone="primary" disabled={!canPay} onClick={() => onPay(data)} />
                <QuickAction label="أرشفة الطالب" icon={<Archive size={19} />} tone="danger" disabled={!canArchive} onClick={() => onArchive(data)} />
              </div>

              {canEdit && data.status !== 'archived' && (
                <Button
                  variant={data.status === 'paused' ? 'primary' : 'secondary'}
                  fullWidth
                  data-testid={data.status === 'paused' ? 'panel-resume' : 'panel-pause'}
                  onClick={() => setStatusOpen(true)}
                >
                  {data.status === 'paused' ? 'تفعيل الطالب' : 'إيقاف الطالب مؤقتًا'}
                </Button>
              )}
            </div>
          )}

          {tab === 'attendance' && (
            <div className="flex flex-col gap-3">
              <Card>
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-sm font-bold text-ink-strong">ملخص الحضور</div>
                    <div className="mt-1 text-[11px] text-ink-muted">
                      حضور {data.attendedCount} · غياب {data.absentCount} · تعويض {data.makeupCount}
                    </div>
                  </div>
                  <ProgressRing percent={data.attendanceRate ?? 0} size={54} />
                </div>
              </Card>
              <Card>
                <CardHeader title="سجل الحضور" subtitle={`${data.attendance.length} حصة`} />
                <div className="max-h-[420px] overflow-y-auto">
                  {data.attendance.length === 0 && <EmptyState title="لا يوجد سجل حضور" />}
                  {data.attendance.map((row) => (
                    <div key={row.id} className="flex items-center justify-between border-b border-line/50 px-4 py-2.5 text-xs last:border-0">
                      <div className="min-w-0">
                        <div className="font-semibold text-ink-body">{formatDateShort(row.date)}</div>
                        <div className="text-[10px] text-ink-muted">{row.groupName ?? '—'}</div>
                        {row.sessionNote && (
                          <div className="mt-0.5 truncate text-[10px] text-primary-700" title={row.sessionNote}>
                            ملاحظة الحصة: {row.sessionNote}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {row.type === 'makeup' && <Chip color="purple" size="sm">تعويض</Chip>}
                        <Chip color={row.status === 'present' ? 'success' : row.status === 'late' ? 'warning' : 'danger'} size="sm">
                          {row.status === 'present' ? 'حاضر' : row.status === 'late' ? 'متأخر' : 'غائب'}
                        </Chip>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {tab === 'payments' && (
            <div className="flex flex-col gap-3">
              <div className="flex gap-2">
                {canPay && (
                  <Button
                    onClick={() => onPay(data)}
                    icon={<Wallet size={16} />}
                    fullWidth
                    disabled={data.payment.state === 'exempt'}
                  >
                    تسجيل دفعة جديدة
                  </Button>
                )}
                {canManageExemptions && exemptionEnabled && (
                  <Button
                    variant="secondary"
                    onClick={() => setExemptionOpen(true)}
                    icon={<ShieldCheck size={16} />}
                    fullWidth
                    data-testid="exemption-open"
                  >
                    إعفاء
                  </Button>
                )}
              </div>
              {data.payment.state === 'exempt' && (
                <div className="rounded-[9px] border border-purple-border bg-purple-bg/50 px-3 py-2 text-[11px] font-semibold text-purple">
                  الطالب معفي من الاشتراك حاليًا — لا يمكن تسجيل دفعة حتى ينتهي الإعفاء أو يُلغى.
                </div>
              )}

              {canManageExemptions && exemptionEnabled && (exemptions ?? []).length > 0 && (
                <Card>
                  <CardHeader title="الإعفاءات" subtitle={`${(exemptions ?? []).filter((e) => e.status === 'active').length} نشط`} />
                  <div className="max-h-[260px] overflow-y-auto">
                    {canMoney && (exemptions ?? []).map((exemption) => (
                      <div key={exemption.id} className={`border-b border-line/50 px-4 py-2.5 last:border-0 ${exemption.status === 'cancelled' ? 'bg-neutral-bg/30' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Chip color="purple" size="sm">
                              {exemption.type === 'full' ? 'إعفاء كامل' : `خصم ${exemption.percent ?? 0}%`}
                            </Chip>
                            <span className="text-[11px] font-semibold text-ink-body">
                              {monthLabel(exemption.fromMonth)} — {exemption.toMonth ? monthLabel(exemption.toMonth) : 'مفتوح'}
                            </span>
                          </div>
                          {exemption.status === 'cancelled' ? (
                            <Chip color="danger" size="sm">ملغي</Chip>
                          ) : (
                            <button
                              type="button"
                              className="text-[10px] font-semibold text-danger hover:underline"
                              data-testid="exemption-cancel"
                              onClick={() => {
                                setCancelExemptionId(exemption.id);
                                setCancelExemptionOpen(true);
                              }}
                            >
                              إلغاء
                            </button>
                          )}
                        </div>
                        <div className="mt-1 text-[10px] text-ink-muted">
                          {exemption.reason}
                          {exemption.status === 'cancelled' && exemption.cancelReason ? ` · أُلغي: ${exemption.cancelReason}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card>
                <CardHeader title="سجل المدفوعات" subtitle={`${data.payments.length} عملية`} />
                <div className="max-h-[500px] overflow-y-auto">
                  {data.payments.length === 0 && <EmptyState title="لا توجد مدفوعات" />}
                  {data.payments.map((payment) => (
                    <div key={payment.id} className={`border-b border-line/50 px-4 py-2.5 last:border-0 ${payment.status === 'cancelled' ? 'bg-danger-bg/30' : ''}`}>
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-semibold text-ink-body">
                          {payment.kind === 'handout'
                            ? `دفع مذكرة${payment.handoutName ? ` — ${payment.handoutName}` : ''}`
                            : payment.periodMonth
                              ? `اشتراك ${monthLabel(payment.periodMonth)}`
                              : 'اشتراك'}
                        </div>
                        <div className="flex items-center gap-2">
                          {payment.status === 'cancelled' ? <Chip color="danger" size="sm">ملغي</Chip> : null}
                          {canMoney && <b className="text-xs text-ink-strong">{formatMoney(payment.amountCents)}</b>}
                        </div>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-ink-muted">
                        <span>إيصال #{payment.receiptNo} · {formatDateTime(payment.createdAt)}</span>
                        {payment.status === 'active' && canCancelPayment && (
                          <button
                            type="button"
                            className="font-semibold text-danger hover:underline"
                            onClick={() => {
                              setCancelPaymentId(payment.id);
                              setReasonOpen(true);
                            }}
                          >
                            إلغاء
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {tab === 'handouts' && (
            <Card>
              <CardHeader title="المذكرات" subtitle={`${data.handoutOperations.length} عملية`} />
              <div className="max-h-[520px] overflow-y-auto">
                {data.handoutOperations.length === 0 && <EmptyState title="لا توجد عمليات مذكرات" />}
                {data.handoutOperations.map((row) => (
                  <div key={row.id} className="flex items-center justify-between border-b border-line/50 px-4 py-2.5 last:border-0">
                    <div>
                      <div className="text-xs font-semibold text-ink-body">{row.handoutName}</div>
                      <div className="mt-0.5 text-[10px] text-ink-muted">
                        {row.action === 'reserve' ? 'حجز' : row.action === 'pay' ? 'دفع' : 'تسليم'} · {formatDateTime(row.at)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Chip color={row.status === 'delivered' ? 'success' : row.status === 'paid' ? 'primary' : 'warning'} size="sm">
                        {row.status === 'delivered' ? 'تم التسليم' : row.status === 'paid' ? 'مدفوع' : 'محجوز'}
                      </Chip>
                      {canMoney && row.amountCents > 0 && <span className="text-[10px] font-semibold text-ink-muted">{formatMoney(row.amountCents)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tab === 'exams' && (
            <div className="flex flex-col gap-3">
            <Card>
              <CardHeader title="درجات الامتحانات" subtitle={`${examRows.length} امتحان`} />
              {canViewFollowups && (
                <div className="grid grid-cols-2 gap-2 border-b border-line/60 p-3">
                  <div className="rounded-[9px] bg-neutral-bg px-3 py-2">
                    <div className="text-[10px] font-semibold text-ink-muted">متوسط المتابعة اليومية</div>
                    <div className="num mt-0.5 text-sm font-extrabold text-ink-strong">
                      {followupAverage(dailyHistory) == null ? '—' : `${followupAverage(dailyHistory)}%`}
                    </div>
                    <div className="text-[9px] text-ink-faint">{dailyHistory?.length ?? 0} متابعة</div>
                  </div>
                  <div className="rounded-[9px] bg-neutral-bg px-3 py-2">
                    <div className="text-[10px] font-semibold text-ink-muted">متوسط المتابعة الأسبوعية</div>
                    <div className="num mt-0.5 text-sm font-extrabold text-ink-strong">
                      {followupAverage(weeklyHistory) == null ? '—' : `${followupAverage(weeklyHistory)}%`}
                    </div>
                    <div className="text-[9px] text-ink-faint">{weeklyHistory?.length ?? 0} متابعة</div>
                  </div>
                </div>
              )}
              {examRows.length >= 1 && (
                <div className="border-b border-line/60 p-3">
                  <div className="mb-1 text-[10px] font-semibold text-ink-muted">تطوّر الدرجات عبر الامتحانات</div>
                  <BarChartBox
                    data={examRows
                      .slice(0, 6)
                      .slice()
                      .reverse()
                      .map((exam) => ({
                        exam: exam.name.length > 12 ? `${exam.name.slice(0, 12)}…` : exam.name,
                        percent: exam.percent,
                      }))}
                    xKey="exam"
                    bars={[{ key: 'percent', name: 'النسبة %', color: '#2563EB' }]}
                    height={170}
                  />
                </div>
              )}
              <div className="max-h-[520px] overflow-y-auto">
                {examRows.length === 0 && <EmptyState title="لا توجد درجات مسجلة" />}
                {examRows.map((exam) => (
                  <div key={exam.id} className="flex items-center justify-between border-b border-line/50 px-4 py-2.5 last:border-0">
                    <div>
                      <div className="text-xs font-semibold text-ink-body">{exam.name}</div>
                      <div className="text-[10px] text-ink-muted">{formatDateShort(exam.date)}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold text-ink-strong num">
                        {exam.degree} / {exam.maxDegree}
                      </span>
                      <Chip color={scoreChipColor(exam.percent)} size="sm">
                        {exam.percent.toFixed(0)}%
                      </Chip>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            {canViewFollowups && (
              <Card>
                <CardHeader
                  title="سجل المتابعات"
                  subtitle={`${(dailyHistory?.length ?? 0) + (weeklyHistory?.length ?? 0)} متابعة`}
                />
                {([
                  { key: 'daily', title: 'المتابعة اليومية', rows: dailyHistory ?? [] },
                  { key: 'weekly', title: 'المتابعة الأسبوعية', rows: weeklyHistory ?? [] },
                ] as const).map((group) => (
                  <div key={group.key} data-testid={`student-followups-${group.key}`}>
                    <div className="border-b border-line/60 bg-neutral-bg/40 px-4 py-1.5 text-[10px] font-bold text-ink-muted">
                      {group.title}
                    </div>
                    {group.rows.length === 0 && <div className="px-4 py-2 text-[10px] text-ink-faint">لا يوجد</div>}
                    {group.rows.map((row) => (
                      <div key={row.id} className="flex items-center justify-between border-b border-line/50 px-4 py-2 last:border-0">
                        <div>
                          <div className="text-xs font-semibold text-ink-body">{row.name}</div>
                          <div className="text-[10px] text-ink-muted">{formatDateShort(row.date)}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="num text-xs font-bold text-ink-strong">
                            {row.degree} / {row.maxDegree}
                          </span>
                          <Chip color={scoreChipColor(row.percent)} size="sm">
                            {row.percent.toFixed(0)}%
                          </Chip>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </Card>
            )}
            </div>
          )}

          {tab === 'charts' && (
            <div className="flex flex-col gap-3">
              <Card>
                <CardHeader title="معدل الحضور الشهري" />
                <div className="p-3">
                  {data.monthlyAttendance.length > 0 ? (
                    <BarChartBox
                      data={data.monthlyAttendance.map((m) => ({ month: m.month.slice(5), rate: m.rate }))}
                      xKey="month"
                      bars={[{ key: 'rate', name: 'نسبة الحضور %', color: '#2563EB' }]}
                      height={190}
                    />
                  ) : (
                    <EmptyState title="لا توجد بيانات كافية" />
                  )}
                </div>
              </Card>
              <div className="grid grid-cols-3 gap-2">
                <Metric label="حضور" value={data.attendedCount} tone="text-success" />
                <Metric label="غياب" value={data.absentCount} tone="text-danger" />
                <Metric label="تعويض" value={data.makeupCount} tone="text-purple" />
              </div>
            </div>
          )}
        </div>
      )}

      <ReasonPopup
        open={reasonOpen}
        onClose={() => setReasonOpen(false)}
        title="إلغاء عملية دفع"
        hint="سيتم استبعاد هذه العملية من الإيرادات فورًا مع الاحتفاظ بسجلها."
        onConfirm={(reason) => {
          if (!cancelPaymentId) return;
          void invoke('payments.cancel', { id: cancelPaymentId, reason })
            .then(() => {
              toast('success', 'تم إلغاء عملية الدفع');
              setReasonOpen(false);
              reloadAfterWrite();
              onChanged?.();
            })
            .catch((err) => toast('error', errorText(err)));
        }}
      />

      <ReasonPopup
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title={data?.status === 'paused' ? 'تفعيل الطالب' : 'إيقاف الطالب مؤقتًا'}
        label="السبب"
        confirmLabel={data?.status === 'paused' ? 'تفعيل الطالب' : 'إيقاف الطالب'}
        hint="الإيقاف المؤقت يخفي الطالب من الحضور والتحصيل ولا يحذف أي سجل."
        onConfirm={(reason) => {
          if (!data) return;
          void invoke('students.setStatus', {
            id: data.id,
            status: data.status === 'paused' ? 'active' : 'paused',
            reason,
          })
            .then(() => {
              toast('success', data.status === 'paused' ? 'تم تفعيل الطالب' : 'تم إيقاف الطالب');
              setStatusOpen(false);
              reloadAfterWrite();
              onChanged?.();
            })
            .catch((err) => toast('error', errorText(err)));
        }}
      />

      <ExemptionDialog
        open={exemptionOpen}
        onClose={() => setExemptionOpen(false)}
        student={data ? { id: data.id, name: data.name, code: data.code } : null}
        onCreated={() => {
          reloadAfterWrite();
          reloadExemptionsAfterWrite();
          onChanged?.();
        }}
      />

      <ReasonPopup
        open={cancelExemptionOpen}
        onClose={() => setCancelExemptionOpen(false)}
        title="إلغاء الإعفاء"
        hint="سيعود الطالب إلى حالة الدفع الطبيعية، ويبقى الإعفاء في السجل بحالته الملغاة."
        onConfirm={(reason) => {
          if (!cancelExemptionId) return;
          void invoke('exemptions.cancel', { id: cancelExemptionId, reason })
            .then(() => {
              toast('success', 'تم إلغاء الإعفاء');
              setCancelExemptionOpen(false);
              reloadAfterWrite();
              reloadExemptionsAfterWrite();
              onChanged?.();
            })
            .catch((err) => toast('error', errorText(err)));
        }}
      />
    </SidePanel>
  );
}

function Info({ label, value, icon }: { label: string; value: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-1 text-[10px] text-ink-muted">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-xs font-semibold text-ink-strong">{value}</div>
    </div>
  );
}

function QuickAction({ label, icon, tone, disabled, onClick }: { label: string; icon: React.ReactNode; tone: 'primary' | 'danger'; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex flex-col items-center gap-1.5 rounded-[11px] border p-3 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        tone === 'danger'
          ? 'border-danger-border bg-danger-bg text-danger hover:brightness-95'
          : 'border-primary-100 bg-primary-50 text-primary-700 hover:bg-primary-100'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface py-3 text-center">
      <div className={`text-lg font-extrabold num ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-ink-muted">{label}</div>
    </div>
  );
}
