import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Eye,
  EyeOff,
  History,
  MoreVertical,
  PencilLine,
  PlayCircle,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { BigCodeInput } from '@/components/ui/big-code-input';
import { Keypad } from '@/components/ui/keypad';
import { Tabs } from '@/components/ui/tabs';
import { Input, Select } from '@/components/ui/input';
import { Skeleton, ErrorState, EmptyState, Banner } from '@/components/ui/feedback';
import { StudentPanel } from '@/components/students/StudentPanel';
import { StudentAvatar } from '@/components/students/StudentAvatar';
import { PaymentDialog } from '@/components/payments/PaymentDialog';
import { HandoutDialog } from '@/components/handouts/HandoutDialog';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatDateLong, formatDateShort, formatMoney, formatTime12, percent, today } from '@/lib/format';
import { askAdminPassword, playTone, settingBool, useSettingBool, useSettingString } from '@/lib/settings';
import { AddAttendanceDialog, EditAttendanceDialog } from '@/components/attendance/AttendanceEditDialogs';
import type { AttendanceRow, SessionDetail, SessionListItem } from '@shared/types';

interface PayTarget {
  id: number;
  name: string;
  code: number;
  gradeId: number | null;
  gradeName?: string | null;
}

interface StudentCard {
  studentId: number;
  code: number;
  name: string;
  gradeId: number | null;
  gradeName: string | null;
  groupId: number | null;
  groupName: string | null;
  photoPath: string | null;
  inSession: boolean;
  inGroup: boolean;
  paymentState: 'paid' | 'due' | 'late' | 'exempt' | 'not_due';
  paymentStateForSecretary: 'paid' | 'due' | 'late' | 'not_due';
  amountDueCents: number;
  hasReservedHandout: boolean;
  alreadyRegistered: boolean;
  warnings: string[];
}

interface MakeupCandidate {
  sessionId: number;
  date: string;
  groupName: string | null;
  startTime: string;
}

interface AlertRow {
  id: string;
  type: string;
  priority: 'high' | 'followup' | 'info';
  studentId: number | null;
  studentName: string;
  message: string;
}

interface RegisterResult {
  card: StudentCard;
  attendanceId: number;
}

type HandoutAction = 'reserve' | 'pay' | 'deliver';

