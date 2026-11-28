import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  CreditCard,
  Filter,
  Info,
  Search,
  Users2,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Select } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { StudentPanel } from '@/components/students/StudentPanel';
import { useQuery } from '@/services/api';
import { useAppStore } from '@/store/app';
import { errorText, formatDateTime } from '@/lib/format';

type AlertType = 'payment' | 'absence' | 'handout' | 'group' | 'info';
type AlertPriority = 'high' | 'followup' | 'info';

interface AlertRow {
  id: string;
  type: AlertType;
  priority: AlertPriority;
  entityId: number;
  studentId: number | null;
  studentName: string;
  message: string;
  at: string | null;
  action: 'student' | 'collection' | 'handouts' | 'performance' | 'archive';
}

const TYPE_META: Record<AlertType, { label: string; icon: React.ReactNode; tone: string }> = {
  payment: { label: 'دفع', icon: <CreditCard size={16} />, tone: 'bg-danger-bg text-danger' },
  absence: { label: 'غياب', icon: <AlertTriangle size={16} />, tone: 'bg-warning-bg text-warning' },
  handout: { label: 'مذكرات', icon: <BookMarked size={16} />, tone: 'bg-purple-bg text-purple' },
  group: { label: 'مجموعات', icon: <Users2 size={16} />, tone: 'bg-info-bg text-primary-700' },
  info: { label: 'معلومة', icon: <Info size={16} />, tone: 'bg-neutral-bg text-ink-muted' },
};

const PRIORITY_META: Record<AlertPriority, { label: string; color: 'danger' | 'warning' | 'neutral' }> = {
  high: { label: 'عالي', color: 'danger' },
  followup: { label: 'متابعة', color: 'warning' },
  info: { label: 'معلومة', color: 'neutral' },
};

const ACTION_LABEL: Record<AlertRow['action'], string> = {
  student: 'فتح الطالب',
  collection: 'فتح التحصيل',
  handouts: 'فتح المذكرات',
  performance: 'فتح الأداء',
  archive: 'فتح الأرشيف',
};

const ACTION_ROUTE: Record<AlertRow['action'], string> = {
  student: 'students',
  collection: 'collection',
  handouts: 'handouts',
  performance: 'performance',
  archive: 'archive',
};

