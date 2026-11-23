import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Barcode } from 'lucide-react';
import { useSettingBool } from '@/lib/settings';

export interface BigCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
  hint?: string;
  className?: string;
  /** `attendance.barcodeEnabled` OFF hides the icon; typing still works. */
  showBarcode?: boolean;
}

/** Large barcode/code field that keeps focus after Enter and every action. */
export const BigCodeInput = forwardRef<HTMLInputElement, BigCodeInputProps>(function BigCodeInput(
  { value, onChange, onSubmit, placeholder = 'اكتب كود الطالب أو امسحه...', disabled, error, autoFocus = true, hint, className = '', showBarcode = true },
  ref,
) {
  const inner = useRef<HTMLInputElement>(null);
  const hintsEnabled = useSettingBool('system.showHints', true);
  useImperativeHandle(ref, () => inner.current as HTMLInputElement);

  useEffect(() => {
    if (autoFocus && !disabled) {
      const timer = window.setTimeout(() => inner.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocus, disabled]);

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="relative">
        <span className="absolute start-3 top-1/2 -translate-y-1/2 text-primary-700">
          {showBarcode && <Barcode size={24} />}
        </span>
        <input
          ref={inner}
          value={value}
          disabled={disabled}
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/[^\dA-Za-z-]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
          className={`h-code w-full rounded-control border-2 bg-surface ${showBarcode ? 'ps-11' : 'px-3'} pe-3 text-center text-xl font-semibold tracking-wider text-ink-strong placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-faint focus:outline-none focus:ring-4 ${
            error ? 'border-danger focus:ring-danger/20' : 'border-primary-600 focus:ring-primary-600/15'
          } ${disabled ? 'opacity-60' : ''}`}
        />
      </div>
      {hint && hintsEnabled && <span className="text-center text-helper text-ink-muted">{hint}</span>}
    </div>
  );
});
