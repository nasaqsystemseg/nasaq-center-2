import { useMemo, useState } from 'react';
import { Download, Search, Users2, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, Input } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Chip } from '@/components/ui/chip';
import { SidePanel } from '@/components/ui/side-panel';
import { ReasonPopup } from '@/components/common/ReasonPopup';
import { Skeleton, ErrorState, EmptyState } from '@/components/ui/feedback';
import { useQuery, invoke } from '@/services/api';
import { exportTable } from '@/services/export';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatDateTime, formatMoney, monthLabel, today } from '@/lib/format';
import type { Grade, PaymentOperation } from '@shared/types';

interface Counts {
  total: number;
  paidStudents: number;
  cancelled: number;
  hidden?: boolean;
}

interface PaymentDetail {
  id: number;
  recordType: string;
  studentId: number;
  studentName: string;
  studentCode: number;
  gradeName: string | null;
  handoutName: string | null;
  kind: 'subscription' | 'handout' | null;
  receiptNo: number | null;
  periodMonth: string | null;
  sessionsCount: number | null;
  unitPriceCents: number | null;
  amountCents: number;
  isCustom: number | null;
  note: string | null;
  status: 'active' | 'cancelled';
  userName: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  operationType: string;
}

interface UserRow {
  id: number;
  displayName: string;
  role: string;
}

const OP_LABEL: Record<string, string> = {
  subscription: 'دفع اشتراك',
  handout: 'دفع مذكرة',
  handout_payment: 'دفع مذكرة',
  handout_reserve: 'حجز مذكرة',
};