export function AttendanceScreen() {
  const todayDate = today();
  const toast = useAppStore((s) => s.toast);
  const navigate = useAppStore((s) => s.navigate);
  const canRegister = usePerm('attendance.register');
  const canMakeup = usePerm('attendance.makeup');
  const canPay = usePerm('collection.register_payment');
  const canHandout = usePerm('handouts.reserve');
  const canMoney = usePerm('money_view');
  const canEditAfterEnd = usePerm('attendance.edit_after_end');
  const allowLate = useSettingBool('attendance.allowLate', false);
  const makeupEnabled = useSettingBool('attendance.makeupEnabled', true);
  const outsideWarning = useSettingBool('attendance.outsideGroupWarning', true);
  const barcodeEnabled = useSettingBool('attendance.barcodeEnabled', true);
  const keypadEnabled = useSettingBool('attendance.keypadEnabled', true);
  // Owner report 11: the keypad order setting must reach every keypad.
  const keypadOrder = useSettingString('theme.keypadOrder', 'calc') === 'asc' ? 'asc' : 'calc';
  const payFromAttendance = useSettingBool('collection.payFromAttendance', true);
  const blockLatePayment = useSettingBool('attendance.blockLatePayment', false);
  const canAbsent = usePerm('attendance.edit_after_end');
  // «وضع تركيز الفصل» keeps payment states and amounts off the screen a student
  // is standing in front of; the toggle brings them back for one click.
  const [focusMode, setFocusMode] = useState(false);

  const { data: sessions, loading: sessionsLoading, reload: reloadSessions } = useQuery<SessionListItem[]>('sessions.list', { date: todayDate }, [todayDate]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [code, setCode] = useState('');
  const [card, setCard] = useState<StudentCard | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('roster');
  const [search, setSearch] = useState('');
  const [showOps, setShowOps] = useState(false);
  const [studentId, setStudentId] = useState<number | null>(null);
  const [editRow, setEditRow] = useState<AttendanceRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [payStudent, setPayStudent] = useState<PayTarget | null>(null);
  const [handoutStudent, setHandoutStudent] = useState<{ id: number; name: string; code: number; gradeId: number | null; gradeName?: string | null; action: HandoutAction } | null>(null);
  const [last, setLast] = useState<{ name: string; code: number; status: string; at: string } | null>(null);
  const [makeupSource, setMakeupSource] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!sessions || sessions.length === 0) {
      setSessionId(null);
      return;
    }
    setSessionId((current) => {
      if (current != null && sessions.some((s) => s.id === current)) return current;
      // Coming back to the screen keeps the session the teacher was last on,
      // including one finished moments ago that still needs a correction.
      const stored = Number(window.localStorage.getItem('attendance.sessionId') ?? '');
      if (stored && sessions.some((s) => s.id === stored)) return stored;
      return (sessions.find((s) => s.status === 'running') ?? sessions.find((s) => s.status === 'upcoming') ?? sessions[0])!.id;
    });
  }, [sessions]);

  useEffect(() => {
    if (sessionId != null) window.localStorage.setItem('attendance.sessionId', String(sessionId));
  }, [sessionId]);

  const { data: detail, loading: detailLoading, error: detailError, reload: reloadDetail } = useQuery<SessionDetail>(
    'sessions.detail',
    { id: sessionId ?? 1 },
    [sessionId],
    sessionId != null,
  );
  const { data: alertsData } = useQuery<{ items: AlertRow[]; total: number }>('alerts.list', { limit: 5 });

  const selected = sessions?.find((s) => s.id === sessionId) ?? null;
  // Session note editor follows the loaded session (what was explained / homework).
  useEffect(() => {
    setNoteDraft(detail?.notes ?? '');
  }, [detail?.id, detail?.notes]);
  const saveNote = async () => {
    if (!sessionId || savingNote) return;
    setSavingNote(true);
    try {
      await invoke('sessions.setNotes', { id: sessionId, notes: noteDraft.trim() ? noteDraft.trim() : null });
      toast('success', 'تم حفظ ملاحظة الحصة');
      reloadDetail();
      reloadSessions();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setSavingNote(false);
    }
  };
  const editMode = selected?.status === 'finished' && canEditAfterEnd;
  const entryLocked = !canRegister || selected?.status === 'cancelled' || (selected?.status === 'finished' && !canEditAfterEnd);
  // A student outside the group can be registered as a makeup and optionally
  // linked to one of their real absences (SPEC 5.6 / 8.5).
  const makeupOptionsEnabled = Boolean(card && !card.inGroup && !card.inSession && makeupEnabled);
  const cardOutsider = Boolean(card && !card.inGroup && !card.inSession && selected?.kind !== 'extra_open');
  const { data: makeupOptionsData } = useQuery<MakeupCandidate[]>(
    'attendance.makeupOptions',
    { studentId: card?.studentId ?? 0 },
    [card?.studentId],
    makeupOptionsEnabled,
  );
  const makeupOptions = makeupOptionsData ?? [];

  const smartAlerts = useMemo(
    () => (alertsData?.items ?? []).filter((a) => a.type === 'absence' || a.type === 'info').slice(0, 3),
    [alertsData],
  );

  const resetFocus = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, []);

  const refreshAll = useCallback(() => {
    // `system.instantRefresh` OFF: lists only reload from the header button.
    if (!settingBool('system.instantRefresh', true)) return;
    reloadDetail();
    reloadSessions();
  }, [reloadDetail, reloadSessions]);

  // Live card preview as soon as a complete code is typed or scanned.
  useEffect(() => {
    setCard(null);
    setCardError(null);
    setMakeupSource('');
    if (!sessionId || code.trim().length < 3) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      invoke<StudentCard | null>('attendance.card', { sessionId, code: Number(code) })
        .then((result) => {
          if (!alive) return;
          if (!result) {
            setCardError('كود الطالب غير موجود');
            return;
          }
          setCard(result);
        })
        .catch((err) => {
          if (alive) setCardError(errorText(err));
        });
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [code, sessionId]);

  const register = async (options: { makeup?: boolean; late?: boolean; absent?: boolean; makesUpSessionId?: number } = {}) => {
    if (!sessionId || !card || busy) return;
    const makeup = options.makeup ?? false;
    if (options.absent && !canAbsent) {
      toast('warning', 'تسجيل الغياب اليدوي يحتاج صلاحية تعديل الحضور');
      return;
    }
    if (makeup && !makeupEnabled) {
      toast('warning', 'التعويض غير مفعّل — الطالب غير مسجل في هذه المجموعة');
      return;
    }
    if (options.late && !allowLate) return;
    // `attendance.blockLatePayment`: main refuses the write; an admin password
    // unlocks this single registration.
    let adminPassword: string | undefined;
    if (blockLatePayment && card.paymentState === 'late') {
      const password = await askAdminPassword(
        'الطالب متأخر في الدفع',
        'تسجيل حضور الطالب المتأخر في الدفع يحتاج كلمة مرور المدير. لن تُحفظ كلمة المرور.',
      );
      if (!password) {
        toast('warning', 'أُلغي التسجيل — الطالب متأخر في الدفع');
        resetFocus();
        return;
      }
      adminPassword = password;
    }
    setBusy(true);
    try {
      if (options.absent) {
        await invoke('attendance.add', {
          sessionId,
          code: card.code,
          status: 'absent',
          reason: 'تسجيل غياب من شاشة الحضور',
        });
        toast('success', `تم تسجيل غياب ${card.name}`);
      } else if (editMode) {
        await invoke('attendance.add', {
          sessionId,
          code: card.code,
          status: options.late ? 'late' : 'present',
          type: makeup ? 'makeup' : 'regular',
          reason: 'إضافة تسجيل بعد نهاية الحصة',
        });
        toast('success', `تمت إضافة ${options.late ? 'تأخير' : makeup ? 'تعويض' : 'حضور'} ${card.name}`);
      } else {
        const result = await invoke<RegisterResult>('attendance.register', {
          sessionId,
          code: card.code,
          makeup: makeup || undefined,
          makesUpSessionId: options.makesUpSessionId,
          late: options.late || undefined,
          adminPassword,
        });
        setLast({
          name: result.card.name,
          code: result.card.code,
          status: options.late ? 'متأخر' : makeup ? 'تعويض' : 'حضر',
          at: new Date().toISOString(),
        });
        toast('success', `تم تسجيل ${options.late ? 'تأخير' : makeup ? 'تعويض' : 'حضور'} ${result.card.name}`);
      }
      playTone('attendance');
      setCode('');
      setCard(null);
      setCardError(null);
      setMakeupSource('');
      refreshAll();
      resetFocus();
    } catch (err) {
      playTone('error');
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const registerFromCard = () => {
    if (!card) {
      submit();
      return;
    }
    const outsider = !card.inGroup && !card.inSession && selected?.kind !== 'extra_open';
    if (!outsider) {
      void register();
      return;
    }
    if (!makeupEnabled) {
      toast('warning', 'الطالب غير مسجل في هذه المجموعة');
      return;
    }
    if (!canMakeup) {
      toast('warning', 'الطالب خارج المجموعة — يحتاج صلاحية تسجيل تعويض');
      return;
    }
    // ON: the warning card asks for confirmation; OFF: main auto-registers.
    if (outsideWarning) {
      toast('info', 'الطالب خارج المجموعة — أكّد «تسجيل تعويض» من الكارت');
      return;
    }
    void register({ makeup: true });
  };

  const submit = () => {
    if (!code.trim()) return;
    const outsider = !!card && !card.inGroup && !card.inSession && selected?.kind !== 'extra_open';
    if (card && String(card.code) === code.trim()) {
      if (outsider) {
        registerFromCard();
        return;
      }
      void register();
      return;
    }
    // First Enter resolves the card; the second one registers.
    if (!sessionId) return;
    invoke<StudentCard | null>('attendance.card', { sessionId, code: Number(code) })
      .then((result) => {
        if (!result) {
          setCard(null);
          setCardError('كود الطالب غير موجود');
          return;
        }
        setCard(result);
        setCardError(null);
      })
      .catch((err) => setCardError(errorText(err)));
  };

  const undo = async () => {
    if (!sessionId) return;
    try {
      await invoke('attendance.undo', { sessionId });
      toast('success', 'تم التراجع عن آخر تسجيل');
      refreshAll();
      resetFocus();
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const openHandout = (action: HandoutAction) => {
    if (!card) return;
    setHandoutStudent({ id: card.studentId, name: card.name, code: card.code, gradeId: card.gradeId, gradeName: card.gradeName, action });
    setShowOps(false);
  };

  const openPay = () => {
    if (!card) return;
    setPayStudent({
      id: card.studentId,
      code: card.code,
      name: card.name,
      gradeId: card.gradeId,
      gradeName: card.gradeName,
    });
    setShowOps(false);
  };

  const registrations = useMemo(
    () => (detail?.attendances ?? []).slice().sort((a, b) => (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '')),
    [detail],
  );
  const activeRegistrations = useMemo(() => registrations.filter((row) => !row.cancelledAt), [registrations]);

  const filteredRoster = useMemo(
    () => (detail?.roster ?? []).filter((s) => !search || s.name.includes(search) || String(s.code).includes(search)),
    [detail, search],
  );

  const stats = {
    present: detail?.presentCount ?? 0,
    absent: detail?.absentCount ?? 0,
    makeup: detail?.makeupCount ?? 0,
    total: detail?.rosterCount ?? 0,
  };
  const pending = Math.max(0, stats.total - stats.present - stats.absent - stats.makeup);

  const sessionStatus = selected
    ? selected.status === 'running'
      ? { color: 'success' as const, label: 'شغالة دلوقت' }
      : selected.status === 'upcoming'
        ? { color: 'primary' as const, label: 'قادمة' }
        : selected.status === 'finished'
          ? { color: 'neutral' as const, label: 'منتهية' }
          : { color: 'danger' as const, label: 'ملغية' }
    : null;

  // «حالة الطالب في هذه الحصة» chip at the top of the student panel.
  const panelAttendance =
    studentId != null ? (detail?.attendances ?? []).find((row) => row.studentId === studentId && !row.cancelledAt) : undefined;
  const panelSessionChip =
    studentId != null && detail
      ? panelAttendance
        ? {
            color:
              panelAttendance.type === 'makeup'
                ? ('purple' as const)
                : panelAttendance.status === 'absent'
                  ? ('danger' as const)
                  : panelAttendance.status === 'late'
                    ? ('warning' as const)
                    : ('success' as const),
            label: `حالة الطالب في هذه الحصة: ${
              panelAttendance.status === 'absent'
                ? 'غائب'
                : panelAttendance.type === 'makeup'
                  ? 'تعويض'
                  : panelAttendance.status === 'late'
                    ? 'متأخر'
                    : 'حضر'
            }`,
          }
        : { color: 'neutral' as const, label: 'حالة الطالب في هذه الحصة: لم يسجل' }
      : null;

  return (
    <>
      <PageHeader
        subtitle="تسجيل الحضور اليومي بالكود أو الباركود"
        actions={
          <div className="relative">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="flex h-10 min-w-[250px] items-center justify-between gap-2 rounded-[10px] border border-line bg-surface px-3 text-xs font-semibold text-ink-body"
            >
              <span className="flex items-center gap-2">
                <CalendarCheck size={16} className="text-primary-700" />
                {selected ? `${selected.groupName} · ${formatTime12(selected.startTime)}` : 'اختر الحصة'}
              </span>
              <ChevronDown size={15} className="text-ink-muted" />
            </button>
            {pickerOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setPickerOpen(false)} />
                <div className="absolute start-0 top-11 z-40 max-h-[340px] w-[320px] overflow-y-auto rounded-[11px] border border-line bg-surface py-1 shadow-popup">
                  {(sessions ?? []).length === 0 && <div className="px-3 py-3 text-xs text-ink-muted">لا توجد حصص اليوم</div>}
                  {(sessions ?? []).map((session) => (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => {
                        setSessionId(session.id);
                        setPickerOpen(false);
                        setTab('roster');
                        resetFocus();
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-right text-xs hover:bg-primary-50 ${
                        session.id === sessionId ? 'bg-primary-50/70' : ''
                      }`}
                    >
                      <span>
                        <span className="block font-semibold text-ink-strong">{session.groupName}</span>
                        <span className="block text-[10px] text-ink-muted">
                          {formatTime12(session.startTime)} - {formatTime12(session.endTime)}
                        </span>
                      </span>
                      <Chip size="sm" color={session.status === 'running' ? 'success' : session.status === 'cancelled' ? 'danger' : 'primary'}>
                        {session.status === 'running' ? 'شغالة' : session.status === 'upcoming' ? 'قادمة' : session.status === 'finished' ? 'منتهية' : 'ملغية'}
                      </Chip>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        }
      />

      {sessionsLoading && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[230px_1fr_340px]">
          <Skeleton className="h-[520px]" />
          <Skeleton className="h-[520px]" />
          <Skeleton className="h-[520px]" />
        </div>
      )}

      {!sessionsLoading && (sessions ?? []).length === 0 && (
        <Card>
          <EmptyState
            title="لا توجد حصص اليوم"
            description="أضف حصة إضافية أو راجع جدول المجموعات لبدء تسجيل الحضور."
            icon={<CalendarCheck size={24} />}
            action={<Button variant="secondary" onClick={() => navigate('groups')}>الذهاب إلى المجموعات</Button>}
          />
        </Card>
      )}

      {!sessionsLoading && (sessions ?? []).length > 0 && (
        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[225px_minmax(0,1fr)_330px]">
          <div className="flex flex-col gap-3">
            <Card>
              <CardHeader
                title="إحصائيات الحصة"
                action={
                  <button
                    type="button"
                    data-testid="attendance-focus-toggle"
                    title={focusMode ? 'إظهار حالات الدفع' : 'إخفاء حالات الدفع من الشاشة'}
                    onClick={() => setFocusMode((v) => !v)}
                    className={`flex h-7 items-center gap-1 rounded-chip border px-2 text-[10px] font-bold ${
                      focusMode ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line text-ink-muted'
                    }`}
                  >
                    {focusMode ? <EyeOff size={12} /> : <Eye size={12} />}
                    {focusMode ? 'تركيز' : 'المالية'}
                  </button>
                }
              />
              <div className="divide-y divide-line/60">
                <StatLine label="حاضر" value={stats.present} tone="text-success" />
                <StatLine label="غائب" value={stats.absent} tone="text-danger" />
                <StatLine label="تعويض" value={stats.makeup} tone="text-purple" />
                <StatLine label="لم يحضر بعد" value={pending > 0 ? pending : 0} tone="text-warning" />
              </div>
              <div className="border-t border-line/60 px-4 py-2 text-center text-[10px] text-ink-muted">
                {stats.total > 0 ? `نسبة الحضور ${percent((stats.present + stats.makeup) / Math.max(1, stats.total) * 100)}` : 'لا يوجد طلاب'}
              </div>
            </Card>

            <Card>
              <CardHeader title="تنبيهات ذكية" />
              {smartAlerts.length === 0 && <div className="px-4 py-5 text-center text-[11px] text-ink-muted">لا توجد تنبيهات الآن</div>}
              {smartAlerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => alert.studentId && setStudentId(alert.studentId)}
                  className="flex w-full items-start gap-2 border-b border-line/50 px-3 py-2.5 text-right last:border-0 hover:bg-primary-50/40"
                >
                  <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${alert.priority === 'high' ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning'}`}>
                    <AlertTriangle size={14} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-bold text-ink-strong">{alert.studentName}</span>
                    <span className="block truncate text-[10px] text-ink-muted">{alert.message}</span>
                  </span>
                </button>
              ))}
            </Card>

            <Card>
              <CardHeader title="تسجيلات الحضور" action={<span className="num text-[10px] text-ink-muted">{activeRegistrations.length}</span>} />
              <div className="max-h-[210px] overflow-y-auto">
                {activeRegistrations.slice(0, 8).map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-[10px] last:border-0">
                    <span className="num text-ink-faint">{row.recordedAt ? formatTime12(row.recordedAt) : '—'}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink-body">{row.name}</span>
                    <Chip size="sm" color={row.status === 'absent' ? 'danger' : row.type === 'makeup' ? 'purple' : row.status === 'late' ? 'warning' : 'success'}>
                      {row.status === 'absent' ? 'غائب' : row.type === 'makeup' ? 'تعويض' : row.status === 'late' ? 'متأخر' : 'حضر'}
                    </Chip>
                  </div>
                ))}
                {registrations.length === 0 && <div className="px-3 py-5 text-center text-[10px] text-ink-muted">لم يتم تسجيل أحد بعد</div>}
              </div>
            </Card>
          </div>

          <div className="flex flex-col gap-3">
            <Card className={`p-4 ${selected?.status === 'running' ? 'border-success-border bg-success-bg/20' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-ink-strong">{selected?.groupName}</h2>
                    {sessionStatus && <Chip color={sessionStatus.color} size="sm">{sessionStatus.label}</Chip>}
                    {selected?.kind !== 'regular' && <Chip color="purple" size="sm">{selected?.kind === 'extra_open' ? 'عشوائية' : 'إضافية'}</Chip>}
                  </div>
                  <div className="mt-1 text-xs text-ink-muted">
                    {selected?.gradeName} · {formatDateLong(selected?.date ?? todayDate)}
                  </div>
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-1 text-sm font-bold text-ink-strong">
                    <Clock3 size={15} className="text-ink-muted" />
                    {selected ? `${formatTime12(selected.startTime)} - ${formatTime12(selected.endTime)}` : '—'}
                  </div>
                  <div className="mt-1 text-[10px] text-ink-muted">
                    {stats.total} طالب · {activeRegistrations.length} تسجيل
                  </div>
                </div>
              </div>
              {canRegister && selected && (
                <div className="mt-3 flex items-end gap-2 border-t border-line/60 pt-3">
                  <div className="min-w-0 flex-1">
                    <Input
                      label="ملاحظة الحصة (شرح / واجب)"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="مثال: شرح الوحدة الأولى — واجب صفحة 12"
                      maxLength={1000}
                      data-testid="session-note-input"
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void saveNote()}
                    loading={savingNote}
                    disabled={noteDraft.trim() === (detail?.notes ?? '')}
                    data-testid="session-note-save"
                  >
                    حفظ الملاحظة
                  </Button>
                </div>
              )}
            </Card>

            {detailLoading && <Skeleton className="h-40" />}
            {!detailLoading && detailError && (
              <Card>
                <ErrorState message={errorText(detailError)} onRetry={reloadDetail} />
              </Card>
            )}

            {!detailLoading && !detailError && (
              <>
                {editMode && (
                  <Banner tone="warning" icon={<PencilLine size={15} />}>
                    وضع التعديل — جميع التعديلات مسجلة. أضف التسجيلات الناقصة أو عدّل حالة أي طالب من قائمة الحصة.
                  </Banner>
                )}
                <Card className={`p-4 ${card ? 'border-primary-200' : ''}`}>
                  {card ? (
                    <div className="animate-fade">
                      <div className="flex items-start gap-3">
                        <StudentAvatar studentId={card.studentId} photoPath={card.photoPath} name={card.name} size={64} testId="attendance-photo-img" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xl font-extrabold text-ink-strong">{card.name}</h3>
                            {card.inGroup ? <Chip color="success" size="sm">داخل المجموعة</Chip> : <Chip color="warning" size="sm">خارج المجموعة</Chip>}
                            {card.hasReservedHandout && <Chip color="warning" size="sm">حاجز مذكرة</Chip>}
                            {card.alreadyRegistered && <Chip color="primary" size="sm">مسجل مسبقًا</Chip>}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                            <span>الكود: <b className="num text-ink-strong">{formatCode(card.code)}</b></span>
                            <span>{card.gradeName ?? '—'}</span>
                            <span>المجموعة الأساسية: {card.groupName ?? '—'}</span>
                          </div>
                        </div>
                        {!focusMode && (
                          <PaymentChip state={canMoney ? card.paymentState : card.paymentStateForSecretary} />
                        )}
                      </div>
                      {!focusMode && card.paymentState === 'late' && (
                        <div className="mt-3 flex items-center justify-between gap-2 rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-[11px] font-semibold text-danger">
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle size={14} />
                            متأخر في الدفع {canMoney && card.amountDueCents > 0 ? `— المتبقي ${formatMoney(card.amountDueCents)}` : '— يمكنك المتابعة'}
                          </span>
                          {canPay && payFromAttendance && (
                            <button type="button" className="rounded-md border border-danger-border bg-surface px-2 py-1 text-[10px] font-bold" onClick={openPay}>
                              دفع سريع
                            </button>
                          )}
                        </div>
                      )}
                      {!card.inGroup && !card.inSession && selected?.kind !== 'extra_open' && (
                        <div className="mt-3 rounded-[9px] border border-warning-border bg-warning-bg px-3 py-2 text-[11px] font-semibold text-warning">
                          {makeupEnabled
                            ? outsideWarning
                              ? 'الطالب مش في المجموعة دي — أكّد تسجيله كتعويض.'
                              : 'الطالب مش في المجموعة دي — سيُسجل كتعويض تلقائيًا.'
                            : 'الطالب غير مسجل في هذه المجموعة — التعويض غير مفعّل في الإعدادات.'}
                          {makeupEnabled && outsideWarning && (
                            <div className="mt-2 flex flex-col gap-2">
                              <Select
                                data-testid="attendance-makeup-source"
                                label="ربط بحصة غياب سابقة (اختياري)"
                                value={makeupSource}
                                onChange={(e) => setMakeupSource(e.target.value)}
                                placeholder="بدون ربط"
                                options={makeupOptions.map((option) => ({
                                  value: String(option.sessionId),
                                  label: `${formatDateShort(option.date)} · ${option.groupName ?? 'حصة إضافية'} · ${formatTime12(option.startTime)}`,
                                }))}
                              />
                              <span className="text-[10px] text-ink-muted">
                                {makeupOptions.length === 0
                                  ? 'لا توجد غيابات سابقة قابلة للربط — يمكن تسجيل التعويض بدون ربط.'
                                  : 'الغياب المرتبط يُحسب حضورًا في نسبة الطالب.'}
                              </span>
                              <span className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={() =>
                                  void register({
                                    makeup: true,
                                    makesUpSessionId: makeupSource ? Number(makeupSource) : undefined,
                                  })
                                }
                                disabled={!canMakeup || busy}
                                data-testid="attendance-makeup-confirm"
                              >
                                تسجيل تعويض
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setCode('');
                                  setCard(null);
                                  setCardError(null);
                                  resetFocus();
                                }}
                              >
                                إلغاء
                              </Button>
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-[104px] flex-col items-center justify-center gap-1 text-center">
                      <Users size={28} className="text-ink-faint" />
                      <div className="text-xs font-semibold text-ink-body">امسح كود الطالب أو اكتبه</div>
                      <div className="text-[10px] text-ink-muted">سيظهر كارت الطالب هنا فور تطابق الكود</div>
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
                        setCardError(null);
                      }}
                      onSubmit={submit}
                      disabled={entryLocked}
                      error={Boolean(cardError)}
                      showBarcode={barcodeEnabled}
                      hint={
                        cardError ??
                        (selected?.status === 'finished'
                          ? canEditAfterEnd
                            ? 'وضع التعديل — اكتب الكود ثم اضغط Enter لإضافة تسجيل ناقص'
                            : 'الحصة منتهية — لا تملك صلاحية تعديل الحضور بعد الإنهاء'
                          : selected?.status === 'cancelled'
                            ? 'الحصة ملغية — لا يمكن تسجيل الحضور'
                            : 'اضغط Enter للتسجيل')
                      }
                      autoFocus
                    />
                  </div>
                  <div className="flex w-[150px] flex-col gap-1.5">
                    {cardOutsider ? (
                      <Button
                        size="xl"
                        className="h-code rounded-control"
                        icon={<CheckCircle2 size={20} />}
                        onClick={() =>
                          void register({
                            makeup: true,
                            makesUpSessionId: makeupSource ? Number(makeupSource) : undefined,
                          })
                        }
                        loading={busy}
                        disabled={entryLocked || !sessionId || !makeupEnabled || !canMakeup}
                        data-testid="attendance-makeup-primary"
                      >
                        تسجيل تعويض
                      </Button>
                    ) : (
                      <Button
                        size="xl"
                        className="h-code rounded-control"
                        icon={<CheckCircle2 size={20} />}
                        onClick={registerFromCard}
                        loading={busy}
                        disabled={entryLocked || !sessionId}
                      >
                        تسجيل حضور
                      </Button>
                    )}
                    {card && !cardOutsider && !card.alreadyRegistered && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {allowLate && (
                          <Button
                            variant="secondary"
                            size="sm"
                            data-testid="attendance-late"
                            onClick={() => void register({ late: true })}
                            disabled={entryLocked || busy}
                          >
                            متأخر
                          </Button>
                        )}
                        {canAbsent && (
                          <Button
                            variant="secondary"
                            size="sm"
                            data-testid="attendance-absent"
                            onClick={() => void register({ absent: true })}
                            disabled={entryLocked || busy}
                          >
                            غائب
                          </Button>
                        )}
                      </div>
                    )}
                    <span className="text-center text-[10px] text-ink-muted">Enter</span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  {keypadEnabled && (
                    <div className="mx-auto w-[335px] rounded-card border border-line bg-surface p-3 shadow-card">
                      <Keypad
                        value={code}
                        onChange={(next) => {
                          setCode(next);
                          setCardError(null);
                        }}
                        onSubmit={submit}
                        order={keypadOrder}
                        disabled={entryLocked}
                      />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-2">
                    {last && (
                      <div className="rounded-[10px] border border-success-border bg-success-bg/60 px-3 py-2">
                        <div className="flex items-center justify-between text-[10px] text-success">
                          <span className="flex items-center gap-1 font-bold">
                            <History size={12} />
                            آخر تسجيل
                          </span>
                          <span className="num">{formatTime12(last.at)}</span>
                        </div>
                        <div className="mt-1 text-xs font-bold text-ink-strong">{last.name}</div>
                        <div className="text-[10px] text-ink-muted">كود {formatCode(last.code)} · {last.status}</div>
                      </div>
                    )}
                    <div className="relative">
                      <Button
                        variant="secondary"
                        fullWidth
                        iconEnd={<ChevronDown size={14} />}
                        onClick={() => setShowOps((v) => !v)}
                        disabled={!card}
                        aria-haspopup="menu"
                        aria-expanded={showOps}
                      >
                        عمليات
                      </Button>
                      {showOps && card && (
                        <>
                          <div className="fixed inset-0 z-30" onClick={() => setShowOps(false)} />
                          <div className="absolute start-0 top-11 z-40 w-full overflow-hidden rounded-[10px] border border-line bg-surface py-1 shadow-popup">
                            {!focusMode && canPay && payFromAttendance && (
                              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-right text-[11px] text-ink-body hover:bg-primary-50" onClick={openPay}>
                                <Wallet size={14} className="text-primary-700" />
                                دفع اشتراك
                              </button>
                            )}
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
                                <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-right text-[11px] text-ink-body hover:bg-primary-50" onClick={() => openHandout('deliver')}>
                                  <CheckCircle2 size={14} className="text-success" />
                                  تسليم مذكرة
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => void undo()} disabled={activeRegistrations.length === 0}>
                      تراجع عن آخر تسجيل
                    </Button>
                    {editMode && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Users size={14} />}
                        data-testid="attendance-add-open"
                        onClick={() => setAddOpen(true)}
                      >
                        إضافة تسجيل
                      </Button>
                    )}
                    {selected?.status === 'upcoming' && canRegister && (
                      <Button variant="secondary" size="sm" icon={<PlayCircle size={14} />} onClick={async () => {
                        try {
                          await invoke('sessions.start', { id: sessionId });
                          toast('success', 'بدأت الحصة');
                          refreshAll();
                        } catch (err) {
                          toast('error', errorText(err));
                        }
                      }}>
                        بدء الحصة
                      </Button>
                    )}
                  </div>
                </div>

                {!canRegister && <Banner tone="warning">حسابك لا يملك صلاحية تسجيل الحضور — يمكنك المتابعة فقط.</Banner>}
              </>
            )}
          </div>

          <Card className="flex min-h-[520px] flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h3 className="text-sm font-bold text-ink-strong">قائمة الحصة</h3>
              <Chip color="primary" size="sm">{stats.total} طالب</Chip>
            </div>
            <Tabs
              items={[
                { key: 'roster', label: `طلاب المجموعة (${stats.total})`, icon: <Users size={14} /> },
                { key: 'log', label: 'تسجيلات الحضور', icon: <History size={14} /> },
              ]}
              value={tab}
              onChange={setTab}
            />
            <div className="p-3">
              <div className="relative">
                <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث عن طالب..."
                  className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'roster' &&
                filteredRoster.map((student) => (
                  <div
                    key={student.studentId}
                    className="flex items-center gap-1 border-b border-line/50 px-2 hover:bg-primary-50/40"
                  >
                    <button
                      type="button"
                      data-testid={`attendance-roster-${student.code}`}
                      onClick={() => setStudentId(student.studentId)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2.5 pe-2 text-right"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="num flex h-7 w-9 shrink-0 items-center justify-center rounded-md bg-neutral-bg text-[10px] font-bold text-ink-muted">{formatCode(student.code)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-ink-body">{student.name}</span>
                          {student.hasReservedHandout && <span className="text-[9px] font-semibold text-warning">حاجز مذكرة</span>}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {!focusMode && <PaymentChip state={student.paymentState} size="sm" />}
                        {student.attendance ? (
                          <Chip color={student.attendance.status === 'absent' ? 'danger' : student.attendance.status === 'late' ? 'warning' : 'success'} size="sm">
                            {student.attendance.status === 'absent' ? 'غائب' : student.attendance.status === 'late' ? 'متأخر' : 'حضر'}
                          </Chip>
                        ) : (
                          <Chip color="neutral" size="sm">—</Chip>
                        )}
                      </span>
                    </button>
                    {editMode && student.attendance && (
                      <button
                        type="button"
                        aria-label={`إجراءات ${student.name}`}
                        title="إجراءات التسجيل"
                        onClick={() => setEditRow(student.attendance)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-primary-50 hover:text-ink-strong"
                      >
                        <MoreVertical size={15} />
                      </button>
                    )}
                  </div>
                ))}
              {tab === 'log' &&
                registrations
                  .filter((row) => !search || row.name.includes(search) || String(row.code).includes(search))
                  .map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center gap-1 border-b border-line/50 px-2 hover:bg-primary-50/40"
                    >
                      <button
                        type="button"
                        onClick={() => setStudentId(row.studentId)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2.5 pe-2 text-right"
                      >
                        <span className="num text-[10px] text-ink-faint">{row.recordedAt ? formatTime12(row.recordedAt) : '—'}</span>
                        <span className="min-w-0 flex-1 text-right">
                          <span className={`block truncate text-xs font-semibold ${row.cancelledAt ? 'text-ink-faint line-through' : 'text-ink-body'}`}>{row.name}</span>
                          <span className="num block text-[9px] text-ink-faint">
                            ({formatCode(row.code)})
                            {row.cancelledAt && row.cancelReason ? ` · ألغاه ${row.cancelledByName ?? '—'}: ${row.cancelReason}` : ''}
                          </span>
                        </span>
                        {row.cancelledAt ? (
                          <Chip size="sm" color="neutral">ملغي</Chip>
                        ) : (
                          <Chip size="sm" color={row.type === 'makeup' ? 'purple' : 'success'}>
                            {row.type === 'makeup' ? 'تعويض' : row.status === 'late' ? 'متأخر' : 'حضر'}
                          </Chip>
                        )}
                      </button>
                      {editMode && !row.cancelledAt && (
                        <button
                          type="button"
                          aria-label={`إجراءات ${row.name}`}
                          title="إجراءات التسجيل"
                          onClick={() => setEditRow(row)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-primary-50 hover:text-ink-strong"
                        >
                          <MoreVertical size={15} />
                        </button>
                      )}
                    </div>
                  ))}
              {(tab === 'roster' ? filteredRoster.length : registrations.length) === 0 && (
                <EmptyState title={tab === 'roster' ? 'لا يوجد طلاب في القائمة' : 'لا توجد تسجيلات بعد'} />
              )}
            </div>
            <button type="button" className="border-t border-line py-2.5 text-center text-[11px] font-bold text-primary-700 hover:bg-primary-50" onClick={() => navigate('groups')}>
              عرض تفاصيل الحصة
            </button>
          </Card>
        </div>
      )}

      <StudentPanel
        studentId={studentId}
        open={studentId != null}
        contextChip={panelSessionChip}
        onClose={() => setStudentId(null)}
        // Edit and archive live on the students screen; jump there with the card open.
        onEdit={(student) => {
          setStudentId(null);
          navigate('students', String(student.id));
        }}
        onPay={(student) => setPayStudent(student)}
        onArchive={(student) => {
          setStudentId(null);
          navigate('students', String(student.id));
        }}
        onChanged={refreshAll}
      />

      <PaymentDialog
        open={payStudent != null}
        student={payStudent}
        onClose={() => {
          setPayStudent(null);
          resetFocus();
        }}
        onPaid={() => {
          refreshAll();
          toast('success', 'تم تسجيل الدفعة');
        }}
      />

      <HandoutDialog
        open={handoutStudent != null}
        student={handoutStudent}
        initialAction={handoutStudent?.action}
        onClose={() => {
          setHandoutStudent(null);
          resetFocus();
        }}
        onDone={refreshAll}
      />

      <EditAttendanceDialog
        row={editRow}
        open={editRow != null}
        onClose={() => {
          setEditRow(null);
          resetFocus();
        }}
        onChanged={refreshAll}
        allowLate={allowLate}
      />

      <AddAttendanceDialog
        sessionId={sessionId}
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          resetFocus();
        }}
        onAdded={refreshAll}
      />
    </>
  );
}

function StatLine({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-2.5">
      <span className="text-[11px] font-semibold text-ink-muted">{label}</span>
      <span className={`num text-lg font-extrabold ${tone}`}>{value}</span>
    </div>
  );
}
