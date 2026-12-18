import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Info,
  MoreVertical,
  PencilLine,
  Plus,
  RotateCcw,
  UserPlus,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Select } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { EmptyState, Banner, Skeleton } from '@/components/ui/feedback';
import { useQuery } from '@/services/api';
import { buildTableHtml, exportPdf, exportTable } from '@/services/export';
import { useAppStore, usePerm } from '@/store/app';
import { formatCode, formatDateLong, formatTime12, monthLabel, today, weekdayName, errorText } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import { AddAttendanceDialog, CancelAttendanceDialog, EditAttendanceDialog } from '@/components/attendance/AttendanceEditDialogs';
import type { AttendanceRow, SessionListItem } from '@shared/types';

interface ArchiveDay {
  date: string;
  sessions: number;
  present: number;
  absent: number;
  makeup: number;
  edits: number;
  hasNotes: boolean;
  status: 'has-sessions' | 'empty' | 'edited';
}

interface MonthSummary {
  days: number;
  sessions: number;
  present: number;
  absent: number;
  makeup: number;
}

interface DaySession extends SessionListItem {
  attendance: AttendanceRow[];
}

interface DayDetail {
  date: string;
  summary: { sessions: number; present: number; absent: number; makeup: number; edits: number };
  sessions: DaySession[];
  edits: { id: number; action: string; userName: string | null; at: string; details: unknown }[];
  alerts: { kind: 'returned' | 'repeat' | 'makeup'; studentName: string; message: string }[];
}

const ACTION_LABEL: Record<string, string> = {
  'attendance.register': 'تسجيل حضور',
  'attendance.undo': 'إلغاء تسجيل',
  'attendance.edit': 'تعديل حضور',
  'attendance.update': 'تعديل حالة حضور',
  'attendance.add': 'إضافة تسجيل',
  'attendance.cancel': 'إلغاء تسجيل',
  'attendance.makeup': 'تسجيل تعويض',
  'sessions.edit': 'تعديل حصة',
};

/** SPEC 8.6: green = has sessions, faded grey = no sessions, orange = post-end edits. */
function statusMeta(day: ArchiveDay) {
  if (day.sessions === 0) return { dot: 'bg-ink-faint', chip: 'neutral' as const };
  if (day.edits > 0) return { dot: 'bg-warning', chip: 'warning' as const };
  return { dot: 'bg-success', chip: 'success' as const };
}

