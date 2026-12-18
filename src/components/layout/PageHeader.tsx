import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Bell, BookMarked, CalendarDays, ChevronLeft, CreditCard, Info, RefreshCw, Users2 } from 'lucide-react';
import { useAppStore } from '@/store/app';
import { useSettingBool } from '@/lib/settings';
import { ROUTE_TITLES } from '@/lib/nav';
import { invoke, useQuery } from '@/services/api';
import { formatDateLong, today } from '@/lib/format';
import { Chip } from '@/components/ui/chip';

interface AlertRow {
  id: string;
  type: 'payment' | 'absence' | 'handout' | 'group' | 'info';
  priority: 'high' | 'followup' | 'info';
  studentName: string;
  message: string;
  action: string;
  read?: boolean;
}

const ALERT_ICON = {
  payment: <CreditCard size={16} />,
  absence: <AlertTriangle size={16} />,
  handout: <BookMarked size={16} />,
  group: <Users2 size={16} />,
  info: <Info size={16} />,
};

const ACTION_ROUTE: Record<string, string> = {
  collection: 'collection',
  handouts: 'handouts',
  performance: 'performance',
  archive: 'archive',
  student: 'students',
};

export function AlertsBell() {
  const [open, setOpen] = useState(false);
  const navigate = useAppStore((s) => s.navigate);
  const toast = useAppStore((s) => s.toast);
  const bumpData = useAppStore((s) => s.bumpData);
  const canSee = useAppStore((s) => s.bootstrap?.permissions.includes('page.dashboard') ?? false);
  const liveAlerts = useSettingBool('general.liveAlerts', false);
  const instantRefresh = useSettingBool('system.instantRefresh', true);
  const { data, reload } = useQuery<{ items: AlertRow[]; total: number; unread: number }>('alerts.list', { limit: 8 }, [canSee]);
  const items = data?.items ?? [];
  // The bell badge is the count of UNREAD alerts, never the total number of
  // conditions on screen (SPEC frame: «دائرة زرقاء بعدد غير المقروء»).
  const unread = data?.unread ?? 0;
  const seen = useRef<Set<string>>(new Set());

  // `general.liveAlerts` ON: poll the alert feed (≤60 s) and toast new
  // high-priority items. OFF: the bell badge only, refreshed with other data.
  useEffect(() => {
    if (!liveAlerts || !instantRefresh) return;
    const timer = window.setInterval(() => bumpData(), 60_000);
    return () => window.clearInterval(timer);
  }, [liveAlerts, instantRefresh, bumpData]);

  useEffect(() => {
    if (!liveAlerts) return;
    const high = items.filter((alert) => alert.priority === 'high');
    // Do not burst a toast for the alerts that already existed at login.
    const firstLoad = seen.current.size === 0;
    for (const alert of high) {
      if (seen.current.has(alert.id)) continue;
      if (!firstLoad) toast('warning', `${alert.studentName} — ${alert.message}`);
      seen.current.add(alert.id);
    }
  }, [items, liveAlerts, toast]);

  if (!canSee) return null;

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="التنبيهات"
        onClick={() => setOpen((v) => !v)}
        className={`relative flex h-10 w-10 items-center justify-center rounded-[10px] border transition-colors ${
          open ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-ink-muted hover:text-primary-700'
        }`}
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute -end-1 -top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-primary-600 px-1 text-[10px] font-bold leading-none text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute -end-1 top-12 z-50 w-[390px] overflow-hidden rounded-[14px] border border-line bg-surface shadow-popup">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="text-sm font-bold text-ink-strong">التنبيهات</span>
              <Chip color={unread > 0 ? 'danger' : 'success'} size="sm">
                {unread > 0 ? `${unread} غير مقروء` : 'لا جديد'}
              </Chip>
            </div>
            <div className="max-h-[380px] overflow-y-auto">
              {items.length === 0 && <div className="px-4 py-8 text-center text-xs text-ink-muted">لا توجد تنبيهات الآن — كل شيء تحت السيطرة</div>}
              {items.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    // Dismiss this one for the signed-in user only, then open it.
                    void invoke('alerts.markRead', { ids: [alert.id] })
                      .then(() => reload())
                      .catch(() => undefined);
                    navigate((ACTION_ROUTE[alert.action] ?? 'alerts') as never);
                  }}
                  className="flex w-full items-center gap-2.5 border-b border-line/50 px-4 py-3 text-right transition-colors last:border-0 hover:bg-primary-50/60"
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      alert.priority === 'high' ? 'bg-danger-bg text-danger' : alert.priority === 'followup' ? 'bg-warning-bg text-warning' : 'bg-info-bg text-info'
                    }`}
                  >
                    {ALERT_ICON[alert.type]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-ink-strong">{alert.studentName}</span>
                      {alert.read === false && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary-600" />}
                    </span>
                    <span className="block truncate text-[10px] text-ink-muted">{alert.message}</span>
                  </span>
                  <ChevronLeft size={14} className="shrink-0 text-ink-faint" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('alerts');
              }}
              className="flex w-full items-center justify-center gap-1 border-t border-line py-2.5 text-[11px] font-bold text-primary-700 hover:bg-primary-50"
            >
              عرض كل التنبيهات
              <ChevronLeft size={13} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  children,
  hideDate,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  hideDate?: boolean;
}) {
  const route = useAppStore((s) => s.route);
  const bumpData = useAppStore((s) => s.bumpData);
  const meta = ROUTE_TITLES[route];
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div>
            <h1 className="text-page font-bold leading-tight text-ink-strong">{title ?? meta?.title ?? ''}</h1>
            <p className="mt-0.5 text-xs text-ink-muted">{subtitle ?? meta?.subtitle ?? ''}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {!hideDate && (
            <div className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-xs font-semibold text-ink-body">
              <CalendarDays size={16} className="text-ink-muted" />
              {formatDateLong(today())}
            </div>
          )}
          <AlertsBell />
          <button
            type="button"
            aria-label="تحديث البيانات"
            title="تحديث البيانات"
            onClick={bumpData}
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface text-ink-muted transition-colors hover:text-primary-700"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
