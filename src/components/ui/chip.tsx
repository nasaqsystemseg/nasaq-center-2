import type { ReactNode } from 'react';

type Color = 'success' | 'danger' | 'warning' | 'neutral' | 'primary' | 'purple' | 'info';
type Size = 'sm' | 'md';

const COLORS: Record<Color, string> = {
  success: 'bg-success-bg text-success border-success-border',
  danger: 'bg-danger-bg text-danger border-danger-border',
  warning: 'bg-warning-bg text-warning border-warning-border',
  neutral: 'bg-neutral-bg text-neutral border-neutral-border',
  primary: 'bg-primary-50 text-primary-700 border-primary-100',
  purple: 'bg-purple-bg text-purple border-purple-border',
  info: 'bg-info-bg text-info border-primary-100',
};

export function Chip({
  color = 'neutral',
  size = 'md',
  icon,
  children,
  className = '',
}: {
  color?: Color;
  size?: Size;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-chip border font-medium ${COLORS[color]} ${
        size === 'sm' ? 'h-[22px] px-1.5 text-[10px]' : 'h-6 px-2 text-[11px]'
      } ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}

export function PaymentChip({ state, size = 'md' }: { state: 'paid' | 'due' | 'late' | 'exempt' | 'not_due' | 'active' | 'cancelled'; size?: Size }) {
  const map = {
    paid: { color: 'success' as const, label: 'مدفوع' },
    due: { color: 'warning' as const, label: 'مستحق' },
    // Payment lateness, not attendance lateness (that chip lives on its own).
    late: { color: 'danger' as const, label: 'متأخر سداد' },
    exempt: { color: 'purple' as const, label: 'معفي' },
    // N-11: a student whose subscription has not started yet is never «مدفوع».
    not_due: { color: 'info' as const, label: 'غير مستحق بعد' },
    active: { color: 'success' as const, label: 'نشط' },
    cancelled: { color: 'danger' as const, label: 'ملغي' },
  };
  const item = map[state];
  return (
    <Chip color={item.color} size={size}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {item.label}
    </Chip>
  );
}
