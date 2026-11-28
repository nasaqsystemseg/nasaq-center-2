import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Settings2, Users2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, Input } from '@/components/ui/input';
import { Popup } from '@/components/ui/popup';
import { SessionCard } from '@/components/ui/session-card';
import { Skeleton, ErrorState, EmptyState } from '@/components/ui/feedback';
import { SessionPanel } from '@/components/groups/SessionPanel';
import { GroupForm } from '@/components/groups/GroupForm';
import { GroupManager } from '@/components/groups/GroupManager';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { addDays, errorText, formatDateLong, formatTime12, today } from '@/lib/format';
import { settingBool } from '@/lib/settings';
import type { Group, SessionListItem } from '@shared/types';

const WEEK_COLUMNS = [
  { key: 'sat', label: 'السبت' },
  { key: 'sun', label: 'الأحد' },
  { key: 'mon', label: 'الإثنين' },
  { key: 'tue', label: 'الثلاثاء' },
  { key: 'wed', label: 'الأربعاء' },
  { key: 'thu', label: 'الخميس' },
  { key: 'fri', label: 'الجمعة' },
] as const;

/** The whole week at a glance: one column per day, one card per group. */
function WeeklyGrid({
  groups,
  loading,
  onOpenGroup,
}: {
  groups: Group[];
  loading: boolean;
  onOpenGroup: (group: Group) => void;
}) {
  if (loading) return <Skeleton className="h-[420px]" />;
  const active = groups.filter((group) => group.status === 'active');
  const todayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <div className="grid min-w-[1000px] grid-cols-7 divide-x divide-line/60">
        {WEEK_COLUMNS.map((day) => {
          const dayGroups = active
            .filter((group) => group.days.includes(day.key))
            .slice()
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          return (
            <div
              key={day.key}
              className={`min-h-[380px] p-2 ${day.key === todayKey ? 'bg-primary-50/40' : ''}`}
              data-testid={`week-column-${day.key}`}
            >
              <div className="mb-2 flex items-center justify-between border-b border-line/60 pb-1.5">
                <span className="flex items-center gap-1 text-xs font-bold text-ink-strong">
                  {day.label}
                  {day.key === todayKey && <span className="text-[9px] font-semibold text-primary-700">(اليوم)</span>}
                </span>
                <span className="num rounded-full bg-neutral-bg px-1.5 text-[10px] font-bold text-ink-muted">
                  {dayGroups.length}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                {dayGroups.map((group) => (
                  <button
                    type="button"
                    key={group.id}
                    onClick={() => onOpenGroup(group)}
                    title={`تعديل ${group.name}`}
                    className="rounded-[9px] border border-primary-600/25 bg-primary-50/50 px-2 py-1.5 text-right hover:border-primary-600 hover:bg-primary-50"
                  >
                    <div className="truncate text-[11px] font-bold text-ink-strong">{group.name}</div>
                    <div className="truncate text-[9px] text-ink-muted">{group.gradeShortName}</div>
                    <div className="num mt-0.5 text-[10px] font-semibold text-primary-700">
                      {formatTime12(group.startTime)} - {formatTime12(group.endTime)}
                    </div>
                    <div className="num text-[9px] text-ink-muted">
                      {group.studentsCount}/{group.capacity} طالب
                    </div>
                  </button>
                ))}
                {dayGroups.length === 0 && (
                  <div className="rounded-[9px] border border-dashed border-line px-2 py-4 text-center text-[9px] text-ink-faint">
                    لا توجد مجموعات
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface SectionProps {
  title: string;
  dot: string;
  sessions: SessionListItem[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  faded?: boolean;
  emptyText?: string;
}

function SessionSection({ title, dot, sessions, selectedId, onSelect, faded, emptyText }: SectionProps) {
  if (sessions.length === 0 && !emptyText) return null;
  return (
    <section className="mb-5">
      <div className="mb-2.5 flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        <h2 className="text-[15px] font-bold text-ink-strong">{title}</h2>
        {sessions.length > 0 && <span className="num rounded-full bg-neutral-bg px-1.5 text-[10px] font-bold text-ink-muted">{sessions.length}</span>}
      </div>
      {sessions.length === 0 ? (
        <div className="flex min-h-[148px] items-center justify-center rounded-card border border-line bg-surface/60 px-4 text-xs text-ink-muted">
          {emptyText}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-7">
          {sessions.map((session) => (
            <SessionCard
              key={session.id}
              selected={selectedId === session.id}
              onClick={() => onSelect(session.id)}
              session={{
                id: session.id,
                groupName: session.groupName,
                gradeName: session.gradeName,
                gradeShort: session.gradeShortName,
                date: session.date,
                startTime: session.startTime,
                endTime: session.endTime,
                status: session.status,
                kind: session.kind,
                present: session.presentCount,
                makeup: session.makeupCount,
                total: session.rosterCount,
                absent: session.absentCount,
              }}
            />
          ))}
        </div>
      )}
      {faded && sessions.length > 0 && <div className="sr-only">{emptyText}</div>}
    </section>
  );
}

export function GroupsScreen() {
  const todayDate = today();
  const [date, setDate] = useState(todayDate);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [kind, setKind] = useState<'extra_linked' | 'extra_open'>('extra_linked');
  const [groupId, setGroupId] = useState('');
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('16:00');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [managerOpen, setManagerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const toast = useAppStore((s) => s.toast);
  const canAdd = usePerm('attendance.register');
  const canManage = usePerm('settings.manage');

  const { data, loading, error, reload } = useQuery<SessionListItem[]>('sessions.list', { date }, [date]);
  const { data: groups, loading: groupsLoading, reload: reloadGroups } = useQuery<Group[]>('groups.list', { includeArchived: true });

  // `system.instantRefresh` OFF: lists reload only from the header button.
  const refreshLists = () => {
    if (!settingBool('system.instantRefresh', true)) return;
    reload();
    reloadGroups();
  };

  const sections = useMemo(() => {
    const list = data ?? [];
    return {
      running: list.filter((s) => s.status === 'running'),
      upcoming: list.filter((s) => s.status === 'upcoming'),
      finished: list.filter((s) => s.status === 'finished'),
      cancelled: list.filter((s) => s.status === 'cancelled'),
    };
  }, [data]);

  const totalPresent = (data ?? []).reduce((sum, s) => sum + s.presentCount + s.makeupCount, 0);
  const totalRoster = (data ?? []).reduce((sum, s) => sum + s.rosterCount, 0);

  const addSession = async () => {
    setBusy(true);
    try {
      await invoke('sessions.extra', {
        kind,
        groupId: kind === 'extra_linked' ? Number(groupId) : undefined,
        date,
        startTime,
        endTime,
      });
      toast('success', 'تمت إضافة الحصة');
      setAddOpen(false);
      refreshLists();
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        subtitle="إدارة حصص اليوم"
        hideDate
        actions={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="اليوم السابق"
              onClick={() => setDate((d) => addDays(d, -1))}
              className="flex h-10 w-9 items-center justify-center rounded-[10px] border border-line bg-surface text-ink-muted hover:text-primary-700"
            >
              <ChevronRight size={17} />
            </button>
            <label className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-xs font-semibold text-ink-body">
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="num w-[124px] bg-transparent text-xs text-ink-body focus:outline-none"
                aria-label="اختيار اليوم"
              />
              <span className="text-ink-muted">|</span>
              <span>{formatDateLong(date, false)}</span>
            </label>
            <button
              type="button"
              aria-label="اليوم التالي"
              onClick={() => setDate((d) => addDays(d, 1))}
              className="flex h-10 w-9 items-center justify-center rounded-[10px] border border-line bg-surface text-ink-muted hover:text-primary-700"
            >
              <ChevronLeft size={17} />
            </button>
            <Button variant="secondary" size="md" onClick={() => setDate(todayDate)}>
              اليوم
            </Button>
          </div>
        }
      />

      {canManage && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          <Button
            data-testid="group-new"
            icon={<Plus size={16} />}
            onClick={() => {
              setEditingGroup(null);
              setFormOpen(true);
            }}
          >
            مجموعة جديدة
          </Button>
          <Button data-testid="group-manage" variant="secondary" icon={<Settings2 size={16} />} onClick={() => setManagerOpen(true)}>
            إدارة المجموعات
          </Button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <Users2 size={16} className="text-primary-700" />
          <span>
            إجمالي الحضور: <b className="num text-ink-strong">{totalPresent}</b> من <b className="num text-ink-strong">{totalRoster}</b>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-ink-muted">{formatDateLong(date)} · {sections.running.length} حصة شغالة الآن</span>
          <div className="flex items-center gap-0.5 rounded-[9px] border border-line p-0.5">
            <button
              type="button"
              data-testid="groups-view-day"
              onClick={() => setView('day')}
              className={`h-7 rounded-chip px-2.5 text-[10px] font-bold ${view === 'day' ? 'bg-primary-600 text-white' : 'text-ink-muted'}`}
            >
              اليوم
            </button>
            <button
              type="button"
              data-testid="groups-view-week"
              onClick={() => setView('week')}
              className={`h-7 rounded-chip px-2.5 text-[10px] font-bold ${view === 'week' ? 'bg-primary-600 text-white' : 'text-ink-muted'}`}
            >
              الأسبوع
            </button>
          </div>
        </div>
      </div>

      {view === 'week' ? (
        <WeeklyGrid
          groups={groups ?? []}
          loading={groupsLoading}
          onOpenGroup={(group) => {
            setEditingGroup(group);
            setFormOpen(true);
          }}
        />
      ) : (
        <>
      {loading && (
        <div className="grid grid-cols-3 gap-7">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[148px]" />
          ))}
        </div>
      )}
      {!loading && error && (
        <Card>
          <ErrorState message={errorText(error)} onRetry={reload} />
        </Card>
      )}
      {!loading && !error && (data ?? []).length === 0 && (
        <Card>
          <EmptyState
            title="لا توجد حصص في هذا اليوم"
            description="قد يكون يوم إجازة أو لا توجد مجموعات مجدولة. يمكنك إضافة حصة إضافية."
            icon={<Users2 size={24} />}
          />
        </Card>
      )}
      {!loading && !error && (data ?? []).length > 0 && (
        <>
          <SessionSection title="الحصص الشغالة الآن" dot="bg-success" sessions={sections.running} selectedId={selectedId} onSelect={setSelectedId} emptyText="لا توجد حصص شغالة الآن" />
          <SessionSection title="الحصص القادمة" dot="bg-primary-600" sessions={sections.upcoming} selectedId={selectedId} onSelect={setSelectedId} emptyText="لا توجد حصص قادمة" />
          <SessionSection title="الحصص المنتهية" dot="bg-ink-faint" sessions={sections.finished} selectedId={selectedId} onSelect={setSelectedId} emptyText="لا توجد حصص منتهية" />
          <SessionSection title="الحصص الملغية" dot="bg-danger" sessions={sections.cancelled} selectedId={selectedId} onSelect={setSelectedId} emptyText="لا توجد حصص ملغية" faded />
        </>
      )}
        </>
      )}

      {canAdd && (
        <div className="mb-4 flex justify-center">
          <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>
            إضافة حصة جديدة
          </Button>
        </div>
      )}

      <SessionPanel
        sessionId={selectedId}
        open={selectedId != null}
        onClose={() => setSelectedId(null)}
        onChanged={() => {
          refreshLists();
        }}
        canEditGroup={canManage}
        onEditGroup={(groupId) => {
          const group = (groups ?? []).find((g) => g.id === groupId);
          if (group) {
            setEditingGroup(group);
            setFormOpen(true);
          }
        }}
      />

      <GroupForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        group={editingGroup}
        onSaved={() => {
          setFormOpen(false);
          setEditingGroup(null);
          setManagerOpen(true);
          refreshLists();
        }}
      />

      <GroupManager
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        groups={groups ?? []}
        loading={groupsLoading}
        onEdit={(group) => {
          setEditingGroup(group);
          setFormOpen(true);
        }}
        onChanged={() => {
          refreshLists();
        }}
      />

      <Popup
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="إضافة حصة جديدة"
        confirmLabel="إضافة الحصة"
        onConfirm={() => void addSession()}
        loading={busy}
        confirmDisabled={kind === 'extra_linked' && !groupId}
        width={520}
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKind('extra_linked')}
              className={`rounded-[10px] border px-3 py-2.5 text-right text-xs font-semibold ${
                kind === 'extra_linked' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-ink-body'
              }`}
            >
              حصة مرتبطة بالمجموعة
              <span className="mt-0.5 block text-[10px] font-normal text-ink-muted">نفس طلاب المجموعة</span>
            </button>
            <button
              type="button"
              onClick={() => setKind('extra_open')}
              className={`rounded-[10px] border px-3 py-2.5 text-right text-xs font-semibold ${
                kind === 'extra_open' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-ink-body'
              }`}
            >
              حصة عشوائية
              <span className="mt-0.5 block text-[10px] font-normal text-ink-muted">بدون قائمة طلاب</span>
            </button>
          </div>
          {kind === 'extra_linked' && (
            <Select
              label="المجموعة"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              options={(groups ?? []).map((g) => ({ value: g.id, label: `${g.name} — ${g.gradeName}` }))}
              placeholder="اختر المجموعة"
            />
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input label="من" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            <Input label="إلى" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </div>
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
            ستُضاف الحصة إلى يوم {formatDateLong(date)}. الحصة الإضافية لا تُغير جدول المجموعة الأساسي.
          </div>
        </div>
      </Popup>
    </>
  );
}
