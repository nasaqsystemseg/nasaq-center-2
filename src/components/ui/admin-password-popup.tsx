import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAppStore } from '@/store/app';
import { Popup } from './popup';
import { Input } from './input';

/**
 * Global one-off admin password prompt. `invoke` opens it automatically when a
 * write is refused with `AFTER_HOURS`; screens use `askAdminPassword` directly
 * for the late-payment override.
 */
export function AdminPasswordPopup() {
  const prompt = useAppStore((s) => s.adminPrompt);
  const resolve = useAppStore((s) => s.resolveAdminPrompt);
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (prompt) setPassword('');
  }, [prompt]);

  if (!prompt) return null;

  const submit = () => {
    if (password.trim().length < 3) return;
    resolve(password);
  };

  return (
    <Popup
      open
      onClose={() => resolve(null)}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck size={17} className="text-primary-700" />
          {prompt.title}
        </span>
      }
      onConfirm={submit}
      confirmLabel="تأكيد"
      confirmDisabled={password.trim().length < 3}
      confirmTestId="admin-password-confirm"
      width={420}
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs leading-5 text-ink-muted">{prompt.description}</p>
        <Input
          type="password"
          label="كلمة مرور المدير"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          dir="ltr"
          data-testid="admin-password-input"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
        />
      </div>
    </Popup>
  );
}
