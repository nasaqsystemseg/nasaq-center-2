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
import { EmptyState, Banner } from '@/components/ui/feedback';
import { Keypad } from '@/components/ui/keypad';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatTime12, percent, scoreChipColor, today } from '@/lib/format';
import { playTone, useSettingBool } from '@/lib/settings';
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

const EMPTY_FORM = { name: '', gradeId: '', groupId: '', maxDegree: '100', passDegree: '', date: today() };

export function ExamsScreen() {
  const toast = useAppStore((s) => s.toast);
  const canCreate = usePerm('settings.manage');
  const canEnter = usePerm('exams.enter');
  const canExport = usePerm('reports.export');
  const keypadEnabled = useSettingBool('attendance.keypadEnabled', true);

  const [examId, setExamId] = useState('');
  const [code, setCode] = useState('');
  const [degree, setDegree] = useState('');
  const [student, setStudent] = useState<ExamRosterRow | null>(null);
  const [message, setMessage] = useState<{ tone: 'danger' | 'warning' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [rosterFilter, setRosterFilter] = useState<'all' | 'entered' | 'missing'>('all');
  // A second Enter is required before an existing score is overwritten.
  const [replacePending, setReplacePending] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const degreeRef = useRef<HTMLInputElement>(null);

  const { data: exams, reload: reloadExams } = useQuery<ExamRow[]>('exams.list');
  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: groups } = useQuery<Group[]>('groups.list', { includeArchived: false });
  const activeExamId = Number(examId) || exams?.[0]?.id || 0;
  // The header reads the authoritative exam row so the counters refresh right
  // after each score entry instead of waiting for the whole list to reload.
  const { data: examDetail, reload: reloadExamDetail } = useQuery<ExamRow>(
    'exams.get',
    { id: activeExamId || 1 },
    [activeExamId],
    activeExamId > 0,
  );
  const exam = examDetail ?? exams?.find((e) => e.id === activeExamId) ?? null;

  const { data: roster, reload: reloadRoster } = useQuery<{ exam: ExamRow; students: ExamRosterRow[] }>(
    'exams.roster',
    { id: activeExamId || 1 },
    [activeExamId],
    activeExamId > 0,
  );
  const { data: summary, reload: reloadSummary } = useQuery<ExamSummary>(
    'exams.summary',
    { id: activeExamId || 1 },
    [activeExamId],
    activeExamId > 0,
  );
  const { data: recent, reload: reloadRecent } = useQuery<RecentScore[]>(
    'exams.recent',
    { examId: activeExamId || 1, limit: 7 },
    [activeExamId],
    activeExamId > 0,
  );

  useEffect(() => {
    const first = exams?.[0];
    if (!examId && first) setExamId(String(first.id));
  }, [exams, examId]);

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
      setMessage({ tone: 'danger', text: 'كود غير موجود — الطالب غير مسجل في هذا الامتحان' });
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
    if (!exam) return;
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
      setMessage({ tone: 'danger', text: 'كود غير موجود — الطالب غير مسجل في هذا الامتحان' });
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
      await invoke('exams.enterScore', { examId: exam.id, studentId: target.studentId, degree: degreeValue });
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
    const maxDegree = Number(form.maxDegree);
    if (!form.name.trim()) return setFormError('اسم الامتحان مطلوب');
    if (!form.gradeId) return setFormError('اختر الصف');
    if (!Number.isFinite(maxDegree) || maxDegree <= 0) return setFormError('الدرجة الكاملة غير صحيحة');
    setBusy(true);
    try {
      const created = await invoke<ExamRow>('exams.create', {
        name: form.name.trim(),
        gradeId: Number(form.gradeId),
        groupId: form.groupId ? Number(form.groupId) : null,
        maxDegree,
        passDegree: form.passDegree.trim() ? Number(form.passDegree) : null,
        date: form.date,
      });
      toast('success', 'تم إنشاء الامتحان');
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
    if (!exam) return;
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

  return (
    <>
      <PageHeader
        subtitle="إدخال درجات الامتحانات بسرعة ودقة"
        actions={
          canCreate ? (
            <Button icon={<Plus size={17} />} onClick={() => { setForm(EMPTY_FORM); setFormError(null); setCreateOpen(true); }}>
              امتحان جديد
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-3 p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_220px_180px] items-end gap-3">
          <Select
            label="الامتحان"
            value={activeExamId ? String(activeExamId) : ''}
            onChange={(e) => { setExamId(e.target.value); resetEntry(); }}
            options={(exams ?? []).map((e) => ({ value: e.id, label: `${e.name} — ${e.gradeName}` }))}
            placeholder={exams && exams.length === 0 ? 'لا توجد امتحانات بعد' : 'اختر الامتحان'}
          />
          {exam && (
            <div className="rounded-[9px] bg-neutral-bg px-3 py-2 text-[11px] text-ink-muted">
              <div>الدرجة الكاملة: <b className="num text-ink-strong">{exam.maxDegree}</b></div>
              <div className="num mt-0.5">{exam.date}</div>
            </div>
          )}
          <div className="text-left text-[11px] text-ink-muted">
            {exam ? (
              <>
                <div>{exam.gradeName}{exam.groupName ? ` · ${exam.groupName}` : ' · كل المجموعات'}</div>
                <div className="num mt-0.5">{exam.enteredCount} / {exam.studentsCount} طالب</div>
              </>
            ) : (
              'اختر الامتحان لبدء إدخال الدرجات'
            )}
          </div>
        </div>
      </Card>

      {!exam && (
        <Card>
          <EmptyState
            icon={<ClipboardList size={26} />}
            title="لا يوجد امتحان محدد"
            description={canCreate ? 'أنشئ امتحانًا جديدًا من الزر أعلى الصفحة لبدء إدخال الدرجات.' : 'اطلب من الأدمن إنشاء امتحان أولًا.'}
          />
        </Card>
      )}

      {exam && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_330px] items-start gap-3">
            <div className="flex flex-col gap-3">
              <Card className={`p-4 transition-colors ${student ? 'border-success-border bg-success-bg/25' : ''}`}>
                {student ? (
                  <div className="flex items-center gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface text-ink-faint">
                      <UserRound size={28} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-extrabold text-ink-strong">{student.name}</h2>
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
                  <div className="flex h-[86px] flex-col items-center justify-center gap-1 text-center">
                    <Users size={26} className="text-ink-faint" />
                    <div className="text-xs font-semibold text-ink-body">اكتب كود الطالب أو امسحه</div>
                    <div className="text-[10px] text-ink-muted">سيظهر اسم الطالب هنا بعد إدخال الكود</div>
                  </div>
                )}
              </Card>

              <Card className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink-strong">إدخال الدرجة</h3>
                  <span className="text-[10px] text-ink-muted">الدرجة (من {exam.maxDegree})</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end gap-3">
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-ink-body">كود الطالب</div>
                    <div className="relative">
                      <input
                        ref={codeRef}
                        value={code}
                        onChange={(e) => { setCode(e.target.value.replace(/[^\dA-Za-z-]/g, '')); setStudent(null); setMessage(null); }}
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
                    <div className="mt-1 text-center text-[10px] text-ink-muted">اكتب كود الطالب ثم اضغط Enter</div>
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
                      className="h-14 w-full rounded-control border border-line bg-surface px-3 text-center text-lg font-semibold text-ink-strong placeholder:text-sm placeholder:font-normal placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                    />
                    <div className="mt-1 text-center text-[10px] text-ink-muted">اكتب الدرجة ثم اضغط Enter للتسجيل</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      if (!code.trim()) return focusCode();
                      lookup(code);
                    }}
                  >
                    جلب الطالب
                  </Button>
                  <Button icon={<Save size={16} />} onClick={() => void saveScore()} loading={busy} disabled={!canEnter}>
                    تسجيل الدرجة
                  </Button>
                </div>
              </Card>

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
                {message?.tone !== 'danger' && degree && Number(degree) > exam.maxDegree && (
                  <Banner tone="danger" icon={<AlertCircle size={16} />}>الدرجة يجب أن تكون من 0 إلى {exam.maxDegree}</Banner>
                )}
              </div>

              <div className="grid grid-cols-4 gap-3">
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

            <div className="flex flex-col gap-3">
              {keypadEnabled && (
                <Card className="p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink-strong">
                      <Keyboard size={15} className="text-primary-700" />
                      لوحة المفاتيح
                    </h3>
                    <span className="text-[10px] text-ink-muted">كود الطالب</span>
                  </div>
                  <Keypad
                    value={code}
                    onChange={(next) => { setCode(next); setStudent(null); setMessage(null); }}
                    onSubmit={() => (student ? void saveScore() : lookup(code))}
                    disabled={!canEnter}
                  />
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={resetEntry}>
                      مسح
                    </Button>
                    <Button icon={<Save size={16} />} onClick={() => (student ? void saveScore() : lookup(code))} loading={busy} disabled={!canEnter}>
                      {student ? 'تسجيل' : 'جلب'}
                    </Button>
                  </div>
                </Card>
              )}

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
                  rows={recent ?? []}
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
                <div className="max-h-[360px] overflow-y-auto">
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
        title="امتحان جديد"
        confirmLabel="إنشاء الامتحان"
        onConfirm={() => void createExam()}
        loading={busy}
      >
        <div className="flex flex-col gap-3">
          <Input label="اسم الامتحان *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: امتحان شهر مايو — الرياضيات" autoFocus />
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
          <div className="grid grid-cols-3 gap-3">
            <Input label="الدرجة الكاملة *" value={form.maxDegree} onChange={(e) => setForm({ ...form, maxDegree: e.target.value.replace(/[^\d.]/g, '') })} dir="ltr" className="text-center" />
            <Input label="درجة النجاح" value={form.passDegree} onChange={(e) => setForm({ ...form, passDegree: e.target.value.replace(/[^\d.]/g, '') })} dir="ltr" className="text-center" placeholder="تلقائي" />
            <Input label="التاريخ *" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="num" />
          </div>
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
