import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Banner, Skeleton } from '@/components/ui/feedback';
import { Chip } from '@/components/ui/chip';
import { invoke, useQuery } from '@/services/api';
import { useAppStore } from '@/store/app';
import { errorText, formatDateTime } from '@/lib/format';

export interface ChangeLogRow {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  details_json: string | null;
  user_id: number | null;
  at: string;
  user_name?: string | null;
}

interface PreviewEntry {
  key: string;
  label: string;
  group: string;
  before: unknown;
  after: unknown;
  changed: boolean;
}

interface Preview {
  version: number;
  exportedAt: string | null;
  entries: PreviewEntry[];
  changed: number;
  unchanged: number;
}

const ACTION_LABELS: Record<string, string> = {
  'settings.update': 'تعديل إعداد',
  'settings.import': 'استيراد إعدادات',
  'settings.reset': 'إعادة ضبط الإعدادات',
};

export function formatSettingValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '(فارغ)';
  if (typeof value === 'boolean') return value ? 'مفعّل' : 'متوقف';
  if (Array.isArray(value)) return value.length === 0 ? '(فارغ)' : value.join('، ');
  return String(value);
}

function detailsOf(row: ChangeLogRow): Record<string, unknown> | null {
  if (!row.details_json) return null;
  try {
    const parsed = JSON.parse(row.details_json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function settingActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

/** One readable line for a settings log row (used by the card and the popup). */
export function describeChange(row: ChangeLogRow): string {
  const details = detailsOf(row);
  if (row.action === 'settings.update' && details) {
    const label = String(details.label ?? details.key ?? 'إعداد');
    return `${label}: من ${formatSettingValue(details.before)} إلى ${formatSettingValue(details.after)}`;
  }
  if (row.action === 'settings.import' && details) {
    const count = Array.isArray(details.changed) ? details.changed.length : 0;
    return `تطبيق ${count} إعداد من الملف «${String(details.fileName ?? '')}»`;
  }
  if (row.action === 'settings.reset') return 'أُعيدت كل الإعدادات إلى القيم الافتراضية';
  return settingActionLabel(row.action);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });
}

/**
 * Settings import (T-114): the renderer reads the picked file's bytes, main
 * validates the whole file and returns a before/after preview, and nothing is
 * written until the admin confirms with their password.
 */
export function SettingsImportDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (changed: string[]) => void;
}) {
  const toast = useAppStore((s) => s.toast);
  const [fileName, setFileName] = useState('');
  const [data, setData] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [applying, setApplying] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) return;
    setFileName('');
    setData('');
    setPreview(null);
    setPassword('');
    setError(null);
    setReading(false);
    setApplying(false);
    if (inputRef.current) inputRef.current.value = '';
  }, [open]);

  const inspect = async (file: File) => {
    setError(null);
    setPreview(null);
    setReading(true);
    try {
      const base64 = await fileToBase64(file);
      const result = await invoke<Preview>('settings.importPreview', { fileName: file.name, data: base64 });
      setFileName(file.name);
      setData(base64);
      setPreview(result);
      if (result.changed === 0) setError('ملف الإعدادات مطابق للإعدادات الحالية — لا يوجد ما يُطبَّق');
    } catch (err) {
      setFileName('');
      setData('');
      setError(errorText(err));
    } finally {
      setReading(false);
    }
  };

  const apply = async () => {
    if (!preview || !data || preview.changed === 0) return;
    setError(null);
    setApplying(true);
    try {
      const result = await invoke<{ changed: string[] }>('settings.importCommit', { fileName, data, password });
      toast('success', `تم تطبيق ${result.changed.length} إعداد من الملف`);
      onImported(result.changed);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setApplying(false);
    }
  };

  const canApply = !!preview && preview.changed > 0 && password.length > 0 && !reading && !applying;

  return (
    <Popup
      open={open}
      onClose={onClose}
      title="استيراد الإعدادات"
      width={760}
      confirmLabel={preview && preview.changed > 0 ? `تطبيق ${preview.changed} إعداد` : 'تطبيق'}
      onConfirm={() => void apply()}
      confirmDisabled={!canApply}
      confirmTestId="settings-import-commit"
      loading={applying}
    >
      <div className="flex flex-col gap-3" data-testid="settings-import-dialog">
        <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
          اختر ملفًا صادرًا من «تصدير الإعدادات» في نسق سنتر. تُراجع الفروق قبل التطبيق، ويُطبَّق الملف بالكامل أو لا شيء،
          وتُسجَّل العملية في سجل التغييرات باسم الأدمن.
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            aria-label="ملف الإعدادات"
            data-testid="settings-import-file"
            className="block w-full max-w-[420px] text-[11px] text-ink-muted file:me-3 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-[11px] file:text-ink-body"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void inspect(file);
            }}
          />
          <Button size="sm" variant="secondary" icon={<Upload size={14} />} onClick={() => inputRef.current?.click()} disabled={reading}>
            اختيار ملف
          </Button>
          {fileName && <span className="text-[11px] text-ink-muted">{fileName}</span>}
        </div>

        {error && <Banner tone={preview && preview.changed === 0 ? 'info' : 'danger'}>{error}</Banner>}
        {reading && <Skeleton className="h-24" />}

        {preview && preview.changed > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <Chip color="warning" size="sm">{preview.changed} إعداد سيتغير</Chip>
              <Chip color="neutral" size="sm">{preview.unchanged} بدون تغيير</Chip>
              {preview.exportedAt && <span className="text-ink-muted">تاريخ التصدير: {formatDateTime(preview.exportedAt)}</span>}
            </div>
            <div className="max-h-[36vh] overflow-auto rounded-card border border-line" data-testid="settings-import-preview">
              <table className="w-full text-right text-[11px]">
                <thead className="sticky top-0 bg-neutral-bg text-ink-muted">
                  <tr>
                    <th className="px-2 py-1.5">الإعداد</th>
                    <th className="px-2 py-1.5">القيمة الحالية</th>
                    <th className="px-2 py-1.5">القيمة الجديدة</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.entries
                    .filter((entry) => entry.changed)
                    .map((entry) => (
                      <tr key={entry.key} className="border-t border-line/60">
                        <td className="px-2 py-1 font-semibold text-ink-strong">{entry.label}</td>
                        <td className="px-2 py-1 text-ink-muted">{formatSettingValue(entry.before)}</td>
                        <td className="px-2 py-1 font-semibold text-primary-700">{formatSettingValue(entry.after)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <Input
              label="كلمة مرور الأدمن *"
              type="password"
              data-testid="settings-import-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint="مطلوبة لتأكيد تطبيق تغييرات الإعدادات"
              autoFocus
            />
          </>
        )}
      </div>
    </Popup>
  );
}

