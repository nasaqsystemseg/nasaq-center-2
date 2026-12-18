import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'purple' | 'success' | 'warning';
type Size = 'sm' | 'md' | 'lg' | 'xl' | 'icon';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-gradient-to-l from-primary-700 to-primary-600 text-white shadow-sm hover:brightness-105 active:brightness-95 disabled:bg-none disabled:bg-neutral-bg disabled:text-ink-faint',
  secondary:
    'bg-surface text-primary-700 border border-primary-600/60 hover:bg-primary-50 disabled:text-ink-faint disabled:border-line',
  danger: 'bg-danger-bg text-danger border border-danger-border hover:brightness-95',
  ghost: 'bg-transparent text-ink-body hover:bg-primary-50',
  purple: 'bg-purple-bg text-purple border border-purple-border hover:brightness-95',
  success: 'bg-success-bg text-success border border-success-border hover:brightness-95',
  warning: 'bg-warning-bg text-warning border border-warning-border hover:brightness-95',
};

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-control',
  md: 'h-10 px-4 text-sm gap-2 rounded-control',
  lg: 'h-12 px-5 text-sm gap-2 rounded-control',
  xl: 'h-[60px] px-6 text-base gap-2.5 rounded-control font-bold',
  icon: 'h-9 w-9 rounded-control justify-center',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  iconEnd?: ReactNode;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, iconEnd, fullWidth, className = '', children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600/40 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children != null && <span>{children}</span>}
      {iconEnd}
    </button>
  );
});
