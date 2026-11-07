import { useEffect, useState } from 'react';
import { Popup } from '@/components/ui/popup';
import { Textarea } from '@/components/ui/input';

export function ReasonPopup({
  open,
  onClose,
  onConfirm,
  title,
  label = 'سبب الإلغاء',
  hint,
  confirmLabel = 'تأكيد الإلغاء',
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  title: string;
  label?: string;
  hint?: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={title}
      danger
      confirmLabel={confirmLabel}
      onConfirm={() => onConfirm(reason.trim())}
      confirmDisabled={reason.trim().length < 3}
      loading={loading}
    >
      <Textarea
        label={label}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="اكتب السبب بوضوح — إلزامي ويُسجَّل في سجل العمليات"
        autoFocus
      />
      {hint && <div className="mt-2 text-[11px] text-ink-muted">{hint}</div>}
      <div className="mt-2 text-[10px] text-ink-faint">السبب مطلوب (3 أحرف على الأقل) ولا يمكن التراجع عن الإلغاء.</div>
    </Popup>
  );
}
