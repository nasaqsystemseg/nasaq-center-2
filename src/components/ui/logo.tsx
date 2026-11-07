import { useId } from 'react';

/** Rebuilt NASAQ wordmark (D-008 fallback: hand-built swoosh + bundled Arabic type). */
export function Logo({ variant = 'full', className = '' }: { variant?: 'full' | 'compact' | 'mark'; className?: string }) {
  const id = useId().replace(/:/g, '');
  if (variant === 'compact') {
    return (
      <div className={`flex flex-col items-center leading-none ${className}`} dir="rtl">
        <span className="text-[22px] font-extrabold tracking-tight text-primary-700">نسق</span>
        <span className="mt-0.5 text-[7px] font-semibold tracking-[0.35em] text-primary-700">NASAQ</span>
      </div>
    );
  }
  if (variant === 'mark') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-label="نسق">
        <circle cx="32" cy="32" r="30" fill="var(--color-primary-50)" />
        <path d="M14 40c8 6 28 6 36-2" fill="none" stroke="var(--color-primary-700)" strokeWidth="4" strokeLinecap="round" />
        <text x="32" y="38" textAnchor="middle" fontSize="26" fontWeight="800" fill="var(--color-primary-700)" fontFamily="IBM Plex Sans Arabic, Segoe UI, Tahoma">
          نسق
        </text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 300 150" className={className} aria-label="نسق سنتر — نظام إدارة السنتر التعليمي">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <text x="150" y="74" textAnchor="middle" fontSize="66" fontWeight="800" fill={`url(#g${id})`} fontFamily="IBM Plex Sans Arabic, Segoe UI, Tahoma">
        نسق
      </text>
      <path d="M55 82c22 16 74 20 124 10 22-4 44-12 62-22" fill="none" stroke="#2563EB" strokeWidth="5" strokeLinecap="round" opacity="0.95" />
      <path d="M88 86c20 8 52 10 80 6" fill="none" stroke="#60A5FA" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
      <g stroke="#1E3A8A" strokeWidth="2" strokeLinecap="round">
        <line x1="55" y1="102" x2="112" y2="102" />
        <line x1="188" y1="102" x2="245" y2="102" />
      </g>
      <text x="150" y="109" textAnchor="middle" fontSize="23" fontWeight="700" letterSpacing="7" fill="#1E3A8A" fontFamily="IBM Plex Sans Arabic, Segoe UI, Tahoma">
        سنتر
      </text>
      <text x="150" y="133" textAnchor="middle" fontSize="12" fontWeight="600" fill="#2563EB" fontFamily="IBM Plex Sans Arabic, Segoe UI, Tahoma">
        نظام إدارة السنتر التعليمي
      </text>
    </svg>
  );
}
