import { useEffect, useMemo, useState } from 'react';
import { BookMarked, CheckCircle2, PackageCheck, PencilLine, Plus, Search, ToggleLeft, ToggleRight, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Chip } from '@/components/ui/chip';
import { Tabs } from '@/components/ui/tabs';
import { SidePanel } from '@/components/ui/side-panel';
import { Popup } from '@/components/ui/popup';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatDateTime, formatMoney, parseMoneyToCents } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import type { Grade, HandoutCategory, HandoutOperationRow, HandoutRow } from '@shared/types';

const ACTION_LABEL = { reserve: 'حجز', pay: 'دفع', deliver: 'تسليم' } as const;
const STATUS_META = {
  reserved: { label: 'محجوز', color: 'warning' as const },
  paid: { label: 'مدفوع', color: 'success' as const },
  delivered: { label: 'تم التسليم', color: 'primary' as const },
  cancelled: { label: 'ملغي', color: 'danger' as const },
};

const EMPTY_FORM = { name: '', gradeId: '', categoryId: '', price: '' };

export function HandoutsScreen() {
  const toast = useAppStore((s) => s.toast);
  const canManage = usePerm('settings.manage');
  const canMoney = usePerm('money_view');

  const [tab, setTab] = useState('archive');
  const [action, setAction] = useState('');
  const [status, setStatus] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<HandoutOperationRow | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [editing, setEditing] = useState<HandoutRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryName, setCategoryName] = useState('');

  const payload = useMemo(
    () => ({
      action: action || undefined,
      status: status || undefined,
      gradeId: gradeId ? Number(gradeId) : undefined,
      q: search.trim() || undefined,
      page,
      pageSize,
    }),
    [action, status, gradeId, search, page, pageSize],
  );

  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: handouts, reload: reloadHandouts } = useQuery<HandoutRow[]>('handouts.list', { includeInactive: true });
  const { data: categories, reload: reloadCategories } = useQuery<HandoutCategory[]>('handouts.categories');
  const { data: stats } = useQuery<{ reserved: number; paid: number; delivered: number }>('handouts.stats');
  const { data, loading, error } = useQuery<{ items: HandoutOperationRow[]; total: number }>('handouts.operations', payload, [payload], tab === 'archive');
  const { data: detail } = useQuery<HandoutOperationRow & { timeline: HandoutOperationRow[] }>(
    'handouts.operation',
    { id: selected?.id ?? 1 },
    [selected?.id],
    selected != null,
  );

  useEffect(() => {
    if (!manageOpen) return;
    if (editing) {
      setForm({
        name: editing.name,
        gradeId: String(editing.gradeId),
        categoryId: String(editing.categoryId),
        price: (editing.priceCents / 100).toFixed(2),
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setFormError(null);
  }, [manageOpen, editing]);

  const saveHandout = async () => {
    const priceCents = parseMoneyToCents(form.price || '0');
    if (!form.name.trim()) return setFormError('اسم المذكرة مطلوب');
    if (!form.gradeId) return setFormError('اختر الصف');
    if (!form.categoryId) return setFormError('اختر التصنيف');
    if (priceCents == null || priceCents < 0) return setFormError('السعر غير صحيح');
    setBusy(true);
    try {
      if (editing) {
        await invoke('handouts.update', {
          id: editing.id,
          name: form.name.trim(),
          gradeId: Number(form.gradeId),
          categoryId: Number(form.categoryId),
          priceCents,
        });
        toast('success', 'تم تحديث المذكرة');
      } else {
        await invoke('handouts.create', {
          name: form.name.trim(),
          gradeId: Number(form.gradeId),
          categoryId: Number(form.categoryId),
          priceCents,
        });
        toast('success', 'تمت إضافة المذكرة');
      }
      setManageOpen(false);
      setEditing(null);
      if (settingBool('system.instantRefresh', true)) reloadHandouts();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleHandout = async (row: HandoutRow) => {
    try {
      await invoke('handouts.setActive', { id: row.id, active: !row.active });
      if (settingBool('system.instantRefresh', true)) reloadHandouts();
      toast('success', row.active ? 'تم إيقاف المذكرة' : 'تم تفعيل المذكرة');
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const addCategory = async () => {
    if (!categoryName.trim()) return;
    setBusy(true);
    try {
      await invoke('handouts.createCategory', { name: categoryName.trim() });
      setCategoryName('');
      setCategoryOpen(false);
      if (settingBool('system.instantRefresh', true)) reloadCategories();
      toast('success', 'تمت إضافة التصنيف');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleCategory = async (cat: HandoutCategory) => {
    setBusy(true);
    try {
      await invoke('handouts.setCategoryActive', { id: cat.id, active: !cat.active });
      if (settingBool('system.instantRefresh', true)) {
        reloadCategories();
        reloadHandouts();
      }
      toast('success', cat.active ? 'تم إيقاف التصنيف ومذكراته' : 'تم تفعيل التصنيف');
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const opColumns: Column<HandoutOperationRow>[] = [
    { key: 'student', header: 'الطالب', render: (row) => <span className="font-semibold text-ink-strong">{row.studentName}</span> },
    { key: 'code', header: 'الكود', width: '80px', render: (row) => <span className="num text-ink-muted">{row.studentCode}</span> },
    { key: 'grade', header: 'الصف', width: '110px', render: (row) => row.gradeName ?? '—' },
    { key: 'handout', header: 'اسم المذكرة', render: (row) => <span className="text-[11px] text-ink-body">{row.handoutName}</span> },
    { key: 'action', header: 'العملية', width: '85px', render: (row) => <Chip size="sm" color={row.action === 'reserve' ? 'warning' : row.action === 'pay' ? 'success' : 'primary'}>{ACTION_LABEL[row.action]}</Chip> },
    {
      key: 'status',
      header: 'الحالة',
      width: '95px',
      render: (row) => {
        const meta = STATUS_META[row.status];
        return <Chip size="sm" color={meta.color}>{meta.label}</Chip>;
      },
    },
    { key: 'at', header: 'التاريخ', width: '135px', render: (row) => <span className="num text-[11px] text-ink-muted">{formatDateTime(row.at)}</span> },
    { key: 'user', header: 'المستخدم', width: '105px', render: (row) => row.userName ?? '—' },
  ];

  const manageColumns: Column<HandoutRow>[] = [
    { key: 'name', header: 'الاسم', render: (row) => <span className="font-semibold text-ink-strong">{row.name}</span> },
    { key: 'grade', header: 'الصف', width: '130px', render: (row) => row.gradeName },
    ...(canMoney
      ? [{ key: 'price', header: 'السعر', width: '110px', render: (row: HandoutRow) => <span className="num font-bold">{formatMoney(row.priceCents)}</span> }]
      : []),
    { key: 'category', header: 'التصنيف', width: '110px', render: (row) => <Chip size="sm" color="primary">{row.categoryName}</Chip> },
    { key: 'active', header: 'الحالة', width: '85px', render: (row) => <Chip size="sm" color={row.active ? 'success' : 'neutral'}>{row.active ? 'فعّالة' : 'متوقفة'}</Chip> },
    {
      key: 'actions',
      header: '',
      width: '90px',
      render: (row) => (
        <div className="flex items-center gap-1">
          <button type="button" aria-label="تعديل" className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-primary-700" onClick={() => { setEditing(row); setManageOpen(true); }}>
            <PencilLine size={13} />
          </button>
          <button type="button" aria-label="تفعيل" className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-primary-700" onClick={() => void toggleHandout(row)}>
            {row.active ? <ToggleRight size={16} className="text-success" /> : <ToggleLeft size={16} />}
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        actions={
          canManage ? (
            <div className="flex gap-2">
              <Button variant="secondary" size="md" onClick={() => setCategoryOpen(true)}>تصنيف جديد</Button>
              <Button icon={<Plus size={17} />} onClick={() => { setEditing(null); setManageOpen(true); }}>إضافة مذكرة</Button>
            </div>
          ) : undefined
        }
      />

      <div className="mb-3 grid grid-cols-3 gap-3">
        <StatCard label="محجوز" value={stats?.reserved ?? 0} icon={<BookMarked size={19} />} tone="warning" />
        <StatCard label="مدفوع" value={stats?.paid ?? 0} icon={<Wallet size={19} />} tone="success" />
        <StatCard label="تم التسليم" value={stats?.delivered ?? 0} icon={<PackageCheck size={19} />} tone="primary" />
      </div>

      <Card className="mb-3 p-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <Tabs
            variant="pill"
            value={tab}
            onChange={(key) => { setTab(key); setPage(1); }}
            items={[
              { key: 'archive', label: 'أرشيف العمليات' },
              ...(canManage ? [{ key: 'manage', label: 'إدارة المذكرات' }] : []),
            ]}
          />
          {tab === 'archive' && (
            <>
              <div className="mx-2 h-6 w-px bg-line" />
              <div className="flex items-center gap-1">
                {[
                  { key: '', label: 'الكل' },
                  { key: 'reserve', label: 'حجز' },
                  { key: 'pay', label: 'دفع' },
                  { key: 'deliver', label: 'تسليم' },
                ].map((item) => (
                  <button
                    key={item.key || 'all'}
                    type="button"
                    onClick={() => { setAction(item.key); setPage(1); }}
                    className={`h-8 rounded-chip border px-2.5 text-[11px] font-semibold ${
                      action === item.key ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-ink-muted'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="min-w-[110px]">
                <Select
                  compact
                  value={status}
                  onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                  options={[
                    { value: '', label: 'كل الحالات' },
                    { value: 'reserved', label: 'محجوز' },
                    { value: 'paid', label: 'مدفوع' },
                    { value: 'delivered', label: 'تم التسليم' },
                    { value: 'cancelled', label: 'ملغي' },
                  ]}
                />
              </div>
              <div className="min-w-[120px]">
                <Select compact value={gradeId} onChange={(e) => { setGradeId(e.target.value); setPage(1); }} options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="كل الصفوف" />
              </div>
              <div className="relative min-w-[180px] flex-1">
                <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="ابحث بالاسم أو الكود..."
                  className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                />
              </div>
            </>
          )}
        </div>
      </Card>

      {error && <Banner tone="danger" className="mb-3">{errorText(error)}</Banner>}

      {tab === 'archive' && (
        <Card className="overflow-hidden">
          <DataTable
            columns={opColumns}
            rows={data?.items ?? []}
            rowKey={(row) => row.id}
            loading={loading}
            onRowClick={(row) => setSelected(row)}
            rowClassName={(row) => (row.lateReserve ? 'bg-warning-bg/50' : row.status === 'cancelled' ? 'bg-danger-bg/30' : '')}
            empty={<EmptyState title="لا توجد عمليات" description="تُسجَّل عمليات المذكرات من شاشتي الحضور والتحصيل" />}
            pagination={{ page, pageSize, total: data?.total ?? 0, onPage: setPage, onPageSize: (size) => { setPageSize(size); setPage(1); } }}
          />
        </Card>
      )}

      {tab === 'manage' && canManage && (
        <div className="grid grid-cols-[1fr_240px] gap-3">
          <Card className="overflow-hidden">
            <DataTable columns={manageColumns} rows={handouts ?? []} rowKey={(row) => row.id} empty={<EmptyState title="لا توجد مذكرات" />} />
          </Card>
          <Card>
            <div className="border-b border-line px-4 py-3 text-sm font-bold text-ink-strong">التصنيفات</div>
            {(categories ?? []).map((cat) => (
              <div key={cat.id} className="flex items-center justify-between border-b border-line/50 px-3 py-2.5 last:border-0">
                <div>
                  <div className="text-[11px] font-semibold text-ink-body">{cat.name}</div>
                  <div className="text-[9px] text-ink-faint">{cat.handoutsCount} مذكرة</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Chip size="sm" color={cat.active ? 'success' : 'neutral'}>{cat.active ? 'فعّال' : 'متوقف'}</Chip>
                  <button
                    type="button"
                    aria-label={cat.active ? `إيقاف ${cat.name}` : `تفعيل ${cat.name}`}
                    data-testid="handout-cat-toggle"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-line text-ink-muted hover:text-primary-700"
                    onClick={() => void toggleCategory(cat)}
                  >
                    {cat.active ? <ToggleRight size={15} className="text-success" /> : <ToggleLeft size={15} />}
                  </button>
                </div>
              </div>
            ))}
            {(categories ?? []).length === 0 && <EmptyState title="لا توجد تصنيفات" />}
          </Card>
        </div>
      )}

      <SidePanel
        open={manageOpen}
        onClose={() => { setManageOpen(false); setEditing(null); }}
        width={430}
        title={editing ? 'تعديل مذكرة' : 'إضافة مذكرة'}
        subtitle="الاسم والصف والسعر والتصنيف"
        footer={
          <div className="flex gap-2">
            <Button fullWidth onClick={() => void saveHandout()} loading={busy}>{editing ? 'حفظ' : 'تسجيل'}</Button>
            <Button variant="secondary" onClick={() => { setManageOpen(false); setEditing(null); }}>إلغاء</Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Input label="اسم المذكرة *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: ملزمة المراجعة النهائية" autoFocus />
          <Select label="الصف *" value={form.gradeId} onChange={(e) => setForm({ ...form, gradeId: e.target.value })} options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="اختر الصف" />
          <Input label="السعر *" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0.00" dir="ltr" className="text-left" hint="بالجنيه المصري" />
          <Select label="التصنيف *" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} options={(categories ?? []).map((c) => ({ value: c.id, label: c.name }))} placeholder="اختر التصنيف" />
          {formError && <Banner tone="danger">{formError}</Banner>}
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
            إيقاف تصنيف يوقف كل مذكراته تلقائيًا. لا تُحذف المذكرات نهائيًا.
          </div>
        </div>
      </SidePanel>

      <SidePanel
        open={selected != null}
        onClose={() => setSelected(null)}
        width={430}
        title="تفاصيل العملية"
        subtitle={selected ? `${selected.studentName} · ${selected.handoutName}` : undefined}
        headerExtra={selected ? <Chip color={STATUS_META[selected.status].color}>{STATUS_META[selected.status].label}</Chip> : null}
      >
        {selected && (
          <div className="flex flex-col gap-3">
            <Card>
              <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">البيانات الأساسية</div>
              <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                <InfoLine label="الطالب" value={selected.studentName} />
                <InfoLine label="الكود" value={String(selected.studentCode)} />
                <InfoLine label="الصف" value={selected.gradeName ?? '—'} />
                <InfoLine label="المذكرة" value={selected.handoutName} />
                <InfoLine label="العملية" value={ACTION_LABEL[selected.action]} />
                <InfoLine label="التصنيف" value={selected.categoryName} />
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">تفاصيل التنفيذ</div>
              <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                <InfoLine label="التاريخ" value={formatDateTime(selected.at)} />
                <InfoLine label="المستخدم" value={selected.userName ?? '—'} />
                {canMoney && selected.amountCents > 0 && <InfoLine label="المبلغ" value={formatMoney(selected.amountCents)} />}
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">تسلسل العمليات</div>
              <div className="p-4">
                {(detail?.timeline ?? []).map((item, index) => (
                  <div key={item.id} className="relative flex gap-3 pb-4 last:pb-0">
                    <div className="flex flex-col items-center">
                      <span className={`flex h-6 w-6 items-center justify-center rounded-full ${item.status === 'cancelled' ? 'bg-danger-bg text-danger' : 'bg-primary-50 text-primary-700'}`}>
                        {item.action === 'reserve' ? <BookMarked size={12} /> : item.action === 'pay' ? <Wallet size={12} /> : <CheckCircle2 size={12} />}
                      </span>
                      {index < (detail?.timeline.length ?? 0) - 1 && <span className="mt-1 h-full w-px bg-line" />}
                    </div>
                    <div className={`flex-1 text-[11px] ${item.status === 'cancelled' ? 'text-danger line-through' : 'text-ink-body'}`}>
                      <div className="font-semibold">{ACTION_LABEL[item.action]} — {STATUS_META[item.status].label}</div>
                      <div className="num text-[10px] text-ink-muted">{formatDateTime(item.at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </SidePanel>

      <Popup open={categoryOpen} onClose={() => setCategoryOpen(false)} title="تصنيف مذكرات جديد" confirmLabel="إضافة" onConfirm={() => void addCategory()} loading={busy} confirmDisabled={!categoryName.trim()}>
        <Input label="اسم التصنيف" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="مثال: مراجعة" autoFocus />
      </Popup>
    </>
  );
}

function StatCard({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: 'warning' | 'success' | 'primary' }) {
  const styles = {
    warning: 'bg-warning-bg text-warning',
    success: 'bg-success-bg text-success',
    primary: 'bg-primary-50 text-primary-700',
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
