import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, ClipboardList, History, Info, PlayCircle, RefreshCcw, Settings2, Square, Users, XCircle } from 'lucide-react';
import { SidePanel } from '@/components/ui/side-panel';
import { Tabs } from '@/components/ui/tabs';
import { Card, CardHeader } from '@/components/ui/card';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, ProgressRing, Skeleton } from '@/components/ui/feedback';
import { Popup } from '@/components/ui/popup';
import { ReasonPopup } from '@/components/common/ReasonPopup';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatDateLong, formatDateTime, formatTime12, GROUP_DAY_LABELS } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import type { Group, SessionDetail } from '@shared/types';

const TABS = [
  { key: 'data', label: 'البيانات', icon: <Info size={16} /> },
  { key: 'roster', label: 'الطلاب', icon: <Users size={16} /> },
  { key: 'stats', label: 'الإحصائيات', icon: <ClipboardList size={16} /> },
  { key: 'edits', label: 'التعديلات', icon: <History size={16} /> },
  { key: 'settings', label: 'الإعدادات', icon: <Settings2 size={16} /> },
];

interface EditRow {
  id: number;
  action: string;
  at: string;
  userName: string | null;
}

export function SessionPanel({
  sessionId,
  open,
  onClose,
  onChanged,
  canEditGroup,
  onEditGroup,
}: {
  sessionId: number | null;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  canEditGroup?: boolean;
  onEditGroup?: (groupId: number) => void;
}) {
  const [tab, setTab] = useState('data');
  const [search, setSearch] = useState('');
  const [endOpen, setEndOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useAppStore((s) => s.toast);
  const canRegister = usePerm('attendance.register');
  const canCancel = usePerm('settings.manage');

  const { data, loading, error, reload } = useQuery<SessionDetail>(
    'sessions.detail',
    { id: sessionId ?? 0 },
    [sessionId, open],
    Boolean(open && sessionId),
  );
  const { data: edits } = useQuery<EditRow[]>(
    'sessions.edits',
    { id: sessionId ?? 0 },
    [sessionId, open, tab],
    Boolean(open && sessionId && tab === 'edits'),
  );
  const { data: groupInfo } = useQuery<Group>(
    'groups.get',
    { id: data?.groupId ?? 0 },
    [data?.groupId, tab],
    tab === 'settings' && data?.groupId != null,
  );

  useEffect(() => {
    if (open) {
      setTab('data');
      setSearch('');
    }
  }, [open, sessionId]);

  const filteredRoster = useMemo(
    () => (data?.roster ?? []).filter((s) => !search || s.name.includes(search) || String(s.code).includes(search)),
    [data, search],
  );

  const action = async (channel: string, payload?: Record<string, unknown>) => {
    if (!data) return;
    setBusy(true);
    try {
      await invoke(channel, payload ?? { id: data.id });
      toast('success', 'تم تنفيذ الإجراء بنجاح');
      setEndOpen(false);
      setCancelOpen(false);
      setReopenOpen(false);
      if (settingBool('system.instantRefresh', true)) reload();
      onChanged();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const statusChip = data
    ? data.status === 'running'
      ? { color: 'success' as const, label: 'شغالة دلوقت' }
      : data.status === 'upcoming'
        ? { color: 'primary' as const, label: 'قادمة' }
        : data.status === 'finished'
          ? { color: 'neutral' as const, label: 'منتهية' }
          : { color: 'danger' as const, label: 'ملغية' }
    : null;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      width={460}
      title={data ? `${data.groupName}` : 'تفاصيل الحصة'}
      subtitle={data ? `${data.gradeName} · ${formatDateLong(data.date)}` : 'جارٍ التحميل...'}
      headerExtra={statusChip ? <Chip color={statusChip.color}>{statusChip.label}</Chip> : null}
    >
      {loading && <Skeleton className="h-64" />}
      {!loading && error && <ErrorState message={errorText(error)} onRetry={reload} />}
      {!loading && data && (
        <div className="-mt-2">
          <Tabs items={TABS} value={tab} onChange={setTab} className="mb-4" />

          {tab === 'data' && (
            <div className="flex flex-col gap-3">
              <Card>
                <div className="grid grid-cols-3 divide-x divide-x-reverse divide-line">
                  <Stat value={data.rosterCount} label="إجمالي الطلاب" />
                  <Stat value={data.presentCount + data.makeupCount} label="حاضر" tone="text-success" />
                  <Stat value={data.absentCount} label="غائب" tone="text-danger" />
                </div>
              </Card>
              <div className="text-[12px] font-bold text-ink-body">قائمة الطلاب ({data.roster.length})</div>
              <div className="relative">
                <Users size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث عن طالب..."
                  className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                />
              </div>
              <Card>
                {filteredRoster.slice(0, 6).map((student) => (
                  <div key={student.studentId} className="flex items-center justify-between border-b border-line/50 px-3 py-2.5 last:border-0">
                    <div className="flex items-center gap-2">
                      <span className="num flex h-7 w-9 items-center justify-center rounded-md bg-neutral-bg text-[10px] font-bold text-ink-muted">{formatCode(student.code)}</span>
                      <span className="text-xs font-semibold text-ink-body">{student.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {student.hasReservedHandout && <Chip color="warning" size="sm">مذكرة</Chip>}
                      <PaymentChip state={student.paymentState} size="sm" />
                      {student.attendance ? (
                        <Chip color={student.attendance.status === 'absent' ? 'danger' : student.attendance.status === 'late' ? 'warning' : 'success'} size="sm">
                          {student.attendance.status === 'absent' ? 'غائب' : student.attendance.status === 'late' ? 'متأخر' : 'حاضر'}
                        </Chip>
                      ) : (
                        <Chip color="neutral" size="sm">—</Chip>
                      )}
                    </div>
                  </div>
                ))}
                {filteredRoster.length === 0 && <EmptyState title="لا يوجد طلاب في القائمة" />}
              </Card>
              <Button variant="secondary" fullWidth onClick={() => setTab('roster')}>
                عرض كل الطلاب ({filteredRoster.length})
              </Button>

              <div className="mt-1 text-[12px] font-bold text-ink-body">إجراءات الحصة</div>
              <div className="grid grid-cols-2 gap-2">
                {data.status === 'upcoming' && canRegister && (
                  <Button variant="secondary" onClick={() => void action('sessions.start')} loading={busy} icon={<PlayCircle size={16} />}>
                    بدء الحصة
                  </Button>
                )}
                {data.status === 'running' && canRegister && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      // The popup itself is the confirmation; `system.confirmSensitive`
                      // OFF skips it, but the action is always logged.
                      if (settingBool('system.confirmSensitive', true)) setEndOpen(true);
                      else void action('sessions.end');
                    }}
                    icon={<Square size={15} />}
                  >
                    إنهاء الحصة
                  </Button>
                )}
                {canCancel && data.status !== 'cancelled' && (
                  <Button variant="danger" onClick={() => setCancelOpen(true)} icon={<XCircle size={16} />}>
                    إلغاء الحصة
                  </Button>
                )}
              </div>
              {data.status === 'finished' && (
                <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
                  الحصة منتهية — أي تعديل على الحضور يُسجَّل في سجل التعديلات ويحتاج صلاحية تعديل بعد الإنهاء.
                </div>
              )}
            </div>
          )}

          {tab === 'roster' && (
            <div className="flex flex-col gap-2">
              <div className="relative">
                <Users size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو الكود..."
                  className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                />
              </div>
              <Card>
                {filteredRoster.map((student, i) => (
                  <div key={student.studentId} className="flex items-center justify-between border-b border-line/50 px-3 py-2.5 last:border-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-ink-faint num">{i + 1}</span>
                      <span className="num flex h-7 w-9 items-center justify-center rounded-md bg-neutral-bg text-[10px] font-bold text-ink-muted">{formatCode(student.code)}</span>
                      <div>
                        <div className="text-xs font-semibold text-ink-body">{student.name}</div>
                        {student.attendance?.recordedAt && <div className="text-[9px] text-ink-faint">{formatDateTime(student.attendance.recordedAt)}</div>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <PaymentChip state={student.paymentState} size="sm" />
                      {student.attendance ? (
                        <Chip color={student.attendance.status === 'absent' ? 'danger' : student.attendance.status === 'late' ? 'warning' : 'success'} size="sm">
                          {student.attendance.status === 'absent' ? 'غائب' : student.attendance.status === 'late' ? 'متأخر' : 'حاضر'}
                        </Chip>
                      ) : (
                        <Chip color="neutral" size="sm">لم يسجل</Chip>
                      )}
                    </div>
                  </div>
                ))}
                {filteredRoster.length === 0 && <EmptyState title="لا يوجد طلاب" />}
              </Card>
            </div>
          )}

          {tab === 'stats' && (
            <div className="flex flex-col gap-3">
              <Card className="flex items-center justify-between p-4">
                <div>
                  <div className="text-sm font-bold text-ink-strong">نسبة الحضور</div>
                  <div className="mt-1 text-[11px] text-ink-muted">من إجمالي {data.rosterCount} طالب</div>
                </div>
                <ProgressRing percent={data.rosterCount ? ((data.presentCount + data.makeupCount) / data.rosterCount) * 100 : 0} size={64} />
              </Card>
              <div className="grid grid-cols-2 gap-2">
                <Box label="حاضر" value={data.presentCount} tone="text-success" />
                <Box label="غائب" value={data.absentCount} tone="text-danger" />
                <Box label="تعويض" value={data.makeupCount} tone="text-purple" />
                <Box label="لم يسجل" value={Math.max(0, data.rosterCount - data.presentCount - data.absentCount)} tone="text-ink-muted" />
              </div>
              <Card>
                <CardHeader title="بيانات الحصة" />
                <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                  <InfoLine label="المجموعة" value={data.groupName} />
                  <InfoLine label="الصف" value={data.gradeName} />
                  <InfoLine label="التاريخ" value={formatDateLong(data.date)} />
                  <InfoLine label="الوقت" value={`${formatTime12(data.startTime)} - ${formatTime12(data.endTime)}`} />
                  <InfoLine label="النوع" value={data.kind === 'regular' ? 'حصة أساسية' : data.kind === 'extra_linked' ? 'إضافية مرتبطة' : 'إضافية عشوائية'} />
                  <InfoLine label="أيام المجموعة" value={data.groupDays.map((d) => GROUP_DAY_LABELS[d] ?? d).join(' · ') || '—'} />
                </div>
              </Card>
            </div>
          )}

          {tab === 'edits' && (
            <Card>
              <CardHeader title="سجل التعديلات" subtitle="كل تغيير على الحضور أو الحصة" />
              {(edits ?? []).length === 0 && <EmptyState title="لا توجد تعديلات" description="لم يتم تعديل الحضور أو الحصة بعد" />}
              {(edits ?? []).map((edit) => (
                <div key={edit.id} className="flex items-start gap-2 border-b border-line/50 px-4 py-2.5 last:border-0">
                  <History size={14} className="mt-0.5 text-ink-faint" />
                  <div className="flex-1">
                    <div className="text-[11px] font-semibold text-ink-body">{edit.action.replace('attendance.', '').replace('sessions.', '')}</div>
                    <div className="mt-0.5 text-[10px] text-ink-muted">
                      {edit.userName ?? 'النظام'} · {formatDateTime(edit.at)}
                    </div>
                  </div>
                </div>
              ))}
            </Card>
          )}

          {tab === 'settings' && (
            <div className="flex flex-col gap-3">
              <Card>
                <CardHeader title="قالب المجموعة" icon={<CalendarDays size={15} />} />
                <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                  <InfoLine label="المجموعة" value={groupInfo?.name ?? data.groupName} />
                  <InfoLine label="أيام المجموعة" value={(groupInfo?.days ?? data.groupDays).map((d) => GROUP_DAY_LABELS[d] ?? d).join(' · ') || '—'} />
                  <InfoLine label="وقت المجموعة" value={`${formatTime12(groupInfo?.startTime ?? data.startTime)} - ${formatTime12(groupInfo?.endTime ?? data.endTime)}`} />
                  <InfoLine label="السعة" value={groupInfo ? `${groupInfo.studentsCount} / ${groupInfo.capacity}` : '—'} />
                </div>
                {canEditGroup && data.groupId != null && onEditGroup ? (
                  <div className="px-4 pb-4">
                    <Button data-testid="session-edit-group" variant="secondary" fullWidth onClick={() => onEditGroup(data.groupId!)}>
                      تعديل قالب المجموعة
                    </Button>
                  </div>
                ) : (
                  <div className="px-4 pb-4 text-[11px] leading-5 text-ink-muted">تعديل أيام وأوقات المجموعة متاح للمدير فقط.</div>
                )}
              </Card>
              <Card>
                <CardHeader title="بيانات الحصة" icon={<CalendarDays size={15} />} />
                <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                  <InfoLine label="الحالة" value={statusChip?.label ?? '—'} />
                  <InfoLine label="النوع" value={data.kind === 'regular' ? 'أساسية' : data.kind === 'extra_linked' ? 'إضافية مرتبطة' : 'إضافية عشوائية'} />
                  <InfoLine label="البداية" value={formatTime12(data.startTime)} />
                  <InfoLine label="النهاية" value={formatTime12(data.endTime)} />
                  <InfoLine label="تم البدء" value={data.startedAt ? formatDateTime(data.startedAt) : '—'} />
                  <InfoLine label="تم الإنهاء" value={data.endedAt ? formatDateTime(data.endedAt) : '—'} />
                  {data.cancelReason && <InfoLine label="سبب الإلغاء" value={data.cancelReason} />}
                </div>
              </Card>
              {canCancel && data.status !== 'cancelled' && (
                <Button variant="danger" fullWidth onClick={() => setCancelOpen(true)} icon={<XCircle size={16} />}>
                  إلغاء الحصة
                </Button>
              )}
              {canCancel && data.status === 'cancelled' && (
                <Button
                  variant="secondary"
                  fullWidth
                  data-testid="session-reopen"
                  onClick={() => setReopenOpen(true)}
                  icon={<RefreshCcw size={16} />}
                >
                  إعادة فتح الحصة
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <Popup open={endOpen} onClose={() => setEndOpen(false)} title="إنهاء الحصة" confirmLabel="إنهاء الحصة" onConfirm={() => void action('sessions.end')} loading={busy}>
        <div className="flex items-start gap-2 text-xs leading-6 text-ink-body">
          <CheckCircle2 size={18} className="mt-0.5 text-success" />
          سيتم إنهاء الحصة وتسجيل الغياب تلقائيًا لكل طالب في القائمة لم يسجل حضوره. يمكن تعديل الحضور لاحقًا مع تسجيل التعديل.
        </div>
      </Popup>

      <ReasonPopup
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="إلغاء الحصة"
        label="سبب إلغاء الحصة"
        onConfirm={(reason) => void action('sessions.cancel', { id: data?.id, reason })}
      />

      <ReasonPopup
        open={reopenOpen}
        onClose={() => setReopenOpen(false)}
        title="إعادة فتح الحصة"
        label="سبب إعادة فتح الحصة"
        onConfirm={(reason) => void action('sessions.reopen', { id: data?.id, reason })}
      />
    </SidePanel>
  );
}

function Stat({ value, label, tone = 'text-ink-strong' }: { value: number; label: string; tone?: string }) {
  return (
    <div className="py-3 text-center">
      <div className={`text-xl font-extrabold num ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-ink-muted">{label}</div>
    </div>
  );
}

function Box({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface py-3 text-center">
      <div className={`text-xl font-extrabold num ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-ink-muted">{label}</div>
    </div>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] text-ink-muted">{label}</div>
      <div className="mt-0.5 font-semibold text-ink-strong">{value}</div>
    </div>
  );
}
