import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  headerExtra?: ReactNode;
}

/** Slides from the right without dimming the rest of the screen (input stays usable). */
export function SidePanel({ open, onClose, title, subtitle, children, footer, width = 460, headerExtra }: SidePanelProps) {
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.style.setProperty('--panel-w', `${width}px`);
    return () => {
      root.style.removeProperty('--panel-w');
    };
  }, [open, width]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <aside
      className="fixed bottom-0 top-titlebar z-40 flex flex-col border-e border-line bg-surface shadow-panel animate-panel"
      style={{ width, insetInlineStart: 0 }}
      role="dialog"
      aria-modal="false"
    >
      <div className="flex items-start gap-2 border-b border-line px-4 py-4">
        <div className="min-w-0 flex-1 text-right">
          {title && <h2 className="truncate text-[20px] font-bold text-ink-strong">{title}</h2>}
          {subtitle && <div className="mt-0.5 text-xs text-ink-muted">{subtitle}</div>}
        </div>
        {headerExtra}
        <button type="button" onClick={onClose} aria-label="إغلاق" className="mt-1 text-ink-muted hover:text-ink-strong">
          <X size={18} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      {footer && <div className="border-t border-line p-3">{footer}</div>}
    </aside>
  );
}