export function PaymentsLogScreen() {
  const todayDate = today();
  const canMoney = usePerm('money_view');
  const canCancel = usePerm('payments.cancel');
  const canUsers = usePerm('users.manage');
  const canExport = usePerm('reports.export');
  const toast = useAppStore((s) => s.toast);

  const [from, setFrom] = useState(todayDate);
  const [to, setTo] = useState(todayDate);
  const [gradeId, setGradeId] = useState('');
  const [userId, setUserId] = useState('');
  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<PaymentOperation | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: users } = useQuery<UserRow[]>('users.list', undefined, [], canUsers);

  const payload = useMemo(
    () => ({
      from: from || undefined,
      to: to || undefined,
      gradeId: gradeId ? Number(gradeId) : undefined,
      userId: userId ? Number(userId) : undefined,
      q: search.trim() || undefined,
      kind,
      status,
      page,
      pageSize,
    }),
    [from, to, gradeId, userId, search, kind, status, page, pageSize],
  );

  const { data, loading, error, reload } = useQuery<{ items: PaymentOperation[]; total: number }>('payments.list', payload, [payload]);
  const { data: counts, reload: reloadCounts } = useQuery<Counts>('payments.counts', payload, [payload], canMoney);
  const { data: detail, loading: detailLoading } = useQuery<PaymentDetail>(
    'payments.detail',
    selected ? { recordType: selected.recordType, id: selected.id } : undefined,
    [selected?.recordType, selected?.id],
    selected != null,
  );

  const columns: Column<PaymentOperation>[] = [
    { key: 'name', header: 'اسم الطالب', render: (row) => <span className="font-semibold text-ink-strong">{row.studentName}</span> },
    {
      key: 'code',
      header: 'الكود',
      width: '80px',
      // A reused code moves the anonymised row to a negative archive code.
      render: (row) => <span className="num text-ink-muted">{row.studentCode > 0 ? row.studentCode : '—'}</span>,
    },
    { key: 'grade', header: 'الصف', width: '120px', render: (row) => row.gradeName ?? '—' },
    {
      key: 'kind',
      header: 'نوع العملية',
      width: '125px',
      render: (row) => (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-body">
          {OP_LABEL[row.operationType] ?? row.operationType}
          {row.handoutName && <span className="text-[9px] text-ink-faint">({row.handoutName})</span>}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'الحالة',
      width: '80px',
      render: (row) => <Chip color={row.status === 'cancelled' ? 'danger' : 'success'} size="sm">{row.status === 'cancelled' ? 'ملغي' : 'تم'}</Chip>,
    },
    ...(canMoney
      ? [
          {
            key: 'amount',
            header: 'المبلغ',
            width: '110px',
            render: (row: PaymentOperation) => <span className="num font-bold text-ink-strong">{formatMoney(row.amountCents)}</span>,
          },
        ]
      : []),
    { key: 'user', header: 'المستخدم', width: '110px', render: (row) => row.userName ?? '—' },
    { key: 'at', header: 'الوقت', width: '140px', render: (row) => <span className="num text-[11px] text-ink-muted">{formatDateTime(row.at)}</span> },
  ];

  const exportPayments = async () => {
    if (!canExport) return;
    setExporting(true);
    try {
      const all: PaymentOperation[] = [];
      let pageNo = 1;
      for (;;) {
        const result = await invoke<{ items: PaymentOperation[]; total: number }>('payments.list', {
          ...payload,
          page: pageNo,
          pageSize: 200,
        });
        all.push(...result.items);
        if (all.length >= result.total || result.items.length === 0) break;
        pageNo += 1;
      }
      const result = await exportTable({
        fileName: `سجل-المدفوعات-${from || 'الكل'}-${to || 'الكل'}.xlsx`,
        sheetName: 'المدفوعات',
        title: 'سجل عمليات الدفع',
        subtitle: `من ${from || 'البداية'} إلى ${to || 'النهاية'} — ${all.length} عملية`,
        columns: [
          { header: 'اسم الطالب', key: 'studentName', width: 26 },
          { header: 'الكود', key: 'studentCode', width: 10 },
          { header: 'الصف', key: 'gradeName', width: 20 },
          { header: 'نوع العملية', key: 'operationLabel', width: 18 },
          { header: 'الحالة', key: 'statusLabel', width: 10 },
          ...(canMoney ? [{ header: 'المبلغ', key: 'amountCents', width: 14, money: true }] : []),
          { header: 'المستخدم', key: 'userName', width: 18 },
          { header: 'الوقت', key: 'at', width: 22 },
        ],
        rows: all.map((row) => ({
          studentName: row.studentName,
          studentCode: row.studentCode,
          gradeName: row.gradeName ?? '—',
          operationLabel: OP_LABEL[row.operationType] ?? row.operationType,
          statusLabel: row.status === 'cancelled' ? 'ملغي' : 'تم',
          amountCents: row.amountCents,
          userName: row.userName ?? '—',
          at: formatDateTime(row.at),
        })),
      });
      if (!result.canceled) toast('success', 'تم تصدير سجل المدفوعات');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setExporting(false);
    }
  };

  const cancelPayment = async (reason: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      await invoke('payments.cancel', { id: selected.id, reason });
      toast('success', 'تم إلغاء الإيصال');
      setCancelOpen(false);
      setSelected(null);
      reload();
      reloadCounts();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        subtitle="سجل عمليات الدفع والإلغاء"
        actions={
          <Button
            variant="secondary"
            icon={<Download size={16} />}
            onClick={() => void exportPayments()}
            loading={exporting}
            disabled={!canExport}
          >
            تصدير
          </Button>
        }
      />

      <Card className="mb-3 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Input label="من" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="num" />
          <Input label="إلى" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="num" />
          <div className="min-w-[130px]">
            <Select compact label="الصف" value={gradeId} onChange={(e) => { setGradeId(e.target.value); setPage(1); }} options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          {canUsers && (
            <div className="min-w-[130px]">
              <Select compact label="المستخدم" value={userId} onChange={(e) => { setUserId(e.target.value); setPage(1); }} options={(users ?? []).map((u) => ({ value: u.id, label: u.displayName }))} placeholder="الكل" />
            </div>
          )}
          <div className="min-w-[120px]">
            <Select
              compact
              label="نوع العملية"
              value={kind}
              onChange={(e) => { setKind(e.target.value); setPage(1); }}
              options={[
                { value: 'all', label: 'الكل' },
                { value: 'subscription', label: 'دفع اشتراك' },
                { value: 'handout', label: 'دفع مذكرة' },
                { value: 'handout_reserve', label: 'حجز مذكرة' },
              ]}
            />
          </div>
          <div className="min-w-[100px]">
            <Select
              compact
              label="الحالة"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              options={[
                { value: 'all', label: 'الكل' },
                { value: 'active', label: 'تم' },
                { value: 'cancelled', label: 'ملغي' },
              ]}
            />
          </div>
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="ابحث بالاسم أو الكود..."
              className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
            />
          </div>
        </div>
      </Card>

      {canMoney && (
        <div className="mb-3 grid grid-cols-3 gap-3">
          <CountCard label="إجمالي العمليات" value={counts?.total ?? 0} icon={<Users2 size={20} />} tone="primary" />
          <CountCard label="عدد المدفوعين" value={counts?.paidStudents ?? 0} icon={<Users2 size={20} />} tone="success" />
          <CountCard label="العمليات الملغاة" value={counts?.cancelled ?? 0} icon={<XCircle size={20} />} tone="danger" />
        </div>
      )}

      {error && <Card className="mb-3"><ErrorState message={errorText(error)} onRetry={reload} /></Card>}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-[11px] text-ink-muted">
          <span>سجل المدفوعات</span>
          <span className="num">{data?.total ?? 0} عملية</span>
        </div>
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(row) => `${row.recordType}-${row.id}`}
          loading={loading}
          onRowClick={(row) => setSelected(row)}
          rowClassName={(row) => (row.status === 'cancelled' ? 'bg-danger-bg/40' : '')}
          empty={<EmptyState title="لا توجد عمليات" description="لا توجد عمليات مطابقة للفترة أو الفلتر" />}
          pagination={{ page, pageSize, total: data?.total ?? 0, onPage: setPage, onPageSize: (size) => { setPageSize(size); setPage(1); } }}
        />
      </Card>

      <SidePanel
        open={selected != null}
        onClose={() => setSelected(null)}
        width={430}
        title="تفاصيل العملية"
        subtitle={selected ? `${selected.studentName} · كود ${selected.studentCode}` : undefined}
        headerExtra={detail ? <Chip color={detail.status === 'cancelled' ? 'danger' : 'success'}>{detail.status === 'cancelled' ? 'ملغي' : 'تم'}</Chip> : null}
      >
        {detailLoading && <Skeleton className="h-60" />}
        {!detailLoading && detail && (
          <div className="flex flex-col gap-3">
            <Card>
              <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">البيانات الأساسية</div>
              <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                <InfoLine label="اسم الطالب" value={detail.studentName} />
                <InfoLine label="الكود" value={detail.studentCode > 0 ? String(detail.studentCode) : '—'} />
                <InfoLine label="الصف" value={detail.gradeName ?? '—'} />
                <InfoLine label="نوع العملية" value={OP_LABEL[detail.operationType] ?? detail.operationType} />
                {detail.periodMonth && <InfoLine label="شهر الاشتراك" value={monthLabel(detail.periodMonth)} />}
                {detail.sessionsCount != null && detail.sessionsCount > 0 && <InfoLine label="عدد الحصص" value={String(detail.sessionsCount)} />}
                {detail.receiptNo != null && <InfoLine label="رقم الإيصال" value={`#${detail.receiptNo}`} />}
                {detail.handoutName && <InfoLine label="المذكرة" value={detail.handoutName} />}
                {canMoney && <InfoLine label="المبلغ" value={formatMoney(detail.amountCents)} />}
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">تفاصيل التنفيذ</div>
              <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                <InfoLine label="تاريخ العملية" value={formatDateTime(detail.createdAt)} />
                <InfoLine label="المستخدم الذي سجل" value={detail.userName ?? '—'} />
                {detail.note && <InfoLine label="ملاحظة" value={detail.note} />}
              </div>
            </Card>
            {detail.status === 'cancelled' && (
              <Card className="border-danger-border bg-danger-bg/40">
                <div className="border-b border-danger-border px-4 py-2.5 text-xs font-bold text-danger">بيانات الإلغاء</div>
                <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                  <InfoLine label="ألغاها" value={detail.cancelledByName ?? '—'} />
                  <InfoLine label="وقت الإلغاء" value={detail.cancelledAt ? formatDateTime(detail.cancelledAt) : '—'} />
                  <div className="col-span-2">
                    <InfoLine label="سبب الإلغاء" value={detail.cancelReason ?? '—'} />
                  </div>
                </div>
              </Card>
            )}
            {canCancel && detail.status === 'active' && detail.recordType === 'payment' && (
              <Button variant="danger" fullWidth icon={<XCircle size={16} />} onClick={() => setCancelOpen(true)}>
                إلغاء العملية
              </Button>
            )}
            {detail.recordType === 'handout_reserve' && (
              <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
                حجز المذكرة ليس عملية دفع — يمكن إلغاؤه من شاشة المذكرات.
              </div>
            )}
          </div>
        )}
      </SidePanel>

      <ReasonPopup
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => void cancelPayment(reason)}
        title="إلغاء العملية"
        label="سبب الإلغاء"
        hint="سيتم إلغاء الإيصال كله (كل أشهره معًا) مع الاحتفاظ بسجله، ولن يُحذف."
        loading={busy}
      />
    </>
  );
}

function CountCard({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: 'primary' | 'success' | 'danger' }) {
  const styles = {
    primary: 'bg-primary-50 text-primary-700',
    success: 'bg-success-bg text-success',
    danger: 'bg-danger-bg text-danger',
  };
  return (
    <Card className="flex items-center justify-between p-4">
      <div>
        <div className="text-[11px] font-semibold text-ink-muted">{label}</div>
        <div className="num mt-1 text-2xl font-extrabold text-ink-strong">{value}</div>
      </div>
      <div className={`flex h-11 w-11 items-center justify-center rounded-full ${styles[tone]}`}>{icon}</div>
    </Card>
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
