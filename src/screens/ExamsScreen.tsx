import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Info,
  Keyboard,
  Plus,
  Save,
  UserRound,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input, Select } from '@/components/ui/input';
import { Popup } from '@/components/ui/popup';
import { DataTable, type Column } from '@/components/ui/data-table';
import { EmptyState, Banner, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Keypad } from '@/components/ui/keypad';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatTime12, percent, scoreChipColor, today } from '@/lib/format';
import { playTone, useSettingBool, useSettingNumber } from '@/lib/settings';
import { isAssessmentExpired } from '@shared/domain/assessment';
import type { ExamRosterRow, ExamRow, Grade, Group } from '@shared/types';

interface ExamSummary {
  maxDegree: number;
  average: number | null;
  averagePercent: number | null;
  entered: number;
  total: number;
  passRate: number | null;
  lastAt: string | null;
}

interface RecentScore {
  studentId: number;
  name: string;
  code: number;
  degree: number;
  percent: number;
  at: string;
}

const EMPTY_FORM = { name: '', gradeId: '', groupId: '', maxDegree: '100', passDegree: '', date: today(), time: '' };

type ScreenKind = 'exam' | 'daily' | 'weekly';
const KIND_LABEL: Record<ScreenKind, string> = { exam: 'الامتحانات', daily: 'متابعة يومية', weekly: 'متابعة أسبوعية' };

