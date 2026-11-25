import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Banner } from '@/components/ui/feedback';
import { Chip } from '@/components/ui/chip';
import { invoke, ApiError } from '@/services/api';
import { useAppStore } from '@/store/app';
import { errorText } from '@/lib/format';

type Field = 'name' | 'phone' | 'grade' | 'group' | 'notes' | 'registeredAt';
type Mapping = Partial<Record<Field, string>>;

interface Inspection {
  fileName: string;
  headers: string[];
  suggestedMapping: Mapping;
  totalRows: number;
}

interface PreviewRow {
  rowNumber: number;
  name: string;
  phone: string | null;
  phoneHidden: boolean;
  grade: string;
  group: string;
  notes: string;
  registeredAt: string | null;
  errors: { code: string; field: string }[];
}

interface Preview {
  fileName: string;
  headers: string[];
  mapping: Mapping;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: PreviewRow[];
}

const FIELD_LABELS: Record<Field, string> = {
  name: 'الاسم',
  phone: 'الموبايل',
  grade: 'الصف',
  group: 'المجموعة',
  notes: 'ملاحظات',
  registeredAt: 'تاريخ التسجيل',
};

const OPTIONAL_FIELDS: Field[] = ['phone', 'group', 'notes', 'registeredAt'];
const PREVIEW_LIMIT = 200;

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
 * Excel/CSV import (T-066). The renderer only reads the picked file's bytes;
 * parsing, matching and writing all happen in the main process.
 */