export function ArchiveScreen() {
  const toast = useAppStore((s) => s.toast);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const canExport = usePerm('reports.export');
  const canEdit = usePerm('attendance.edit_after_end');
  const isAdmin = bootstrap?.user?.role === 'admin';
  const allowLate = bootstrap?.settings['attendance.allowLate'] === true;
  const [exporting, setExporting] = useState(false);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [date, setDate] = useState(today());
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [tab, setTab] = useState('all');
  const [editMode, setEditMode] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [editRow, setEditRow] = useState<AttendanceRow | null>(null);

  const { data: monthData, loading: monthLoading, reload: reloadMonth } = useQuery<{ days: ArchiveDay[]; summary: MonthSummary }>(
    'archive.days',
    { month },
    [month],
  );
  const { data: day, loading: dayLoading, reload: reloadDay } = useQuery<DayDetail>('archive.day', { date }, [date]);

  const refreshDay = () => {
    // `system.instantRefresh` OFF: panels reload only from the header button.
    if (!settingBool('system.instantRefresh', true)) return;
    reloadDay();
    reloadMonth();
  };

  const days = monthData?.days ?? [];
  const sessions = day?.sessions ?? [];
  const activeSession = sessions.find((s) => s.id === sessionId) ?? sessions[0] ?? null;

  useEffect(() => {
    if (sessions.length === 0) {
      setSessionId(null);
      return;
    }
    if (!sessions.some((s) => s.id === sessionId)) {
      const first = sessions[0];
      if (first) setSessionId(first.id);
    }
  }, [sessions, sessionId]);

  const shiftMonth = (delta: number) => {
    const [y = new Date().getFullYear(), m = 1] = month.split('-').map(Number);
    const next = new Date(y, (m - 1) + delta, 1);
    const key = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    setMonth(key);
    setDate(`${key}-01`);
  };

  const attendanceRows = useMemo(() => {
    if (!activeSession) return [];
    if (tab === 'present') return activeSession.attendance.filter((a) => !a.cancelledAt && (a.status === 'present' || a.status === 'late'));
    if (tab === 'absent') return activeSession.attendance.filter((a) => !a.cancelledAt && a.status === 'absent');
    if (tab === 'makeup') return activeSession.attendance.filter((a) => !a.cancelledAt && a.type === 'makeup');
    return activeSession.attendance;
  }, [activeSession, tab]);

  const attendanceCounts = useMemo(() => {
    const rows = activeSession?.attendance ?? [];
    const active = rows.filter((a) => !a.cancelledAt);
    return {
      all: rows.length,
      present: active.filter((a) => a.status === 'present' || a.status === 'late').length,
      absent: active.filter((a) => a.status === 'absent').length,
      makeup: active.filter((a) => a.type === 'makeup').length,
    };
  }, [activeSession]);

  const monthOptions = useMemo(() => {
    const out: { value: string; label: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 18; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({ value: key, label: monthLabel(key) });
    }
    return out;
  }, []);

  const exportRows = useMemo(() => {
    const statusLabel = { present: 'حاضر', late: 'متأخر', absent: 'غائب' } as const;
    return (day?.sessions ?? []).flatMap((session) =>
      session.attendance.map((row) => ({
        group: session.groupName ?? 'حصة مفتوحة',
        time: `${formatTime12(session.startTime)} - ${formatTime12(session.endTime)}`,
        code: row.code,
        name: row.name,
        status: statusLabel[row.status],
        type: row.type === 'makeup' ? 'تعويض' : 'عادي',
        recorded: row.recordedAt ? formatTime12(row.recordedAt) : '—',
      })),
    );
  }, [day]);

  const exportDay = async (kind: 'excel' | 'pdf') => {
    if (!canExport || exportRows.length === 0) {
      if (exportRows.length === 0) toast('warning', 'لا توجد بيانات لتصديرها في هذا اليوم');
      return;
    }
    setExporting(true);
    try {
      const columns = [
        { header: 'المجموعة', key: 'group', width: 22 },
        { header: 'وقت الحصة', key: 'time', width: 18 },
        { header: 'الكود', key: 'code', width: 10 },
        { header: 'الطالب', key: 'name', width: 26 },
        { header: 'الحالة', key: 'status', width: 10 },
        { header: 'النوع', key: 'type', width: 10 },
        { header: 'وقت التسجيل', key: 'recorded', width: 14 },
      ];
      const subtitle = `${formatDateLong(date)} — ${weekdayName(date)} — ${exportRows.length} تسجيل`;
      if (kind === 'excel') {
        const result = await exportTable({
          fileName: `أرشيف-${date}.xlsx`,
          sheetName: 'أرشيف اليوم',
          title: 'أرشيف الحضور اليومي',
          subtitle,
          columns,
          rows: exportRows,
        });
        if (!result.canceled) toast('success', 'تم تصدير أرشيف اليوم');
      } else {
        const result = await exportPdf(
          buildTableHtml({ title: 'أرشيف الحضور اليومي', subtitle, columns, rows: exportRows }),
          `أرشيف-${date}.pdf`,
        );
        if (!result.canceled) toast('success', 'تم حفظ ملف PDF');
      }
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        subtitle="سجل الأيام والحصص السابقة والتدقيق عليها"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<ChevronRight size={16} />} onClick={() => shiftMonth(-1)} aria-label="الشهر السابق" />
            <div className="w-[150px]">
              <Select compact value={month} onChange={(e) => { setMonth(e.target.value); setDate(`${e.target.value}-01`); }} options={monthOptions} aria-label="الشهر" data-testid="archive-month" />
            </div>
            <Button variant="secondary" icon={<ChevronLeft size={16} />} onClick={() => shiftMonth(1)} aria-label="الشهر التالي" />
          </div>
        }
      />

      <div className="grid grid-cols-[240px_minmax(0,1fr)_270px] items-start gap-3">
        <div className="flex flex-col gap-2">
          <Card className="p-2">
            <div className="px-2 pb-2 pt-1 text-[11px] font-bold text-ink-muted">أيام الشهر</div>
            <div className="max-h-[640px] overflow-y-auto">
              {monthLoading && Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="mb-1 h-14" />)}
              {!monthLoading && days.length === 0 && <EmptyState title="لا توجد حصص" description="لا توجد حصص مسجلة في هذا الشهر" />}
              {days.map((item) => {
                const meta = statusMeta(item);
                const active = item.date === date;
                return (
                  <button
                    key={item.date}
                    type="button"
                    data-testid={`archive-day-${item.date}`}
                    data-empty={item.sessions === 0 ? 'true' : undefined}
                    data-status={item.status}
                    onClick={() => setDate(item.date)}
                    className={`mb-1 flex w-full items-center justify-between gap-2 rounded-[9px] border px-2.5 py-2 text-right transition-colors ${
                      active ? 'border-primary-600 bg-primary-50/70' : 'border-transparent hover:bg-neutral-bg'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-[12px] font-bold text-ink-strong">{weekdayName(item.date)}</span>
                      <span className="num block text-[9px] text-ink-faint">{formatDateLong(item.date)}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${meta.dot}`} data-testid="archive-day-dot" />
                      <span className="text-[10px] font-semibold text-ink-muted">{item.sessions} حصص</span>
                      {item.hasNotes && (
                        <span data-testid="archive-day-notes" title="ملاحظة حصة مسجلة في هذا اليوم">
                          <FileText size={13} className="text-ink-muted" />
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>
          {monthData && (
            <Card className="p-3">
              <div className="mb-2 text-[11px] font-bold text-ink-muted">ملخص الشهر</div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <MiniStat label="حصص" value={monthData.summary.sessions} />
                <MiniStat label="حضور" value={monthData.summary.present} tone="success" />
                <MiniStat label="غياب" value={monthData.summary.absent} tone="danger" />
                <MiniStat label="تعويض" value={monthData.summary.makeup} tone="purple" />
              </div>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Card className="flex items-center justify-between gap-3 p-4">
            <div>
              <div className="text-[11px] font-semibold text-ink-muted">تفاصيل يوم {weekdayName(date)}</div>
              <h2 className="num mt-0.5 text-xl font-extrabold text-ink-strong">{formatDateLong(date)}</h2>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setDate(today())}>
              اليوم
            </Button>
          </Card>

          {dayLoading && <Card className="p-4"><Skeleton className="h-20" /></Card>}

          {!dayLoading && day && (
            <>
              <div className="grid grid-cols-4 gap-3">
                <DayStat label="إجمالي الحصص" value={day.summary.sessions} icon={<CalendarDays size={18} />} tone="primary" />
                <DayStat label="إجمالي الحضور" value={day.summary.present} icon={<Users size={18} />} tone="success" />
                <DayStat label="إجمالي الغياب" value={day.summary.absent} icon={<Users size={18} />} tone="danger" />
                <DayStat label="إجمالي التعويض" value={day.summary.makeup} icon={<RotateCcw size={18} />} tone="purple" />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink-strong">الحصص ({sessions.length})</h3>
                </div>
                {sessions.length === 0 ? (
                  <Card><EmptyState title="لا توجد حصص في هذا اليوم" description="اختر يومًا آخر من القائمة" /></Card>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {sessions.map((s) => {
                      const active = s.id === activeSession?.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSessionId(s.id)}
                          className={`rounded-card border bg-surface p-3 text-right shadow-card transition-colors ${
                            active ? 'border-primary-600 ring-2 ring-primary-600/15' : 'border-line hover:border-primary-300'
                          }`}
                        >
                          <div className="num text-center text-[10px] text-ink-muted">{formatTime12(s.startTime)} - {formatTime12(s.endTime)}</div>
                          <div className="mt-1 truncate text-center text-xs font-bold text-ink-strong">{s.groupName}</div>
                          <div className="truncate text-center text-[10px] text-ink-muted">{s.gradeName}</div>
                          <div className="num mt-2 text-center text-sm font-extrabold text-ink-strong">
                            {s.presentCount} / {s.rosterCount}
                          </div>
                          <div className="text-center text-[9px] text-ink-muted">حضور / إجمالي</div>
                          {s.status === 'cancelled' && (
                            <div className="mt-1 text-center"><Chip size="sm" color="danger">ملغية</Chip></div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeSession && (
                <Card className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                    <div>
                      <div className="text-xs font-bold text-ink-strong">تفاصيل {activeSession.groupName}</div>
                      <div className="num text-[10px] text-ink-muted">{formatTime12(activeSession.startTime)} - {formatTime12(activeSession.endTime)}</div>
                      {activeSession.notes && (
                        <div className="mt-1 flex max-w-[520px] items-start gap-1.5 rounded-[8px] bg-primary-50/70 px-2 py-1 text-[11px] text-primary-700" data-testid="archive-session-note">
                          <FileText size={13} className="mt-0.5 shrink-0" />
                          <span className="break-words">ملاحظة الحصة: {activeSession.notes}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Tabs
                        variant="pill"
                        value={tab}
                        onChange={setTab}
                        items={[
                          { key: 'all', label: `الكل (${attendanceCounts.all})` },
                          { key: 'present', label: `حضر (${attendanceCounts.present})` },
                          { key: 'absent', label: `غاب (${attendanceCounts.absent})` },
                          { key: 'makeup', label: `تعويض (${attendanceCounts.makeup})` },
                        ]}
                      />
                      {canEdit && (
                        <Button
                          variant={editMode ? 'primary' : 'secondary'}
                          size="sm"
                          icon={<PencilLine size={14} />}
                          data-testid="archive-edit-toggle"
                          onClick={() => setEditMode((v) => !v)}
                        >
                          {editMode ? 'إنهاء التعديل' : 'تعديل الحضور'}
                        </Button>
                      )}
                    </div>
                  </div>
                  {editMode && (
                    <div className="flex items-center gap-2 border-b border-warning-border bg-warning-bg/40 px-4 py-2 text-[11px] font-semibold text-warning">
                      <Info size={13} />
                      وضع التعديل — جميع التعديلات مسجلة. استخدم ⋮ بجانب أي تسجيل لتغيير الحالة أو إلغائه.
                    </div>
                  )}
                  <table className="w-full border-collapse text-right">
                    <thead className="bg-tablehead">
                      <tr className="h-10 border-b border-line text-[12px] text-ink-muted">
                        <th className="px-3 font-semibold">#</th>
                        <th className="px-3 font-semibold">اسم الطالب</th>
                        <th className="px-3 font-semibold">الكود</th>
                        <th className="px-3 font-semibold">الحالة</th>
                        <th className="px-3 font-semibold">وقت التسجيل</th>
                        <th className="px-3 font-semibold">تم التسجيل بواسطة</th>
                        <th className="px-3 font-semibold">ملاحظات</th>
                        <th className="px-3 font-semibold">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendanceRows.map((row, index) => (
                        <tr key={row.id} className={`h-11 border-b border-line/50 text-[12px] ${row.cancelledAt ? 'bg-neutral-bg/30' : ''}`}>
                          <td className="num px-3 text-ink-muted">{index + 1}</td>
                          <td className={`px-3 font-semibold ${row.cancelledAt ? 'text-ink-faint line-through' : 'text-ink-strong'}`}>{row.name}</td>
                          <td className="num px-3 text-ink-muted">{formatCode(row.code)}</td>
                          <td className="px-3">
                            {row.cancelledAt ? (
                              <Chip size="sm" color="neutral">ملغي</Chip>
                            ) : row.type === 'makeup' ? (
                              <Chip size="sm" color="purple">تعويض</Chip>
                            ) : row.status === 'present' ? (
                              <Chip size="sm" color="success">حضر</Chip>
                            ) : row.status === 'late' ? (
                              <Chip size="sm" color="warning">متأخر</Chip>
                            ) : (
                              <Chip size="sm" color="danger">غاب</Chip>
                            )}
                          </td>
                          <td className="num px-3 text-[11px] text-ink-muted">{row.recordedAt ? formatTime12(row.recordedAt) : '—'}</td>
                          <td className="px-3 text-[11px] text-ink-muted">{row.recordedByName ?? 'لم يسجل'}</td>
                          <td className="px-3 text-[11px] text-ink-muted">
                            {row.cancelledAt
                              ? `ألغاه ${row.cancelledByName ?? '—'}${row.cancelledAt ? ` · ${formatTime12(row.cancelledAt)}` : ''} — ${row.cancelReason ?? ''}`
                              : row.makesUpSessionId
                                ? `تعويض عن حصة #${row.makesUpSessionId}`
                                : '—'}
                          </td>
                          <td className="px-3">
                            {canEdit && !row.cancelledAt ? (
                              <button
                                type="button"
                                aria-label={`إجراءات ${row.name}`}
                                title="إجراءات التسجيل"
                                onClick={() => setEditRow(row)}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-primary-50 hover:text-ink-strong"
                              >
                                <MoreVertical size={15} />
                              </button>
                            ) : (
                              <span className="text-ink-faint">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {attendanceRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-xs text-ink-muted">لا توجد سجلات في هذا التصنيف</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2">
                    {canEdit ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Plus size={14} />}
                        data-testid="archive-add-open"
                        onClick={() => setAddOpen(true)}
                      >
                        إضافة تسجيل
                      </Button>
                    ) : (
                      <span />
                    )}
                    <span className="text-[10px] text-ink-muted">
                      {attendanceRows.length} تسجيل
                    </span>
                  </div>
                  <div className="border-t border-warning-border bg-warning-bg/40 px-4 py-2 text-center text-[10px] text-warning">
                    <Info size={12} className="me-1 inline" />
                    ملاحظة: جميع التعديلات مسجلة ويمكن الرجوع إليها في سجل التعديلات
                  </div>
                </Card>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Card>
            <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">تنبيهات اليوم</div>
            <div className="flex flex-col">
              {(day?.alerts ?? []).map((alert, index) => (
                <div key={`${alert.kind}-${index}`} className="flex items-start gap-2 border-b border-line/50 px-3 py-2 last:border-0">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      alert.kind === 'repeat' ? 'bg-danger-bg text-danger' : alert.kind === 'makeup' ? 'bg-purple-bg text-purple' : 'bg-success-bg text-success'
                    }`}
                  >
                    {alert.kind === 'repeat' ? <AlertTriangle size={12} /> : alert.kind === 'makeup' ? <RotateCcw size={12} /> : <Users size={12} />}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-ink-body">{alert.studentName}</div>
                    <div className="text-[10px] text-ink-muted">{alert.message}</div>
                  </div>
                </div>
              ))}
              {(day?.alerts ?? []).length === 0 && <div className="py-6 text-center text-[10px] text-ink-muted">لا توجد تنبيهات</div>}
            </div>
          </Card>

          <Card>
            <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">إجراءات سريعة</div>
            <div className="grid grid-cols-3 gap-1.5 p-2.5">
              <QuickAction
                icon={<PencilLine size={15} />}
                label="تعديل الحضور"
                onClick={() => {
                  if (!canEdit) return toast('warning', 'لا تملك صلاحية تعديل الحضور بعد الإنهاء');
                  setEditMode(true);
                }}
              />
              <QuickAction
                icon={<UserPlus size={15} />}
                label="إضافة تسجيل"
                onClick={() => {
                  if (!canEdit || !activeSession) return toast('warning', 'اختر حصة أولًا');
                  setAddOpen(true);
                }}
              />
              <QuickAction
                icon={<Ban size={15} />}
                label="إلغاء تسجيل"
                tone="danger"
                onClick={() => {
                  if (!isAdmin) return toast('warning', 'إلغاء التسجيل متاح للأدمن فقط');
                  if (!activeSession) return toast('warning', 'اختر حصة أولًا');
                  setCancelOpen(true);
                }}
              />
            </div>
          </Card>

          <Card>
            <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">سجل التعديلات</div>
            <div className="max-h-[240px] overflow-y-auto">
              {(day?.edits ?? []).map((edit) => (
                <div key={edit.id} className="flex items-start justify-between gap-2 border-b border-line/50 px-3 py-2 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-[10px] text-ink-body">{ACTION_LABEL[edit.action] ?? edit.action}</div>
                    <div className="text-[9px] text-ink-faint">{edit.userName ?? 'النظام'}</div>
                  </div>
                  <div className="num shrink-0 text-[9px] text-ink-muted">{formatTime12(edit.at)}</div>
                </div>
              ))}
              {(day?.edits ?? []).length === 0 && <div className="py-6 text-center text-[10px] text-ink-muted">لا توجد تعديلات</div>}
            </div>
          </Card>

          <Card className="p-3">
            <div className="text-[11px] font-bold text-ink-strong">تصدير اليوم</div>
            <div className="mt-2 flex flex-col gap-1.5">
              <Button variant="secondary" size="sm" fullWidth icon={<FileSpreadsheet size={14} />} onClick={() => void exportDay('excel')} loading={exporting} disabled={!canExport}>
                تصدير Excel
              </Button>
              <Button variant="secondary" size="sm" fullWidth icon={<FileText size={14} />} onClick={() => void exportDay('pdf')} loading={exporting} disabled={!canExport}>
                تصدير PDF
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {!dayLoading && day && day.summary.edits > 0 && (
        <Banner tone="info" className="mt-3" icon={<Info size={15} />}>
          تم تسجيل {day.summary.edits} تعديلًا في هذا اليوم — راجع سجل التعديلات للتأكد.
        </Banner>
      )}

      <EditAttendanceDialog
        row={editRow}
        open={editRow != null}
        onClose={() => setEditRow(null)}
        onChanged={refreshDay}
        allowLate={allowLate}
      />

      <AddAttendanceDialog
        sessionId={activeSession?.id ?? null}
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={refreshDay}
      />

      <CancelAttendanceDialog
        rows={activeSession?.attendance ?? []}
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onChanged={refreshDay}
      />
    </>
  );
}

function MiniStat({ label, value, tone = 'body' }: { label: string; value: number; tone?: 'body' | 'success' | 'danger' | 'purple' }) {
  const colors = { body: 'text-ink-strong', success: 'text-success', danger: 'text-danger', purple: 'text-purple' };
  return (
    <div className="rounded-[8px] bg-neutral-bg/60 py-1.5">
      <div className={`num text-sm font-extrabold ${colors[tone]}`}>{value}</div>
      <div className="text-[9px] text-ink-muted">{label}</div>
    </div>
  );
}

function DayStat({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: 'primary' | 'success' | 'danger' | 'purple' }) {
  const styles = {
    primary: 'bg-primary-50 text-primary-700',
    success: 'bg-success-bg text-success',
    danger: 'bg-danger-bg text-danger',
    purple: 'bg-purple-bg text-purple',
  };
  return (
    <Card className="flex items-center justify-between gap-2 p-3">
      <div>
        <div className="text-[10px] font-semibold text-ink-muted">{label}</div>
        <div className="num mt-0.5 text-xl font-extrabold text-ink-strong">{value}</div>
      </div>
      <div className={`flex h-9 w-9 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</div>
    </Card>
  );
}

function QuickAction({ icon, label, onClick, tone = 'primary' }: { icon: React.ReactNode; label: string; onClick: () => void; tone?: 'primary' | 'danger' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-1 rounded-[8px] border px-1 py-2 text-[9px] font-semibold transition-colors ${
        tone === 'danger' ? 'border-danger-border bg-danger-bg/50 text-danger hover:bg-danger-bg' : 'border-line text-ink-body hover:bg-primary-50'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
