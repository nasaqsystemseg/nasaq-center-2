import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Info,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input, Select } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { SidePanel } from '@/components/ui/side-panel';
import { DonutChart, LineChartBox, ScatterChartBox } from '@/components/ui/charts';
import { EmptyState, ErrorState, ProgressRing, Skeleton } from '@/components/ui/feedback';
import { StudentPanel } from '@/components/students/StudentPanel';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatDateShort, formatDateTime, formatMoney, percent } from '@/lib/format';
import { ARABIC_WEEKDAYS } from '@shared/domain/time';
import type { ExamRow, Grade, Group } from '@shared/types';

type Risk = 'green' | 'yellow' | 'red';
type Trend = 'up' | 'down' | 'flat';

interface StudentMetric {
  studentId: number;
  code: number;
  name: string;
  gradeId: number | null;
  gradeName: string | null;
  groupId: number | null;
  groupName: string | null;
  attendanceRate: number | null;
  present: number;
  absent: number;
  attendanceTotal: number;
  avgDegree: number | null;
  examCount: number;
  followupAvg: number | null;
  followupCount: number;
  dailyAvg: number | null;
  weeklyAvg: number | null;
  highAbsence: boolean;
  paymentState: string;
  score: number | null;
  risk: Risk;
  riskReasons: string[];
  trend: Trend;
  stddev: number;
  improvement: number | null;
}

interface GroupDetailData {
  groupId: number;
  name: string;
  gradeName: string;
  studentsCount: number;
  trend: { label: string; avgDegree: number | null; attendanceRate: number | null }[];
  comparison: {
    groupId: number;
    name: string;
    score: number | null;
    avgDegree: number | null;
    attendanceRate: number | null;
    current: boolean;
  }[];
  bestTime: { weekday: number; startTime: string; rate: number; sessions: number } | null;
}

interface PerformanceData {
  from: string;
  to: string;
  generatedAt: string;
  kpis: {
    avgDegree: number | null;
    passRate: number | null;
    passCount: number;
    scoreCount: number;
    followupAvg: number | null;
    followupCount: number;
    attendanceRate: number | null;
    present: number;
    attendanceTotal: number;
    activeStudents: number;
    revenueCents: number | null;
    deltas: { avgDegree: number | null; passRate: number | null; attendanceRate: number | null; activeStudents: number | null; revenueCents: number | null };
  };
  trend: { label: string; avgDegree: number | null; attendanceRate: number | null }[];
  distribution: { band: string; count: number }[];
  scatter: { studentId: number; name: string; attendanceRate: number; avgDegree: number }[];
  groups: {
    groupId: number;
    name: string;
    gradeName: string;
    studentsCount: number;
    avgDegree: number | null;
    followupAvg: number | null;
    attendanceRate: number | null;
    stddev: number;
    score: number | null;
    risk: Risk;
    trend: Trend;
  }[];
  exams: { examId: number; name: string; date: string; avgPercent: number | null; passRate: number | null; difficulty: 'easy' | 'medium' | 'hard' }[];
  followups: { followupId: number; name: string; kind: 'daily' | 'weekly'; date: string; avgPercent: number | null; passRate: number | null }[];
  students: StudentMetric[];
  studentsTotal?: number;
  analytics: { updatedAt: string | null; students: number; groups: number };
  snapshot: {
    atRisk: { studentId: number; name: string; risk: Risk }[];
    excellent: { studentId: number; name: string; score: number | null }[];
    groupsNeedAttention: { groupId: number; name: string; attendanceRate: number | null }[];
    commitment: { attendance: number | null; payments: number | null; handouts: number | null; total: number | null };
  };
  indicators: {
    atRisk: { studentId: number; name: string; code: number; reason: string; action: string }[];
    improving: { studentId: number; name: string; code: number; reason: string; action: string }[];
    quickWins: { studentId: number; name: string; code: number; reason: string; action: string }[];
  };
}

interface PerformanceStudentsPage {
  items: StudentMetric[];
  total: number;
  page: number;
  pageSize: number;
}

interface CompareResult {
  a: { groupId: number; name: string; avgDegree: number | null; attendanceRate: number | null; score: number | null };
  b: { groupId: number; name: string; avgDegree: number | null; attendanceRate: number | null; score: number | null };
  exams: { name: string; aAvg: number | null; bAvg: number | null }[];
}

const RISK_META: Record<Risk, { label: string; color: 'success' | 'warning' | 'danger'; dot: string }> = {
  green: { label: 'منخفض', color: 'success', dot: 'bg-success' },
  yellow: { label: 'متوسط', color: 'warning', dot: 'bg-warning' },
  red: { label: 'مرتفع', color: 'danger', dot: 'bg-danger' },
};

const TREND_ICON: Record<Trend, React.ReactNode> = {
  up: <ArrowUpRight size={14} className="text-success" />,
  down: <ArrowDownRight size={14} className="text-danger" />,
  flat: <span className="text-ink-faint">→</span>,
};

const DIFFICULTY: Record<string, { label: string; color: 'success' | 'warning' | 'danger' }> = {
  easy: { label: 'سهل', color: 'success' },
  medium: { label: 'متوسط', color: 'warning' },
  hard: { label: 'صعب', color: 'danger' },
};

function difficultyMeta(value: string): { label: string; color: 'success' | 'warning' | 'danger' | 'neutral' } {
  return DIFFICULTY[value] ?? { label: value, color: 'neutral' };
}