export function StudentImportDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const toast = useAppStore((s) => s.toast);
  const [fileName, setFileName] = useState('');
  const [data, setData] = useState('');
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setFileName('');
    setData('');
    setInspection(null);
    setMapping({});
    setPreview(null);
    setError(null);
    setLoading(false);
    setImporting(false);
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const payload = useMemo(() => (data ? { fileName, data, mapping } : null), [fileName, data, mapping]);

  const inspect = async (file: File) => {
    setError(null);
    setPreview(null);
    setLoading(true);
    try {
      const base64 = await fileToBase64(file);
      const result = await invoke<Inspection>('students.importInspect', { fileName: file.name, data: base64 });
      setFileName(file.name);
      setData(base64);
      setInspection(result);
      setMapping(result.suggestedMapping);
    } catch (err) {
      setError(errorText(err));
      setFileName('');
      setData('');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !payload || !mapping.name || !mapping.grade) {
      setPreview(null);
      return;
    }
    let alive = true;
    setLoading(true);
    invoke<Preview>('students.importPreview', payload)
      .then((result) => {
        if (!alive) return;
        setPreview(result);
        setError(null);
      })
      .catch((err: ApiError) => {
        if (alive) {
          setPreview(null);
          setError(errorText(err));
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, payload, mapping.name, mapping.grade]);

  const commit = async () => {
    if (!payload || !preview || preview.invalidRows > 0) return;
    setError(null);
    setImporting(true);
    try {
      const result = await invoke<{ imported: number; firstCode: number; lastCode: number }>('students.importCommit', payload);
      onImported(result.imported);
      toast('success', `تم استيراد ${result.imported} طالبًا (الأكواد ${result.firstCode} — ${result.lastCode})`);
      reset();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setImporting(false);
    }
  };

  const downloadTemplate = async () => {
    try {
      const result = await invoke<{ path: string }>('students.importTemplate');
      toast('success', `تم حفظ القالب في: ${result.path}`);
    } catch (err) {
      toast('error', errorText(err));
    }
  };

  const visibleRows = preview ? preview.rows.slice(0, PREVIEW_LIMIT) : [];
  const canImport = !!preview && preview.totalRows > 0 && preview.invalidRows === 0 && !loading && !importing;

  return (
    <Popup
      open={open}
      onClose={onClose}
      title="استيراد الطلاب من Excel"
      width={980}
      confirmLabel={preview ? `استيراد ${preview.validRows} طالب` : 'استيراد'}
      onConfirm={() => void commit()}
      confirmDisabled={!canImport}
      confirmTestId="students-import-commit"
      loading={importing}
    >
      <div className="flex flex-col gap-3" data-testid="students-import-dialog">
        <div className="flex flex-wrap items-center gap-2 rounded-[9px] bg-info-bg px-3 py-2 text-[11px] leading-5 text-primary-700">
          <span>
            الملفات المقبولة: xlsx أو csv بحد أقصى 5000 صف. الاستيراد كامل أو لا شيء: أي صف به خطأ يمنع الحفظ بالكامل.
          </span>
          <Button size="sm" variant="secondary" icon={<FileSpreadsheet size={14} />} onClick={() => void downloadTemplate()} data-testid="students-import-template">
            تنزيل القالب
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.csv"
            aria-label="ملف الاستيراد"
            data-testid="students-import-file"
            className="block w-full max-w-[420px] text-[11px] text-ink-muted file:me-3 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-[11px] file:text-ink-body"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void inspect(file);
            }}
          />
          <Button size="sm" variant="secondary" icon={<Upload size={14} />} onClick={() => inputRef.current?.click()} disabled={loading}>
            اختيار ملف
          </Button>
          {inspection && (
            <span className="text-[11px] text-ink-muted">
              {inspection.fileName} — {inspection.totalRows} صف
            </span>
          )}
        </div>

        {inspection && (
          <div className="grid grid-cols-2 gap-3 rounded-card border border-line p-3 md:grid-cols-3">
            {(Object.keys(FIELD_LABELS) as Field[]).map((field) => (
              <Select
                key={field}
                label={`${FIELD_LABELS[field]}${field === 'name' || field === 'grade' ? ' *' : ''}`}
                data-testid={`students-import-map-${field}`}
                value={mapping[field] ?? ''}
                onChange={(e) =>
                  setMapping((current) => {
                    const next = { ...current };
                    if (e.target.value) next[field] = e.target.value;
                    else delete next[field];
                    return next;
                  })
                }
                options={inspection.headers.map((header) => ({ value: header, label: header }))}
                placeholder={OPTIONAL_FIELDS.includes(field) ? 'بدون' : 'اختر العمود'}
              />
            ))}
          </div>
        )}

        {error && <Banner tone="danger">{error}</Banner>}

        {preview && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <Chip color={preview.invalidRows > 0 ? 'danger' : 'success'} size="sm">
              {preview.validRows} صف سليم
            </Chip>
            <Chip color={preview.invalidRows > 0 ? 'danger' : 'neutral'} size="sm">
              {preview.invalidRows} صف به أخطاء
            </Chip>
            <span className="text-ink-muted">إجمالي {preview.totalRows} صف</span>
          </div>
        )}

        {preview && (
          <div className="max-h-[42vh] overflow-auto rounded-card border border-line" data-testid="students-import-preview">
            <table className="w-full text-right text-[11px]">
              <thead className="sticky top-0 bg-neutral-bg text-ink-muted">
                <tr>
                  <th className="w-12 px-2 py-1.5">صف</th>
                  <th className="px-2 py-1.5">الاسم</th>
                  <th className="px-2 py-1.5">الموبايل</th>
                  <th className="px-2 py-1.5">الصف</th>
                  <th className="px-2 py-1.5">المجموعة</th>
                  <th className="px-2 py-1.5">تاريخ التسجيل</th>
                  <th className="px-2 py-1.5">الأخطاء</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    data-testid={`students-import-row-${row.rowNumber}`}
                    className={row.errors.length > 0 ? 'bg-danger-bg/40' : ''}
                  >
                    <td className="num px-2 py-1 text-ink-faint">{row.rowNumber}</td>
                    <td className="px-2 py-1 font-semibold text-ink-strong">{row.name || '—'}</td>
                    <td className="num px-2 py-1 text-ink-muted" dir="ltr">
                      {row.phone ?? (row.phoneHidden ? 'مخفي' : '—')}
                    </td>
                    <td className="px-2 py-1 text-ink-body">{row.grade || '—'}</td>
                    <td className="px-2 py-1 text-ink-body">{row.group || '—'}</td>
                    <td className="num px-2 py-1 text-ink-muted">{row.registeredAt ?? '—'}</td>
                    <td className="px-2 py-1">
                      {row.errors.length === 0 ? (
                        <span className="text-success">سليم</span>
                      ) : (
                        <span className="text-danger">
                          {row.errors.map((issue) => errorText(new ApiError(issue.code, issue.code))).join(' — ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.rows.length > PREVIEW_LIMIT && (
              <div className="border-t border-line px-3 py-2 text-[10px] text-ink-faint">
                تُعرض أول {PREVIEW_LIMIT} صف فقط — كل الصفوف تُفحص وتُستورد.
              </div>
            )}
          </div>
        )}

        {!inspection && !loading && (
          <div className="py-6 text-center text-[11px] text-ink-muted">
            اختر ملف Excel أو CSV، ويمكنك تنزيل القالب للبدء بالصيغة الصحيحة.
          </div>
        )}
      </div>
    </Popup>
  );
}
