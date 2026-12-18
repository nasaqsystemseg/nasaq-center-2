import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BookMarked,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Info,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Select } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/toggle';
import { SidePanel } from '@/components/ui/side-panel';
import { DonutChart } from '@/components/ui/charts';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { useQuery } from '@/services/api';
import { buildTableHtml, exportPdf, exportTable } from '@/services/export';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatCode, formatDateTime, formatMoney, formatNumber, monthLabel, percent, today } from '@/lib/format';
import type { Grade, Group } from '@shared/types';

interface FinancialPeriod {
  revenue: number;
  subscriptionRevenue: number;
  handoutRevenue: number;
  expenses: number;
  profit: number;
  operationCount: number;
}

interface ReportData {
  month: string;
  monthLabel: string;
  compareMonth: string | null;
  financial: {
    current: FinancialPeriod;
    previous: FinancialPeriod | null;
    growth: number | null;
    rows: { at: string; kind: string; amountCents: number; userName: string | null; note: string | null }[];
    quick: { topDay: { date: string; amount: number } | null; lowDay: { date: string; amount: number } | null; averageDaily: number; operationCount: number; averageTicket: number };
    distribution: { subscriptions: number; handouts: number };
  };
  attendance: {
    current: { present: number; absent: number; rate: number | null };
    previous: { present: number; absent: number; rate: number | null } | null;
    byDay: { date: string; present: number; absent: number }[];
    byGroup: { groupId: number; name: string; present: number; absent: number; rate: number | null }[];
  };
  students: {
    total: number;
    newCount: number;
    paused: number;
    previousTotal: number | null;
    growth: number | null;
    byGrade: { gradeId: number; name: string; count: number }[];
  };
  handouts: {
    reserved: number;
    paid: number;
    delivered: number;
    operations: number;
    previousOperations: number | null;
  };
  exams: {
    average: number | null;
    passRate: number | null;
    count: number;
    byExam: { examId: number; name: string; average: number | null; passRate: number | null }[];
  };
  followups: {
    average: number | null;
    passRate: number | null;
    count: number;
    byFollowup: {
      followupId: number;
      name: string;
      kind: 'daily' | 'weekly';
      date: string;
      average: number | null;
      passRate: number | null;
    }[];
  };
  summary: {
    revenue: number;
    expenses: number;
    net: number;
    attendanceRate: number | null;
    students: number;
  };
  receivables: {
    asOf: string;
    dueStudents: number;
    lateStudents: number;
    totalDueCents: number;
    topDebtors: { studentId: number; code: number; name: string; amountCents: number; state: string; arrearsMonths: number }[];
  };
}

const TAB_LABEL: Record<string, string> = {
  financial: 'المالي',
  attendance: 'الحضور',
  students: 'الطلاب',
  handouts: 'المذكرات',
  exams: 'الامتحانات',
};

type DrillKind =
  | 'revenue'
  | 'expenses'
  | 'profit'
  | 'attendance-present'
  | 'attendance-absent'
  | 'students-all'
  | 'students-new'
  | 'students-paused'
  | 'handouts-reserved'
  | 'handouts-paid'
  | 'handouts-delivered'
  | 'handouts-operations'
  | 'exam-scores'
  | 'followup-scores'
  | 'receivables';

interface DrilldownRow {
  name: string;
  code: number | null;
  groupName: string | null;
  gradeName: string | null;
  at: string | null;
  label: string | null;
  amountCents: number | null;
  count: number | null;
  degree: number | null;
  maxDegree: number | null;
  percent: number | null;
  note: string | null;
}

interface DrilldownResult {
  kind: DrillKind;
  title: string;
  total: number;
  rows: DrilldownRow[];
}

interface DrillColumn {
  key: keyof DrilldownRow;
  label: string;
  money?: boolean;
}

/** Columns of the drill-down panel for each kind of number (SPEC 8.12). */
function drillColumns(kind: DrillKind): DrillColumn[] {
  if (kind === 'revenue' || kind === 'expenses' || kind === 'profit') {
    return [
      { key: 'name', label: 'البيان' },
      { key: 'label', label: 'النوع' },
      { key: 'at', label: 'التاريخ' },
      { key: 'amountCents', label: 'المبلغ', money: true },
      { key: 'note', label: 'ملاحظة' },
    ];
  }
  if (kind === 'attendance-present' || kind === 'attendance-absent') {
    return [
      { key: 'name', label: 'الطالب' },
      { key: 'gradeName', label: 'الصف' },
      { key: 'groupName', label: 'المجموعة' },
      { key: 'count', label: kind === 'attendance-present' ? 'مرات الحضور' : 'مرات الغياب' },
    ];
  }
  if (kind === 'students-all' || kind === 'students-new' || kind === 'students-paused') {
    return [
      { key: 'name', label: 'الطالب' },
      { key: 'gradeName', label: 'الصف' },
      { key: 'groupName', label: 'المجموعة' },
      { key: 'label', label: 'الحالة' },
      { key: 'at', label: 'تاريخ التسجيل' },
    ];
  }
  if (kind === 'receivables') {
    return [
      { key: 'name', label: 'الطالب' },
      { key: 'label', label: 'الحالة' },
      { key: 'count', label: 'شهور متأخرة' },
      { key: 'amountCents', label: 'المتبقي', money: true },
    ];
  }
  if (kind === 'exam-scores' || kind === 'followup-scores') {
    return [
      { key: 'name', label: 'الطالب' },
      { key: 'gradeName', label: 'الصف' },
      { key: 'degree', label: 'الدرجة' },
      { key: 'percent', label: 'النسبة' },
      { key: 'at', label: 'وقت التسجيل' },
    ];
  }
  return [
    { key: 'name', label: 'الطالب' },
    { key: 'label', label: 'العملية' },
    { key: 'at', label: 'الوقت' },
    { key: 'amountCents', label: 'المبلغ', money: true },
  ];
}

