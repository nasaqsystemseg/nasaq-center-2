import type { ReactNode } from 'react';

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: ReactNode;
  /** Required when the visible text lives outside this component. */
  ariaLabel?: string;
}) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 text-sm text-ink-body ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary-600' : 'bg-neutral-border'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'start-0.5' : 'start-[22px]'}`}
        />
      </button>
      {label}
    </label>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 text-sm text-ink-body ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-line text-primary-600 accent-[var(--color-primary-600)] focus:ring-primary-600/30"
      />
      {label}
    </label>
  );
}

export function Radio({ checked, onChange, label, name, disabled }: { checked: boolean; onChange: () => void; label?: ReactNode; name: string; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 text-sm text-ink-body ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="h-4 w-4 accent-[var(--color-primary-600)]"
      />
      {label}
    </label>
  );
}
