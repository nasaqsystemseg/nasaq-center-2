import { CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import { useAppStore } from '@/store/app';

const STYLES = {
  success: 'bg-success text-white',
  error: 'bg-danger text-white',
  info: 'bg-primary-700 text-white',
  warning: 'bg-warning text-white',
};

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
};

export function ToastHost() {
  const toasts = useAppStore((s) => s.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-12 z-[60] flex flex-col items-center gap-2">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.kind];
        return (
          <div
            key={toast.id}
            className={`flex items-center gap-2 rounded-control px-4 py-2.5 text-sm font-semibold shadow-panel animate-fade ${STYLES[toast.kind]}`}
          >
            <Icon size={17} />
            {toast.message}
          </div>
        );
      })}
    </div>
  );
}
