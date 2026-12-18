import { useState } from 'react';
import { Archive, ClipboardList, Pencil, Users2 } from 'lucide-react';
import { GroupSheetDialog } from './GroupSheetDialog';
import { SidePanel } from '@/components/ui/side-panel';
import { Button } from '@/components/ui/button';
import { Popup } from '@/components/ui/popup';
import { Banner, EmptyState, Skeleton } from '@/components/ui/feedback';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { invoke } from '@/services/api';
import { errorText, formatMoney, formatTime12 } from '@/lib/format';
import { useAppStore } from '@/store/app';
import type { Group } from '@shared/types';

interface RosterRow {
  id: number;
  code: number;
  name: string;
  phone: string | null;
  paymentState: 'paid' | 'due' | 'late' | 'exempt' | 'not_due';
  amountDueCents: number;
  attendanceRate: number | null;
}

const DAY_LABELS: Record<string, string> = {
  sat: 'السبت',
  sun: 'الأحد',
  mon: 'الاثنين',
  tue: 'الثلاثاء',
  wed: 'الأربعاء',
  thu: 'الخميس',
  fri: 'الجمعة',
};

export function GroupManager({
  open,
  onClose,
  groups,
  loading,
  onEdit,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  groups: Group[];
  loading?: boolean;
  onEdit: (group: Group) => void;
  onChanged: () => void;
}) {
  const toast = useAppStore((s) => s.toast);
  const [archiveTarget, setArchiveTarget] = useState<Group | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Owner report 3: who is actually inside the group right now.
  const [sheetGroup, setSheetGroup] = useState<Group | null>(null);
  const [rosterGroup, setRosterGroup] = useState<Group | null>(null);
  const [roster, setRoster] = useState<RosterRow[] | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const openRoster = (group: Group) => {
    setRosterGroup(group);
    setRoster([]);
    setRosterError(null);
    void invoke<RosterRow[]>('groups.roster', { id: group.id })
      .then((rows) => setRoster(rows ?? []))
      .catch((err: unknown) => setRosterError(errorText(err)));
  };

  const archive = async () => {
    if (!archiveTarget) return;
    setBusy(true);
    setError(null);
    try {
      await invoke('groups.archive', { id: archiveTarget.id });
      toast('success', 'تمت أرشفة المجموعة');
      setArchiveTarget(null);
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SidePanel open={open} onClose={onClose} title="إدارة المجموعات" subtitle="تعديل الأيام والأوقات أو أرشفة مجموعة">
        <div className="flex flex-col gap-2">
          {loading && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
          {!loading && groups.length === 0 && (
            <EmptyState title="لا توجد مجموعات" description="ابدأ بإنشاء مجموعة من زر «مجموعة جديدة»." icon={<Users2 size={24} />} />
          )}
          {!loading &&
            groups.map((group) => (
              <div key={group.id} data-testid="group-row" className="rounded-card border border-line bg-surface p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-[15px] font-bold text-ink-strong">{group.name}</h3>
                      <Chip color="primary">{group.gradeName}</Chip>
                      {group.status === 'archived' && <Chip color="neutral">مؤرشفة</Chip>}
                    </div>
                    <div className="mt-1 text-xs text-ink-muted">
                      {group.days.map((d) => DAY_LABELS[d] ?? d).join(' · ')} · {formatTime12(group.startTime)} — {formatTime12(group.endTime)}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
                      <span className="flex items-center gap-1">
                        <Users2 size={13} /> <b className="num text-ink-body">{group.studentsCount}</b> / <span className="num">{group.capacity}</span> طالب
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="secondary" icon={<Users2 size={13} />} onClick={() => openRoster(group)} data-testid={`group-roster-${group.id}`}>
                      الطلاب
                    </Button>
                    <Button size="sm" variant="secondary" icon={<ClipboardList size={13} />} onClick={() => setSheetGroup(group)} data-testid={`group-sheet-${group.id}`}>
                      كشف الحضور
                    </Button>
                    <Button size="sm" variant="secondary" icon={<Pencil size={13} />} onClick={() => onEdit(group)}>
                      تعديل
                    </Button>
                    {group.status === 'active' && (
                      <Button size="sm" variant="danger" icon={<Archive size={13} />} onClick={() => setArchiveTarget(group)}>
                        أرشفة
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
        </div>
      </SidePanel>

      <Popup
        open={rosterGroup != null}
        onClose={() => setRosterGroup(null)}
        title={rosterGroup ? `طلاب ${rosterGroup.name}` : 'طلاب المجموعة'}
        width={620}
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>عدد الطلاب داخل المجموعة الآن</span>
            <b className="num text-ink-strong">{roster?.length ?? 0} / {rosterGroup?.capacity ?? 0}</b>
          </div>
          {rosterError && <Banner tone="danger">{rosterError}</Banner>}
          {roster == null && <Skeleton className="h-32" />}
          {roster != null && roster.length === 0 && (
            <EmptyState title="لا يوجد طلاب" description="أضف طالبًا من شاشة الطلاب واختر هذه المجموعة." icon={<Users2 size={22} />} />
          )}
          {roster != null && roster.length > 0 && (
            <div className="max-h-[420px] overflow-y-auto rounded-[9px] border border-line">
              {roster.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-[11px] last:border-0" data-testid={`group-roster-row-${row.id}`}>
                  <span className="min-w-0 flex-1 truncate text-ink-body">
                    {row.name} <span className="num text-[9px] text-ink-faint">({row.code})</span>
                  </span>
                  <span className="num text-[10px] text-ink-muted">{row.attendanceRate == null ? '—' : `${row.attendanceRate}%`}</span>
                  {row.amountDueCents > 0 && <span className="num text-[10px] text-danger">{formatMoney(row.amountDueCents)}</span>}
                  <PaymentChip state={row.paymentState} size="sm" />
                </div>
              ))}
            </div>
          )}
        </div>
      </Popup>

      <GroupSheetDialog group={sheetGroup} onClose={() => setSheetGroup(null)} />

      <Popup
        open={archiveTarget != null}
        onClose={() => setArchiveTarget(null)}
        title="أرشفة المجموعة"
        confirmLabel="أرشفة المجموعة"
        danger
        onConfirm={() => void archive()}
        loading={busy}
        width={480}
      >
        <div className="flex flex-col gap-3 text-xs leading-6 text-ink-body">
          <p>
            ستُخفى المجموعة وحصصها القادمة من الشاشات، ويبقى سجلها كاملًا. الطلاب يبقون مسجلين حتى تنقلهم إلى مجموعة أخرى.
          </p>
          <p className="font-semibold text-ink-strong">{archiveTarget?.name}</p>
          {error && <Banner tone="danger">{error}</Banner>}
        </div>
      </Popup>
    </>
  );
}
