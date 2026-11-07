import { Delete } from 'lucide-react';

export interface KeypadProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  order?: 'calc' | 'asc';
  maxLength?: number;
  disabled?: boolean;
  className?: string;
}

const CALC = ['7', '8', '9', '4', '5', '6', '1', '2', '3'];
const ASC = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function Keypad({ value, onChange, onSubmit, order = 'calc', maxLength = 6, disabled, className = '' }: KeypadProps) {
  const keys = order === 'calc' ? CALC : ASC;
  const press = (key: string) => {
    if (disabled) return;
    if (value.length >= maxLength) return;
    onChange(value + key);
  };
  return (
    <div className={`grid grid-cols-3 gap-2 ${className}`} dir="ltr">
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          onClick={() => press(key)}
          className="h-keypad w-keypad rounded-key border border-line bg-surface text-xl font-semibold text-ink-strong shadow-card transition-colors hover:bg-primary-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600/40 disabled:opacity-40"
        >
          {key}
        </button>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(value.slice(0, -1))}
        aria-label="مسح"
        className="flex h-keypad w-keypad items-center justify-center rounded-key border border-danger-border bg-danger-bg text-danger transition-colors hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-danger/40 disabled:opacity-40"
      >
        <Delete size={22} />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => press('0')}
        className="h-keypad w-keypad rounded-key border border-line bg-surface text-xl font-semibold text-ink-strong shadow-card transition-colors hover:bg-primary-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600/40 disabled:opacity-40"
      >
        0
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onSubmit}
        aria-label="تأكيد"
        className="flex h-keypad w-keypad items-center justify-center rounded-key bg-gradient-to-l from-primary-700 to-primary-600 text-white shadow-card transition-colors hover:brightness-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600/40 disabled:opacity-40"
      >
        <span className="text-2xl leading-none">✓</span>
      </button>
    </div>
  );
}