function monthOptions(): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    out.push({ value: key, label: monthLabel(key) });
  }
  return out;
}

export function ReportsScreen() {
  const toast = useAppStore((s) => s.toast);
  const canMoney = usePerm('money_view');
  const canExport = usePerm('reports.export');
  const [tab, setTab] = useState('financial');
  const [gradeId, setGradeId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [compareMonth, setCompareMonth] = useState('');
  const [compare, setCompare] = useState(true);

  const months = useMemo(monthOptions, []);
  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: groups } = useQuery<Group[]>('groups.list', { includeArchived: false });

  const payload = useMemo(
    () => ({
      month,
      compareMonth: compare && compareMonth ? compareMonth : undefined,
      gradeId: gradeId ? Number(gradeId) : undefined,
      groupId: groupId ? Number(groupId) : undefined,
      compare,
    }),
    [month, compareMonth, gradeId, groupId, compare],
  );

  const { data, loading, error, reload } = useQuery<ReportData>('reports.data', payload, [payload]);

  // Drill Down (SPEC 8.12): clicking any headline number opens the records behind it.
  const [drill, setDrill] = useState<{ kind: DrillKind; examId?: number } | null>(null);
  const drillPayload = useMemo(
    () =>
      drill
        ? {
            month,
            kind: drill.kind,
            examId: drill.examId,
            gradeId: gradeId ? Number(gradeId) : undefined,
            groupId: groupId ? Number(groupId) : undefined,
          }
        : null,
    [drill, month, gradeId, groupId],
  );
  const { data: drillData, loading: drillLoading, error: drillError, reload: reloadDrill } = useQuery<DrilldownResult>(
    'reports.drilldown',
    drillPayload ?? { month, kind: 'revenue' as DrillKind },
    [drillPayload],
    drill != null,
  );

  const shiftMonth = (delta: number) => {
    const [y = new Date().getFullYear(), m = 1] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const exportFile = async (kind: 'excel' | 'pdf') => {
    if (!canExport || !data) return;
    const fileName = `تقرير-${data.monthLabel}-${TAB_LABEL[tab] ?? tab}`;
    const subtitle = `${data.monthLabel}${data.compareMonth ? ` — مقارنة مع ${data.compareMonth}` : ''}${gradeId ? ` — صف محدد` : ''}`;
    let columns: { header: string; key: string; width?: number; money?: boolean }[] = [];
    let rows: Record<string, unknown>[] = [];
    let totals: { label: string; value: string }[] = [];

    if (tab === 'financial') {
      columns = [
        { header: 'التاريخ', key: 'at', width: 22 },
        { header: 'النوع', key: 'kindLabel', width: 14 },
        { header: 'المبلغ', key: 'amountCents', width: 14, money: true },
        { header: 'المستخدم', key: 'userName', width: 18 },
        { header: 'ملاحظة', key: 'note', width: 30 },
      ];
      rows = data.financial.rows.map((row) => ({
        at: formatDateTime(row.at),
        kindLabel: row.kind,
        amountCents: row.amountCents,
        userName: row.userName ?? '—',
        note: row.note ?? '',
      }));
      totals = [
        { label: 'الإيرادات', value: formatMoney(data.financial.current.revenue) },
        { label: 'المصاريف', value: formatMoney(data.financial.current.expenses) },
        { label: 'صافي الربح', value: formatMoney(data.financial.current.profit) },
      ];
    } else if (tab === 'attendance') {
      columns = [
        { header: 'المجموعة', key: 'name', width: 24 },
        { header: 'حاضر', key: 'present', width: 10 },
        { header: 'غائب', key: 'absent', width: 10 },
        { header: 'نسبة الحضور', key: 'rate', width: 14 },
      ];
      rows = data.attendance.byGroup.map((row) => ({
        name: row.name,
        present: row.present,
        absent: row.absent,
        rate: row.rate == null ? '—' : percent(row.rate, 1),
      }));
      totals = [
        { label: 'الحضور', value: String(data.attendance.current.present) },
        { label: 'الغياب', value: String(data.attendance.current.absent) },
        { label: 'النسبة', value: percent(data.attendance.current.rate, 1) },
      ];
    } else if (tab === 'students') {
      columns = [
        { header: 'الصف', key: 'name', width: 24 },
        { header: 'عدد الطلاب', key: 'count', width: 12 },
      ];
      rows = data.students.byGrade.map((row) => ({ name: row.name, count: row.count }));
      totals = [
        { label: 'إجمالي الطلاب', value: String(data.students.total) },
        { label: 'جديد هذا الشهر', value: String(data.students.newCount) },
      ];
    } else if (tab === 'handouts') {
      columns = [
        { header: 'البيان', key: 'label', width: 24 },
        { header: 'العدد', key: 'count', width: 12 },
      ];
      rows = [
        { label: 'محجوزة', count: data.handouts.reserved },
        { label: 'مدفوعة', count: data.handouts.paid },
        { label: 'مسلّمة', count: data.handouts.delivered },
        { label: 'إجمالي العمليات', count: data.handouts.operations },
      ];
    } else {
      columns = [
        { header: 'الامتحان', key: 'name', width: 28 },
        { header: 'المتوسط', key: 'average', width: 12 },
        { header: 'نسبة النجاح', key: 'passRate', width: 14 },
      ];
      rows = data.exams.byExam.map((row) => ({
        name: row.name,
        average: row.average == null ? '—' : row.average.toFixed(1),
        passRate: percent(row.passRate, 1),
      }));
      totals = [
        { label: 'عدد الامتحانات', value: String(data.exams.count) },
        { label: 'متوسط الدرجات', value: data.exams.average == null ? '—' : data.exams.average.toFixed(1) },
      ];
    }

    try {
      if (kind === 'excel') {
        const result = await exportTable({
          fileName: `${fileName}.xlsx`,
          sheetName: TAB_LABEL[tab] ?? 'تقرير',
          title: `تقرير ${TAB_LABEL[tab] ?? ''}`,
          subtitle,
          columns,
          rows,
        });
        if (!result.canceled) toast('success', 'تم تصدير التقرير');
      } else {
        const result = await exportPdf(
          buildTableHtml({ title: `تقرير ${TAB_LABEL[tab] ?? ''}`, subtitle, columns, rows, totals }),
          `${fileName}.pdf`,
        );
        if (!result.canceled) toast('success', 'تم حفظ ملف PDF');
      }
    } catch (error) {
      toast('error', errorText(error));
    }
  };

  const current = data?.financial.current;
  const previous = data?.financial.previous;

  return (
    <>
      <PageHeader
        subtitle="تقارير شاملة ومقارنات دقيقة لاتخاذ قرارات أفضل"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<Download size={16} />} onClick={() => exportFile('excel')} disabled={!canExport}>
              Excel
            </Button>
            <Button variant="secondary" icon={<FileText size={16} />} onClick={() => exportFile('pdf')} disabled={!canExport}>
              PDF
            </Button>
          </div>
        }
      />

      <Card className="mb-3 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="sm" icon={<ChevronRight size={15} />} onClick={() => shiftMonth(-1)} aria-label="الشهر السابق" />
            <div className="w-[150px]">
              <Select compact label="الشهر الحالي" value={month} onChange={(e) => setMonth(e.target.value)} options={months} />
            </div>
            <Button variant="secondary" size="sm" icon={<ChevronLeft size={15} />} onClick={() => shiftMonth(1)} aria-label="الشهر التالي" />
          </div>
          <div className="w-[150px]">
            <Select compact label="شهر للمقارنة" value={compareMonth} onChange={(e) => setCompareMonth(e.target.value)} options={months} placeholder="الشهر السابق" disabled={!compare} />
          </div>
          <div className="min-w-[130px]">
            <Select compact label="الصف" value={gradeId} onChange={(e) => { setGradeId(e.target.value); setGroupId(''); }} options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          <div className="min-w-[130px]">
            <Select compact label="المجموعة" value={groupId} onChange={(e) => setGroupId(e.target.value)} options={(groups ?? []).filter((g) => !gradeId || g.gradeId === Number(gradeId)).map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          <div className="pb-1.5">
            <Switch checked={compare} onChange={setCompare} ariaLabel="مقارنة شهر بشهر" label={<span className="text-xs">مقارنة شهر بشهر</span>} />
          </div>
        </div>
      </Card>

      {error && <Card className="mb-3"><ErrorState message={errorText(error)} onRetry={reload} /></Card>}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'financial', label: 'المالي', icon: <Wallet size={15} /> },
          { key: 'attendance', label: 'الحضور', icon: <Users size={15} /> },
          { key: 'students', label: 'الطلاب', icon: <Users size={15} /> },
          { key: 'handouts', label: 'المذكرات', icon: <BookMarked size={15} /> },
          { key: 'exams', label: 'الامتحانات', icon: <Award size={15} /> },
        ]}
      />

      {loading && !data && (
        <div className="mt-3 grid grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
      )}

      {data && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_280px] items-start gap-3">
          <div className="flex flex-col gap-3">
            {tab === 'financial' && (
              <>
                <div className="grid grid-cols-4 gap-3">
                  {canMoney ? (
                    <>
                      <MoneyCard label="إجمالي الإيرادات" value={current?.revenue ?? 0} previous={previous?.revenue} growth={data.financial.growth} tone="success" icon={<TrendingUp size={18} />} onClick={() => setDrill({ kind: 'revenue' })} />
                      <MoneyCard label="إجمالي المصاريف" value={current?.expenses ?? 0} previous={previous?.expenses} growth={data.financial.growth} tone="danger" icon={<Wallet size={18} />} invert onClick={() => setDrill({ kind: 'expenses' })} />
                      <MoneyCard label="صافي الربح" value={current?.profit ?? 0} previous={previous?.profit} growth={data.financial.growth} tone="primary" icon={<TrendingUp size={18} />} onClick={() => setDrill({ kind: 'profit' })} />
                      <Card className="p-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="text-[10px] font-bold text-purple">نسبة النمو (صافي)</div>
                            <div className="num mt-1 text-xl font-extrabold text-ink-strong">{percent(data.financial.growth, 1)}</div>
                            <div className="text-[9px] text-ink-muted">الشهر السابق: {percent(previous && previous.revenue > 0 ? Math.round(((previous.profit) * 1000) / Math.max(1, previous.revenue)) / 10 : null, 1)}</div>
                          </div>
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-purple-bg text-purple"><TrendingUp size={18} /></div>
                        </div>
                      </Card>
                    </>
                  ) : (
                    <Card className="col-span-4 p-4 text-center text-xs text-ink-muted">لا توجد صلاحية لعرض البيانات المالية.</Card>
                  )}
                </div>

                {canMoney && data.receivables && (
                  <Card className="p-3" data-testid="reports-receivables">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="text-xs font-bold text-ink-strong">المستحقات والمتبقي</div>
                      <span className="num text-[10px] text-ink-muted">حتى {data.receivables.asOf}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Clickable onClick={() => setDrill({ kind: 'receivables' })}>
                        <div className="h-full rounded-[9px] bg-danger-bg px-3 py-2">
                          <div className="text-[10px] text-danger">إجمالي المتبقي على الطلاب</div>
                          <div className="num mt-0.5 text-lg font-extrabold text-danger">{formatMoney(data.receivables.totalDueCents)}</div>
                        </div>
                      </Clickable>
                      <Clickable onClick={() => setDrill({ kind: 'receivables' })}>
                        <div className="h-full rounded-[9px] bg-warning-bg px-3 py-2">
                          <div className="text-[10px] text-warning">طلاب عليهم مستحقات</div>
                          <div className="num mt-0.5 text-lg font-extrabold text-warning">{formatNumber(data.receivables.dueStudents)}</div>
                        </div>
                      </Clickable>
                      <Clickable onClick={() => setDrill({ kind: 'receivables' })}>
                        <div className="h-full rounded-[9px] bg-neutral-bg px-3 py-2">
                          <div className="text-[10px] text-ink-muted">متأخرون في السداد</div>
                          <div className="num mt-0.5 text-lg font-extrabold text-ink-strong">{formatNumber(data.receivables.lateStudents)}</div>
                        </div>
                      </Clickable>
                    </div>
                    {data.receivables.topDebtors.length > 0 && (
                      <div className="mt-2 overflow-hidden rounded-[9px] border border-line">
                        {data.receivables.topDebtors.slice(0, 5).map((row) => (
                          <div key={row.studentId} className="flex items-center justify-between border-b border-line/50 px-2.5 py-1.5 text-[11px] last:border-0">
                            <span className="truncate text-ink-body">
                              {row.name} <span className="num text-[9px] text-ink-faint">({row.code})</span>
                            </span>
                            <span className="num font-bold text-danger">{formatMoney(row.amountCents)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                )}

                <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-3">
                  <Card className="overflow-hidden">
                    <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">سجل العمليات المالية</div>
                    <div className="max-h-[420px] overflow-y-auto">
                      <table className="w-full text-right">
                        <thead className="sticky top-0 bg-tablehead text-[10px] text-ink-muted">
                          <tr className="h-8">
                            <th className="px-2 font-semibold">التاريخ</th>
                            <th className="px-2 font-semibold">النوع</th>
                            <th className="px-2 font-semibold">المبلغ</th>
                            <th className="px-2 font-semibold">المستخدم</th>
                            <th className="px-2 font-semibold">ملاحظة</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.financial.rows.map((row, index) => (
                            <tr key={`${row.at}-${index}`} className={`h-9 border-b border-line/50 text-[11px] ${row.kind === 'مصروف' ? 'text-danger' : ''}`}>
                              <td className="num px-2 text-ink-muted">{formatDateTime(row.at)}</td>
                              <td className="px-2">{row.kind}</td>
                              <td className={`num px-2 font-bold ${row.amountCents < 0 ? 'text-danger' : 'text-ink-strong'}`}>{canMoney ? formatMoney(Math.abs(row.amountCents)) : '—'}</td>
                              <td className="px-2 text-ink-muted">{row.userName ?? '—'}</td>
                              <td className="px-2 text-ink-muted">{row.note ?? '—'}</td>
                            </tr>
                          ))}
                          {data.financial.rows.length === 0 && <tr><td colSpan={5}><EmptyState title="لا توجد عمليات" description="لا توجد عمليات مالية في هذا الشهر" /></td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </Card>

                  <div className="flex flex-col gap-3">
                    <Card className="p-3">
                      <div className="mb-2 text-xs font-bold text-ink-strong">تحليل مالي سريع</div>
                      <QuickRow label="أعلى يوم إيراد" value={data.financial.quick.topDay ? formatMoney(data.financial.quick.topDay.amount) : '—'} sub={data.financial.quick.topDay?.date} tone="success" />
                      <QuickRow label="أقل يوم إيراد" value={data.financial.quick.lowDay ? formatMoney(data.financial.quick.lowDay.amount) : '—'} sub={data.financial.quick.lowDay?.date} tone="danger" />
                      <QuickRow label="متوسط الإيراد اليومي" value={formatMoney(data.financial.quick.averageDaily)} tone="primary" />
                      <QuickRow label="إجمالي العمليات" value={String(data.financial.quick.operationCount)} tone="purple" />
                      <QuickRow label="متوسط قيمة العملية" value={formatMoney(data.financial.quick.averageTicket)} tone="warning" />
                    </Card>
                    <Card className="p-3">
                      <div className="mb-1 text-xs font-bold text-ink-strong">توزيع الإيرادات</div>
                      <DonutChart
                        data={[
                          { name: 'اشتراكات', value: data.financial.distribution.subscriptions },
                          { name: 'مذكرات', value: data.financial.distribution.handouts },
                        ]}
                        height={170}
                        innerRadius={42}
                        outerRadius={66}
                      />
                      <div className="mt-1 flex flex-col gap-1 text-[10px]">
                        <Legend color="#2563EB" label="اشتراكات" value={data.financial.distribution.subscriptions} />
                        <Legend color="#10B981" label="مذكرات" value={data.financial.distribution.handouts} />
                      </div>
                    </Card>
                  </div>
                </div>
              </>
            )}

            {tab === 'attendance' && (
              <>
                <div className="grid grid-cols-4 gap-3">
                  <StatCard label="إجمالي الحضور" value={data.attendance.current.present} previous={data.attendance.previous?.present} tone="success" icon={<Users size={18} />} onClick={() => setDrill({ kind: 'attendance-present' })} />
                  <StatCard label="إجمالي الغياب" value={data.attendance.current.absent} previous={data.attendance.previous?.absent} tone="danger" icon={<Users size={18} />} invert onClick={() => setDrill({ kind: 'attendance-absent' })} />
                  <StatCard label="نسبة الحضور" value={percent(data.attendance.current.rate)} previous={data.attendance.previous?.rate} tone="primary" icon={<CalendarCheck size={18} />} isPercent />
                  <StatCard label="أيام بها حضور" value={data.attendance.byDay.length} tone="purple" icon={<CalendarCheck size={18} />} onClick={() => setDrill({ kind: 'attendance-present' })} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Card className="overflow-hidden">
                    <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">الحضور باليوم</div>
                    <div className="max-h-[360px] overflow-y-auto">
                      <table className="w-full text-right">
                        <thead className="bg-tablehead text-[10px] text-ink-muted"><tr className="h-8"><th className="px-2 font-semibold">التاريخ</th><th className="px-2 font-semibold">حضور</th><th className="px-2 font-semibold">غياب</th><th className="px-2 font-semibold">النسبة</th></tr></thead>
                        <tbody>
                          {data.attendance.byDay.map((row) => (
                            <tr key={row.date} className="h-9 border-b border-line/50 text-[11px]">
                              <td className="num px-2 text-ink-muted">{row.date}</td>
                              <td className="num px-2 text-success">{row.present}</td>
                              <td className="num px-2 text-danger">{row.absent}</td>
                              <td className="num px-2 font-bold">{percent(row.present + row.absent ? (row.present * 100) / (row.present + row.absent) : null)}</td>
                            </tr>
                          ))}
                          {data.attendance.byDay.length === 0 && <tr><td colSpan={4}><EmptyState title="لا يوجد حضور" /></td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                  <Card className="overflow-hidden">
                    <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">الحضور بالمجموعة</div>
                    <div className="max-h-[360px] overflow-y-auto">
                      <table className="w-full text-right">
                        <thead className="bg-tablehead text-[10px] text-ink-muted"><tr className="h-8"><th className="px-2 font-semibold">المجموعة</th><th className="px-2 font-semibold">حضور</th><th className="px-2 font-semibold">غياب</th><th className="px-2 font-semibold">النسبة</th></tr></thead>
                        <tbody>
                          {data.attendance.byGroup.map((row) => (
                            <tr key={row.groupId} className="h-9 border-b border-line/50 text-[11px]">
                              <td className="px-2 font-semibold text-ink-strong">{row.name}</td>
                              <td className="num px-2 text-success">{row.present}</td>
                              <td className="num px-2 text-danger">{row.absent}</td>
                              <td className="num px-2 font-bold">{percent(row.rate)}</td>
                            </tr>
                          ))}
                          {data.attendance.byGroup.length === 0 && <tr><td colSpan={4}><EmptyState title="لا توجد مجموعات" /></td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </div>
              </>
            )}

            {tab === 'students' && (
              <>
                <div className="grid grid-cols-4 gap-3">
                  <StatCard label="إجمالي الطلاب" value={data.students.total} previous={data.students.previousTotal} tone="primary" icon={<Users size={18} />} onClick={() => setDrill({ kind: 'students-all' })} />
                  <StatCard label="طلاب جدد" value={data.students.newCount} tone="success" icon={<Users size={18} />} onClick={() => setDrill({ kind: 'students-new' })} />
                  <StatCard label="طلاب متوقفون" value={data.students.paused} tone="warning" icon={<Users size={18} />} onClick={() => setDrill({ kind: 'students-paused' })} />
                  <StatCard label="نسبة النمو" value={percent(data.students.growth, 1)} tone="purple" icon={<TrendingUp size={18} />} />
                </div>
                <Card className="overflow-hidden">
                  <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">الطلاب حسب الصف</div>
                  <table className="w-full text-right">
                    <thead className="bg-tablehead text-[10px] text-ink-muted"><tr className="h-8"><th className="px-2 font-semibold">الصف</th><th className="px-2 font-semibold">عدد الطلاب</th><th className="px-2 font-semibold">النسبة</th></tr></thead>
                    <tbody>
                      {data.students.byGrade.map((row) => (
                        <tr key={row.gradeId} className="h-9 border-b border-line/50 text-[11px]">
                          <td className="px-2 font-semibold text-ink-strong">{row.name}</td>
                          <td className="num px-2">{row.count}</td>
                          <td className="num px-2">{percent(data.students.total ? (row.count * 100) / data.students.total : null)}</td>
                        </tr>
                      ))}
                      {data.students.byGrade.length === 0 && <tr><td colSpan={3}><EmptyState title="لا يوجد طلاب" /></td></tr>}
                    </tbody>
                  </table>
                </Card>
              </>
            )}

            {tab === 'handouts' && (
              <>
                <div className="grid grid-cols-4 gap-3">
                  <StatCard label="محجوز" value={data.handouts.reserved} tone="warning" icon={<BookMarked size={18} />} onClick={() => setDrill({ kind: 'handouts-reserved' })} />
                  <StatCard label="مدفوع" value={data.handouts.paid} tone="success" icon={<Wallet size={18} />} onClick={() => setDrill({ kind: 'handouts-paid' })} />
                  <StatCard label="تم التسليم" value={data.handouts.delivered} tone="primary" icon={<BookMarked size={18} />} onClick={() => setDrill({ kind: 'handouts-delivered' })} />
                  <StatCard label="عدد العمليات" value={data.handouts.operations} previous={data.handouts.previousOperations} tone="purple" icon={<TrendingUp size={18} />} onClick={() => setDrill({ kind: 'handouts-operations' })} />
                </div>
                <Card className="p-4">
                  <div className="text-xs font-bold text-ink-strong">ملخص المذكرات</div>
                  <p className="mt-2 text-[11px] leading-6 text-ink-muted">
                    يتم تسجيل عمليات الحجز والدفع والتسليم من شاشتي الحضور والتحصيل. تعرض هذه الصفحة إجماليات الشهر المحدد مع مقارنة بالشهر السابق.
                  </p>
                </Card>
              </>
            )}

            {tab === 'exams' && (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <StatCard label="عدد الامتحانات" value={data.exams.count} tone="primary" icon={<Award size={18} />} />
                  <StatCard label="متوسط الدرجات" value={percent(data.exams.average, 1)} tone="success" icon={<Award size={18} />} />
                  <StatCard label="نسبة النجاح" value={percent(data.exams.passRate)} tone="purple" icon={<Award size={18} />} />
                </div>
                <Card className="overflow-hidden">
                  <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">أداء الامتحانات</div>
                  <table className="w-full text-right">
                    <thead className="bg-tablehead text-[10px] text-ink-muted"><tr className="h-8"><th className="px-2 font-semibold">الامتحان</th><th className="px-2 font-semibold">المتوسط</th><th className="px-2 font-semibold">نسبة النجاح</th></tr></thead>
                    <tbody>
                      {data.exams.byExam.map((row) => (
                        <tr
                          key={row.examId}
                          tabIndex={0}
                          title="عرض درجات الطلاب"
                          className="h-9 cursor-pointer border-b border-line/50 text-[11px] hover:bg-primary-50/50"
                          onClick={() => setDrill({ kind: 'exam-scores', examId: row.examId })}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setDrill({ kind: 'exam-scores', examId: row.examId });
                            }
                          }}
                        >
                          <td className="px-2 font-semibold text-ink-strong">{row.name}</td>
                          <td className="num px-2">{percent(row.average, 1)}</td>
                          <td className="px-2"><Chip size="sm" color={(row.passRate ?? 0) >= 70 ? 'success' : (row.passRate ?? 0) >= 50 ? 'warning' : 'danger'}>{percent(row.passRate)}</Chip></td>
                        </tr>
                      ))}
                      {data.exams.byExam.length === 0 && <tr><td colSpan={3}><EmptyState title="لا توجد امتحانات" /></td></tr>}
                    </tbody>
                  </table>
                </Card>
                <div className="grid grid-cols-3 gap-3">
                  <StatCard label="عدد المتابعات" value={data.followups.count} tone="primary" icon={<Award size={18} />} />
                  <StatCard label="متوسط المتابعات" value={percent(data.followups.average, 1)} tone="success" icon={<Award size={18} />} />
                  <StatCard label="نسبة نجاح المتابعات" value={percent(data.followups.passRate)} tone="purple" icon={<Award size={18} />} />
                </div>
                <Card className="overflow-hidden">
                  <div className="border-b border-line px-3 py-2.5 text-xs font-bold text-ink-strong">أداء المتابعات</div>
                  <table className="w-full text-right">
                    <thead className="bg-tablehead text-[10px] text-ink-muted"><tr className="h-8"><th className="px-2 font-semibold">المتابعة</th><th className="px-2 font-semibold">النوع</th><th className="px-2 font-semibold">المتوسط</th><th className="px-2 font-semibold">نسبة النجاح</th></tr></thead>
                    <tbody>
                      {data.followups.byFollowup.map((row) => (
                        <tr
                          key={row.followupId}
                          tabIndex={0}
                          title="عرض درجات الطلاب"
                          className="h-9 cursor-pointer border-b border-line/50 text-[11px] hover:bg-primary-50/50"
                          onClick={() => setDrill({ kind: 'followup-scores', examId: row.followupId })}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setDrill({ kind: 'followup-scores', examId: row.followupId });
                            }
                          }}
                        >
                          <td className="px-2 font-semibold text-ink-strong">{row.name}</td>
                          <td className="px-2"><Chip size="sm" color={row.kind === 'daily' ? 'primary' : 'purple'}>{row.kind === 'daily' ? 'يومية' : 'أسبوعية'}</Chip></td>
                          <td className="num px-2">{percent(row.average, 1)}</td>
                          <td className="px-2"><Chip size="sm" color={(row.passRate ?? 0) >= 70 ? 'success' : (row.passRate ?? 0) >= 50 ? 'warning' : 'danger'}>{percent(row.passRate)}</Chip></td>
                        </tr>
                      ))}
                      {data.followups.byFollowup.length === 0 && <tr><td colSpan={4}><EmptyState title="لا توجد متابعات" /></td></tr>}
                    </tbody>
                  </table>
                </Card>
              </>
            )}

            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2 text-[10px] text-ink-muted">
              <span>آخر تحديث: {formatDateTime(data.month)}</span>
              <span>يتم تحديث البيانات تلقائيًا بعد الحفظ</span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <Card>
              <div className="border-b border-line px-3 py-2.5 text-center text-xs font-bold text-ink-strong">ملخص الشهر ({data.monthLabel})</div>
              <div className="flex flex-col gap-2 p-3">
                {canMoney && (
                  <>
                    <SummaryBox label="إجمالي الإيرادات" value={formatMoney(data.summary.revenue)} icon={<TrendingUp size={16} />} tone="success" onClick={() => setDrill({ kind: 'revenue' })} />
                    <SummaryBox label="إجمالي المصاريف" value={formatMoney(data.summary.expenses)} icon={<Wallet size={16} />} tone="danger" onClick={() => setDrill({ kind: 'expenses' })} />
                    <SummaryBox label="صافي الربح" value={formatMoney(data.summary.net)} icon={<TrendingUp size={16} />} tone="primary" onClick={() => setDrill({ kind: 'profit' })} />
                  </>
                )}
                <SummaryBox label="نسبة الحضور" value={percent(data.summary.attendanceRate)} icon={<Users size={16} />} tone="purple" onClick={() => setDrill({ kind: 'attendance-present' })} />
                <SummaryBox label="عدد الطلاب" value={String(data.summary.students)} icon={<Users size={16} />} tone="warning" onClick={() => setDrill({ kind: 'students-all' })} />
              </div>
            </Card>
            <Button variant="secondary" fullWidth onClick={() => setTab('financial')}>
              عرض التقرير الكامل
            </Button>
            <Card className="p-3 text-[10px] leading-5 text-ink-muted">
              <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-ink-strong"><Info size={13} className="text-primary-700" /> ملاحظة</div>
              الأرقام محسوبة من العمليات غير الملغاة فقط. المصروفات لا تدخل ضمن الإيرادات. اضغط على أي رقم لعرض تفاصيله.
            </Card>
          </div>
        </div>
      )}

      <SidePanel
        open={drill != null}
        onClose={() => setDrill(null)}
        width={560}
        title={drillData?.title ?? 'تفاصيل الرقم'}
        subtitle={drill ? `${data?.monthLabel ?? month}${gradeId ? ' · صف محدد' : ''}${groupId ? ' · مجموعة محددة' : ''}` : undefined}
      >
        {drill && (
          <div className="flex flex-col gap-3" data-testid="report-drill">
            {drillLoading && !drillData && <Skeleton className="h-32" />}
            {drillError && <ErrorState message={errorText(drillError)} onRetry={reloadDrill} />}
            {drillData && (
              <>
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>
                    عدد النتائج: <b className="num text-ink-strong">{drillData.total}</b>
                  </span>
                  {drillData.total > drillData.rows.length && <span>يُعرض أول {drillData.rows.length}</span>}
                </div>
                {drillData.rows.length === 0 ? (
                  <EmptyState title="لا توجد تفاصيل" description="لا توجد سجلات مطابقة لهذا الرقم في الفترة المحددة." />
                ) : (
                  <Card className="overflow-hidden">
                    <div className="max-h-[520px] overflow-auto">
                      <table className="w-full text-right">
                        <thead className="sticky top-0 bg-tablehead text-[10px] text-ink-muted">
                          <tr className="h-8">
                            {drillColumns(drillData.kind).map((col) => (
                              <th key={col.key} className="px-2 font-semibold">
                                {col.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {drillData.rows.map((row, index) => (
                            <tr key={index} className="border-b border-line/50 text-[11px]">
                              {drillColumns(drillData.kind).map((col) => (
                                <td key={col.key} className="px-2 py-1.5 align-top">
                                  {drillCell(row, col, canMoney)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
              </>
            )}
          </div>
        )}
      </SidePanel>
    </>
  );
}

function drillCell(row: DrilldownRow, col: DrillColumn, canMoney: boolean): React.ReactNode {
  const value = row[col.key];
  if (col.key === 'name') {
    return (
      <span>
        <span className="block font-semibold text-ink-strong">{row.name}</span>
        {row.code != null && <span className="num block text-[9px] text-ink-faint">{formatCode(row.code)}</span>}
      </span>
    );
  }
  if (value == null || value === '') return <span className="text-ink-faint">—</span>;
  if (col.money) {
    return <span className="num font-bold text-ink-strong">{canMoney ? formatMoney(Number(value)) : '—'}</span>;
  }
  if (col.key === 'percent') return <span className="num">{percent(Number(value), 1)}</span>;
  if (col.key === 'degree') {
    return (
      <span className="num font-bold">
        {row.degree}
        {row.maxDegree != null ? ` / ${row.maxDegree}` : ''}
      </span>
    );
  }
  if (col.key === 'at') return <span className="num text-ink-muted">{formatDateTime(String(value))}</span>;
  return <span className="text-ink-body">{String(value)}</span>;
}

function Clickable({ onClick, children, testId }: { onClick?: () => void; children: React.ReactNode; testId?: string }) {
  if (!onClick) return <>{children}</>;
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="block w-full text-right transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600/30"
    >
      {children}
    </button>
  );
}

function MoneyCard({ label, value, previous, growth, tone, icon, invert, onClick }: { label: string; value: number; previous?: number; growth: number | null; tone: 'success' | 'danger' | 'primary'; icon: React.ReactNode; invert?: boolean; onClick?: () => void }) {
  const styles = {
    success: 'bg-success-bg text-success border-success-border',
    danger: 'bg-danger-bg text-danger border-danger-border',
    primary: 'bg-primary-50 text-primary-700 border-primary-100',
  };
  const diff = previous == null ? null : value - previous;
  const positive = diff == null ? null : diff >= 0;
  const good = positive == null ? null : invert ? !positive : positive;
  return (
    <Card className={`p-3 ${styles[tone]}`}>
      <Clickable onClick={onClick}>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="text-[10px] font-bold">{label}</div>
          <div className="num mt-1 text-xl font-extrabold text-ink-strong">{formatMoney(value)}</div>
          <div className="text-[9px] text-ink-muted">الشهر السابق: {previous == null ? '—' : formatMoney(previous)}</div>
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface/80 ${tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : 'text-primary-700'}`}>{icon}</div>
      </div>
      {diff != null && (
        <div className={`mt-2 flex items-center justify-between border-t border-current/10 pt-1.5 text-[10px] font-semibold ${good ? 'text-success' : 'text-danger'}`}>
          <span>الفرق: {diff >= 0 ? '+' : ''}{formatMoney(diff)}</span>
          <span className="flex items-center gap-0.5">
            {diff >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
            {growth == null ? '—' : `${growth}%`}
          </span>
        </div>
      )}
      </Clickable>
    </Card>
  );
}

function StatCard({ label, value, previous, tone, icon, invert, isPercent, onClick }: { label: string; value: number | string; previous?: number | null; tone: 'success' | 'danger' | 'primary' | 'purple' | 'warning'; icon: React.ReactNode; invert?: boolean; isPercent?: boolean; onClick?: () => void }) {
  const styles = {
    success: 'bg-success-bg text-success',
    danger: 'bg-danger-bg text-danger',
    primary: 'bg-primary-50 text-primary-700',
    purple: 'bg-purple-bg text-purple',
    warning: 'bg-warning-bg text-warning',
  };
  const numeric = typeof value === 'number';
  const diff = numeric && previous != null ? value - previous : null;
  const good = diff == null ? null : invert ? diff <= 0 : diff >= 0;
  return (
    <Card className="p-3">
      <Clickable onClick={onClick}>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] font-bold text-ink-muted">{label}</div>
          <div className="num mt-1 text-xl font-extrabold text-ink-strong">{value}</div>
          {previous != null && <div className="text-[9px] text-ink-muted">السابق: {isPercent ? `${previous}%` : previous}</div>}
        </div>
        <div className={`flex h-9 w-9 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</div>
      </div>
      {diff != null && (
        <div className={`mt-1 flex items-center gap-0.5 text-[10px] font-semibold ${good ? 'text-success' : 'text-danger'}`}>
          {diff >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
          {Math.abs(Math.round(diff * 10) / 10)}{isPercent ? '%' : ''} عن السابق
        </div>
      )}
      </Clickable>
    </Card>
  );
}

function QuickRow({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: 'success' | 'danger' | 'primary' | 'purple' | 'warning' }) {
  const colors = { success: 'text-success', danger: 'text-danger', primary: 'text-primary-700', purple: 'text-purple', warning: 'text-warning' };
  return (
    <div className="flex items-center justify-between border-b border-line/50 py-1.5 last:border-0">
      <span className="text-[10px] text-ink-muted">{label}</span>
      <span className="text-left">
        <span className={`num block text-[11px] font-bold ${colors[tone]}`}>{value}</span>
        {sub && <span className="num block text-[8px] text-ink-faint">{sub}</span>}
      </span>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: color }} />{label}</span>
      <span className="num font-bold text-ink-strong">{value}</span>
    </div>
  );
}

function SummaryBox({ label, value, icon, tone, onClick }: { label: string; value: string; icon: React.ReactNode; tone: 'success' | 'danger' | 'primary' | 'purple' | 'warning'; onClick?: () => void }) {
  const styles = {
    success: 'bg-success-bg text-success',
    danger: 'bg-danger-bg text-danger',
    primary: 'bg-primary-50 text-primary-700',
    purple: 'bg-purple-bg text-purple',
    warning: 'bg-warning-bg text-warning',
  };
  return (
    <Clickable onClick={onClick}>
      <div className="flex items-center justify-between rounded-[8px] bg-app px-2.5 py-2">
        <div>
          <div className="text-[9px] text-ink-muted">{label}</div>
          <div className="num text-sm font-extrabold text-ink-strong">{value}</div>
        </div>
        <span className={`flex h-7 w-7 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</span>
      </div>
    </Clickable>
  );
}
