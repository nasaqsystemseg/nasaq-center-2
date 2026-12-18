import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/feedback';
import { invoke } from '@/services/api';
import { exportPdf, exportTable, printReport } from '@/services/export';
import { errorText, formatCode, formatDateShort, formatDateTime, monthLabel, percent, today } from '@/lib/format';
import { settingString } from '@/lib/settings';
import { useAppStore, usePerm } from '@/store/app';

type SheetMark = 'present' | 'absent' | 'late' | 'makeup';

interface GroupMonthSheet {
  group: { id: number; name: string; gradeName: string; days: string[]; startTime: string; endTime: string };
  month: string;
  monthLabel: string;
  sessions: { id: number; date: string; startTime: string; status: string }[];
  rows: {
    studentId: number;
    code: number;
    name: string;
    phone: string | null;
    marks: (SheetMark | null)[];
    present: number;
    absent: number;
    late: number;
    makeup: number;
    rate: number | null;
  }[];
}

const MARK_LABEL: Record<SheetMark, string> = {
  present: 'ح',
  absent: 'غ',
  late: 'ت',
  makeup: 'ع',
};

const MARK_STYLE: Record<SheetMark, string> = {
  present: 'bg-success-bg text-success',
  absent: 'bg-danger-bg text-danger',
  late: 'bg-warning-bg text-warning',
  makeup: 'bg-purple-bg text-purple',
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Monthly attendance sheet for one group: every session in the month as a
 * column, plus print, PDF and Excel export. The same rows feed all three so
 * the paper and the spreadsheet can never disagree.
 */
export function GroupSheetDialog({ group, onClose }: { group: { id: number; name: string } | null; onClose: () => void }) {
  const toast = useAppStore((s) => s.toast);
  const logoDataUrl = useAppStore((s) => s.bootstrap?.logoDataUrl ?? null);
  const canExport = usePerm('reports.export');
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [sheet, setSheet] = useState<GroupMonthSheet | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'print' | 'pdf' | 'excel' | null>(null);

  useEffect(() => {
    if (!group) {
      setSheet(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    void invoke<GroupMonthSheet>('groups.monthSheet', { id: group.id, month })
      .then((value) => {
        if (alive) setSheet(value);
      })
      .catch((err: unknown) => {
        if (alive) setError(errorText(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [group, month]);

  const rows = useMemo(
    () =>
      (sheet?.rows ?? []).map((row) => ({
        code: row.code,
        name: row.name,
        phone: row.phone ?? '',
        present: row.present,
        absent: row.absent,
        late: row.late,
        makeup: row.makeup,
        rate: row.rate == null ? '' : `${row.rate}%`,
      })),
    [sheet],
  );

  const buildHtml = () => {
    if (!sheet) return '';
    const centerName = settingString('center.name', 'نسق سنتر');
    const schoolYear = settingString('center.schoolYear', '');
    const stamp = formatDateTime(new Date().toISOString());
    const head = sheet.sessions.map((s) => `<th>${escapeHtml(s.date.slice(5))}</th>`).join('');
    const body =
      sheet.rows.length === 0
        ? `<tr><td class="empty" colspan="${sheet.sessions.length + 5}">لا يوجد طلاب أو حصص في هذا الشهر</td></tr>`
        : sheet.rows
            .map(
              (row) => `<tr>
                <td>${escapeHtml(row.code)}</td>
                <td>${escapeHtml(row.name)}</td>
                ${row.marks.map((m) => `<td class="mark ${m ?? ''}">${m ? MARK_LABEL[m] : '—'}</td>`).join('')}
                <td>${row.present}</td>
                <td>${row.absent}</td>
                <td>${row.rate == null ? '—' : `${row.rate}%`}</td>
              </tr>`,
            )
            .join('');
    return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8" />
      <style>
        @page { size: A4 landscape; margin: 8mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F2350; font-size: 8.5pt; }
        .head { display: flex; align-items: center; gap: 4mm; border-bottom: 0.4mm solid #2563EB; padding-bottom: 2.5mm; margin-bottom: 3mm; }
        .head .brand { height: 12mm; max-width: 30mm; object-fit: contain; }
        h1 { font-size: 14pt; margin: 0 0 1mm; }
        .meta { color: #64748B; font-size: 8pt; }
        table { width: 100%; border-collapse: collapse; }
        thead { display: table-header-group; }
        th { background: #2563EB; color: #fff; padding: 1.4mm; font-size: 7.5pt; text-align: right; }
        td { padding: 1.2mm 1.4mm; border-bottom: 0.2mm solid #E7EDF7; text-align: right; }
        tr:nth-child(even) td { background: #F7F9FD; }
        td.mark { text-align: center; font-weight: bold; }
        td.present { color: #15803D; } td.absent { color: #B91C1C; } td.late { color: #B45309; } td.makeup { color: #6D28D9; }
        .empty { text-align: center; color: #64748B; padding: 6mm; }
        .legend { margin-top: 3mm; color: #64748B; font-size: 7.5pt; }
        .footer { margin-top: 4mm; color: #94A3B8; font-size: 7.5pt; text-align: center; }
      </style></head><body>
        <div class="head">
          ${logoDataUrl ? `<img class="brand" src="${logoDataUrl}" alt="" />` : ''}
          <div>
            <h1>كشف حضور ${escapeHtml(sheet.group.name)} — ${escapeHtml(sheet.monthLabel)}</h1>
            <div class="meta">${escapeHtml(centerName)}${schoolYear ? ` — السنة الدراسية ${escapeHtml(schoolYear)}` : ''} · ${escapeHtml(sheet.group.gradeName)} · ${sheet.sessions.length} حصة · ${sheet.rows.length} طالب</div>
          </div>
        </div>
        <table><thead><tr><th>الكود</th><th>الطالب</th>${head}<th>حضور</th><th>غياب</th><th>النسبة</th></tr></thead>
          <tbody>${body}</tbody></table>
        <div class="legend">ح = حاضر · غ = غائب · ت = متأخر · ع = تعويض — أول صف يحمل التواريخ (شهر/يوم) بترتيب الحصص.</div>
        <div class="footer">${escapeHtml(centerName)} — ${escapeHtml(stamp)}</div>
      </body></html>`;
  };

  const run = async (kind: 'print' | 'pdf' | 'excel') => {
    if (!sheet) return;
    setBusy(kind);
    try {
      if (kind === 'excel') {
        const result = await exportTable({
          fileName: `كشف-حضور-${sheet.group.name}-${month}`,
          sheetName: 'كشف الحضور',
          title: `كشف حضور ${sheet.group.name} — ${monthLabel(month)}`,
          subtitle: `${sheet.group.gradeName} · ${sheet.sessions.length} حصة · ${sheet.rows.length} طالب`,
          columns: [
            { header: 'الكود', key: 'code', width: 10 },
            { header: 'الطالب', key: 'name', width: 28 },
            { header: 'الموبايل', key: 'phone', width: 16 },
            { header: 'حضور', key: 'present', width: 10 },
            { header: 'غياب', key: 'absent', width: 10 },
            { header: 'تأخير', key: 'late', width: 10 },
            { header: 'تعويض', key: 'makeup', width: 10 },
            { header: 'النسبة', key: 'rate', width: 10 },
          ],
          rows,
        });
        if (!result.canceled) toast('success', 'تم حفظ ملف Excel');
      } else {
        const html = buildHtml();
        const fileName = `كشف-حضور-${sheet.group.name}-${month}`;
        if (kind === 'print') {
          const result = await printReport(html, fileName, true);
          if (!result.printed) toast('error', result.failureReason ? `تعذرت الطباعة: ${result.failureReason}` : 'تعذرت الطباعة');
        } else {
          const result = await exportPdf(html, fileName, true);
          if (!result.canceled) toast('success', 'تم حفظ ملف PDF');
        }
      }
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Popup
      open={group != null}
      onClose={onClose}
      title={group ? `كشف حضور ${group.name}` : 'كشف حضور المجموعة'}
      width={980}
      cancelLabel="إغلاق"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-44">
            <Input label="الشهر (YYYY-MM)" value={month} onChange={(e) => setMonth(e.target.value)} className="num" />
          </div>
          <span className="pb-2 text-[11px] text-ink-muted">{monthLabel(month)}</span>
          <div className="flex-1" />
          {canExport && (
            <>
              <Button size="sm" variant="secondary" icon={<Printer size={14} />} loading={busy === 'print'} onClick={() => void run('print')}>
                طباعة
              </Button>
              <Button size="sm" variant="secondary" icon={<FileText size={14} />} loading={busy === 'pdf'} onClick={() => void run('pdf')}>
                PDF
              </Button>
              <Button size="sm" variant="secondary" icon={<FileSpreadsheet size={14} />} loading={busy === 'excel'} onClick={() => void run('excel')}>
                Excel
              </Button>
            </>
          )}
        </div>

        {!canExport && (
          <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] text-primary-700">
            تحتاج صلاحية «تصدير التقارير» للطباعة أو التصدير. يمكنك مراجعة الكشف هنا.
          </div>
        )}
        {error && <div className="rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger">{error}</div>}
        {loading && <Skeleton className="h-56" />}

        {sheet && !loading && (
          <>
            <div className="text-[11px] text-ink-muted">
              {sheet.group.gradeName} · {sheet.sessions.length} حصة · {sheet.rows.length} طالب
            </div>
            <div className="max-h-[420px] overflow-auto rounded-[9px] border border-line">
              <table className="w-full text-right text-[11px]">
                <thead className="sticky top-0 bg-tablehead text-[10px] text-ink-muted">
                  <tr className="h-9">
                    <th className="px-2 font-semibold">الكود</th>
                    <th className="px-2 font-semibold">الطالب</th>
                    {sheet.sessions.map((s) => (
                      <th key={s.id} className="num px-1 text-center font-semibold" title={s.date}>
                        {formatDateShort(s.date).slice(0, 5)}
                      </th>
                    ))}
                    <th className="px-2 text-center font-semibold">حضور</th>
                    <th className="px-2 text-center font-semibold">غياب</th>
                    <th className="px-2 text-center font-semibold">النسبة</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.map((row) => (
                    <tr key={row.studentId} className="h-9 border-b border-line/50">
                      <td className="num px-2 text-ink-muted">{formatCode(row.code)}</td>
                      <td className="px-2 font-semibold text-ink-strong">{row.name}</td>
                      {row.marks.map((mark, index) => (
                        <td key={index} className="px-1 text-center">
                          {mark ? (
                            <span className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${MARK_STYLE[mark]}`}>
                              {MARK_LABEL[mark]}
                            </span>
                          ) : (
                            <span className="text-ink-faint">—</span>
                          )}
                        </td>
                      ))}
                      <td className="num px-2 text-center">{row.present}</td>
                      <td className="num px-2 text-center">{row.absent}</td>
                      <td className="num px-2 text-center">{percent(row.rate)}</td>
                    </tr>
                  ))}
                  {sheet.rows.length === 0 && (
                    <tr>
                      <td colSpan={sheet.sessions.length + 5} className="py-6 text-center text-ink-muted">
                        لا يوجد طلاب أو حصص في هذا الشهر
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-ink-muted">ح = حاضر · غ = غائب · ت = متأخر · ع = تعويض</div>
          </>
        )}
      </div>
    </Popup>
  );
}
