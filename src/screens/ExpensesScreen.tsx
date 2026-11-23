import { useEffect, useMemo, useState } from 'react';
import { CreditCard, PencilLine, Plus, Search, Settings2, Trash2, Wallet, XCircle, Zap, Wrench, Home, Users2, Package, ChevronUp, ChevronDown, ToggleLeft, ToggleRight, Check, X } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Chip } from '@/components/ui/chip';
import { SidePanel } from '@/components/ui/side-panel';
import { ReasonPopup } from '@/components/common/ReasonPopup';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useQuery, invoke } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatDateTime, formatMoney, parseMoneyToCents, today } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import type { ExpenseCategory, ExpenseRow, ExpenseSummary } from '@shared/types';

const ICONS: Record<string, React.ReactNode> = {
  rent: <Home size={16} />,
  electricity: <Zap size={16} />,
  tools: <Wrench size={16} />,
  salaries: <Users2 size={16} />,
  supplies: <Package size={16} />,
  other: <Wallet size={16} />,
};

const ICON_TONES: Record<string, string> = {
  rent: 'bg-primary-50 text-primary-700',
  electricity: 'bg-warning-bg text-warning',
  tools: 'bg-purple-bg text-purple',
  salaries: 'bg-success-bg text-success',
  supplies: 'bg-info-bg text-info',
  other: 'bg-neutral-bg text-neutral',
};

const ICON_LABELS: Record<string, string> = {
  rent: 'إيجار',
  electricity: 'كهرباء',
  tools: 'أدوات',
  salaries: 'رواتب',
  supplies: 'مستلزمات',
  other: 'أخرى',
};

const EMPTY_FORM = { categoryId: '', amount: '', note: '', date: today() };

const EMPTY_CATEGORY = { name: '', icon: 'other' };

