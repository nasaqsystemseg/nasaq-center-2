import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BookMarked,
  CalendarCheck,
  ChevronLeft,
  CreditCard,
  Info,
  Trophy,
  UserCheck,
  Users2,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardHeader } from '@/components/ui/card';
import { KpiCard } from '@/components/ui/kpi-card';
import { Sparkline } from '@/components/ui/charts';
import { Chip } from '@/components/ui/chip';
import { Skeleton, ErrorState, EmptyState } from '@/components/ui/feedback';
import { useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatMoney, percent } from '@/lib/format';

interface AlertRow {
  id: string;
  type: 'payment' | 'absence' | 'handout' | 'group' | 'info';
  priority: 'high' | 'followup' | 'info';
  entityId: number;
  studentId: number | null;
  studentName: string;
  message: string;
  at: string | null;
  action: 'student' | 'collection' | 'handouts' | 'performance' | 'archive';
}

interface DashboardData {
  date: string;
  kpis: {
    presentToday: number;
    absentToday: number;
    latePaymentCount: number;
    highAbsenceCount: number;
    revenueTodayCents: number | null;
    paymentsToday: number;
  };
  comparison: { today: number; yesterday: number; diff: number };
  bestGroup: {
    groupId: number;
    name: string;
    gradeName: string;
    gradeShortName: string;
    attendanceRate: number | null;
    absenceRate: number | null;
    examAverage: number | null;
  } | null;
  daily: { date: string; present: number; absent: number; revenueCents: number | null; payments: number }[];
  alerts: AlertRow[];
  alertsTotal: number;
}

const ALERT_META = {
  payment: { icon: <CreditCard size={18} />, color: 'bg-danger-bg text-danger', route: 'collection' },
  absence: { icon: <AlertTriangle size={18} />, color: 'bg-warning-bg text-warning', route: 'students' },
  handout: { icon: <BookMarked size={18} />, color: 'bg-warning-bg text-warning', route: 'handouts' },
  group: { icon: <Users2 size={18} />, color: 'bg-info-bg text-info', route: 'performance' },
  info: { icon: <Info size={18} />, color: 'bg-info-bg text-info', route: 'students' },
} as const;

const PRIORITY_CHIP = {
  high: { color: 'danger' as const, label: 'أولوية عالية' },
  followup: { color: 'warning' as const, label: 'متابعة' },
  info: { color: 'info' as const, label: 'معلومة' },
};

