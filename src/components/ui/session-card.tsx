import { Clock3, Users } from 'lucide-react';
import { ProgressRing } from './feedback';
import { Chip } from './chip';
import { formatTime12 } from '@shared/domain/time';

export interface SessionCardData {
  id: number;
  groupName: string;
  gradeName: string;
  gradeShort: string;
  date: string;
  startTime: string;
  endTime: string;
  status: 'upcoming' | 'running' | 'finished' | 'cancelled';
  kind: 'regular' | 'extra_linked' | 'extra_open';
  present: number;
  makeup: number;
  total: number;
  absent: number;
}

const STATUS_STYLES = {
  running: 'border-success bg-success-bg/60 shadow-[0_0_0_2px_var(--color-success-border)]',
  upcoming: 'border-line bg-surface',
  finished: 'border-line bg-surface opacity-70',
  cancelled: 'border-danger-border bg-danger-bg/50 opacity-75',
};

export function SessionCard({ session, selected, onClick }: { session: SessionCardData; selected?: boolean; onClick?: () => void }) {
  const percent = session.total > 0 ? ((session.present + session.makeup) / session.total) * 100 : 0;
  const ringColor =
    session.status === 'cancelled' ? 'var(--color-danger)' : session.status === 'finished' ? 'var(--color-text-muted)' : session.status === 'running' ? 'var(--color-success)' : 'var(--color-primary-600)';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex min-h-[132px] w-full flex-col justify-between rounded-card border p-4 text-right transition-all hover:shadow-panel ${STATUS_STYLES[session.status]} ${
        selected ? 'ring-2 ring-success ring-offset-1' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold text-ink-strong">{session.groupName}</div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
            <Users size={13} />
            {session.gradeName}
            <Chip size="sm" color={session.status === 'running' ? 'success' : 'primary'}>
              {session.gradeShort}
            </Chip>
          </div>
        </div>
        <div className="text-left">
          <div className="flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-ink-muted">
            <Clock3 size={12} />
            {formatTime12(session.startTime)} - {formatTime12(session.endTime)}
          </div>
          {session.status === 'running' && (
            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] font-bold text-success">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              شغالة دلوقت
            </div>
          )}
          {session.status === 'cancelled' && (
            <div className="mt-1">
              <Chip size="sm" color="danger">
                ملغية
              </Chip>
            </div>
          )}
          {session.kind !== 'regular' && (
            <div className="mt-1">
              <Chip size="sm" color="purple">
                {session.kind === 'extra_open' ? 'عشوائية' : 'إضافية'}
              </Chip>
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-end justify-between">
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <span>
            حضور <b className="num text-ink-strong">{session.present + session.makeup}</b> / <span className="num">{session.total}</span>
          </span>
          {session.makeup > 0 && <Chip size="sm" color="purple">{session.makeup} تعويض</Chip>}
        </div>
        <ProgressRing percent={percent} size={38} stroke={3.5} color={ringColor} />
      </div>
    </button>
  );
}
