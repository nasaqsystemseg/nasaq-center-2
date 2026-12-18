import { invoke } from './api';
import { settingString } from '@/lib/settings';
import { useAppStore } from '@/store/app';
import { formatDateTime as sharedFormatDateTime, toLocalISO } from '@shared/domain/time';
import { zonedNow } from '@shared/domain/timezone';

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
  money?: boolean;
}

export interface ExportResult {
  canceled: boolean;
  path: string | null;
}

export function exportTable(input: {
  fileName: string;
  sheetName?: string;
  title?: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
}): Promise<ExportResult> {
  return invoke<ExportResult>('exports.table', input);
}

export function exportPdf(html: string, fileName: string, landscape = false): Promise<ExportResult> {
  return invoke<ExportResult>('exports.pdf', { html, fileName, landscape });
}

export function exportBarcodePdf(html: string, fileName: string): Promise<ExportResult> {
  return invoke<ExportResult>('exports.barcodePdf', { html, fileName });
}

export interface PrinterInfo {
  name: string;
  displayName: string;
  description: string;
  status: number;
  isDefault: boolean;
}

/** Printers installed on this computer, as the print dialog sees them. */
export function listPrinters(): Promise<PrinterInfo[]> {
  return invoke<PrinterInfo[]>('printers.list');
}

/** Sends the printable HTML to the real print dialog from the main process. */
export function printBarcodeCards(
  html: string,
  fileName = 'بطاقات-الطلاب',
  deviceName: string | null = null,
): Promise<{ printed: boolean; failureReason: string | null }> {
  return invoke<{ printed: boolean; failureReason: string | null }>('exports.print', { html, fileName, deviceName });
}

/** Prints a report through the main process (needs `reports.export`). */
export function printReport(
  html: string,
  fileName = 'تقرير',
  landscape = false,
  deviceName: string | null = null,
): Promise<{ printed: boolean; failureReason: string | null }> {
  return invoke<{ printed: boolean; failureReason: string | null }>('exports.printReport', {
    html,
    fileName,
    landscape,
    deviceName,
  });
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatExportMoney(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * A4-ready Arabic HTML used by the PDF exporter. Chromium shapes the Arabic
 * text; no PDF library touches the glyphs (decision A-1).
 */
export function buildTableHtml(input: {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
  totals?: { label: string; value: string }[];
}): string {
  // Center identity and formats come from settings, so every exported report
  // carries the same logo, school year, date and time format as the app.
  const logo = useAppStore.getState().bootstrap?.logoDataUrl ?? null;
  const centerName = settingString('center.name', 'نسق سنتر');
  const schoolYear = settingString('center.schoolYear', '');
  const zone = settingString('general.timezone', 'Africa/Cairo');
  const stamp = sharedFormatDateTime(toLocalISO(zonedNow(zone)), {
    dateFormat: settingString('general.dateFormat', 'YYYY/MM/DD'),
    timeFormat: settingString('general.timeFormat', '12h'),
  });
  const head = input.columns.map((c) => `<th>${escapeHtml(c.header)}</th>`).join('');
  const body =
    input.rows.length === 0
      ? `<tr><td colspan="${input.columns.length}" class="empty">لا توجد بيانات</td></tr>`
      : input.rows
          .map(
            (row) =>
              `<tr>${input.columns
                .map((c) => {
                  const value = row[c.key];
                  const text = c.money && typeof value === 'number' ? formatExportMoney(value) : value;
                  return `<td class="${c.money ? 'money' : ''}">${escapeHtml(text ?? '—')}</td>`;
                })
                .join('')}</tr>`,
          )
          .join('');
  const totals = input.totals?.length
    ? `<div class="totals">${input.totals
        .map((t) => `<div><span>${escapeHtml(t.label)}</span><strong>${escapeHtml(t.value)}</strong></div>`)
        .join('')}</div>`
    : '';
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8" />
    <style>
      @page { size: A4; margin: 10mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F2350; font-size: 10pt; }
      .head { display: flex; align-items: center; gap: 4mm; border-bottom: 0.4mm solid #2563EB; padding-bottom: 3mm; margin-bottom: 4mm; }
      .head .brand { height: 14mm; max-width: 32mm; object-fit: contain; }
      .head .titles { flex: 1; }
      h1 { font-size: 16pt; margin: 0 0 1mm; }
      .meta { color: #64748B; font-size: 8pt; }
      .sub { color: #64748B; font-size: 9pt; margin-bottom: 4mm; }
      table { width: 100%; border-collapse: collapse; }
      thead { display: table-header-group; }
      th { background: #2563EB; color: #fff; padding: 2mm; font-size: 9pt; text-align: right; }
      td { padding: 1.8mm 2mm; border-bottom: 0.2mm solid #E7EDF7; text-align: right; }
      td.money { font-variant-numeric: tabular-nums; text-align: left; direction: ltr; }
      tr:nth-child(even) td { background: #F7F9FD; }
      .empty { text-align: center; color: #64748B; padding: 8mm; }
      .totals { margin-top: 5mm; display: flex; gap: 4mm; flex-wrap: wrap; }
      .totals div { border: 0.2mm solid #D7E1F0; border-radius: 2mm; padding: 2mm 3mm; min-width: 40mm; }
      .totals span { display: block; color: #64748B; font-size: 8pt; }
      .totals strong { font-size: 12pt; }
      .footer { margin-top: 6mm; color: #94A3B8; font-size: 8pt; text-align: center; }
    </style></head><body>
      <div class="head">
        ${logo ? `<img class="brand" src="${logo}" alt="" />` : ''}
        <div class="titles">
          <h1>${escapeHtml(input.title)}</h1>
          <div class="meta">${escapeHtml(centerName)}${schoolYear ? ` — السنة الدراسية ${escapeHtml(schoolYear)}` : ''}</div>
        </div>
      </div>
      ${input.subtitle ? `<div class="sub">${escapeHtml(input.subtitle)}</div>` : ''}
      <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
      ${totals}
      <div class="footer">${escapeHtml(centerName)} — ${escapeHtml(stamp)}</div>
    </body></html>`;
}
