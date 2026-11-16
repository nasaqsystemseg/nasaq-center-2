import { useState } from 'react';
import { Archive, Pencil, Users2 } from 'lucide-react';
import { SidePanel } from '@/components/ui/side-panel';
import { Button } from '@/components/ui/button';
import { Popup } from '@/components/ui/popup';
import { Banner, EmptyState, Skeleton } from '@/components/ui/feedback';
import { Chip } from '@/components/ui/chip';
import { invoke } from '@/services/api';
import { errorText, formatTime12 } from '@/lib/format';
import { useAppStore } from '@/store/app';
import type { Group } from '@shared/types';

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
