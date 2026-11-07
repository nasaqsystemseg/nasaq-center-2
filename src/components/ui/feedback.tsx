import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Inbox } from 'lucide-react';

export function Banner({
  tone = 'info',
  icon,
  children,
  action,
  className = '',
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  icon?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const tones = {
    info: 'bg-info-bg text-primary-700 border-primary-100',
    warning: 'bg-warning-bg text-warning border-warning-border',
    danger: 'bg-danger-bg text-danger border-danger-border',
    success: 'bg-success-bg text-success border-success-border',
  };
  return (
    <div className={`flex items-center gap-2 rounded-control border px-3 py-2.5 text-xs font-medium ${tones[tone]} ${className}`}>
      {icon}
      <div className="flex-1">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-bg text-ink-faint">
        {icon ?? <Inbox size={26} />}
      </div>
      <div className="text-sm font-bold text-ink-body">{title}</div>
      {description && <div className="max-w-xs text-xs text-ink-muted">{description}</div>}
      {action}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-neutral-bg ${className}`} />;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-bg text-danger">
        <AlertTriangle size={22} />
      </div>
      <div className="text-sm font-semibold text-ink-body">{message}</div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="text-xs font-semibold text-primary-700 underline">
          إعادة المحاولة
        </button>
      )}
    </div>
  );
}

export function NoPermission() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-warning-bg text-warning">
        <Info size={24} />
      </div>
      <div className="text-base font-bold text-ink-body">لا توجد صلاحية</div>
      <div className="text-xs text-ink-muted">هذه الصفحة غير متاحة لحسابك. تواصل مع الأدمن.</div>
    </div>
  );
}

export function SuccessNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs font-medium text-success">
      <CheckCircle2 size={15} />
      {children}
    </div>
  );
}

export function ProgressRing({
  percent,
  size = 44,
  stroke = 4,
  color = 'var(--color-primary-600)',
  label,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  color?: string;
  label?: ReactNode;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" style={{ transform: 'rotate(-90deg) scaleX(1)' }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-border)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
        />
      </svg>
      <span className="absolute text-[10px] font-bold text-ink-strong">{label ?? `${Math.round(clamped)}%`}</span>
    </div>
  );
}

export function Stepper({ value, onChange, min = 1, max = 60 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="inline-flex h-10 items-center rounded-control border border-line bg-surface">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} className="h-full px-3 text-lg text-ink-muted hover:text-primary-700">
        −
      </button>
      <span className="min-w-8 text-center text-sm font-bold text-ink-strong">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} className="h-full px-3 text-lg text-ink-muted hover:text-primary-700">
        +
      </button>
    </div>
  );
}
