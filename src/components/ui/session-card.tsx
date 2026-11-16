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
      data-testid="session-card"
      onClick={onClick}
      className={`relative flex min-h-[148px] w-full flex-col justify-between rounded-card border p-4 text-right transition-all hover:shadow-panel ${STATUS_STYLES[session.status]} ${
        selected ? 'ring-1 ring-primary-600' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-ink-muted">
          <Clock3 size={13} />
          {formatTime12(session.startTime)} - {formatTime12(session.endTime)}
        </div>
        <div className="flex flex-col items-end gap-1">
          {session.status === 'running' && (
            <div className="flex items-center gap-1 text-[10px] font-bold text-success">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              شغالة دلوقت
            </div>
          )}
          {session.status === 'cancelled' && (
            <Chip size="sm" color="danger">
              ملغية
            </Chip>
          )}
          {session.kind !== 'regular' && (
            <Chip size="sm" color="purple">
              {session.kind === 'extra_open' ? 'عشوائية' : 'إضافية'}
            </Chip>
          )}
        </div>
      </div>
      <div className="text-center">
        <div className="truncate text-[15px] font-bold text-ink-strong">{session.groupName}</div>
        <div className="mt-0.5 text-[13px] text-ink-muted">
          {session.gradeName} · {session.gradeShort}
        </div>
      </div>
      <div className="mt-2 flex items-end justify-between">
        <div className="flex flex-col gap-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1">
            <Users size={13} />
            <b className="num text-[13px] text-ink-body">{session.total}</b> طالب
          </span>
          {session.makeup > 0 && (
            <Chip size="sm" color="purple">
              {session.makeup} تعويض
            </Chip>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="leading-tight">
            <div className="text-[16px] font-bold text-ink-strong">
              <span className="num">{session.present + session.makeup}</span> /{' '}
              <span className="num text-ink-muted">{session.total}</span>
            </div>
            <div className="text-[10px] text-ink-muted">حضور / إجمالي</div>
          </div>
          <ProgressRing percent={percent} size={50} stroke={6} color={ringColor} />
        </div>
      </div>
    </button>
  );
}
