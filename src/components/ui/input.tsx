import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { useSettingBool } from '@/lib/settings';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: ReactNode;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, error, icon, hint, className = '', id, ...rest }, ref) {
  const inputId = id ?? `in-${Math.random().toString(36).slice(2, 8)}`;
  const hintsEnabled = useSettingBool('system.showHints', true);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-xs font-semibold text-ink-body">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && <span className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted">{icon}</span>}
        <input
          ref={ref}
          id={inputId}
          className={`h-field w-full rounded-control border bg-surface px-3 ${icon ? 'pe-10' : ''} text-sm text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-primary-600/30 ${error ? 'border-danger' : 'border-line'} ${className}`}
          {...rest}
        />
      </div>
      {hint && hintsEnabled && !error && <span className="text-helper text-ink-muted">{hint}</span>}
      {error && <span className="text-helper text-danger">{error}</span>}
    </div>
  );
});

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  placeholder?: string;
  error?: string;
  compact?: boolean;
}

export function Select({ label, options, placeholder, error, compact, className = '', id, ...rest }: SelectProps) {
  const selectId = id ?? `sel-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label htmlFor={selectId} className="text-xs font-semibold text-ink-body">{label}</label>}
      <div className="relative">
        <select
          id={selectId}
          className={`w-full appearance-none rounded-control border bg-surface ps-3 pe-9 text-sm text-ink-strong focus:outline-none focus:ring-2 focus:ring-primary-600/30 ${compact ? 'h-9' : 'h-field'} ${error ? 'border-danger' : 'border-line'} ${className}`}
          {...rest}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
      </div>
      {error && <span className="text-helper text-danger">{error}</span>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  className = '',
  id,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }) {
  const areaId = id ?? `ta-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label htmlFor={areaId} className="text-xs font-semibold text-ink-body">{label}</label>}
      <textarea
        id={areaId}
        className={`min-h-24 w-full rounded-control border bg-surface p-3 text-sm text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-primary-600/30 ${error ? 'border-danger' : 'border-line'} ${className}`}
        {...rest}
      />
      {error && <span className="text-helper text-danger">{error}</span>}
    </div>
  );
}
