import type { DB } from '../db/connection';
import type { SettingsService } from './settings';
import { formatMoney } from '@shared/domain/money';
import { formatDateTime, monthLabel } from '@shared/domain/time';

interface ReceiptRow {
  id: number;
  receipt_no: number | null;
  student_id: number;
  student_name: string;
  student_code: number;
  grade_name: string | null;
  period_month: string | null;
  sessions_count: number | null;
  amount_cents: number;
  list_price_cents: number | null;
  ratio_bp: number | null;
  is_prorated: number | null;
  status: string;
  created_at: string;
  user_name: string | null;
  kind: string;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Builds the Arabic receipt HTML for one receipt number. Amounts are only
 * included when the caller holds `money_view`; the caller passes the result of
 * the permission check, never a renderer-supplied amount.
 */
export function paymentReceiptHtml(
  db: DB,
  settings: SettingsService,
  paymentId: number,
  showAmount: boolean,
  logoDataUrl: string | null = null,
): { html: string; fileName: string } {
  const seed = db
    .prepare(
      `SELECT p.receipt_no, p.student_id FROM payments p WHERE p.id=?`,
    )
    .get(paymentId) as { receipt_no: number | null; student_id: number } | undefined;
  if (!seed) throw new Error('NOT_FOUND:payment');

  const rows = (
    seed.receipt_no == null
      ? db
          .prepare(
            `SELECT p.id, p.receipt_no, p.student_id, s.name AS student_name, s.code AS student_code, g.name AS grade_name,
                    p.period_month, p.sessions_count, p.amount_cents, p.list_price_cents, p.ratio_bp, p.is_prorated,
                    p.status, p.created_at, u.display_name AS user_name, p.kind
             FROM payments p JOIN students s ON s.id=p.student_id LEFT JOIN grades g ON g.id=s.grade_id
             LEFT JOIN users u ON u.id=p.created_by WHERE p.id=?`,
          )
          .all(paymentId)
      : db
          .prepare(
            `SELECT p.id, p.receipt_no, p.student_id, s.name AS student_name, s.code AS student_code, g.name AS grade_name,
                    p.period_month, p.sessions_count, p.amount_cents, p.list_price_cents, p.ratio_bp, p.is_prorated,
                    p.status, p.created_at, u.display_name AS user_name, p.kind
             FROM payments p JOIN students s ON s.id=p.student_id LEFT JOIN grades g ON g.id=s.grade_id
             LEFT JOIN users u ON u.id=p.created_by WHERE p.receipt_no=? ORDER BY p.id`,
          )
          .all(seed.receipt_no)
  ) as ReceiptRow[];
  const first = rows[0];
  if (!first) throw new Error('NOT_FOUND:payment');

  const active = rows.filter((row) => row.status === 'active');
  const total = active.reduce((sum, row) => sum + row.amount_cents, 0);
  const months = active.map((row) => row.period_month).filter((m): m is string => !!m);
  const sessions = active.reduce((sum, row) => sum + (row.sessions_count ?? 0), 0);
  const center = settings.getString('center.name');
  const year = settings.getString('center.schoolYear');
  const receiptNo = first.receipt_no ?? first.id;
  const dateFormat = settings.getString('general.dateFormat');
  const timeFormat = settings.getString('general.timeFormat');
  const codeDigits = Math.max(1, Math.min(8, settings.getNumber('students.codeDigits')));
  const studentCode = String(first.student_code).padStart(codeDigits, '0');

  const details: string[] = [`<div class="row"><span>الطالب</span><b>${escapeHtml(first.student_name)}</b></div>`];
  details.push(`<div class="row"><span>كود الطالب</span><b class="num">${studentCode}</b></div>`);
  if (first.grade_name) details.push(`<div class="row"><span>الصف</span><b>${escapeHtml(first.grade_name)}</b></div>`);
  if (months.length > 0) details.push(`<div class="row"><span>الأشهر</span><b>${months.map(monthLabel).map(escapeHtml).join(' · ')}</b></div>`);
  // N-15: a prorated first month says so on the receipt.
  const prorated = active.find((row) => row.is_prorated === 1 && (row.ratio_bp ?? 10000) < 10000);
  if (prorated?.period_month) {
    const month = prorated.period_month;
    const [year, monthNumber] = month.split('-').map(Number);
    const lastDay = new Date(year ?? 1970, monthNumber ?? 1, 0).getDate();
    const percent = Math.round((prorated.ratio_bp ?? 10000) / 100);
    const adminNote = showAmount ? ` — السعر الكامل ${formatMoney(prorated.list_price_cents ?? 0)}` : '';
    details.push(
      `<div class="row"><span>الاشتراك</span><b>اشتراك جزئي — من 1/${String(monthNumber ?? 1).padStart(2, '0')} إلى ${lastDay}/${String(
        monthNumber ?? 1,
      ).padStart(2, '0')} (${percent}%)${escapeHtml(adminNote)}</b></div>`,
    );
  }
  if (sessions > 0) details.push(`<div class="row"><span>عدد الحصص</span><b class="num">${sessions}</b></div>`);
  details.push(
    `<div class="row"><span>التاريخ</span><b class="num">${formatDateTime(first.created_at, {
      dateFormat,
      timeFormat,
    })}</b></div>`,
  );
  if (first.user_name) details.push(`<div class="row"><span>المحصِّل</span><b>${escapeHtml(first.user_name)}</b></div>`);
  if (showAmount && prorated && (prorated.list_price_cents ?? 0) > 0) {
    const discount = Math.max(0, (prorated.list_price_cents ?? 0) - (prorated.ratio_bp != null ? Math.round(((prorated.list_price_cents ?? 0) * prorated.ratio_bp) / 10000) : 0));
    if (discount > 0) details.push(`<div class="row"><span>خصم الشهر الأول</span><b>${formatMoney(discount)}</b></div>`);
  }
  if (showAmount) details.push(`<div class="row total"><span>المبلغ</span><b>${formatMoney(total)}</b></div>`);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>إيصال دفع ${receiptNo}</title>
<style>
  @page { size: A5; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", "Tahoma", "Arial", sans-serif; color: #0F2350; }
  .card { border: 1px solid #D6DEEA; border-radius: 12px; padding: 20px 22px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2563EB; padding-bottom: 12px; margin-bottom: 14px; }
  h1 { font-size: 19px; margin: 0; }
  .logo { height: 46px; max-width: 120px; object-fit: contain; margin-bottom: 6px; }
  .muted { font-size: 11px; color: #64748B; margin-top: 4px; }
  .badge { background: #EFF6FF; color: #1D4ED8; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 700; }
  .row { display: flex; justify-content: space-between; gap: 16px; padding: 8px 0; border-bottom: 1px dashed #E2E8F0; font-size: 13px; }
  .row span { color: #64748B; }
  .row.total { border-bottom: none; margin-top: 6px; padding-top: 12px; border-top: 2px solid #2563EB; font-size: 16px; }
  .num { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: embed; }
  footer { margin-top: 18px; font-size: 10px; color: #94A3B8; text-align: center; }
</style>
</head>
<body>
  <div class="card">
    <header>
      <div>
        ${logoDataUrl ? `<img class="logo" src="${logoDataUrl}" alt="" />` : ''}
        <h1>${escapeHtml(center)}</h1>
        <div class="muted">إيصال دفع — السنة الدراسية ${escapeHtml(year)}</div>
      </div>
      <div class="badge num">إيصال #${receiptNo}</div>
    </header>
    ${details.join('\n    ')}
    <footer>هذا الإيصال صادر من نظام ${escapeHtml(center)} — احتفظ به للمراجعة.</footer>
  </div>
</body>
</html>`;

  return { html, fileName: `receipt-${receiptNo}.pdf` };
}