export function ExpensesScreen() {
  const toast = useAppStore((s) => s.toast);
  const canMoney = usePerm('money_view');
  const canAdd = usePerm('expenses.add');
  const canEdit = usePerm('expenses.edit');
  const canCancel = usePerm('expenses.cancel');
  const canManageCategories = usePerm('settings.manage');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<ExpenseRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ExpenseRow | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [catForm, setCatForm] = useState(EMPTY_CATEGORY);
  const [catError, setCatError] = useState<string | null>(null);
  const [catBusy, setCatBusy] = useState(false);
  const [catEditId, setCatEditId] = useState<number | null>(null);
  const [catEditName, setCatEditName] = useState('');

  const payload = useMemo(
    () => ({
      from: from || undefined,
      to: to || undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      search: search.trim() || undefined,
      includeCancelled: true,
      page,
      pageSize,
    }),
    [from, to, categoryId, search, page, pageSize],
  );

  const { data, loading, error, reload } = useQuery<{ items: ExpenseRow[]; total: number }>('expenses.list', payload, [payload]);
  const { data: summary, reload: reloadSummary } = useQuery<ExpenseSummary>('expenses.summary');
  const { data: categories, reload: reloadCategories } = useQuery<ExpenseCategory[]>('expenses.categories', { includeInactive: false });
  const { data: allCategories, reload: reloadAllCategories } = useQuery<ExpenseCategory[]>(
    'expenses.categories',
    { includeInactive: true },
    [catOpen],
    catOpen && canManageCategories,
  );
  const { data: detail } = useQuery<ExpenseRow & { createdBy: string | null; cancelledBy: string | null }>(
    'expenses.get',
    { id: selected?.id ?? 1 },
    [selected?.id],
    selected != null,
  );

  useEffect(() => {
    if (!formOpen) return;
    if (editing) {
      setForm({
        categoryId: String(editing.categoryId),
        amount: (editing.amountCents / 100).toFixed(2),
        note: editing.note ?? '',
        date: editing.date,
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setFormError(null);
  }, [formOpen, editing]);

  const refresh = () => {
    // `system.instantRefresh` OFF: lists reload only from the header button.
    if (!settingBool('system.instantRefresh', true)) return;
    reload();
    reloadSummary();
  };

  const save = async () => {
    const amountCents = parseMoneyToCents(form.amount);
    if (!form.categoryId) return setFormError('اختر النوع');
    if (amountCents == null || amountCents <= 0) return setFormError('المبلغ غير صحيح');
    if (!form.date) return setFormError('التاريخ مطلوب');
    setBusy(true);
    try {
      if (editing) {
        await invoke('expenses.update', {
          id: editing.id,
          categoryId: Number(form.categoryId),
          amountCents,
          note: form.note.trim() || null,
          date: form.date,
        });
        toast('success', 'تم تحديث المصروف');
      } else {
        await invoke('expenses.create', {
          categoryId: Number(form.categoryId),
          amountCents,
          note: form.note.trim() || undefined,
          date: form.date,
        });
        toast('success', 'تم تسجيل المصروف');
      }
      setFormOpen(false);
      setEditing(null);
      refresh();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const cancelExpense = async (reason: string) => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await invoke('expenses.cancel', { id: cancelTarget.id, reason });
      toast('success', 'تم إلغاء المصروف');
      setCancelTarget(null);
      setSelected(null);
      refresh();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const refreshCategories = () => {
    if (!settingBool('system.instantRefresh', true)) return;
    reloadAllCategories();
    reloadCategories();
    reload();
  };

  const addCategory = async () => {
    const name = catForm.name.trim();
    if (!name) return setCatError('اسم النوع مطلوب');
    setCatBusy(true);
    try {
      await invoke('expenses.createCategory', { name, icon: catForm.icon });
      toast('success', 'تمت إضافة النوع');
      setCatForm(EMPTY_CATEGORY);
      setCatError(null);
      refreshCategories();
    } catch (err) {
      setCatError(errorText(err));
    } finally {
      setCatBusy(false);
    }
  };

  const saveCategoryName = async (row: ExpenseCategory) => {
    const name = catEditName.trim();
    if (!name) return setCatError('اسم النوع مطلوب');
    if (name === row.name) {
      setCatEditId(null);
      return;
    }
    setCatBusy(true);
    try {
      await invoke('expenses.updateCategory', { id: row.id, name });
      toast('success', 'تم تحديث اسم النوع');
      setCatEditId(null);
      setCatError(null);
      refreshCategories();
    } catch (err) {
      setCatError(errorText(err));
    } finally {
      setCatBusy(false);
    }
  };

  const toggleCategory = async (row: ExpenseCategory) => {
    setCatBusy(true);
    try {
      await invoke('expenses.setCategoryActive', { id: row.id, active: !row.active });
      toast('success', row.active ? 'تم إيقاف النوع' : 'تم تفعيل النوع');
      setCatError(null);
      refreshCategories();
    } catch (err) {
      setCatError(errorText(err));
    } finally {
      setCatBusy(false);
    }
  };

  /**
   * Swaps `sort` with the neighbouring row. When legacy rows share a sort value
   * the whole list is renumbered in display order so the swap always wins.
   */
  const moveCategory = async (index: number, direction: -1 | 1) => {
    const rows = allCategories ?? [];
    const target = rows[index];
    const neighbour = rows[index + direction];
    if (!target || !neighbour) return;
    setCatBusy(true);
    try {
      if (target.sort === neighbour.sort) {
        const order = [...rows];
        const [moved] = order.splice(index, 1);
        order.splice(index + direction, 0, moved!);
        for (const [position, row] of order.entries()) {
          if (row.sort !== position) await invoke('expenses.updateCategory', { id: row.id, sort: position });
        }
      } else {
        await invoke('expenses.updateCategory', { id: target.id, sort: neighbour.sort });
        await invoke('expenses.updateCategory', { id: neighbour.id, sort: target.sort });
      }
      setCatError(null);
      refreshCategories();
    } catch (err) {
      setCatError(errorText(err));
    } finally {
      setCatBusy(false);
    }
  };

  const columns: Column<ExpenseRow>[] = [
    {
      key: 'category',
      header: 'النوع',
      width: '150px',
      render: (row) => (
        <span className="flex items-center gap-2">
          <span className={`flex h-7 w-7 items-center justify-center rounded-full ${ICON_TONES[row.icon] ?? ICON_TONES.other}`}>{ICONS[row.icon] ?? ICONS.other}</span>
          <span className="font-semibold text-ink-strong">{row.categoryName}</span>
        </span>
      ),
    },
    ...(canMoney
      ? [
          {
            key: 'amount',
            header: 'المبلغ',
            width: '120px',
            render: (row: ExpenseRow) => <span className="num font-bold text-ink-strong">{formatMoney(row.amountCents)}</span>,
          },
        ]
      : []),
    { key: 'note', header: 'الملاحظة', render: (row) => <span className="text-[11px] text-ink-muted">{row.note ?? '—'}</span> },
    { key: 'date', header: 'التاريخ والوقت', width: '140px', render: (row) => <span className="num text-[11px] text-ink-muted">{formatDateTime(row.createdAt)}</span> },
    { key: 'user', header: 'المستخدم', width: '110px', render: (row) => row.userName ?? '—' },
    {
      key: 'status',
      header: 'الحالة',
      width: '80px',
      render: (row) => <Chip color={row.status === 'cancelled' ? 'danger' : 'success'} size="sm">{row.status === 'cancelled' ? 'ملغي' : 'نشط'}</Chip>,
    },
    {
      key: 'actions',
      header: '',
      width: '70px',
      render: (row) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {canEdit && row.status === 'active' && (
            <button
              type="button"
              aria-label="تعديل"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-primary-700"
              onClick={() => {
                setEditing(row);
                setFormOpen(true);
              }}
            >
              <PencilLine size={13} />
            </button>
          )}
          {canCancel && row.status === 'active' && (
            <button
              type="button"
              aria-label="إلغاء"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-danger"
              onClick={() => setCancelTarget(row)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        actions={
          <>
            {canManageCategories && (
              <Button variant="secondary" icon={<Settings2 size={16} />} data-testid="expense-cat-open" onClick={() => { setCatError(null); setCatForm(EMPTY_CATEGORY); setCatEditId(null); setCatOpen(true); }}>
                إدارة الأنواع
              </Button>
            )}
            {canAdd && (
              <Button icon={<Plus size={17} />} onClick={() => { setEditing(null); setFormOpen(true); }}>
                إضافة مصروف
              </Button>
            )}
          </>
        }
      />

      <Card className="mb-3 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Input label="من" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="num" />
          <Input label="إلى" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="num" />
          <div className="min-w-[150px]">
            <Select
              compact
              label="النوع"
              value={categoryId}
              onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}
              options={(categories ?? []).map((c) => ({ value: c.id, label: c.name }))}
              placeholder="الكل"
            />
          </div>
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="ابحث في الملاحظة أو النوع..."
              className="h-9 w-full rounded-[9px] border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
            />
          </div>
        </div>
      </Card>

      {canMoney && (
        <div className="mb-3 grid grid-cols-4 gap-3">
          <SummaryCard label="إجمالي العمليات" value={summary?.total ?? 0} icon={<CreditCard size={20} />} tone="primary" />
          <SummaryCard label="مصروفات ملغاة" value={summary?.cancelled ?? 0} icon={<XCircle size={20} />} tone="danger" />
          <SummaryCard label="مصروفات الشهر" value={formatMoney(summary?.monthTotalCents ?? 0)} sub={`${summary?.monthCount ?? 0} عملية`} icon={<Wallet size={20} />} tone="warning" />
          <SummaryCard label="مصروفات اليوم" value={formatMoney(summary?.todayTotalCents ?? 0)} sub={`${summary?.todayCount ?? 0} عملية`} icon={<Wallet size={20} />} tone="success" />
        </div>
      )}

      {error && <Banner tone="danger" className="mb-3">{errorText(error)}</Banner>}

      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(row) => row.id}
          loading={loading}
          onRowClick={(row) => setSelected(row)}
          rowClassName={(row) => (row.status === 'cancelled' ? 'bg-danger-bg/40' : '')}
          empty={<EmptyState title="لا توجد مصروفات" description="ابدأ بإضافة مصروف جديد" />}
          pagination={{ page, pageSize, total: data?.total ?? 0, onPage: setPage, onPageSize: (size) => { setPageSize(size); setPage(1); } }}
        />
        <div className="border-t border-line bg-warning-bg/40 px-4 py-2 text-center text-[10px] text-warning">
          السكرتير يمكنه الإضافة فقط، والتعديل والإلغاء للأدمن فقط. كل التعديلات محفوظة في سجل العمليات.
        </div>
      </Card>

      <SidePanel
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        width={430}
        title={editing ? 'تعديل مصروف' : 'إضافة مصروف'}
        subtitle="سيتم تسجيل المصروف فورًا في السجل"
        footer={
          <div className="flex gap-2">
            <Button fullWidth onClick={() => void save()} loading={busy}>
              {editing ? 'حفظ التعديل' : 'تسجيل المصروف'}
            </Button>
            <Button variant="secondary" onClick={() => { setFormOpen(false); setEditing(null); }}>
              إلغاء
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            label="المبلغ *"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            placeholder="0.00"
            dir="ltr"
            className="text-left"
            hint="بالجنيه المصري — يُحفظ بدقة القرش"
            autoFocus
          />
          <Select
            label="النوع *"
            value={form.categoryId}
            onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            options={(categories ?? []).map((c) => ({ value: c.id, label: c.name }))}
            placeholder="اختر النوع"
          />
          <Textarea label="الملاحظة (اختياري)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="تفاصيل المصروف..." />
          <Input label="التاريخ *" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="num" />
          {formError && <Banner tone="danger">{formError}</Banner>}
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
            سيتم تسجيل المصروف فورًا في السجل باسم المستخدم الحالي.
          </div>
        </div>
      </SidePanel>

      <SidePanel
        open={selected != null}
        onClose={() => setSelected(null)}
        width={430}
        title="تفاصيل المصروف"
        subtitle={selected ? selected.categoryName : undefined}
        headerExtra={selected ? <Chip color={selected.status === 'cancelled' ? 'danger' : 'success'}>{selected.status === 'cancelled' ? 'ملغي' : 'نشط'}</Chip> : null}
      >
        {selected && (
          <div className="flex flex-col gap-3">
            <Card>
              <div className="grid grid-cols-2 gap-3 p-4 text-xs">
                <InfoLine label="النوع" value={selected.categoryName} />
                {canMoney && <InfoLine label="المبلغ" value={formatMoney(selected.amountCents)} />}
                <InfoLine label="التاريخ" value={selected.date} />
                <InfoLine label="المستخدم" value={detail?.createdBy ?? selected.userName ?? '—'} />
                <div className="col-span-2">
                  <InfoLine label="الملاحظة" value={selected.note ?? '—'} />
                </div>
              </div>
            </Card>
            <Card>
              <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">سجل العمليات</div>
              <div className="p-4 text-[11px] text-ink-muted">
                <div>أضيف بواسطة {detail?.createdBy ?? selected.userName ?? '—'}</div>
                <div className="num mt-1">{formatDateTime(selected.createdAt)}</div>
                {selected.editedAt && <div className="num mt-1 text-warning">آخر تعديل {formatDateTime(selected.editedAt)}</div>}
              </div>
            </Card>
            {selected.status === 'cancelled' && (
              <Card className="border-danger-border bg-danger-bg/40">
                <div className="border-b border-danger-border px-4 py-2.5 text-xs font-bold text-danger">بيانات الإلغاء</div>
                <div className="p-4 text-[11px]">
                  <div>ألغاه {detail?.cancelledBy ?? '—'}</div>
                  <div className="num mt-1">{selected.cancelledAt ? formatDateTime(selected.cancelledAt) : '—'}</div>
                  <div className="mt-2 font-semibold text-danger">{selected.cancelReason}</div>
                </div>
              </Card>
            )}
            {canCancel && selected.status === 'active' && (
              <Button variant="danger" fullWidth icon={<Trash2 size={15} />} onClick={() => setCancelTarget(selected)}>
                إلغاء المصروف
              </Button>
            )}
          </div>
        )}
      </SidePanel>

      <SidePanel
        open={catOpen}
        onClose={() => { setCatOpen(false); setCatEditId(null); }}
        width={460}
        title="إدارة أنواع المصروفات"
        subtitle="الإضافة والتسمية والترتيب والإيقاف — لا حذف نهائي"
      >
        <div className="flex flex-col gap-3">
          <Card>
            <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">نوع جديد</div>
            <div className="flex flex-col gap-2 p-3">
              <Input
                data-testid="expense-cat-name"
                label="اسم النوع"
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                placeholder="مثال: صيانة"
              />
              <Select
                data-testid="expense-cat-icon"
                label="الأيقونة"
                value={catForm.icon}
                onChange={(e) => setCatForm({ ...catForm, icon: e.target.value })}
                options={Object.keys(ICONS).map((key) => ({ value: key, label: ICON_LABELS[key] ?? key }))}
              />
              <Button data-testid="expense-cat-add" size="sm" icon={<Plus size={14} />} loading={catBusy} onClick={() => void addCategory()}>
                إضافة النوع
              </Button>
            </div>
          </Card>

          <Card>
            <div className="border-b border-line px-4 py-2.5 text-xs font-bold text-ink-strong">
              الأنواع ({allCategories?.length ?? 0})
            </div>
            {(allCategories ?? []).length === 0 && <EmptyState title="لا توجد أنواع" description="أضف أول نوع من الأعلى." />}
            <div>
              {(allCategories ?? []).map((row, index) => (
                <div key={row.id} data-testid="expense-cat-row" className={`flex items-center gap-2 border-b border-line/50 px-3 py-2.5 last:border-0 ${row.active ? '' : 'bg-neutral-bg/40'}`}>
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${ICON_TONES[row.icon] ?? ICON_TONES.other}`}>{ICONS[row.icon] ?? ICONS.other}</span>
                  <div className="min-w-0 flex-1">
                    {catEditId === row.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          data-testid="expense-cat-rename-input"
                          value={catEditName}
                          onChange={(e) => setCatEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void saveCategoryName(row);
                            if (e.key === 'Escape') setCatEditId(null);
                          }}
                          className="h-7 w-full rounded-[7px] border border-line bg-surface px-2 text-[11px] focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                          autoFocus
                        />
                        <button type="button" aria-label="حفظ الاسم" data-testid="expense-cat-save" className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-success" onClick={() => void saveCategoryName(row)}>
                          <Check size={13} />
                        </button>
                        <button type="button" aria-label="إلغاء التسمية" className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted" onClick={() => setCatEditId(null)}>
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="text-[11px] font-semibold text-ink-body">{row.name}</div>
                        <div className="text-[9px] text-ink-faint">{row.expensesCount} مصروف · {ICON_LABELS[row.icon] ?? row.icon}</div>
                      </>
                    )}
                  </div>
                  {catEditId !== row.id && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`رفع ${row.name}`}
                        data-testid="expense-cat-up"
                        disabled={index === 0 || catBusy}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted disabled:opacity-30"
                        onClick={() => void moveCategory(index, -1)}
                      >
                        <ChevronUp size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`خفض ${row.name}`}
                        data-testid="expense-cat-down"
                        disabled={index === (allCategories?.length ?? 0) - 1 || catBusy}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted disabled:opacity-30"
                        onClick={() => void moveCategory(index, 1)}
                      >
                        <ChevronDown size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`تعديل ${row.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-primary-700"
                        onClick={() => { setCatEditId(row.id); setCatEditName(row.name); setCatError(null); }}
                      >
                        <PencilLine size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={row.active ? `إيقاف ${row.name}` : `تفعيل ${row.name}`}
                        data-testid="expense-cat-toggle"
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-primary-700"
                        onClick={() => void toggleCategory(row)}
                      >
                        {row.active ? <ToggleRight size={16} className="text-success" /> : <ToggleLeft size={16} />}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>

          {catError && <Banner tone="danger">{catError}</Banner>}
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
            إيقاف نوع يمنع اختياره في المصروفات الجديدة، ولا يغيّر المصروفات المسجلة. كل تعديل يُسجَّل في سجل العمليات.
          </div>
        </div>
      </SidePanel>

      <ReasonPopup
        open={cancelTarget != null}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => void cancelExpense(reason)}
        title="إلغاء المصروف"
        label="سبب الإلغاء"
        loading={busy}
      />
    </>
  );
}

function SummaryCard({ label, value, sub, icon, tone }: { label: string; value: string | number; sub?: string; icon: React.ReactNode; tone: 'primary' | 'success' | 'danger' | 'warning' }) {
  const styles = {
    primary: 'bg-primary-50 text-primary-700',
    success: 'bg-success-bg text-success',
    danger: 'bg-danger-bg text-danger',
    warning: 'bg-warning-bg text-warning',
  };
  return (
    <Card className="flex items-center justify-between p-4">
      <div>
        <div className="text-[11px] font-semibold text-ink-muted">{label}</div>
        <div className="num mt-1 text-xl font-extrabold text-ink-strong">{value}</div>
        {sub && <div className="text-[10px] text-ink-muted">{sub}</div>}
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
