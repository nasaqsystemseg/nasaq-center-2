import type { ReactNode } from 'react';

export interface TabItem {
  key: string;
  label: string;
  icon?: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
}

export function Tabs({
  items,
  value,
  onChange,
  variant = 'underline',
  className = '',
}: {
  items: TabItem[];
  value: string;
  onChange: (key: string) => void;
  variant?: 'underline' | 'pill';
  className?: string;
}) {
  if (variant === 'pill') {
    return (
      <div role="tablist" className={`inline-flex rounded-control bg-neutral-bg p-1 ${className}`}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={value === item.key}
            disabled={item.disabled}
            onClick={() => onChange(item.key)}
            className={`flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              value === item.key ? 'bg-surface text-primary-700 shadow-card' : 'text-ink-muted hover:text-ink-body'
            } disabled:opacity-40`}
          >
            {item.icon}
            {item.label}
            {item.badge}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div role="tablist" className={`flex items-stretch gap-1 border-b border-line ${className}`}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={value === item.key}
          disabled={item.disabled}
          onClick={() => onChange(item.key)}
          className={`relative flex min-w-[72px] flex-col items-center gap-1 px-3 py-2.5 text-xs font-semibold transition-colors ${
            value === item.key ? 'text-primary-700' : 'text-ink-muted hover:text-ink-body'
          } disabled:opacity-40`}
        >
          {item.icon}
          <span className="flex items-center gap-1">
            {item.label}
            {item.badge}
          </span>
          {value === item.key && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary-600" />}
        </button>
      ))}
    </div>
  );
}