export function PerformanceScreen() {
  const toast = useAppStore((s) => s.toast);
  const navigate = useAppStore((s) => s.navigate);
  const canMoney = usePerm('money_view');
  const canRecompute = usePerm('settings.manage');

  const [tab, setTab] = useState('overview');
  const [gradeId, setGradeId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [examId, setExamId] = useState('');
  const [studentStatus, setStudentStatus] = useState('active');
  const [risk, setRisk] = useState('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentSort, setStudentSort] = useState('score-desc');
  const [studentRisk, setStudentRisk] = useState('all');
  const [studentMinAbsent, setStudentMinAbsent] = useState('');
  const [studentMaxDegree, setStudentMaxDegree] = useState('');
  const [studentPage, setStudentPage] = useState(1);
  const [studentPanelId, setStudentPanelId] = useState<number | null>(null);
  const [groupPanelId, setGroupPanelId] = useState<number | null>(null);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const [compareData, setCompareData] = useState<CompareResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [recomputing, setRecomputing] = useState(false);

  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: groups } = useQuery<Group[]>('groups.list', { includeArchived: false });
  const { data: exams } = useQuery<ExamRow[]>('exams.list');

  const payload = useMemo(
    () => ({
      gradeId: gradeId ? Number(gradeId) : undefined,
      groupId: groupId ? Number(groupId) : undefined,
      from: from || undefined,
      to: to || undefined,
      examId: examId ? Number(examId) : undefined,
      studentStatus: studentStatus as 'active' | 'paused' | 'all',
      risk: risk as Risk | 'all',
      // 100k students were 39 MB over IPC. The table pages on the server.
      omitStudents: true,
    }),
    [gradeId, groupId, from, to, examId, studentStatus, risk],
  );

  const { data, loading, error, reload } = useQuery<PerformanceData>('performance.data', payload, [payload]);

  // Rendering 100k table rows froze the screen, and shipping them all froze the
  // IPC bridge. The server filters, sorts and pages; the screen renders 50.
  const STUDENTS_PAGE_SIZE = 50;
  const studentPayload = useMemo(
    () => ({
      gradeId: gradeId ? Number(gradeId) : undefined,
      groupId: groupId ? Number(groupId) : undefined,
      from: from || undefined,
      to: to || undefined,
      examId: examId ? Number(examId) : undefined,
      studentStatus: studentStatus as 'active' | 'paused' | 'all',
      risk: studentRisk === 'all' ? undefined : studentRisk,
      search: studentSearch.trim() || undefined,
      minAbsent: studentMinAbsent.trim() === '' ? undefined : Math.max(0, Number(studentMinAbsent)),
      maxDegree: studentMaxDegree.trim() === '' ? undefined : Math.max(0, Number(studentMaxDegree)),
      sort: studentSort,
      page: studentPage,
      pageSize: STUDENTS_PAGE_SIZE,
    }),
    [gradeId, groupId, from, to, examId, studentStatus, studentRisk, studentSearch, studentMinAbsent, studentMaxDegree, studentSort, studentPage],
  );
  const { data: studentData, loading: studentsLoading } = useQuery<PerformanceStudentsPage>(
    'performance.students',
    studentPayload,
    [studentPayload],
  );
  const pagedStudents = studentData?.items ?? [];
  const studentsTotal = studentData?.total ?? 0;
  const studentPageCount = Math.max(1, Math.ceil(studentsTotal / STUDENTS_PAGE_SIZE));
  const safeStudentPage = Math.min(studentPage, studentPageCount);

  const activeGroup = data?.groups.find((g) => g.groupId === groupPanelId) ?? null;
  const groupStudentsPayload = useMemo(
    () => ({
      groupId: groupPanelId ?? undefined,
      from: from || undefined,
      to: to || undefined,
      studentStatus: 'active' as const,
      page: 1,
      pageSize: 500,
    }),
    [groupPanelId, from, to],
  );
  const { data: groupStudentsData } = useQuery<PerformanceStudentsPage>(
    'performance.students',
    groupStudentsPayload,
    [groupStudentsPayload],
    groupPanelId != null,
  );
  const groupStudents = groupStudentsData?.items ?? [];
  const { data: groupDetailData } = useQuery<GroupDetailData>(
    'performance.groupDetail',
    { groupId: groupPanelId ?? 1, from: from || undefined, to: to || undefined },
    [groupPanelId, from, to],
    groupPanelId != null,
  );

  const runCompare = async () => {
    if (!compareA || !compareB) {
      toast('warning', 'اختر مجموعتين للمقارنة');
      return;
    }
    setComparing(true);
    try {
      const result = await invoke<CompareResult>('performance.compare', {
        groupA: Number(compareA),
        groupB: Number(compareB),
        from: from || undefined,
        to: to || undefined,
      });
      setCompareData(result);
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setComparing(false);
    }
  };

  const recompute = async () => {
    setRecomputing(true);
    try {
      await invoke('performance.recompute');
      toast('success', 'تم إعادة حساب التحليلات من البيانات الخام');
      reload();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setRecomputing(false);
    }
  };

  return (
    <>
      <PageHeader
        subtitle="تحليلات شاملة لاتخاذ قرارات أفضل"
        actions={
          <div className="flex items-center gap-2">
            {data && (
              <span className="text-helper text-ink-muted" data-testid="analytics-updated-at">
                {data.analytics.updatedAt
                  ? `تحديث تلقائي للتحليلات: ${formatDateTime(data.analytics.updatedAt)}`
                  : 'التحليلات تُحدَّث تلقائيًا بعد أول عملية'}
              </span>
            )}
            <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={reload}>
              تحديث البيانات
            </Button>
            {canRecompute && (
              <Button icon={<BarChart3 size={16} />} onClick={() => void recompute()} loading={recomputing}>
                إعادة حساب
              </Button>
            )}
          </div>
        }
      />

      <Card className="mb-3 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[130px]">
            <Select compact label="الصف" value={gradeId} onChange={(e) => { setGradeId(e.target.value); setGroupId(''); }} options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          <div className="min-w-[130px]">
            <Select compact label="المجموعة" value={groupId} onChange={(e) => setGroupId(e.target.value)} options={(groups ?? []).filter((g) => !gradeId || g.gradeId === Number(gradeId)).map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          <Input label="من" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="num w-[145px]" />
          <Input label="إلى" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="num w-[145px]" />
          <div className="min-w-[150px]">
            <Select compact label="الامتحان" value={examId} onChange={(e) => setExamId(e.target.value)} options={(exams ?? []).map((e) => ({ value: e.id, label: e.name }))} placeholder="الكل" />
          </div>
          <div className="min-w-[110px]">
            <Select compact label="حالة الطالب" value={studentStatus} onChange={(e) => setStudentStatus(e.target.value)} options={[
              { value: 'active', label: 'نشط' },
              { value: 'paused', label: 'موقوف' },
              { value: 'all', label: 'الكل' },
            ]} />
          </div>
          <div className="min-w-[110px]">
            <Select compact label="مستوى الخطر" value={risk} onChange={(e) => setRisk(e.target.value)} options={[
              { value: 'all', label: 'الكل' },
              { value: 'green', label: 'منخفض' },
              { value: 'yellow', label: 'متوسط' },
              { value: 'red', label: 'مرتفع' },
            ]} />
          </div>
        </div>
      </Card>

      {error && <Card className="mb-3"><ErrorState message={errorText(error)} onRetry={reload} /></Card>}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'overview', label: 'Overview', icon: <BarChart3 size={15} /> },
          { key: 'groups', label: 'المجموعات', icon: <Users size={15} /> },
          { key: 'students', label: 'الطلاب', icon: <Users size={15} /> },
          { key: 'indicators', label: 'المؤشرات', icon: <Target size={15} /> },
          { key: 'compare', label: 'المقارنات', icon: <TrendingUp size={15} /> },
        ]}
      />

      {loading && !data && (
        <div className="mt-3 grid grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      )}

      {data && tab === 'overview' && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_290px] items-start gap-3">
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-5 gap-2">
              <KpiCard label="متوسط الدرجات" value={percent(data.kpis.avgDegree, 1)} sub={`من ${data.kpis.scoreCount} درجة`} delta={data.kpis.deltas.avgDegree} icon={<Award size={18} />} tone="purple" />
              <KpiCard
                label="متوسط المتابعات"
                value={percent(data.kpis.followupAvg, 1)}
                sub={`من ${data.kpis.followupCount} متابعة`}
                delta={null}
                icon={<Target size={18} />}
                tone="success"
              />
              <KpiCard label="نسبة النجاح" value={percent(data.kpis.passRate)} sub={`${data.kpis.passCount} من ${data.kpis.scoreCount}`} delta={data.kpis.deltas.passRate} icon={<Trophy size={18} />} tone="success" />
              <KpiCard label="متوسط الحضور" value={percent(data.kpis.attendanceRate)} sub={`${data.kpis.present} من ${data.kpis.attendanceTotal} حصة`} delta={data.kpis.deltas.attendanceRate} icon={<Users size={18} />} tone="primary" />
              <KpiCard label="عدد الطلاب" value={data.kpis.activeStudents} sub="طالب نشط" delta={data.kpis.deltas.activeStudents} icon={<Users size={18} />} tone="warning" />
              {canMoney && data.kpis.revenueCents != null && (
                <KpiCard label="إجمالي الرسوم" value={formatMoney(data.kpis.revenueCents)} sub="(بدون مصروفات)" delta={data.kpis.deltas.revenueCents} icon={<Wallet size={18} />} tone="danger" />
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Card className="p-3">
                <div className="mb-1 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-ink-strong">تطور الأداء (متوسط الدرجات)</h3>
                  <Chip size="sm" color="primary">شهري</Chip>
                </div>
                <LineChartBox
                  data={data.trend.map((t) => ({ label: t.label, degree: t.avgDegree, attendance: t.attendanceRate }))}
                  xKey="label"
                  lines={[
                    { key: 'degree', name: 'متوسط الدرجات', color: '#2563EB' },
                    { key: 'attendance', name: 'الحضور', color: '#10B981' },
                  ]}
                  height={200}
                />
              </Card>
              <Card className="p-3">
                <h3 className="mb-1 text-xs font-bold text-ink-strong">توزيع الدرجات</h3>
                <DonutChart data={data.distribution.map((d) => ({ name: d.band, value: d.count }))} height={200} innerRadius={48} outerRadius={74} />
              </Card>
              <Card className="p-3">
                <h3 className="mb-1 text-xs font-bold text-ink-strong">علاقة الحضور بالدرجات</h3>
                <ScatterChartBox data={data.scatter.map((s) => ({ attendance: s.attendanceRate, degree: s.avgDegree }))} height={200} />
              </Card>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Card className="overflow-hidden">
                <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">أداء المجموعات</div>
                <table className="w-full text-right">
                  <thead className="bg-tablehead text-[10px] text-ink-muted">
                    <tr className="h-8">
                      <th className="px-2 font-semibold">المجموعة</th>
                      <th className="px-2 font-semibold">طلاب</th>
                      <th className="px-2 font-semibold">الدرجات</th>
                      <th className="px-2 font-semibold">الحضور</th>
                      <th className="px-2 font-semibold">Score</th>
                      <th className="px-2 font-semibold">الخطر</th>
                      <th className="px-2 font-semibold">الاتجاه</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.groups.slice(0, 6).map((g) => (
                      <tr
                        key={g.groupId}
                        tabIndex={0}
                        className="h-9 cursor-pointer border-b border-line/50 text-[11px] hover:bg-primary-50/50"
                        onClick={() => { setGroupPanelId(g.groupId); setTab('groups'); }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setGroupPanelId(g.groupId);
                            setTab('groups');
                          }
                        }}
                      >
                        <td className="px-2 font-semibold text-ink-strong">{g.name}</td>
                        <td className="num px-2">{g.studentsCount}</td>
                        <td className="num px-2">{percent(g.avgDegree, 1)}</td>
                        <td className="num px-2">{percent(g.attendanceRate)}</td>
                        <td className="num px-2 font-bold">{g.score ?? '—'}</td>
                        <td className="px-2"><Chip size="sm" color={RISK_META[g.risk].color}>{RISK_META[g.risk].label}</Chip></td>
                        <td className="px-2">{TREND_ICON[g.trend]}</td>
                      </tr>
                    ))}
                    {data.groups.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-[10px] text-ink-muted">لا توجد مجموعات</td></tr>}
                  </tbody>
                </table>
              </Card>

              <Card className="overflow-hidden">
                <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">تحليل الامتحانات (متوسط)</div>
                <table className="w-full text-right">
                  <thead className="bg-tablehead text-[10px] text-ink-muted">
                    <tr className="h-8">
                      <th className="px-2 font-semibold">الامتحان</th>
                      <th className="px-2 font-semibold">متوسط الدرجات</th>
                      <th className="px-2 font-semibold">نسبة النجاح</th>
                      <th className="px-2 font-semibold">التقييم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.exams.slice(0, 6).map((e) => {
                      const difficulty = difficultyMeta(e.difficulty);
                      return (
                        <tr key={e.examId} className="h-9 border-b border-line/50 text-[11px]">
                          <td className="px-2 font-semibold text-ink-strong">{e.name}</td>
                          <td className="num px-2">{percent(e.avgPercent, 1)}</td>
                          <td className="num px-2">{percent(e.passRate)}</td>
                          <td className="px-2"><Chip size="sm" color={difficulty.color}>{difficulty.label}</Chip></td>
                        </tr>
                      );
                    })}
                    {data.exams.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-[10px] text-ink-muted">لا توجد امتحانات في الفترة</td></tr>}
                  </tbody>
                </table>
              </Card>

              <Card className="mt-3 overflow-hidden">
                <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">
                  المتابعات ({data.followups.length})
                </div>
                <table className="w-full text-right">
                  <thead className="bg-tablehead text-[10px] text-ink-muted">
                    <tr className="h-8">
                      <th className="px-2 font-semibold">المتابعة</th>
                      <th className="px-2 font-semibold">النوع</th>
                      <th className="px-2 font-semibold">متوسط الدرجات</th>
                      <th className="px-2 font-semibold">نسبة النجاح</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.followups.slice(0, 8).map((f) => (
                      <tr key={f.followupId} className="h-9 border-b border-line/50 text-[11px]">
                        <td className="px-2 font-semibold text-ink-strong">{f.name}</td>
                        <td className="px-2">
                          <Chip size="sm" color={f.kind === 'daily' ? 'primary' : 'purple'}>
                            {f.kind === 'daily' ? 'يومية' : 'أسبوعية'}
                          </Chip>
                        </td>
                        <td className="num px-2">{percent(f.avgPercent, 1)}</td>
                        <td className="num px-2">{percent(f.passRate)}</td>
                      </tr>
                    ))}
                    {data.followups.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-[10px] text-ink-muted">لا توجد متابعات في الفترة</td></tr>}
                  </tbody>
                </table>
              </Card>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <InfoBox title="طريقة حساب Score">
                <p>Score = (متوسط الدرجات × 70%) + (نسبة الحضور × 30%) مع خصم نقاط التراجع. متوسط الدرجات يجمع الامتحانات والمتابعات بنسب إعدادات الأداء.</p>
                <p className="mt-1 text-[10px] text-ink-faint">الوزن قابل للتعديل من إعدادات الأداء.</p>
              </InfoBox>
              <InfoBox title="مؤشر الخطر">
                <div className="flex flex-col gap-1">
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-success" /> منخفض (90 – 100)</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warning" /> متوسط (40 – 89)</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-danger" /> مرتفع (0 – 39)</span>
                </div>
              </InfoBox>
              <InfoBox title="ملاحظات">
                <p>آخر تحديث: {formatDateShort(data.generatedAt.slice(0, 10))}</p>
                <p className="mt-1 text-[10px] text-ink-faint">يتم التحديث تلقائيًا بعد كل عملية حفظ.</p>
                <p className="mt-1 text-[10px] text-ink-faint">الفترة: {data.from} → {data.to}</p>
              </InfoBox>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <Card>
              <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                <h3 className="text-xs font-bold text-ink-strong">حالة دلوقتي (Snapshot)</h3>
                <span className="num text-[9px] text-ink-muted">{formatDateShort(data.generatedAt.slice(0, 10))}</span>
              </div>
              <SnapshotSection title="طلاب في خطر" tone="danger" count={data.snapshot.atRisk.length}>
                {data.snapshot.atRisk.map((s) => (
                  <button key={s.studentId} type="button" onClick={() => setStudentPanelId(s.studentId)} className="flex w-full justify-between py-1 text-[11px] hover:text-primary-700">
                    <span>{s.name}</span>
                    <span className="num text-ink-faint">({s.studentId})</span>
                  </button>
                ))}
              </SnapshotSection>
              <SnapshotSection title="طلاب ممتازون" tone="success" count={data.snapshot.excellent.length}>
                {data.snapshot.excellent.map((s) => (
                  <button key={s.studentId} type="button" onClick={() => setStudentPanelId(s.studentId)} className="flex w-full justify-between py-1 text-[11px] hover:text-primary-700">
                    <span>{s.name}</span>
                    <span className="num font-bold text-success">{s.score ?? '—'}</span>
                  </button>
                ))}
              </SnapshotSection>
              <SnapshotSection title="مجموعات تحتاج متابعة" tone="warning" count={data.snapshot.groupsNeedAttention.length}>
                {data.snapshot.groupsNeedAttention.map((g) => (
                  <button key={g.groupId} type="button" onClick={() => { setGroupPanelId(g.groupId); setTab('groups'); }} className="flex w-full justify-between py-1 text-[11px] hover:text-primary-700">
                    <span>{g.name}</span>
                    <span className="num text-ink-faint">{percent(g.attendanceRate)}</span>
                  </button>
                ))}
              </SnapshotSection>
            </Card>

            <Card className="p-3">
              <div className="mb-2 text-center text-[11px] font-bold text-ink-strong">نسبة الالتزام (الكل)</div>
              <div className="flex items-center justify-around">
                <Ring label="الحضور" value={data.snapshot.commitment.attendance} color="var(--color-success)" />
                <Ring label="الدفع" value={data.snapshot.commitment.payments} color="var(--color-primary-600)" />
                <Ring label="المذكرات" value={data.snapshot.commitment.handouts} color="var(--color-purple)" />
              </div>
              <div className="mt-3 border-t border-line/60 pt-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="text-ink-muted">نسبة الالتزام الكلية</span>
                  <b className="num text-ink-strong">{percent(data.snapshot.commitment.total)}</b>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-neutral-bg">
                  <div className="h-full rounded-full bg-purple" style={{ width: `${Math.min(100, data.snapshot.commitment.total ?? 0)}%` }} />
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {data && tab === 'groups' && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_290px] items-start gap-3">
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">أداء المجموعات ({data.groups.length})</div>
            <table className="w-full text-right">
              <thead className="bg-tablehead text-[11px] text-ink-muted">
                <tr className="h-10">
                  <th className="px-3 font-semibold">الترتيب</th>
                  <th className="px-3 font-semibold">المجموعة</th>
                  <th className="px-3 font-semibold">عدد الطلاب</th>
                  <th className="px-3 font-semibold">متوسط الدرجات</th>
                  <th className="px-3 font-semibold">نسبة الحضور</th>
                  <th className="px-3 font-semibold">التشتت (Std)</th>
                  <th className="px-3 font-semibold">Score</th>
                  <th className="px-3 font-semibold">مستوى الخطر</th>
                  <th className="px-3 font-semibold">الاتجاه</th>
                </tr>
              </thead>
              <tbody>
                {data.groups.map((g, index) => (
                  <tr
                    key={g.groupId}
                    tabIndex={0}
                    className="h-11 cursor-pointer border-b border-line/50 text-xs hover:bg-primary-50/50"
                    onClick={() => setGroupPanelId(g.groupId)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setGroupPanelId(g.groupId);
                      }
                    }}
                  >
                    <td className="num px-3 text-ink-muted">{index + 1}</td>
                    <td className="px-3 font-semibold text-ink-strong">{g.name} — {g.gradeName}</td>
                    <td className="num px-3">{g.studentsCount}</td>
                    <td className="num px-3">{percent(g.avgDegree, 1)}</td>
                    <td className="num px-3">{percent(g.attendanceRate)}</td>
                    <td className="num px-3">{g.stddev}</td>
                    <td className="num px-3 font-bold">{g.score ?? '—'}</td>
                    <td className="px-3"><Chip size="sm" color={RISK_META[g.risk].color}>{RISK_META[g.risk].label}</Chip></td>
                    <td className="px-3">{TREND_ICON[g.trend]}</td>
                  </tr>
                ))}
                {data.groups.length === 0 && <tr><td colSpan={9}><EmptyState title="لا توجد مجموعات" description="لا توجد بيانات أداء في الفترة المحددة" /></td></tr>}
              </tbody>
            </table>
          </Card>
          <Card className="p-3">
            <div className="mb-2 text-xs font-bold text-ink-strong">توزيع المجموعات حسب الخطر</div>
            {(['red', 'yellow', 'green'] as const).map((level) => {
              const count = data.groups.filter((g) => g.risk === level).length;
              return (
                <div key={level} className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px]">
                    <span className={`h-2 w-2 rounded-full ${RISK_META[level].dot}`} />
                    {RISK_META[level].label}
                  </span>
                  <span className="num text-xs font-bold text-ink-strong">{count}</span>
                </div>
              );
            })}
            <div className="mt-3 border-t border-line/60 pt-2 text-[10px] text-ink-muted">
              اضغط على أي مجموعة لعرض تفاصيلها ومقارنتها.
            </div>
          </Card>
        </div>
      )}

      {data && tab === 'students' && (
        <div className="mt-3 flex flex-col gap-3">
          <Card className="flex flex-wrap items-end gap-2 p-3">
            <div className="relative min-w-[220px] flex-1">
              <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                value={studentSearch}
                onChange={(e) => { setStudentPage(1); setStudentSearch(e.target.value); }}
                placeholder="ابحث بالاسم أو الكود..."
                className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
              />
            </div>
            <div className="min-w-[130px]">
              <Select compact label="الخطر" value={studentRisk} onChange={(e) => { setStudentPage(1); setStudentRisk(e.target.value); }} options={[
                { value: 'all', label: 'الكل' },
                { value: 'red', label: 'مرتفع' },
                { value: 'yellow', label: 'متوسط' },
                { value: 'green', label: 'منخفض' },
              ]} />
            </div>
            <div className="w-[120px]">
              <Input
                label="غياب أكثر من"
                type="number"
                min={0}
                value={studentMinAbsent}
                onChange={(e) => { setStudentPage(1); setStudentMinAbsent(e.target.value.replace(/[^\d]/g, '')); }}
                placeholder="مثال: 2"
                dir="ltr"
                className="num text-center"
                data-testid="perf-min-absent"
              />
            </div>
            <div className="w-[120px]">
              <Input
                label="درجة أقل من"
                type="number"
                min={0}
                max={100}
                value={studentMaxDegree}
                onChange={(e) => { setStudentPage(1); setStudentMaxDegree(e.target.value.replace(/[^\d.]/g, '')); }}
                placeholder="مثال: 50"
                dir="ltr"
                className="num text-center"
                data-testid="perf-max-degree"
              />
            </div>
            <div className="min-w-[160px]">
              <Select compact label="الترتيب" value={studentSort} onChange={(e) => { setStudentPage(1); setStudentSort(e.target.value); }} options={[
                { value: 'score-desc', label: 'أعلى Score' },
                { value: 'score-asc', label: 'أقل Score' },
                { value: 'improve-desc', label: 'أعلى تحسن' },
                { value: 'degree-desc', label: 'أعلى درجات' },
                { value: 'degree-asc', label: 'أقل درجات' },
                { value: 'attendance-desc', label: 'أعلى حضور' },
                { value: 'attendance-asc', label: 'أقل حضور' },
              ]} />
            </div>
            <span className="text-[11px] text-ink-muted">
              {studentsTotal} طالب · صفحة {safeStudentPage} من {studentPageCount}
            </span>
          </Card>

          <Card className="overflow-hidden">
            {studentsLoading && <div className="border-b border-line bg-neutral-bg/60 px-3 py-1.5 text-[10px] text-ink-muted">جارٍ تحميل الصفحة…</div>}
            <table className="w-full text-right">
              <thead className="bg-tablehead text-[11px] text-ink-muted">
                <tr className="h-10">
                  <th className="px-3 font-semibold">الطالب</th>
                  <th className="px-3 font-semibold">الكود</th>
                  <th className="px-3 font-semibold">المجموعة</th>
                  <th className="px-3 font-semibold">Score</th>
                  <th className="px-3 font-semibold">متوسط الدرجات</th>
                  <th className="px-3 font-semibold">نسبة الحضور</th>
                  <th className="px-3 font-semibold">الغياب</th>
                  <th className="px-3 font-semibold">التحسن</th>
                  <th className="px-3 font-semibold">الخطر</th>
                  <th className="px-3 font-semibold">الاتجاه</th>
                </tr>
              </thead>
              <tbody>
                {pagedStudents.map((s) => (
                  <tr
                    key={s.studentId}
                    tabIndex={0}
                    className="h-11 cursor-pointer border-b border-line/50 text-xs hover:bg-primary-50/50"
                    onClick={() => setStudentPanelId(s.studentId)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setStudentPanelId(s.studentId);
                      }
                    }}
                  >
                    <td className="px-3 font-semibold text-ink-strong">{s.name}</td>
                    <td className="num px-3 text-ink-muted">{formatCode(s.code)}</td>
                    <td className="px-3 text-ink-muted">{s.groupName ?? '—'}</td>
                    <td className="num px-3 font-bold">{s.score ?? '—'}</td>
                    <td className="num px-3">{percent(s.avgDegree, 1)}</td>
                    <td className="num px-3">{percent(s.attendanceRate)}</td>
                    <td className="num px-3">{s.absent}</td>
                    <td className={`num px-3 font-bold ${s.improvement == null ? 'text-ink-faint' : s.improvement > 0 ? 'text-success' : s.improvement < 0 ? 'text-danger' : 'text-ink-muted'}`}>
                      {s.improvement == null ? '—' : `${s.improvement > 0 ? '+' : ''}${s.improvement}`}
                    </td>
                    <td className="px-3"><Chip size="sm" color={RISK_META[s.risk].color}>{RISK_META[s.risk].label}</Chip></td>
                    <td className="px-3">{TREND_ICON[s.trend]}</td>
                  </tr>
                ))}
                {studentsTotal === 0 && !studentsLoading && <tr><td colSpan={10}><EmptyState title="لا يوجد طلاب" description="لا توجد نتائج مطابقة للفلاتر" /></td></tr>}
              </tbody>
            </table>
            {studentsTotal > STUDENTS_PAGE_SIZE && (
              <div className="flex items-center justify-between border-t border-line px-3 py-2">
                <button
                  type="button"
                  className="rounded-[7px] border border-line px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                  disabled={safeStudentPage <= 1}
                  onClick={() => setStudentPage(safeStudentPage - 1)}
                >
                  السابق
                </button>
                <span className="num text-[11px] text-ink-muted">
                  {(safeStudentPage - 1) * STUDENTS_PAGE_SIZE + 1}–{Math.min(safeStudentPage * STUDENTS_PAGE_SIZE, studentsTotal)} من {studentsTotal}
                </span>
                <button
                  type="button"
                  className="rounded-[7px] border border-line px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                  disabled={safeStudentPage >= studentPageCount}
                  onClick={() => setStudentPage(safeStudentPage + 1)}
                >
                  التالي
                </button>
              </div>
            )}
          </Card>
        </div>
      )}

      {data && tab === 'indicators' && (
        <div className="mt-3 grid grid-cols-3 gap-3">
          <IndicatorList title="معرضون للتسرب" tone="danger" icon={<AlertTriangle size={16} />} rows={data.indicators.atRisk} />
          <IndicatorList title="متحسنون" tone="success" icon={<TrendingUp size={16} />} rows={data.indicators.improving} />
          <IndicatorList title="مكسب سريع" tone="purple" icon={<Sparkles size={16} />} rows={data.indicators.quickWins} />
        </div>
      )}

      {data && tab === 'compare' && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_290px] items-start gap-3">
          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[170px]">
                <Select label="المجموعة A" value={compareA} onChange={(e) => setCompareA(e.target.value)} options={(groups ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="اختر مجموعة" />
              </div>
              <span className="pb-2 text-xs font-bold text-ink-muted">ضد</span>
              <div className="min-w-[170px]">
                <Select label="المجموعة B" value={compareB} onChange={(e) => setCompareB(e.target.value)} options={(groups ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="اختر مجموعة" />
              </div>
              <Button onClick={() => void runCompare()} loading={comparing} icon={<BarChart3 size={16} />}>قارن</Button>
            </div>

            {compareData ? (
              <div className="mt-4 flex flex-col gap-3">
                <div className="grid grid-cols-3 gap-3">
                  <CompareCell title={compareData.a.name} avg={compareData.a.avgDegree} attendance={compareData.a.attendanceRate} score={compareData.a.score} tone="primary" />
                  <div className="flex items-center justify-center text-xs font-bold text-ink-muted">الفرق</div>
                  <CompareCell title={compareData.b.name} avg={compareData.b.avgDegree} attendance={compareData.b.attendanceRate} score={compareData.b.score} tone="success" />
                </div>
                <Card className="overflow-hidden">
                  <div className="border-b border-line px-3 py-2 text-xs font-bold text-ink-strong">تحليل كل امتحان</div>
                  <table className="w-full text-right">
                    <thead className="bg-tablehead text-[10px] text-ink-muted">
                      <tr className="h-8">
                        <th className="px-2 font-semibold">الامتحان</th>
                        <th className="px-2 font-semibold">{compareData.a.name}</th>
                        <th className="px-2 font-semibold">{compareData.b.name}</th>
                        <th className="px-2 font-semibold">الفرق</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compareData.exams.map((e) => {
                        const diff = e.aAvg != null && e.bAvg != null ? Math.round((e.aAvg - e.bAvg) * 10) / 10 : null;
                        return (
                          <tr key={e.name} className="h-9 border-b border-line/50 text-[11px]">
                            <td className="px-2 font-semibold text-ink-strong">{e.name}</td>
                            <td className="num px-2">{percent(e.aAvg, 1)}</td>
                            <td className="num px-2">{percent(e.bAvg, 1)}</td>
                            <td className={`num px-2 font-bold ${diff == null ? '' : diff >= 0 ? 'text-success' : 'text-danger'}`}>{diff == null ? '—' : diff > 0 ? `+${diff}` : diff}</td>
                          </tr>
                        );
                      })}
                      {compareData.exams.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-[10px] text-ink-muted">لا توجد امتحانات مشتركة في الفترة</td></tr>}
                    </tbody>
                  </table>
                </Card>
              </div>
            ) : (
              <EmptyState icon={<TrendingUp size={24} />} title="اختر مجموعتين" description="اختر مجموعتين ثم اضغط «قارن» لعرض الفروق في الدرجات والحضور وScore وتحليل كل امتحان." />
            )}
          </Card>
          <Card className="p-3">
            <div className="mb-2 text-xs font-bold text-ink-strong">ترتيب المجموعات</div>
            {data.groups.map((g, i) => (
              <div key={g.groupId} className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5">
                  <span className="num flex h-5 w-5 items-center justify-center rounded-full bg-neutral-bg text-[9px] font-bold">{i + 1}</span>
                  {g.name}
                </span>
                <span className="num font-bold text-ink-strong">{g.score ?? '—'}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      <SidePanel
        open={groupPanelId != null}
        onClose={() => setGroupPanelId(null)}
        width={440}
        title={activeGroup?.name ?? 'تفاصيل المجموعة'}
        subtitle={activeGroup ? `${activeGroup.gradeName} · ${activeGroup.studentsCount} طالب` : undefined}
        headerExtra={activeGroup ? <Chip color={RISK_META[activeGroup.risk].color}>{RISK_META[activeGroup.risk].label}</Chip> : null}
      >
        {activeGroup && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <MiniBox label="متوسط الدرجات" value={percent(activeGroup.avgDegree, 1)} />
              <MiniBox label="نسبة الحضور" value={percent(activeGroup.attendanceRate)} />
              <MiniBox label="Score" value={String(activeGroup.score ?? '—')} />
            </div>
            {groupDetailData && (
              <>
                <Card className="p-3">
                  <div className="mb-1 text-xs font-bold text-ink-strong">أفضل وقت للحضور</div>
                  {groupDetailData.bestTime ? (
                    <div className="flex items-center justify-between rounded-[9px] bg-success-bg/50 px-3 py-2">
                      <div>
                        <div className="text-[12px] font-bold text-ink-strong">
                          {ARABIC_WEEKDAYS[groupDetailData.bestTime.weekday] ?? '—'} · {groupDetailData.bestTime.startTime}
                        </div>
                        <div className="text-[10px] text-ink-muted">{groupDetailData.bestTime.sessions} حصة في الفترة</div>
                      </div>
                      <div className="num text-lg font-extrabold text-success">{percent(groupDetailData.bestTime.rate)}</div>
                    </div>
                  ) : (
                    <div className="py-2 text-center text-[10px] text-ink-muted">لا توجد حصص مسجلة في الفترة</div>
                  )}
                </Card>
                <Card className="p-3">
                  <div className="mb-1 text-xs font-bold text-ink-strong">رسم أداء المجموعة</div>
                  <LineChartBox
                    data={groupDetailData.trend.map((t) => ({ label: t.label, degree: t.avgDegree, attendance: t.attendanceRate }))}
                    xKey="label"
                    lines={[
                      { key: 'degree', name: 'متوسط الدرجات', color: '#2563EB' },
                      { key: 'attendance', name: 'نسبة الحضور', color: '#10B981' },
                    ]}
                    height={160}
                  />
                </Card>
                <Card className="overflow-hidden">
                  <div className="border-b border-line px-3 py-2 text-xs font-bold text-ink-strong">مقارنة ببقية المجموعات</div>
                  <table className="w-full text-right">
                    <thead className="bg-tablehead text-[10px] text-ink-muted">
                      <tr className="h-8">
                        <th className="px-2 font-semibold">المجموعة</th>
                        <th className="px-2 font-semibold">Score</th>
                        <th className="px-2 font-semibold">الحضور</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupDetailData.comparison.map((g) => (
                        <tr key={g.groupId} className={`h-8 border-b border-line/50 text-[11px] ${g.current ? 'bg-primary-50/60 font-bold' : ''}`}>
                          <td className="px-2">{g.name}{g.current ? ' (هذه المجموعة)' : ''}</td>
                          <td className="num px-2">{g.score ?? '—'}</td>
                          <td className="num px-2">{percent(g.attendanceRate)}</td>
                        </tr>
                      ))}
                      {groupDetailData.comparison.length === 0 && <tr><td colSpan={3} className="py-4 text-center text-[10px] text-ink-muted">لا توجد مجموعات أخرى في الفترة</td></tr>}
                    </tbody>
                  </table>
                </Card>
              </>
            )}
            <Card className="p-3">
              <div className="mb-1 text-xs font-bold text-ink-strong">توزيع الطلاب حسب الخطر</div>
              {(['red', 'yellow', 'green'] as const).map((level) => {
                const count = groupStudents.filter((s) => s.risk === level).length;
                return (
                  <div key={level} className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${RISK_META[level].dot}`} />{RISK_META[level].label}</span>
                    <span className="num font-bold">{count}</span>
                  </div>
                );
              })}
            </Card>
            <Card className="overflow-hidden">
              <div className="border-b border-line px-3 py-2 text-xs font-bold text-ink-strong">طلاب المجموعة</div>
              <div className="max-h-[420px] overflow-y-auto">
                {groupStudents.map((s) => (
                  <button key={s.studentId} type="button" onClick={() => { setGroupPanelId(null); setStudentPanelId(s.studentId); }} className="flex w-full items-center justify-between border-b border-line/50 px-3 py-2 text-right hover:bg-primary-50/50">
                    <span className="text-[11px] font-semibold text-ink-body">{s.name}</span>
                    <span className="num text-[10px] font-bold text-ink-strong">{s.score ?? '—'}</span>
                  </button>
                ))}
                {groupStudents.length === 0 && <div className="py-6 text-center text-[10px] text-ink-muted">لا يوجد طلاب</div>}
              </div>
            </Card>
            {!groupDetailData && (
              <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[10px] text-primary-700">
                جارٍ تحميل رسم الأداء والمقارنة…
              </div>
            )}
          </div>
        )}
      </SidePanel>

      <StudentPanel
        studentId={studentPanelId}
        open={studentPanelId != null}
        onClose={() => setStudentPanelId(null)}
        // Each action jumps to the screen that owns it, opened on this student.
        onEdit={(student) => {
          setStudentPanelId(null);
          navigate('students', String(student.id));
        }}
        onPay={(student) => {
          setStudentPanelId(null);
          navigate('students', String(student.id));
        }}
        onArchive={(student) => {
          setStudentPanelId(null);
          navigate('students', String(student.id));
        }}
      />
    </>
  );
}

function KpiCard({ label, value, sub, delta, icon, tone }: { label: string; value: string | number; sub: string; delta: number | null; icon: React.ReactNode; tone: 'purple' | 'success' | 'primary' | 'warning' | 'danger' }) {
  const styles = {
    purple: 'bg-purple-bg text-purple',
    success: 'bg-success-bg text-success',
    primary: 'bg-primary-50 text-primary-700',
    warning: 'bg-warning-bg text-warning',
    danger: 'bg-danger-bg text-danger',
  };
  return (
    <Card className="flex flex-col justify-between p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-bold text-ink-body">{label}</div>
          <div className="num mt-1 truncate text-xl font-extrabold text-ink-strong">{value}</div>
          <div className="truncate text-[9px] text-ink-muted">{sub}</div>
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</div>
      </div>
      {delta != null && (
        <div className={`mt-1 flex items-center gap-0.5 text-[10px] font-semibold ${delta >= 0 ? 'text-success' : 'text-danger'}`}>
          {delta >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
          {Math.abs(delta)}% عن الفترة السابقة
        </div>
      )}
    </Card>
  );
}

function SnapshotSection({ title, tone, count, children }: { title: string; tone: 'danger' | 'success' | 'warning'; count: number; children: React.ReactNode }) {
  const styles = {
    danger: 'bg-danger-bg/60 text-danger',
    success: 'bg-success-bg/60 text-success',
    warning: 'bg-warning-bg/60 text-warning',
  };
  return (
    <div className={`m-2 rounded-[8px] p-2 ${styles[tone]}`}>
      <div className="mb-1 flex items-center justify-between text-[11px] font-bold">
        <span>{title}</span>
        <span className="num">{count}</span>
      </div>
      <div className="text-ink-body">{children}</div>
    </div>
  );
}

function Ring({ label, value, color }: { label: string; value: number | null; color: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <ProgressRing percent={value ?? 0} size={46} stroke={4} color={color} label={value == null ? '—' : `${Math.round(value)}%`} />
      <span className="text-[9px] text-ink-muted">{label}</span>
    </div>
  );
}

function InfoBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-3">
      <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-ink-strong">
        <Info size={13} className="text-primary-700" />
        {title}
      </div>
      <div className="text-[10px] leading-5 text-ink-muted">{children}</div>
    </Card>
  );
}

function IndicatorList({ title, tone, icon, rows }: { title: string; tone: 'danger' | 'success' | 'purple'; icon: React.ReactNode; rows: { studentId: number; name: string; code: number; reason: string; action: string }[] }) {
  const styles = {
    danger: 'bg-danger-bg text-danger',
    success: 'bg-success-bg text-success',
    purple: 'bg-purple-bg text-purple',
  };
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink-strong">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</span>
          {title}
        </h3>
        <Chip size="sm" color={tone === 'danger' ? 'danger' : tone === 'success' ? 'success' : 'purple'}>{rows.length}</Chip>
      </div>
      <div className="max-h-[520px] overflow-y-auto">
        {rows.map((row) => (
          <div key={row.studentId} className="border-b border-line/50 px-3 py-2.5 last:border-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-ink-strong">{row.name}</span>
              <span className="num text-[9px] text-ink-faint">{row.code}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-ink-muted">{row.reason}</div>
            <div className={`mt-1 inline-flex rounded-chip px-1.5 py-0.5 text-[9px] font-semibold ${styles[tone]}`}>{row.action}</div>
          </div>
        ))}
        {rows.length === 0 && <EmptyState title="لا توجد حالات" description="لا توجد بيانات مطابقة في هذه الفترة" />}
      </div>
    </Card>
  );
}

function CompareCell({ title, avg, attendance, score, tone }: { title: string; avg: number | null; attendance: number | null; score: number | null; tone: 'primary' | 'success' }) {
  return (
    <Card className={`p-3 ${tone === 'primary' ? 'border-primary-200 bg-primary-50/30' : 'border-success-border bg-success-bg/20'}`}>
      <div className="mb-2 truncate text-center text-xs font-bold text-ink-strong">{title}</div>
      <div className="flex justify-around text-center">
        <MiniBox label="الدرجات" value={percent(avg, 1)} />
        <MiniBox label="الحضور" value={percent(attendance)} />
        <MiniBox label="Score" value={String(score ?? '—')} />
      </div>
    </Card>
  );
}

function MiniBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <div className="num text-sm font-extrabold text-ink-strong">{value}</div>
      <div className="text-[9px] text-ink-muted">{label}</div>
    </div>
  );
}