/** «عرض سجل التغييرات» — every settings write with its user and time. */
export function SettingsChangeLogPopup({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, loading } = useQuery<ChangeLogRow[]>('logs.list', { limit: 50, entity: 'settings' }, [open], open);
  const rows = data ?? [];

  return (
    <Popup open={open} onClose={onClose} title="سجل تغييرات الإعدادات" width={760} confirmLabel="إغلاق" onConfirm={onClose}>
      <div className="flex flex-col gap-2" data-testid="settings-changelog-list">
        {loading && <Skeleton className="h-32" />}
        {!loading && rows.length === 0 && (
          <div className="py-8 text-center text-[11px] text-ink-muted">لا توجد تغييرات مسجلة بعد.</div>
        )}
        {rows.map((row) => (
          <div key={row.id} className="flex items-start justify-between gap-3 rounded-[9px] border border-line px-3 py-2">
            <div>
              <div className="text-[11px] font-bold text-ink-strong">{settingActionLabel(row.action)}</div>
              <div className="text-[11px] text-ink-body">{describeChange(row)}</div>
            </div>
            <div className="shrink-0 text-left text-[10px] text-ink-muted">
              <div>{row.user_name ?? 'غير معروف'}</div>
              <div className="num">{formatDateTime(row.at)}</div>
            </div>
          </div>
        ))}
      </div>
    </Popup>
  );
}
