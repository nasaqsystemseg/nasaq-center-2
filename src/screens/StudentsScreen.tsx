import { useEffect, useMemo, useState } from 'react';
import { Bookmark, ChevronDown, MoreVertical, PencilLine, Plus, RotateCcw, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { Popup } from '@/components/ui/popup';
import { Input } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { StudentPanel } from '@/components/students/StudentPanel';
import { StudentForm } from '@/components/students/StudentForm';
import { StudentImportDialog } from '@/components/students/StudentImportDialog';
import { StudentReportDialog } from '@/components/students/StudentReportDialog';
import { StudentAvatar } from '@/components/students/StudentAvatar';
import { PaymentDialog } from '@/components/payments/PaymentDialog';
import { ReasonPopup } from '@/components/common/ReasonPopup';
import { invoke, useQuery, ApiError } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import type { Grade, Group, StudentDetail, StudentListItem } from '@shared/types';

interface ListResponse {
  items: StudentListItem[];
  total: number;
}

interface Filters {
  gradeId: string;
  groupId: string;
  status: string;
  payment: string;
  highAbsenceOnly: boolean;
}

const EMPTY_FILTERS: Filters = { gradeId: '', groupId: '', status: 'active', payment: 'all', highAbsenceOnly: false };
const SAVED_KEY = 'nasaq.studentFilters';

export function StudentsScreen() {
  const canCreate = usePerm('students.create');
  const canEdit = usePerm('students.edit');
  const canArchive = usePerm('students.archive');
  const canDelete = usePerm('students.delete');
  const canCustom = usePerm('custom_amount');
  const canPhone = usePerm('phone_view');
  const canMoney = usePerm('money_view');
  const toast = useAppStore((s) => s.toast);
  const routeParam = useAppStore((s) => s.routeParam);
  const navigate = useAppStore((s) => s.navigate);

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StudentDetail | null>(null);
  const [payStudent, setPayStudent] = useState<StudentDetail | null>(null);
  const [archiveStudent, setArchiveStudent] = useState<StudentDetail | null>(null);
  // N-07: restoring a student archived by mistake.
  const [restoreTarget, setRestoreTarget] = useState<{ id: number; name: string } | null>(null);
  // N-15: «بداية الاشتراك» — admin only, before the first payment.
  const [billingTarget, setBillingTarget] = useState<{ id: number; name: string } | null>(null);
  const [billingMonth, setBillingMonth] = useState('');
  const [billingPercent, setBillingPercent] = useState('100');
  const [billingReason, setBillingReason] = useState('');
  const [addMenu, setAddMenu] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedName, setSavedName] = useState('');
  const [savedFilters, setSavedFilters] = useState<{ name: string; filters: Filters }[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveGroupId, setMoveGroupId] = useState('');
  const [moving, setMoving] = useState(false);
  const [capacityBlocked, setCapacityBlocked] = useState(false);
  const [menuStudent, setMenuStudent] = useState<StudentListItem | null>(null);
  const [reportStudentId, setReportStudentId] = useState<number | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ student: StudentListItem; status: 'active' | 'paused' } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  // Owner report 5: the admin's permanent delete (reason + typed code).
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string; code: number } | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteCode, setDeleteCode] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_KEY);
      if (raw) setSavedFilters(JSON.parse(raw) as { name: string; filters: Filters }[]);
    } catch {
      // ignore corrupt local filters
    }
  }, []);

  useEffect(() => {
    if (routeParam) setSelectedId(Number(routeParam));
  }, [routeParam]);

  const { data: grades } = useQuery<Grade[]>('grades.list', undefined);
  const { data: groups } = useQuery<Group[]>('groups.list', undefined);

  const payload = useMemo(
    () => ({
      q: debounced || undefined,
      gradeId: filters.gradeId ? Number(filters.gradeId) : undefined,
      groupId: filters.groupId ? Number(filters.groupId) : undefined,
      status: filters.status || 'active',
      payment: filters.payment || 'all',
      highAbsenceOnly: filters.highAbsenceOnly || undefined,
      page,
      pageSize,
      sort: 'code',
      direction: 'asc',
    }),
    [debounced, filters, page, pageSize],
  );

  const { data, loading, error, reload } = useQuery<ListResponse>('students.list', payload, [payload]);
  // `system.instantRefresh` OFF: the list reloads only from the header button.
  const reloadAfterWrite = () => {
    if (settingBool('system.instantRefresh', true)) reload();
  };
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;

  const groupOptions = useMemo(
    () => (groups ?? []).filter((g) => g.status === 'active' && (!filters.gradeId || g.gradeId === Number(filters.gradeId))),
    [groups, filters.gradeId],
  );

  const setFilter = (key: keyof Filters, value: string | boolean) => {
    setFilters((f) => ({ ...f, [key]: value, ...(key === 'gradeId' ? { groupId: '' } : {}) }));
    setPage(1);
  };

  const closePanel = () => {
    setSelectedId(null);
    if (routeParam) navigate('students');
  };

  const saveFilter = () => {
    if (!savedName.trim()) return;
    const next = [...savedFilters.filter((f) => f.name !== savedName.trim()), { name: savedName.trim(), filters }];
    setSavedFilters(next);
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    setSavedOpen(false);
    setSavedName('');
    toast('success', 'تم حفظ الفلتر');
  };

  const archive = async (reason: string) => {
    if (!archiveStudent) return;
    try {
      await invoke('students.archive', { id: archiveStudent.id, reason });
      toast('success', 'تم أرشفة الطالب');
      setArchiveStudent(null);
      closePanel();
      reloadAfterWrite();
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const restore = async (reason: string) => {
    if (!restoreTarget) return;
    try {
      await invoke('students.restore', { id: restoreTarget.id, reason });
      toast('success', 'تم استعادة الطالب');
      setRestoreTarget(null);
      closePanel();
      reloadAfterWrite();
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const saveBillingStart = async () => {
    if (!billingTarget) return;
    const percent = Number(billingPercent);
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth.trim()) ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent > 100 ||
      billingReason.trim().length < 3
    ) {
      toast('error', 'اكتب الشهر بصيغة 2026-01 ونسبة بين 0 و100 وسببًا');
      return;
    }
    try {
      await invoke('students.setBillingStart', {
        id: billingTarget.id,
        startMonth: billingMonth.trim(),
        ratioBp: Math.round(percent * 100),
        reason: billingReason.trim(),
      });
      toast('success', 'تم حفظ بداية الاشتراك');
      setBillingTarget(null);
      reloadAfterWrite();
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const setStatus = async (reason: string) => {
    if (!statusTarget) return;
    try {
      await invoke('students.setStatus', { id: statusTarget.student.id, status: statusTarget.status, reason });
      toast('success', statusTarget.status === 'paused' ? 'تم إيقاف الطالب' : 'تم تفعيل الطالب');
      setStatusTarget(null);
      reloadAfterWrite();
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const toggleRow = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((current) => (current.size === rows.length ? new Set() : new Set(rows.map((row) => row.id))));
  };

  const openMove = () => {
    setMoveGroupId('');
    setCapacityBlocked(false);
    setMoveOpen(true);
  };

  const moveSelected = async (overrideCapacity = false) => {
    if (!moveGroupId || selected.size === 0) return;
    setMoving(true);
    try {
      const result = await invoke<{ moved: number; capacityWarning: boolean }>('students.moveGroup', {
        ids: [...selected],
        groupId: Number(moveGroupId),
        overrideCapacity,
      });
      toast('success', result.moved > 0 ? `تم نقل ${result.moved} طالبًا` : 'الطلاب في هذه المجموعة بالفعل');
      setMoveOpen(false);
      setSelected(new Set());
      setMoveGroupId('');
      setCapacityBlocked(false);
      reloadAfterWrite();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CAPACITY_FULL') setCapacityBlocked(true);
      else toast('error', errorText(err));
    } finally {
      setMoving(false);
    }
  };

  const columns: Column<StudentListItem>[] = [
    ...(canEdit
      ? [
          {
            key: 'select',
            header: (
              <input
                type="checkbox"
                aria-label="تحديد كل الطلاب"
                data-testid="students-select-all"
                checked={rows.length > 0 && selected.size === rows.length}
                onChange={toggleAll}
              />
            ),
            width: '40px',
            render: (row: StudentListItem) => (
              <input
                type="checkbox"
                aria-label={`تحديد ${row.name}`}
                data-testid={`students-select-${row.code}`}
                checked={selected.has(row.id)}
                onChange={() => toggleRow(row.id)}
                onClick={(e) => e.stopPropagation()}
              />
            ),
          },
        ]
      : []),
    {
      key: 'name',
      header: 'الاسم',
      render: (row) => (
        <div className="flex items-center gap-2">
          <StudentAvatar studentId={row.id} photoPath={row.photoPath} name={row.name} size={28} testId="student-avatar-img" />
          <span className="font-semibold text-ink-strong">{row.name}</span>
          {row.highAbsence && <Chip color="danger" size="sm">غياب عالٍ</Chip>}
          {row.status === 'paused' && <Chip color="warning" size="sm">موقوف</Chip>}
        </div>
      ),
    },
    { key: 'code', header: 'الكود (الصف)', render: (row) => <span className="num text-ink-muted">({row.gradeShortName ?? '—'}) {row.code}</span>, width: '130px' },
    { key: 'grade', header: 'الصف', render: (row) => row.gradeName ?? '—', width: '120px' },
    { key: 'group', header: 'المجموعة', render: (row) => row.groupName ?? '—', width: '110px' },
    { key: 'payment', header: 'حالة الدفع', render: (row) => <PaymentChip state={row.payment.state} size="sm" />, width: '105px' },
    ...(canPhone
      ? [{ key: 'phone', header: 'الموبايل', render: (row: StudentListItem) => <span className="num text-ink-muted">{row.phone ?? '—'}</span>, width: '120px' }]
      : []),
    {
      key: 'actions',
      header: 'الإجراءات',
      width: '120px',
      render: (row) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {canEdit && (
            <button
              type="button"
              aria-label="تعديل"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:border-primary-600/40 hover:text-primary-700"
              onClick={() => {
                void invoke<StudentDetail>('students.get', { id: row.id }).then((detail) => {
                  setEditing(detail);
                  setFormOpen(true);
                });
              }}
            >
              <PencilLine size={14} />
            </button>
          )}
          <button
            type="button"
            aria-label="فتح البطاقة"
            className="flex h-7 items-center justify-center rounded-md border border-line px-2 text-[10px] font-semibold text-ink-muted hover:border-primary-600/40 hover:text-primary-700"
            onClick={() => setSelectedId(row.id)}
          >
            عرض
          </button>
          <button
            type="button"
            aria-label={`إجراءات ${row.name}`}
            data-testid="student-menu"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:border-primary-600/40 hover:text-primary-700"
            onClick={() => setMenuStudent(row)}
          >
            <MoreVertical size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        actions={
          <>
            <div className="relative">
              <Search size={16} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="ابحث بالاسم أو الكود أو الصف أو المجموعة أو الموبايل..."
                className="h-10 w-[360px] rounded-[10px] border border-line bg-surface pe-9 ps-3 text-xs text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-primary-600/25"
              />
            </div>
            {canCreate && (
              <div className="relative">
                <div className="flex">
                  <Button icon={<Plus size={17} />} onClick={() => { setEditing(null); setFormOpen(true); }} className="rounded-e-none">
                    إضافة طالب
                  </Button>
                  <Button className="rounded-s-none border-s border-white/25 px-2" onClick={() => setAddMenu((v) => !v)} aria-label="خيارات الإضافة">
                    <ChevronDown size={15} />
                  </Button>
                </div>
                {addMenu && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setAddMenu(false)} />
                    <div className="absolute start-0 top-11 z-40 w-52 overflow-hidden rounded-[10px] border border-line bg-surface py-1 shadow-popup">
                      <button type="button" className="block w-full px-3 py-2 text-right text-xs text-ink-body hover:bg-primary-50" onClick={() => { setAddMenu(false); setEditing(null); setFormOpen(true); }}>
                        طالب جديد
                      </button>
                      <button
                        type="button"
                        className="block w-full px-3 py-2 text-right text-xs text-ink-body hover:bg-primary-50"
                        data-testid="students-import-open"
                        onClick={() => {
                          setAddMenu(false);
                          setImportOpen(true);
                        }}
                      >
                        استيراد من Excel
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        }
      />

      <Card className="mb-3 p-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[130px] flex-1">
            <Select compact label="الصف" value={filters.gradeId} onChange={(e) => setFilter('gradeId', e.target.value)} options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          <div className="min-w-[130px] flex-1">
            <Select compact label="المجموعة" value={filters.groupId} onChange={(e) => setFilter('groupId', e.target.value)} options={groupOptions.map((g) => ({ value: g.id, label: g.name }))} placeholder="الكل" />
          </div>
          <div className="min-w-[110px]">
            <Select
              compact
              label="الحالة"
              value={filters.status}
              onChange={(e) => setFilter('status', e.target.value)}
              options={[
                { value: 'active', label: 'نشط' },
                { value: 'paused', label: 'موقوف' },
                { value: 'archived', label: 'مؤرشف' },
                { value: 'all', label: 'الكل' },
              ]}
            />
          </div>
          <div className="min-w-[125px]">
            <Select
              compact
              label="حالة الدفع"
              value={filters.payment}
              onChange={(e) => setFilter('payment', e.target.value)}
              options={[
                { value: 'all', label: 'الكل' },
                { value: 'paid', label: 'مدفوع' },
                { value: 'due', label: 'مستحق' },
                { value: 'late', label: 'متأخر' },
                // QA-ADV SEC-09: «معفي» is admin money information; the filter
                // is hidden and the main process refuses it without money_view.
                ...(canMoney ? [{ value: 'exempt', label: 'معفي' }] : []),
              ]}
            />
          </div>
          <Button size="sm" variant={filters.highAbsenceOnly ? 'danger' : 'secondary'} onClick={() => setFilter('highAbsenceOnly', !filters.highAbsenceOnly)}>
            غياب عالٍ
          </Button>
          <Button size="sm" variant="secondary" icon={<RotateCcw size={14} />} onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}>
            إعادة تعيين
          </Button>
          <Button size="sm" variant="secondary" icon={<Bookmark size={14} />} onClick={() => setSavedOpen(true)}>
            حفظ الفلتر
          </Button>
          {savedFilters.length > 0 && (
            <select
              className="h-8 rounded-[9px] border border-line bg-surface px-2 text-[11px] text-ink-body"
              value=""
              onChange={(e) => {
                const saved = savedFilters[Number(e.target.value)];
                if (saved) {
                  setFilters(saved.filters);
                  setPage(1);
                }
              }}
            >
              <option value="">الفلاتر المحفوظة</option>
              {savedFilters.map((f, i) => (
                <option key={f.name} value={i}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </Card>

      {error && <Banner tone="danger" className="mb-3">{errorText(error)}</Banner>}

      {canEdit && selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-card border border-primary-600/30 bg-primary-50 px-4 py-2.5">
          <span className="text-xs font-semibold text-primary-700">تم تحديد {selected.size} طالب</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setSelected(new Set())}>
              إلغاء التحديد
            </Button>
            <Button size="sm" data-testid="students-move" onClick={openMove}>
              نقل إلى مجموعة
            </Button>
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-[11px] text-ink-muted">
          <span>إجمالي الطلاب: <b className="num text-ink-strong">{total}</b></span>
          {canMoney && <span>الأسعار تظهر حسب صلاحية رؤية الفلوس</span>}
        </div>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          loading={loading}
          onRowClick={(row) => setSelectedId(row.id)}
          rowClassName={(row) => (row.status === 'archived' ? 'opacity-60' : '')}
          empty={<div className="py-8 text-center text-xs text-ink-muted">لا يوجد طلاب مطابقون للبحث أو الفلتر</div>}
          pagination={{ page, pageSize, total, onPage: setPage, onPageSize: (size) => { setPageSize(size); setPage(1); } }}
        />
      </Card>

      <StudentReportDialog studentId={reportStudentId} onClose={() => setReportStudentId(null)} />

      <StudentPanel
        studentId={selectedId}
        open={selectedId != null}
        onClose={closePanel}
        onEdit={(student) => {
          setEditing(student);
          setFormOpen(true);
        }}
        onPay={(student) => setPayStudent(student)}
        onArchive={(student) => {
          if (!canArchive) return;
          setArchiveStudent(student);
        }}
        onChanged={reload}
      />

      <StudentImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          reloadAfterWrite();
          setSelected(new Set());
        }}
      />

      <StudentForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        student={editing}
        onSaved={(student) => {
          setFormOpen(false);
          setEditing(null);
          toast('success', 'تم حفظ بيانات الطالب');
          reloadAfterWrite();
          setSelectedId(student.id);
        }}
      />

      <PaymentDialog
        open={payStudent != null}
        student={payStudent}
        onClose={() => setPayStudent(null)}
        onPaid={() => {
          reloadAfterWrite();
          toast('success', 'تم تسجيل الدفعة');
        }}
      />

      <Popup
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title="نقل الطلاب إلى مجموعة"
        confirmLabel={capacityBlocked ? 'تجاوز السعة والنقل' : 'نقل الطلاب'}
        onConfirm={() => void moveSelected(capacityBlocked)}
        loading={moving}
        confirmDisabled={!moveGroupId}
        width={460}
      >
        <div className="flex flex-col gap-3">
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
            سيتم نقل {selected.size} طالب إلى المجموعة المختارة. يبقى الانتماء السابق في سجل الطالب.
          </div>
          <Select
            data-testid="students-move-group"
            label="المجموعة"
            value={moveGroupId}
            onChange={(e) => {
              setMoveGroupId(e.target.value);
              setCapacityBlocked(false);
            }}
            options={(groups ?? []).filter((g) => g.status === 'active').map((g) => ({ value: g.id, label: `${g.name} — ${g.gradeName}` }))}
            placeholder="اختر المجموعة"
          />
          {capacityBlocked && (
            <Banner tone="warning">
              المجموعة ممتلئة. يمكنك تجاوز السعة كمدير، وسيظهر تنبيه في سجل المجموعة.
            </Banner>
          )}
        </div>
      </Popup>

      <Popup
        open={menuStudent != null}
        onClose={() => setMenuStudent(null)}
        title={menuStudent ? `إجراءات ${menuStudent.name}` : 'إجراءات الطالب'}
        width={420}
      >
        {menuStudent && (
          <div className="flex flex-col gap-2">
            <Button
              variant="secondary"
              fullWidth
              icon={<PencilLine size={15} />}
              disabled={!canEdit}
              onClick={() => {
                const target = menuStudent;
                setMenuStudent(null);
                setSelectedId(target.id);
              }}
            >
              عرض البطاقة
            </Button>
            <Button
              variant="secondary"
              fullWidth
              data-testid="student-report"
              onClick={() => {
                const target = menuStudent;
                setMenuStudent(null);
                setReportStudentId(target.id);
              }}
            >
              كشف حساب الطالب
            </Button>
            {canEdit && menuStudent.status !== 'archived' && (
              <Button
                data-testid={menuStudent.status === 'paused' ? 'student-resume' : 'student-pause'}
                variant={menuStudent.status === 'paused' ? 'primary' : 'secondary'}
                fullWidth
                onClick={() => {
                  const target = menuStudent;
                  setMenuStudent(null);
                  setStatusTarget({ student: target, status: target.status === 'paused' ? 'active' : 'paused' });
                }}
              >
                {menuStudent.status === 'paused' ? 'تفعيل الطالب' : 'إيقاف الطالب مؤقتًا'}
              </Button>
            )}
            {canArchive && menuStudent.status === 'archived' && (
              <Button
                data-testid="student-restore"
                variant="primary"
                fullWidth
                onClick={() => {
                  const target = menuStudent;
                  setMenuStudent(null);
                  setRestoreTarget({ id: target.id, name: target.name });
                }}
              >
                استعادة الطالب
              </Button>
            )}
            {canCustom && menuStudent.status !== 'archived' && (
              <Button
                variant="secondary"
                fullWidth
                data-testid="student-billing-start"
                onClick={() => {
                  const target = menuStudent;
                  setMenuStudent(null);
                  setBillingMonth('');
                  setBillingPercent('100');
                  setBillingReason('');
                  setBillingTarget({ id: target.id, name: target.name });
                }}
              >
                بداية الاشتراك
              </Button>
            )}
            {canArchive && menuStudent.status !== 'archived' && (
              <Button
                variant="danger"
                fullWidth
                onClick={() => {
                  const target = menuStudent;
                  setMenuStudent(null);
                  void invoke<StudentDetail>('students.get', { id: target.id }).then((detail) => setArchiveStudent(detail));
                }}
              >
                أرشفة الطالب
              </Button>
            )}
            {canDelete && (
              <Button
                variant="danger"
                fullWidth
                data-testid="student-delete"
                onClick={() => {
                  const target = menuStudent;
                  setMenuStudent(null);
                  setDeleteTarget({ id: target.id, name: target.name, code: target.code });
                  setDeleteReason('');
                  setDeleteCode('');
                }}
              >
                حذف نهائي
              </Button>
            )}
            <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
              الإيقاف المؤقت يخفي الطالب من الحضور والتحصيل ولا يحذف سجلاته؛ يُسجَّل السبب في سجل العمليات.
            </div>
          </div>
        )}
      </Popup>

      <ReasonPopup
        open={statusTarget != null}
        onClose={() => setStatusTarget(null)}
        title={statusTarget?.status === 'paused' ? 'إيقاف الطالب مؤقتًا' : 'تفعيل الطالب'}
        label="السبب"
        confirmLabel={statusTarget?.status === 'paused' ? 'إيقاف الطالب' : 'تفعيل الطالب'}
        hint={statusTarget?.status === 'paused' ? 'لن يظهر الطالب في الحضور والتحصيل حتى يتم تفعيله.' : 'سيعود الطالب للظهور في الحضور والتحصيل.'}
        onConfirm={(reason) => void setStatus(reason)}
      />

      <Popup
        open={billingTarget != null}
        onClose={() => setBillingTarget(null)}
        title={billingTarget ? `بداية اشتراك ${billingTarget.name}` : 'بداية الاشتراك'}
        confirmLabel="حفظ"
        onConfirm={() => void saveBillingStart()}
      >
        <div className="flex flex-col gap-2">
          <Input
            label="أول شهر للاشتراك (YYYY-MM)"
            value={billingMonth}
            onChange={(e) => setBillingMonth(e.target.value)}
            placeholder="2026-01"
          />
          <Input
            label="نسبة الشهر الأول % (100 = شهر كامل)"
            value={billingPercent}
            onChange={(e) => setBillingPercent(e.target.value)}
            placeholder="100"
          />
          <Input
            label="السبب (إجباري)"
            value={billingReason}
            onChange={(e) => setBillingReason(e.target.value)}
            placeholder="مثال: انضم في منتصف الشهر"
          />
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[10px] leading-5 text-primary-700">
            تُقفل بداية الاشتراك بعد أول دفعة — لتعديلها ألغِ الدفعة أولًا. يُسجَّل السبب قبل/بعد في سجل العمليات.
          </div>
        </div>
      </Popup>

      <ReasonPopup
        open={restoreTarget != null}
        onClose={() => setRestoreTarget(null)}
        title="استعادة طالب مؤرشف"
        label="سبب الاستعادة"
        confirmLabel="استعادة الطالب"
        hint="يعود الطالب نشطًا بنفس الكود وبدون مجموعة — أضفه إلى مجموعة بعد الاستعادة."
        onConfirm={(reason) => void restore(reason)}
      />

      <ReasonPopup
        open={archiveStudent != null}
        onClose={() => setArchiveStudent(null)}
        title="أرشفة الطالب"
        label="سبب الأرشفة"
        confirmLabel="أرشفة الطالب"
        hint="لن يظهر الطالب في القوائم النشطة، وتبقى كل سجلاته محفوظة."
        onConfirm={(reason) => void archive(reason)}
      />

      <Popup
        open={deleteTarget != null}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget ? `حذف نهائي — ${deleteTarget.name}` : 'حذف نهائي'}
        confirmLabel="حذف نهائي"
        danger
        loading={deleting}
        confirmDisabled={deleteReason.trim().length < 3 || Number(deleteCode) !== deleteTarget?.code}
        onConfirm={() => {
          if (!deleteTarget || deleting) return;
          setDeleting(true);
          void invoke('students.delete', { id: deleteTarget.id, reason: deleteReason.trim(), confirmCode: deleteCode })
            .then(() => {
              toast('success', 'تم حذف الطالب نهائيًا');
              setDeleteTarget(null);
              reload();
            })
            .catch((err: unknown) => toast('error', errorText(err)))
            .finally(() => setDeleting(false));
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-2">
            <div className="rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-[11px] leading-6 text-danger">
              عملية نهائية لا يمكن التراجع عنها: يختفي الطالب من القوائم والبحث والتحليلات، وتُحذف سجلات الحضور والدرجات والعضوية والصورة.
              تبقى سجلات المدفوعات والمذكرات والإعفاءات (بلا اسم) حتى لا تتغير الأرقام المالية، ويُسجَّل الحذف في سجل النظام.
            </div>
            <div className="text-[11px] text-ink-body">
              اكتب الكود <b className="num text-ink-strong">{deleteTarget.code}</b> للتأكيد، والسبب.
            </div>
            <Input label="كود الطالب" value={deleteCode} onChange={(e) => setDeleteCode(e.target.value)} className="num" inputMode="numeric" />
            <Input label="السبب (إجباري)" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="مثال: طالب مكرر بالخطأ" />
          </div>
        )}
      </Popup>

      <Popup open={savedOpen} onClose={() => setSavedOpen(false)} title="حفظ الفلتر الحالي" confirmLabel="حفظ" onConfirm={saveFilter} confirmDisabled={!savedName.trim()}>
        <Input label="اسم الفلتر" value={savedName} onChange={(e) => setSavedName(e.target.value)} placeholder="مثال: متأخرون الثالث الثانوي" autoFocus />
      </Popup>
    </>
  );
}
