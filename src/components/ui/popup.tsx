import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './button';

export function Popup({
  open,
  onClose,
  title,
  children,
  onConfirm,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  danger,
  loading,
  width = 480,
  confirmDisabled,
  confirmTestId,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  onConfirm?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  width?: number;
  confirmDisabled?: boolean;
  confirmTestId?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2350]/35 p-4 animate-fade" onMouseDown={onClose}>
      <div
        className="max-h-[90vh] overflow-y-auto rounded-popup bg-surface shadow-popup animate-popup"
        style={{ width }}
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h3 className="text-base font-bold text-ink-strong">{title}</h3>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="text-ink-muted hover:text-ink-strong">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
        {(onConfirm || cancelLabel) && (
          <div className="flex justify-start gap-2 border-t border-line px-5 py-3.5">
            {onConfirm && (
              <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} disabled={confirmDisabled} data-testid={confirmTestId}>
                {confirmLabel}
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              {cancelLabel}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
