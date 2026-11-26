import { useRef, type ReactNode } from 'react';
import { Clock3 } from 'lucide-react';
import { formatTime12 } from '@shared/domain/time';

export interface TimeFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  icon?: ReactNode;
  'data-testid'?: string;
  id?: string;
}

/**
 * 12-hour Arabic time picker: the visible control always shows `10:00 ص`
 * (spec: Arabic 12h with ص/م, Latin digits) while the native time input keeps
 * keyboard entry and the OS picker.
 */
export function TimeField({ label, value, onChange, hint, error, icon, id, ...rest }: TimeFieldProps) {
  const testId = rest['data-testid'];
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = id ?? `time-${Math.random().toString(36).slice(2, 8)}`;

  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
        return;
      } catch {
        /* fall through to focus */
      }
    }
    input.focus();
  };

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-xs font-semibold text-ink-body">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={openPicker}
        className={`relative flex h-field w-full items-center justify-between gap-2 rounded-control border bg-surface ps-3 pe-3 text-sm text-ink-strong focus:outline-none focus:ring-2 focus:ring-primary-600/30 ${error ? 'border-danger' : 'border-line'}`}
      >
        <span className="num whitespace-nowrap">{value ? formatTime12(value) : '—'}</span>
        <span className="shrink-0 text-ink-muted">{icon ?? <Clock3 size={15} />}</span>
      </button>
      <input
        ref={inputRef}
        id={inputId}
        type="time"
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="sr-only"
      />
      {hint && !error && <span className="text-helper text-ink-muted">{hint}</span>}
      {error && <span className="text-helper text-danger">{error}</span>}
    </div>
  );
}