export function ExamsScreen() {
  const toast = useAppStore((s) => s.toast);
  // Three tabs over one record type: exams, daily follow-ups, weekly follow-ups.
  const [kind, setKind] = useState<ScreenKind>('exam');
  const isFollowup = kind !== 'exam';
  const examWord = isFollowup ? 'هذه المتابعة' : 'هذا الامتحان';
  const canViewFollowups = usePerm('followups.view');
  const canCreate = usePerm(isFollowup ? 'followups.create' : 'settings.manage');
  const canEnter = usePerm(isFollowup ? 'followups.enter' : 'exams.enter');
  const canExport = usePerm('reports.export');
  const keypadEnabled = useSettingBool('attendance.keypadEnabled', true);
  const followupMaxDegree = useSettingNumber('followups.defaultMaxDegree', 10);

  // One remembered selection per tab: switching tabs must never carry an id
  // from the other kind, and coming back should reopen the last record.
  const [selections, setSelections] = useState<Record<ScreenKind, string>>({ exam: '', daily: '', weekly: '' });
  const examId = selections[kind];
  const setExamId = (id: string) => setSelections((prev) => ({ ...prev, [kind]: id }));
  const [code, setCode] = useState('');
  const [degree, setDegree] = useState('');
  const [student, setStudent] = useState<ExamRosterRow | null>(null);
  const [message, setMessage] = useState<{ tone: 'danger' | 'warning' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [rosterFilter, setRosterFilter] = useState<'all' | 'entered' | 'missing'>('all');
  // Owner request: an exam/follow-up whose day (and time, when set) has passed
  // disappears from the selector used to enter codes and grades. Scores stay
  // saved and the expired records can still be shown on demand.
  const [showExpired, setShowExpired] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  // A second Enter is required before an existing score is overwritten.
  const [replacePending, setReplacePending] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const degreeRef = useRef<HTMLInputElement>(null);

  const {
    data: exams,
    loading: examsLoading,
    error: examsError,
    reload: reloadExams,
  } = useQuery<ExamRow[]>(isFollowup ? 'followups.list' : 'exams.list', isFollowup ? { kind } : {}, [kind]);
  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: groups } = useQuery<Group[]>('groups.list', { includeArchived: false });
  const listRows = exams ?? [];
  const expiredRows = listRows.filter((row) => isAssessmentExpired(row.date, row.time, nowDate));
  const visibleRows = showExpired ? listRows : listRows.filter((row) => !isAssessmentExpired(row.date, row.time, nowDate));
  // A row only counts while its kind matches the tab; a list left over from the
  // previously selected tab must not drive this tab's queries or its selection.
  const rowBelongs = (row: ExamRow) => (isFollowup ? row.kind !== 'exam' : row.kind === 'exam');
  const selectedRow =
    visibleRows.find((row) => String(row.id) === examId && rowBelongs(row)) ??
    visibleRows.find(rowBelongs) ??
    null;
  const activeExamId = selectedRow?.id ?? 0;
  const activeInList = selectedRow != null;
  // The header reads the authoritative row so the counters refresh right after
  // each score entry instead of waiting for the whole list to reload.
  const { data: examDetail, reload: reloadExamDetail } = useQuery<ExamRow>(
    'exams.get',
    { id: activeExamId || 1 },
    [activeExamId, kind],
    activeExamId > 0 && activeInList && !isFollowup,
  );

  const { data: roster, reload: reloadRoster } = useQuery<{ exam: ExamRow; students: ExamRosterRow[] }>(
    isFollowup ? 'followups.roster' : 'exams.roster',
    { id: activeExamId || 1 },
    [activeExamId, kind],
    activeExamId > 0 && activeInList,
  );
  const examCandidate = examDetail ?? roster?.exam ?? listRows.find((e) => e.id === activeExamId) ?? null;
  // A row cached from the other tab must never render here: this tab owns its kind.
  const exam =
    examCandidate && (isFollowup ? examCandidate.kind !== 'exam' : examCandidate.kind === 'exam')
      ? examCandidate
      : null;
  const { data: summary, reload: reloadSummary } = useQuery<ExamSummary>(
    isFollowup ? 'followups.summary' : 'exams.summary',
    { id: activeExamId || 1 },
    [activeExamId, kind],
    activeExamId > 0 && activeInList,
  );
  const { data: recent, reload: reloadRecent } = useQuery<RecentScore[]>(
    isFollowup ? 'followups.recent' : 'exams.recent',
    { examId: activeExamId || 1, limit: 7 },
    [activeExamId, kind],
    activeExamId > 0 && activeInList,
  );

  const focusCode = useCallback(() => {
    window.setTimeout(() => codeRef.current?.focus(), 60);
  }, []);

  useEffect(() => {
    focusCode();
  }, [activeExamId, focusCode]);

  const rosterRows = roster?.students ?? [];
  const filteredRoster = useMemo(() => {
    if (rosterFilter === 'entered') return rosterRows.filter((r) => r.degree != null);
    if (rosterFilter === 'missing') return rosterRows.filter((r) => r.degree == null);
    return rosterRows;
  }, [rosterRows, rosterFilter]);

  const lookup = (value: string) => {
    setMessage(null);
    if (!value.trim()) return;
    const found = rosterRows.find((r) => String(r.code) === value.trim());
    if (!found) {
      setStudent(null);
      setMessage({ tone: 'danger', text: `كود غير موجود — الطالب غير مسجل في ${examWord}` });
      return;
    }
    setStudent(found);
    setReplacePending(false);
    if (found.degree != null) {
      setMessage({
        tone: 'warning',
        text: `الدرجة المسجّلة: ${found.degree} — أي درجة جديدة ستستبدلها. اكتب الدرجة ثم اضغط Enter للتأكيد.`,
      });
      setDegree(String(found.degree));
    } else {
      setMessage(null);
      setDegree('');
    }
    window.setTimeout(() => degreeRef.current?.focus(), 40);
  };

  const resetEntry = () => {
    setCode('');
    setDegree('');
    setStudent(null);
    setMessage(null);
    setReplacePending(false);
    focusCode();
  };

  const saveScore = async () => {
    if (!exam || busy) return;
    if (!code.trim()) {
      setMessage({ tone: 'danger', text: 'أدخل كود الطالب أولًا' });
      focusCode();
      return;
    }
    const degreeValue = Number(degree);
    if (degree.trim() === '' || Number.isNaN(degreeValue)) {
      setMessage({ tone: 'danger', text: 'أدخل الدرجة أولًا' });
      degreeRef.current?.focus();
      return;
    }
    if (degreeValue < 0 || degreeValue > exam.maxDegree) {
      setMessage({ tone: 'danger', text: `الدرجة يجب أن تكون من 0 إلى ${exam.maxDegree}` });
      return;
    }
    const target = student ?? rosterRows.find((r) => String(r.code) === code.trim());
    if (!target) {
      setMessage({ tone: 'danger', text: `كود غير موجود — الطالب غير مسجل في ${examWord}` });
      return;
    }
    if (target.degree != null && target.degree !== degreeValue && !replacePending) {
      setReplacePending(true);
      setMessage({
        tone: 'warning',
        text: `تأكيد الاستبدال: ${target.degree} ← ${degreeValue} — اضغط Enter مرة أخرى للتأكيد.`,
      });
      degreeRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await invoke(isFollowup ? 'followups.enterScore' : 'exams.enterScore', {
        examId: exam.id,
        studentId: target.studentId,
        degree: degreeValue,
      });
      setReplacePending(false);
      playTone('success');
      toast('success', `تم تسجيل درجة ${target.name}`);
      resetEntry();
      reloadRoster();
      reloadRecent();
      reloadSummary();
      reloadExamDetail();
      reloadExams();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const createExam = async () => {
    if (busy) return;
    const maxDegree = Number(form.maxDegree);
    if (!form.name.trim()) return setFormError(isFollowup ? 'اسم المتابعة مطلوب' : 'اسم الامتحان مطلوب');
    if (!form.gradeId) return setFormError('اختر الصف');
    if (!Number.isFinite(maxDegree) || maxDegree <= 0) return setFormError('الدرجة الكاملة غير صحيحة');
    setBusy(true);
    try {
      const created = await invoke<ExamRow>(isFollowup ? 'followups.create' : 'exams.create', {
        ...(isFollowup ? { kind } : {}),
        name: form.name.trim(),
        gradeId: Number(form.gradeId),
        groupId: form.groupId ? Number(form.groupId) : null,
        maxDegree,
        passDegree: form.passDegree.trim() ? Number(form.passDegree) : null,
        date: form.date,
        time: form.time ? form.time : null,
      });
      toast('success', isFollowup ? 'تم إنشاء المتابعة' : 'تم إنشاء الامتحان');
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      reloadExams();
      setExamId(String(created.id));
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const exportRoster = async () => {
    if (!exam || busy) return;
    setBusy(true);
    try {
      await invoke('exports.table', {
        fileName: `كشف درجات ${exam.name}`,
        sheetName: 'الدرجات',
        title: exam.name,
        subtitle: `${exam.gradeName}${exam.groupName ? ` · ${exam.groupName}` : ' · كل المجموعات'} — الدرجة الكاملة ${exam.maxDegree}`,
        columns: [
          { header: 'الكود', key: 'code', width: 12 },
          { header: 'الطالب', key: 'name', width: 32 },
          { header: 'الدرجة', key: 'degree', width: 10 },
          { header: 'النسبة %', key: 'percent', width: 12 },
        ],
        rows: rosterRows.map((row) => ({
          code: row.code,
          name: row.name,
          degree: row.degree ?? '',
          percent: row.percent ?? '',
        })),
      });
      toast('success', 'تم تصدير كشف الدرجات');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const recentColumns: Column<RecentScore>[] = [
    { key: 'at', header: 'الوقت', width: '76px', render: (row) => <span className="num text-[10px] text-ink-muted">{formatTime12(row.at)}</span> },
    { key: 'name', header: 'الطالب', render: (row) => <span className="text-[11px] font-semibold text-ink-strong">{row.name}</span> },
    {
      key: 'degree',
      header: 'الدرجة',
      width: '58px',
      align: 'center',
      render: (row) => (
        <Chip size="sm" color={scoreChipColor(row.percent)}>
          {row.degree}
        </Chip>
      ),
    },
  ];

  const groupOptions = (groups ?? []).filter((g) => !form.gradeId || g.gradeId === Number(form.gradeId));
  const degreeInvalid = exam != null && degree.trim() !== '' && Number(degree) > exam.maxDegree;
  const degreeWarning = degreeInvalid && message?.tone !== 'danger';

  return (
    <>
      <PageHeader
        subtitle={isFollowup ? 'تسجيل متابعات الطلاب اليومية والأسبوعية' : 'إدخال درجات الامتحانات بسرعة ودقة'}
        actions={
          canCreate ? (
            <Button
              icon={<Plus size={17} />}
              onClick={() => {
                setForm(isFollowup ? { ...EMPTY_FORM, maxDegree: String(followupMaxDegree) } : EMPTY_FORM);
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              {isFollowup ? (kind === 'daily' ? 'متابعة يومية جديدة' : 'متابعة أسبوعية جديدة') : 'امتحان جديد'}
            </Button>
          ) : undefined
        }
      />

      {canViewFollowups && (
        <div className="mb-3 inline-flex max-w-full gap-1 rounded-control border border-line bg-surface p-1" role="tablist" aria-label="نوع التقييم">
          {(['exam', 'daily', 'weekly'] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={kind === item}
              data-testid={`kind-tab-${item}`}
              onClick={() => {
                if (kind === item) return;
                setKind(item);
                setShowExpired(false);
                resetEntry();
                setForm(EMPTY_FORM);
              }}
              className={`h-8 min-w-[104px] rounded-chip px-4 text-[11px] font-bold transition-colors ${
                kind === item ? 'bg-primary-600 text-white' : 'text-ink-muted hover:text-ink-strong'
              }`}
            >
              {KIND_LABEL[item]}
            </button>
          ))}
        </div>
      )}

      <Card className="mb-2 p-2.5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[260px] flex-1">
            <Select
              label={isFollowup ? 'المتابعة' : 'الامتحان'}
              value={activeExamId ? String(activeExamId) : ''}
              onChange={(e) => { setExamId(e.target.value); resetEntry(); }}
              options={visibleRows.map((e) => ({ value: e.id, label: `${e.name} — ${e.gradeName} · ${e.date}${e.time ? ` ${e.time}` : ''}` }))}
              placeholder={
                listRows.length === 0 ? (isFollowup ? 'لا توجد متابعات بعد' : 'لا توجد امتحانات بعد') : isFollowup ? 'اختر المتابعة' : 'اختر الامتحان'
              }
            />
          </div>
          {expiredRows.length > 0 && (
            <button
              type="button"
              data-testid="exams-show-expired"
              onClick={() => setShowExpired((v) => !v)}
              className={`mb-0.5 h-9 rounded-control border px-3 text-[10px] font-semibold ${
                showExpired ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line text-ink-muted hover:text-ink-strong'
              }`}
            >
              {showExpired ? 'إخفاء المنتهية' : `إظهار المنتهية (${expiredRows.length})`}
            </button>
          )}
          {exam && (
            <div className="flex flex-wrap items-center justify-end gap-1.5 pb-0.5 text-[10px] text-ink-muted">
              <Chip size="sm" color={isFollowup ? 'purple' : 'primary'}>
                {KIND_LABEL[kind]}
              </Chip>
              <span className="rounded-chip bg-neutral-bg px-2 py-1">
                {exam.gradeName}{exam.groupName ? ` · ${exam.groupName}` : ' · كل المجموعات'}
              </span>
              <span className="num rounded-chip bg-neutral-bg px-2 py-1">{exam.date}{exam.time ? ` · ${exam.time}` : ''}</span>
              <span className="rounded-chip bg-neutral-bg px-2 py-1">
                الدرجة الكاملة <b className="num text-ink-strong">{exam.maxDegree}</b>
              </span>
              <span className="rounded-chip bg-neutral-bg px-2 py-1">
                <b className="num text-ink-strong">{exam.enteredCount} / {exam.studentsCount}</b> طالب
              </span>
            </div>
          )}
        </div>
      </Card>

      {examsLoading && !exam && (
        <Card className="p-4" data-testid="exams-loading">
          <Skeleton className="mb-3 h-9 w-56" />
          <div className="grid grid-cols-[minmax(0,1fr)_330px] gap-3">
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
        </Card>
      )}

      {examsError && !exam && (
        <Card className="p-2" data-testid="exams-list-error">
          <ErrorState message={errorText(examsError)} onRetry={reloadExams} />
        </Card>
      )}

      {!examsLoading && !examsError && !exam && (
        <Card className="p-4" data-testid="exams-empty">
          <EmptyState
            icon={<ClipboardList size={26} />}
            title={
              listRows.length === 0
                ? isFollowup
                  ? `لا توجد ${kind === 'daily' ? 'متابعات يومية' : 'متابعات أسبوعية'} بعد`
                  : 'لا توجد امتحانات بعد'
                : visibleRows.length === 0
                  ? isFollowup
                    ? 'لا توجد متابعات حالية'
                    : 'لا توجد امتحانات حالية'
                  : isFollowup
                    ? 'لا توجد متابعة محددة'
                    : 'لا يوجد امتحان محدد'
            }
            description={
              listRows.length > 0 && visibleRows.length === 0
                ? 'انتهى وقت كل السجلات في هذه القائمة وأُخفيت من الاختيار. استخدم «إظهار المنتهية» إذا احتجت تعديل درجات قديمة.'
                : canCreate
                  ? isFollowup
                    ? 'أنشئ أول متابعة من هنا، ثم اكتب كود الطالب ودرجته بنفس طريقة الامتحانات.'
                    : 'أنشئ أول امتحان من هنا، ثم اكتب كود الطالب ودرجته.'
                  : isFollowup
                    ? 'اطلب من الأدمن إنشاء متابعة أولًا.'
                    : 'اطلب من الأدمن إنشاء امتحان أولًا.'
            }
            action={
              canCreate ? (
                <Button
                  icon={<Plus size={16} />}
                  onClick={() => {
                    setForm(isFollowup ? { ...EMPTY_FORM, maxDegree: String(followupMaxDegree) } : EMPTY_FORM);
                    setFormError(null);
                    setCreateOpen(true);
                  }}
                >
                  {isFollowup ? (kind === 'daily' ? 'متابعة يومية جديدة' : 'متابعة أسبوعية جديدة') : 'امتحان جديد'}
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      {exam && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_330px] items-stretch gap-3 min-[1440px]:grid-cols-[minmax(0,1fr)_335px_330px]">
            <div className="flex flex-col gap-3">
              <Card className={`p-3 transition-colors ${student ? 'border-success-border bg-success-bg/25' : ''}`}>
                {student ? (
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface text-ink-faint">
                      <UserRound size={24} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-extrabold text-ink-strong">{student.name}</h2>
                        <Chip color={student.degree != null ? 'success' : 'primary'} size="sm">
                          {student.degree != null ? 'طالب مسجل' : 'طالب جديد'}
                        </Chip>
                      </div>
                      <div className="mt-1 text-[11px] text-ink-muted">
                        الكود: <b className="num text-ink-strong">{formatCode(student.code)}</b> · {exam.gradeName}
                        {student.groupName ? ` · ${student.groupName}` : ''}
                      </div>
                    </div>
                    {student.degree != null && (
                      <div className="text-left">
                        <div className="text-[10px] text-ink-muted">الدرجة الحالية</div>
                        <div className="num text-lg font-extrabold text-success">{student.degree} / {exam.maxDegree}</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex h-[70px] flex-col items-center justify-center gap-1 text-center">
                    <Users size={26} className="text-ink-faint" />
                    <div className="text-xs font-semibold text-ink-body">اكتب كود الطالب أو امسحه</div>
                    <div className="text-[10px] text-ink-muted">سيظهر اسم الطالب هنا بعد إدخال الكود</div>
                  </div>
                )}
              </Card>

              <Card className="p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink-strong">إدخال الدرجة</h3>
                  <span className="text-[10px] text-ink-muted">الدرجة من 0 إلى {exam.maxDegree}</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_112px] items-end gap-2">
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-ink-body">كود الطالب</div>
                    <div className="relative">
                      <input
                        ref={codeRef}
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value.replace(/[^\dA-Za-z-]/g, ''));
                          setStudent(null);
                          setMessage(null);
                          // A new code cancels a pending replace confirmation.
                          setReplacePending(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            lookup(code);
                          }
                        }}
                        dir="ltr"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="أدخل كود الطالب"
                        className="h-14 w-full rounded-control border-2 border-primary-600 bg-surface px-3 text-center text-lg font-semibold tracking-wider text-ink-strong placeholder:text-sm placeholder:font-normal placeholder:text-ink-faint focus:outline-none focus:ring-4 focus:ring-primary-600/15"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-ink-body">الدرجة</div>
                    <input
                      ref={degreeRef}
                      value={degree}
                      onChange={(e) => { setDegree(e.target.value.replace(/[^\d.]/g, '')); setReplacePending(false); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void saveScore();
                        }
                      }}
                      dir="ltr"
                      inputMode="decimal"
                      placeholder="أدخل الدرجة"
                      className="h-14 w-full rounded-control border border-line bg-surface px-2 text-center text-base font-semibold text-ink-strong placeholder:text-xs placeholder:font-normal placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                    />
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-ink-muted">
                  <span>كود الطالب ثم Enter للجلب</span>
                  <span>الدرجة ثم Enter للتسجيل</span>
                </div>
              </Card>

              {(Boolean(message) || !canEnter || degreeWarning) && (
                <div className="flex flex-col gap-2">
                  {message && (
                    <Banner
                      tone={message.tone}
                      icon={message.tone === 'danger' ? <AlertCircle size={16} /> : message.tone === 'warning' ? <AlertCircle size={16} /> : <Info size={16} />}
                    >
                      {message.text}
                    </Banner>
                  )}
                  {!canEnter && <Banner tone="warning" icon={<Info size={16} />}>لا توجد صلاحية لإدخال الدرجات.</Banner>}
                  {degreeWarning && (
                    <Banner tone="danger" icon={<AlertCircle size={16} />}>الدرجة يجب أن تكون من 0 إلى {exam.maxDegree}</Banner>
                  )}
                </div>
              )}

              <div className="grid grid-cols-4 gap-2.5">
                <SummaryCard
                  label="آخر تسجيل"
                  value={summary?.lastAt ? formatTime12(summary.lastAt) : '—'}
                  sub={summary?.entered ? `${summary.entered} درجة` : 'لا يوجد'}
                  icon={<CheckCircle2 size={18} />}
                  tone="success"
                />
                <SummaryCard
                  label="نسبة الإدخال"
                  value={summary && summary.total > 0 ? percent((summary.entered * 100) / summary.total) : '—'}
                  sub={`${summary?.entered ?? 0} من ${summary?.total ?? 0} طالب`}
                  icon={<ClipboardList size={18} />}
                  tone="purple"
                />
                <SummaryCard
                  label="متوسط الدرجات"
                  value={summary?.average != null ? String(Math.round(summary.average * 10) / 10) : '—'}
                  sub={`من ${summary?.maxDegree ?? exam.maxDegree}`}
                  icon={<Award size={18} />}
                  tone="primary"
                />
                <SummaryCard
                  label="الدرجة الكاملة"
                  value={String(exam.maxDegree)}
                  sub={`نسبة النجاح ${percent(summary?.passRate)}`}
                  icon={<Info size={18} />}
                  tone="warning"
                />
              </div>
            </div>

            {/* The keypad sits in its own middle column at the default window
                size, exactly like Attendance: a 335px card beside the entry
                information, never stretched under it. */}
            {keypadEnabled && (
              <div className="flex min-w-0 flex-col gap-3 self-start">
              <div data-testid="exams-keypad" className="min-w-0 rounded-card border border-line bg-surface p-3 shadow-card">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink-strong">
                    <Keyboard size={15} className="text-primary-700" />
                    لوحة المفاتيح
                  </h3>
                  <span className="text-[10px] text-ink-muted">كود الطالب</span>
                </div>
                <Keypad
                  value={code}
                  onChange={(next) => {
                    setCode(next);
                    setStudent(null);
                    setMessage(null);
                    setReplacePending(false);
                  }}
                  onSubmit={() => (student ? void saveScore() : lookup(code))}
                  disabled={!canEnter}
                />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={resetEntry}>
                    مسح
                  </Button>
                  <Button
                    icon={<Save size={16} />}
                    onClick={() => (student ? void saveScore() : lookup(code))}
                    loading={busy}
                    disabled={!canEnter}
                  >
                    {student ? 'تسجيل' : 'جلب'}
                  </Button>
                </div>
              </div>
              <Card className="p-3">
                <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold text-ink-strong">
                  <Info size={13} className="text-primary-700" />
                  نصيحة
                </h3>
                <p className="text-[10px] leading-relaxed text-ink-muted">
                  اكتب كود الطالب ثم Enter للجلب، ثم الدرجة ثم Enter للتسجيل. زر مسح يفرغ الإدخال دون حذف أي درجة.
                </p>
              </Card>
              </div>
            )}

            <div className="flex flex-col gap-3">
              <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink-strong">
                    <Clock size={14} className="text-primary-700" />
                    آخر التسجيلات
                  </h3>
                  <span className="num text-[10px] text-ink-muted">{recent?.length ?? 0}</span>
                </div>
                <DataTable
                  columns={recentColumns}
                  rows={(recent ?? []).slice(0, 5)}
                  rowKey={(row) => `${row.studentId}-${row.at}`}
                  compact
                  empty={<div className="py-4 text-center text-[10px] text-ink-muted">لا توجد تسجيلات بعد</div>}
                />
              </Card>

              <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink-strong">
                    <Users size={14} className="text-primary-700" />
                    طلاب الامتحان
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {canExport && rosterRows.length > 0 && (
                      <button
                        type="button"
                        data-testid="exam-export"
                        onClick={() => void exportRoster()}
                        title="تصدير كشف الدرجات إلى Excel"
                        className="flex h-6 items-center gap-1 rounded-chip border border-line px-1.5 text-[10px] font-semibold text-ink-muted hover:border-primary-600 hover:text-primary-700"
                      >
                        <Download size={11} /> Excel
                      </button>
                    )}
                    <Chip size="sm" color="primary">{rosterRows.length}</Chip>
                  </div>
                </div>
                <div className="flex gap-1 border-b border-line/60 px-3 py-2">
                  {([
                    { key: 'all', label: 'الكل' },
                    { key: 'entered', label: 'تم' },
                    { key: 'missing', label: 'متبقي' },
                  ] as const).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setRosterFilter(item.key)}
                      className={`h-7 rounded-chip border px-2 text-[10px] font-semibold ${
                        rosterFilter === item.key ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line text-ink-muted'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="max-h-[300px] overflow-y-auto">
                  {filteredRoster.map((row) => (
                    <button
                      key={row.studentId}
                      type="button"
                      onClick={() => {
                        setCode(String(row.code));
                        lookup(String(row.code));
                      }}
                      className="flex w-full items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-right hover:bg-primary-50/50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-semibold text-ink-body">{row.name}</span>
                        <span className="num block text-[9px] text-ink-faint">{formatCode(row.code)}</span>
                      </span>
                      {row.degree == null ? (
                        <span className="text-[10px] text-ink-faint">—</span>
                      ) : (
                        <Chip size="sm" color={scoreChipColor(row.percent)}>
                          {row.degree}
                        </Chip>
                      )}
                    </button>
                  ))}
                  {filteredRoster.length === 0 && <div className="py-6 text-center text-[10px] text-ink-muted">لا يوجد طلاب مطابقون</div>}
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      <Popup
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isFollowup ? `متابعة ${kind === 'daily' ? 'يومية' : 'أسبوعية'} جديدة` : 'امتحان جديد'}
        confirmLabel={isFollowup ? 'إنشاء المتابعة' : 'إنشاء الامتحان'}
        onConfirm={() => void createExam()}
        loading={busy}
      >
        <div className="flex flex-col gap-3">
          <Input
            label={isFollowup ? 'اسم المتابعة *' : 'اسم الامتحان *'}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={isFollowup ? 'مثال: واجب الرياضيات — الحصة الأولى' : 'مثال: امتحان شهر مايو — الرياضيات'}
            autoFocus
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="الصف *"
              value={form.gradeId}
              onChange={(e) => setForm({ ...form, gradeId: e.target.value, groupId: '' })}
              options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))}
              placeholder="اختر الصف"
            />
            <Select
              label="المجموعة"
              value={form.groupId}
              onChange={(e) => setForm({ ...form, groupId: e.target.value })}
              options={groupOptions.map((g) => ({ value: g.id, label: g.name }))}
              placeholder="كل المجموعات"
            />
          </div>
          <div className="grid grid-cols-4 gap-3">
            <Input label="الدرجة الكاملة *" value={form.maxDegree} onChange={(e) => setForm({ ...form, maxDegree: e.target.value.replace(/[^\d.]/g, '') })} dir="ltr" className="text-center" />
            <Input label="درجة النجاح" value={form.passDegree} onChange={(e) => setForm({ ...form, passDegree: e.target.value.replace(/[^\d.]/g, '') })} dir="ltr" className="text-center" placeholder="تلقائي" />
            <Input label="التاريخ *" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="num" />
            <Input
              label="الوقت (اختياري)"
              type="time"
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
              className="num"
              data-testid="exam-time-input"
            />
          </div>
          <p className="text-[10px] text-ink-muted">
            بعد انتهاء اليوم (أو الوقت المحدد) يختفي السجل من قائمة الاختيار في شاشة إدخال الكود والدرجة، وتبقى درجاته محفوظة.
          </p>
          {formError && <Banner tone="danger">{formError}</Banner>}
        </div>
      </Popup>
    </>
  );
}

function SummaryCard({ label, value, sub, icon, tone }: { label: string; value: string; sub: string; icon: React.ReactNode; tone: 'success' | 'purple' | 'primary' | 'warning' }) {
  const styles = {
    success: 'bg-success-bg text-success',
    purple: 'bg-purple-bg text-purple',
    primary: 'bg-primary-50 text-primary-700',
    warning: 'bg-warning-bg text-warning',
  };
  return (
    <Card className="flex items-center justify-between gap-2 p-3">
      <div className="min-w-0">
        <div className="text-[10px] font-semibold text-ink-muted">{label}</div>
        <div className="num mt-0.5 truncate text-lg font-extrabold text-ink-strong">{value}</div>
        <div className="truncate text-[9px] text-ink-faint">{sub}</div>
      </div>
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</div>
    </Card>
  );
}