export function DashboardScreen() {
  const navigate = useAppStore((s) => s.navigate);
  const user = useAppStore((s) => s.bootstrap?.user);
  const canMoney = usePerm('money_view');
  const canAttendance = usePerm('page.attendance');
  const canCollection = usePerm('page.collection');
  const { data, loading, error, reload } = useQuery<DashboardData>('dashboard.get');

  const presentSeries = useMemo(() => (data?.daily ?? []).map((d) => d.present), [data]);
  const absentSeries = useMemo(() => (data?.daily ?? []).map((d) => d.absent), [data]);

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        <PageHeader />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <div className="grid grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
        <Skeleton className="h-60" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <>
        <PageHeader />
        <Card>
          <ErrorState message={errorText(error)} onRetry={reload} />
        </Card>
      </>
    );
  }

  const diff = data.comparison.diff;
  const diffUp = diff >= 0;

  return (
    <>
      <PageHeader title="الرئيسية" subtitle={`أهلًا ${user?.displayName ?? ''} في نسق سنتر`} />

      <div className="mb-3 grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!canAttendance}
          onClick={() => navigate('attendance')}
          className="group flex h-[86px] items-center justify-between rounded-card bg-gradient-to-l from-primary-700 to-primary-600 px-6 text-right text-white shadow-[0_8px_20px_rgba(37,99,235,0.22)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15">
            <UserCheck size={26} />
          </div>
          <div className="flex-1 px-4">
            <div className="text-lg font-extrabold">تسجيل حضور</div>
            <div className="mt-0.5 text-[11px] text-primary-100">تسجيل الحضور اليومي بالكود أو الباركود</div>
          </div>
          <ChevronLeft size={20} className="text-primary-100" />
        </button>

        <button
          type="button"
          disabled={!canCollection}
          onClick={() => navigate('collection')}
          className="group flex h-[86px] items-center justify-between rounded-card border border-line bg-surface px-6 text-right shadow-card transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-700">
            <Wallet size={26} />
          </div>
          <div className="flex-1 px-4">
            <div className="text-lg font-extrabold text-primary-800">تسجيل دفع</div>
            <div className="mt-0.5 text-[11px] text-ink-muted">إضافة دفعة اشتراك جديدة</div>
          </div>
          <ChevronLeft size={20} className="text-ink-faint" />
        </button>
      </div>

      <div className="mb-3 grid grid-cols-4 gap-3">
        <KpiCard
          title="حضور اليوم"
          value={data.kpis.presentToday}
          subtitle="عدد الحصص المسجلة"
          tone="success"
          icon={<UserCheck size={22} />}
          sparkline={<Sparkline values={presentSeries} color="#16A34A" />}
          linkLabel="عرض التفاصيل"
          onClick={() => navigate('attendance')}
        />
        <KpiCard
          title="المتأخرين في الدفع"
          value={data.kpis.latePaymentCount}
          subtitle="طالب متأخر في سداد الاشتراك"
          tone="purple"
          icon={<Wallet size={22} />}
          linkLabel="عرض التفاصيل"
          onClick={() => navigate('students')}
        />
        <KpiCard
          title="طلاب غيابهم عالي"
          value={data.kpis.highAbsenceCount}
          subtitle="أعلى من الحد المسموح"
          tone="danger"
          icon={<Users2 size={22} />}
          linkLabel="عرض التفاصيل"
          onClick={() => navigate('students')}
        />
        <KpiCard
          title="غيابات اليوم"
          value={data.kpis.absentToday}
          subtitle="عدد حالات الغياب في حصص اليوم"
          tone="warning"
          icon={<AlertTriangle size={22} />}
          sparkline={<Sparkline values={absentSeries} color="#F59E0B" />}
          linkLabel="عرض التفاصيل"
          onClick={() => navigate('archive')}
        />
      </div>

      <div className="mb-3 grid grid-cols-[1fr_1.25fr] gap-3">
        <Card className="flex flex-col">
          <CardHeader title="مقارنة الحضور" icon={<Bell size={16} className="text-primary-700" />} action={<Chip color="success" size="sm">مباشر</Chip>} />
          <div className="flex flex-1 items-center justify-center gap-6 p-5">
            <div className="flex-1 rounded-[12px] border border-line bg-app/50 p-3 text-center">
              <div className="text-[11px] font-semibold text-ink-muted">أمس</div>
              <div className="mt-1 text-2xl font-extrabold text-ink-strong num">{data.comparison.yesterday}</div>
              <div className="mt-0.5 text-[10px] text-ink-muted">حصة مسجلة</div>
            </div>
            <div className="flex flex-col items-center">
              <div className={`flex h-12 w-12 items-center justify-center rounded-full ${diffUp ? 'bg-success-bg text-success' : 'bg-danger-bg text-danger'}`}>
                {diffUp ? <ArrowUpRight size={24} /> : <ArrowDownLeft size={24} />}
              </div>
              <div className={`mt-1 text-lg font-extrabold num ${diffUp ? 'text-success' : 'text-danger'}`}>{diff > 0 ? `+${diff}` : diff}</div>
              <div className="text-[10px] text-ink-muted">فرق عن أمس</div>
            </div>
            <div className="flex-1 rounded-[12px] border border-success-border bg-success-bg/30 p-3 text-center">
              <div className="text-[11px] font-semibold text-success">اليوم</div>
              <div className="mt-1 text-2xl font-extrabold text-success num">{data.comparison.today}</div>
              <div className="mt-0.5 text-[10px] text-ink-muted">حصة مسجلة</div>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            title="أفضل مجموعة"
            icon={<Trophy size={17} className="text-warning" />}
            action={data.bestGroup ? <Chip color="primary" size="sm">{data.bestGroup.gradeShortName}</Chip> : null}
          />
          {data.bestGroup ? (
            <>
              <button type="button" onClick={() => navigate('performance')} className="flex flex-1 items-center justify-between gap-3 p-5 text-right">
                <div className="flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-50 text-primary-700">
                    <Users2 size={26} />
                  </div>
                  <div>
                    <div className="text-base font-extrabold text-ink-strong">{data.bestGroup.name}</div>
                    <div className="mt-1 text-[11px] text-ink-muted">{data.bestGroup.gradeName}</div>
                  </div>
                </div>
                <ChevronLeft size={18} className="text-ink-faint" />
              </button>
              <div className="grid grid-cols-3 divide-x divide-x-reverse divide-line border-t border-line/60">
                <Stat label="نسبة الحضور" value={percent(data.bestGroup.attendanceRate)} tone="text-success" />
                <Stat label="نسبة الغياب" value={percent(data.bestGroup.absenceRate)} tone="text-danger" />
                <Stat label="متوسط الامتحانات" value={percent(data.bestGroup.examAverage)} tone="text-primary-700" />
              </div>
            </>
          ) : (
            <EmptyState title="لا توجد بيانات مجموعات بعد" description="ابدأ بتسجيل الحضور لتظهر أفضل مجموعة" />
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="التنبيهات"
          icon={<Bell size={17} className="text-primary-700" />}
          subtitle={`${data.alertsTotal} تنبيه يحتاج متابعة`}
          action={
            <button type="button" onClick={() => navigate('alerts')} className="flex items-center gap-1 text-[11px] font-bold text-primary-700 hover:underline">
              عرض الكل
              <ChevronLeft size={13} />
            </button>
          }
        />
        {data.alerts.length === 0 ? (
          <EmptyState title="كل شيء تحت السيطرة" description="لا توجد تنبيهات حالية" />
        ) : (
          <div>
            {data.alerts.map((alert) => {
              const meta = ALERT_META[alert.type];
              const priority = PRIORITY_CHIP[alert.priority];
              return (
                <div key={alert.id} className="flex items-center gap-3 border-b border-line/50 px-4 py-2.5 last:border-0 hover:bg-primary-50/30">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.color}`}>{meta.icon}</div>
                  <div className="min-w-0 flex-1 text-right">
                    <div className="truncate text-xs font-bold text-ink-strong">{alert.studentName}</div>
                    <div className="truncate text-[11px] text-ink-muted">{alert.message}</div>
                  </div>
                  <Chip color={priority.color} size="sm">{priority.label}</Chip>
                  <button
                    type="button"
                    onClick={() => navigate(meta.route as never, alert.studentId ? String(alert.studentId) : undefined)}
                    className="h-7 rounded-[7px] border border-line px-3 text-[10px] font-bold text-primary-700 hover:bg-primary-50"
                  >
                    عرض
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {canMoney && data.kpis.revenueTodayCents != null && (
        <div className="mt-3 flex items-center justify-between rounded-[10px] border border-success-border bg-success-bg/40 px-4 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-success">
            <CalendarCheck size={15} />
            إيراد اليوم: <b>{formatMoney(data.kpis.revenueTodayCents)}</b>
          </span>
          <span className="text-[10px] text-ink-muted">{data.kpis.paymentsToday} عملية دفع مسجلة اليوم</span>
        </div>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="py-3 text-center">
      <div className={`text-lg font-extrabold num ${tone}`}>{value}</div>
      <div className="mt-0.5 text-[10px] text-ink-muted">{label}</div>
    </div>
  );
}
