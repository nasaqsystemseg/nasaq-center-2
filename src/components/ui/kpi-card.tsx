import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Card } from './card';

const TONES = {
  success: { circle: 'bg-success-bg text-success', number: 'text-success' },
  purple: { circle: 'bg-purple-bg text-purple', number: 'text-purple' },
  danger: { circle: 'bg-danger-bg text-danger', number: 'text-danger' },
  warning: { circle: 'bg-warning-bg text-warning', number: 'text-warning' },
  primary: { circle: 'bg-primary-50 text-primary-700', number: 'text-primary-700' },
  neutral: { circle: 'bg-neutral-bg text-neutral', number: 'text-neutral' },
} as const;

export function KpiCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'primary',
  sparkline,
  linkLabel,
  onClick,
}: {
  title: string;
  value: ReactNode;
  subtitle?: ReactNode;
  icon: ReactNode;
  tone?: keyof typeof TONES;
  sparkline?: ReactNode;
  linkLabel?: string;
  onClick?: () => void;
}) {
  const style = TONES[tone];
  return (
    <Card
      className={`flex cursor-pointer flex-col justify-between p-4 transition-shadow hover:shadow-panel ${onClick ? '' : 'cursor-default'}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-card font-bold text-ink-strong">{title}</div>
          <div className={`mt-1 text-kpi font-extrabold leading-none num ${style.number}`}>{value}</div>
          {subtitle && <div className="mt-1 text-helper text-ink-muted">{subtitle}</div>}
        </div>
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${style.circle}`}>{icon}</div>
      </div>
      {sparkline && <div className="mt-2 h-8">{sparkline}</div>}
      {linkLabel && (
        <div className="mt-2 flex items-center justify-between border-t border-line/60 pt-2 text-[11px] font-semibold text-primary-700">
          <span>{linkLabel}</span>
          <ChevronLeft size={14} />
        </div>
      )}
    </Card>
  );
}

export function MiniStat({ label, value, tone = 'body' }: { label: string; value: ReactNode; tone?: 'body' | 'success' | 'danger' | 'warning' }) {
  const colors = { body: 'text-ink-strong', success: 'text-success', danger: 'text-danger', warning: 'text-warning' };
  return (
    <div className="text-center">
      <div className={`text-lg font-extrabold num ${colors[tone]}`}>{value}</div>
      <div className="mt-0.5 text-helper text-ink-muted">{label}</div>
    </div>
  );
}