export function AlertsScreen() {
  const navigate = useAppStore((s) => s.navigate);
  const [type, setType] = useState('all');
  const [priority, setPriority] = useState('all');
  const [search, setSearch] = useState('');
  const [studentId, setStudentId] = useState<number | null>(null);
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(0);

  const { data, loading, error, reload } = useQuery<{ items: AlertRow[]; total: number }>('alerts.list', { limit: 200 });

  const items = useMemo(() => data?.items ?? [], [data]);
  const filtered = useMemo(() => {
    let rows = items;
    if (type !== 'all') rows = rows.filter((row) => row.type === type);
    if (priority !== 'all') rows = rows.filter((row) => row.priority === priority);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter((row) => row.studentName.toLowerCase().includes(q) || row.message.toLowerCase().includes(q));
    }
    return rows;
  }, [items, type, priority, search]);

  useEffect(() => {
    setPage(0);
  }, [type, priority, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const paged = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const counts = useMemo(
    () => ({
      high: items.filter((row) => row.priority === 'high').length,
      followup: items.filter((row) => row.priority === 'followup').length,
      info: items.filter((row) => row.priority === 'info').length,
    }),
    [items],
  );

  const typeCounts = useMemo(() => {
    const map: Record<string, number> = { all: items.length };
    for (const row of items) map[row.type] = (map[row.type] ?? 0) + 1;
    return map;
  }, [items]);

  return (
    <>
      <PageHeader subtitle="متابعة كل التنبيهات والوصول السريع للحالة" />

      <div className="mb-3 grid grid-cols-3 gap-3">
        <CountCard label="تنبيهات عالية الأولوية" value={counts.high} tone="danger" icon={<AlertTriangle size={18} />} />
        <CountCard label="بحاجة إلى متابعة" value={counts.followup} tone="warning" icon={<Filter size={18} />} />
        <CountCard label="معلومات" value={counts.info} tone="primary" icon={<Info size={18} />} />
      </div>

      <Card className="mb-3 flex flex-wrap items-end gap-2 p-3">
        <div className="relative min-w-[260px] flex-1">
          <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الطالب أو نص التنبيه..."
            className="h-field w-full rounded-control border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
          />
        </div>
        <div className="min-w-[130px]">
          <Select
            compact
            label="الأولوية"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            options={[
              { value: 'all', label: 'الكل' },
              { value: 'high', label: 'عالي' },
              { value: 'followup', label: 'متابعة' },
              { value: 'info', label: 'معلومة' },
            ]}
          />
        </div>
        <span className="pb-2 text-[11px] text-ink-muted">
          {filtered.length} من {items.length} تنبيه
        </span>
      </Card>

      <Tabs
        value={type}
        onChange={setType}
        items={[
          { key: 'all', label: `الكل (${typeCounts.all ?? 0})` },
          { key: 'payment', label: `الدفع (${typeCounts.payment ?? 0})` },
          { key: 'absence', label: `الغياب (${typeCounts.absence ?? 0})` },
          { key: 'handout', label: `المذكرات (${typeCounts.handout ?? 0})` },
          { key: 'group', label: `المجموعات (${typeCounts.group ?? 0})` },
          { key: 'info', label: `معلومات (${typeCounts.info ?? 0})` },
        ]}
      />

      {error && <Card className="mt-3"><ErrorState message={errorText(error)} onRetry={reload} /></Card>}

      {loading && !data && (
        <div className="mt-3 flex flex-col gap-2">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <Card className="mt-3">
          <EmptyState
            icon={<CheckCircle2 size={26} />}
            title="لا توجد تنبيهات مطابقة"
            description={items.length === 0 ? 'كل شيء تحت السيطرة — لا توجد تنبيهات الآن.' : 'جرّب تغيير نوع التنبيه أو الأولوية أو كلمة البحث.'}
          />
        </Card>
      )}

      {filtered.length > 0 && (
        <Card className="mt-3 overflow-hidden">
          <div className="divide-y divide-line/60">
            {paged.map((row) => {
              const meta = TYPE_META[row.type];
              return (
                <div key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-primary-50/40">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.tone}`}>{meta.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-bold text-ink-strong">{row.studentName}</span>
                      <Chip size="sm" color={PRIORITY_META[row.priority].color}>{PRIORITY_META[row.priority].label}</Chip>
                      <span className="text-[10px] text-ink-faint">{meta.label}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-muted">{row.message}</div>
                  </div>
                  {row.at && (
                    <span className="num shrink-0 text-[10px] text-ink-faint">{formatDateTime(row.at)}</span>
                  )}
                  <button
                    type="button"
                    data-testid={`alert-open-${row.id}`}
                    onClick={() => {
                      if (row.studentId) setStudentId(row.studentId);
                      else navigate(ACTION_ROUTE[row.action] as never);
                    }}
                    className="flex shrink-0 items-center gap-0.5 rounded-chip border border-primary-600/40 px-2.5 py-1 text-[10px] font-bold text-primary-700 hover:bg-primary-50"
                  >
                    {row.studentId ? 'فتح الطالب' : ACTION_LABEL[row.action]}
                    <ChevronLeft size={12} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-2">
            <button
              type="button"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage <= 0}
              className="rounded-[7px] border border-line px-3 py-1 text-[10px] font-semibold disabled:opacity-40"
            >
              السابق
            </button>
            <span className="num text-[10px] text-ink-muted">
              {safePage + 1} / {pageCount} — {filtered.length} تنبيه
            </span>
            <button
              type="button"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              className="rounded-[7px] border border-line px-3 py-1 text-[10px] font-semibold disabled:opacity-40"
            >
              التالي
            </button>
          </div>
        </Card>
      )}

      <StudentPanel
        studentId={studentId}
        open={studentId != null}
        contextChip={null}
        onClose={() => setStudentId(null)}
        onEdit={() => undefined}
        onPay={() => undefined}
        onArchive={() => undefined}
        onChanged={() => reload()}
      />
    </>
  );
}

function CountCard({ label, value, tone, icon }: { label: string; value: number; tone: 'danger' | 'warning' | 'primary'; icon: React.ReactNode }) {
  const styles = {
    danger: 'bg-danger-bg text-danger',
    warning: 'bg-warning-bg text-warning',
    primary: 'bg-primary-50 text-primary-700',
  };
  return (
    <Card className="flex items-center justify-between gap-2 p-3.5">
      <div>
        <div className="text-[11px] font-semibold text-ink-muted">{label}</div>
        <div className="num mt-0.5 text-2xl font-extrabold text-ink-strong">{value}</div>
      </div>
      <div className={`flex h-10 w-10 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</div>
    </Card>
  );
}
