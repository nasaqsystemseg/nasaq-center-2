import type { StudentDetail } from '@shared/types';
import { monthLabel } from '@shared/domain/time';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatExportMoney(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface StudentReportContext {
  centerName: string;
  logoDataUrl?: string | null;
  schoolYear?: string;
  stamp?: string;
}

const STATUS_LABEL: Record<string, string> = {
  present: 'حاضر',
  absent: 'غائب',
  late: 'متأخر',
  regular: 'عادي',
  makeup: 'تعويض',
};

const EXAM_KIND_LABEL: Record<string, string> = {
  exam: 'امتحان',
  daily: 'متابعة يومية',
  weekly: 'تقييم أسبوعي',
};

const PAYMENT_STATE: Record<string, string> = {
  paid: 'مدفوع',
  due: 'مستحق',
  late: 'متأخر',
  exempt: 'معفي',
  not_due: 'غير مستحق بعد',
};

function rowsOrEmpty(text: string, colspan: number): string {
  return `<tr><td class="empty" colspan="${colspan}">${escapeHtml(text)}</td></tr>`;
}

/**
 * One printable A4 statement for a single student: identity, the month's
 * payments, attendance and scores. Built as plain Arabic HTML so Chromium
 * shapes the letters (decision A-1); no PDF library touches the glyphs.
 */
export function buildStudentReportHtml(
  detail: StudentDetail,
  month: string,
  context: StudentReportContext,
): string {
  const payments = detail.payments.filter((p) => (p.periodMonth ?? p.createdAt).slice(0, 7) === month);
  const activePayments = payments.filter((p) => p.status === 'active');
  const attendance = detail.attendance.filter((a) => a.date.slice(0, 7) === month);
  const exams = detail.exams.filter((e) => e.date.slice(0, 7) === month);
  const attended = attendance.filter((a) => a.status === 'present' || a.status === 'late').length;
  const absent = attendance.filter((a) => a.status === 'absent').length;
  const rate = attended + absent > 0 ? Math.round((attended * 1000) / (attended + absent)) / 10 : null;
  const paidCents = activePayments.reduce((sum, p) => sum + p.amountCents, 0);

  const paymentRows =
    payments.length === 0
      ? rowsOrEmpty('لا توجد حركات مالية في هذا الشهر', 5)
      : payments
          .map(
            (p) => `<tr>
              <td>${escapeHtml(p.createdAt.slice(0, 10))}</td>
              <td>${escapeHtml(p.kind === 'subscription' ? 'اشتراك' : 'مذكرة')}</td>
              <td>${escapeHtml(p.periodMonth ? monthLabel(p.periodMonth) : p.handoutName ?? '—')}</td>
              <td class="money">${p.status === 'active' ? formatExportMoney(p.amountCents) : 'ملغي'}</td>
              <td>${escapeHtml(p.status === 'active' ? 'نشط' : 'ملغي')}</td>
            </tr>`,
          )
          .join('');

  const attendanceRows =
    attendance.length === 0
      ? rowsOrEmpty('لا توجد سجلات حضور في هذا الشهر', 4)
      : attendance
          .map(
            (a) => `<tr>
              <td>${escapeHtml(a.date)}</td>
              <td>${escapeHtml(a.groupName ?? '—')}</td>
              <td>${escapeHtml(STATUS_LABEL[a.status] ?? a.status)}</td>
              <td>${escapeHtml(STATUS_LABEL[a.type] ?? a.type)}</td>
            </tr>`,
          )
          .join('');

  const examRows =
    exams.length === 0
      ? rowsOrEmpty('لا توجد درجات في هذا الشهر', 4)
      : exams
          .map(
            (e) => `<tr>
              <td>${escapeHtml(e.date)}</td>
              <td>${escapeHtml(e.name)}</td>
              <td>${escapeHtml(EXAM_KIND_LABEL[e.kind] ?? e.kind)}</td>
              <td class="money">${e.degree} / ${e.maxDegree} (${e.percent}%)</td>
            </tr>`,
          )
          .join('');

  const status = detail.status === 'active' ? 'نشط' : detail.status === 'paused' ? 'موقوف مؤقتًا' : 'مؤرشف';
  const identity = [
    ['الكود', detail.code],
    ['الصف', detail.gradeName ?? '—'],
    ['المجموعة', detail.groupName ?? '—'],
    ['الموبايل', detail.phone ?? '—'],
    ['تاريخ التسجيل', detail.registeredAt.slice(0, 10)],
    ['الحالة', status],
    ['حالة السداد', PAYMENT_STATE[detail.payment.state] ?? detail.payment.state],
    ['نسبة الإعفاء', detail.payment.exemptionPercent ? `${detail.payment.exemptionPercent}%` : '—'],
  ]
    .map(
      ([label, value]) =>
        `<div class="cell"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`,
    )
    .join('');

  const moneyCards = `
    <div class="card"><span>مدفوعات الشهر</span><strong>${formatExportMoney(paidCents)} ج.م</strong></div>
    <div class="card"><span>المتبقي المستحق</span><strong>${formatExportMoney(detail.payment.amountDueCents)} ج.م</strong></div>`;

  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8" />
    <style>
      @page { size: A4; margin: 10mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F2350; font-size: 9.5pt; }
      .head { display: flex; align-items: center; gap: 4mm; border-bottom: 0.4mm solid #2563EB; padding-bottom: 3mm; margin-bottom: 4mm; }
      .head .brand { height: 14mm; max-width: 32mm; object-fit: contain; }
      .head .titles { flex: 1; }
      h1 { font-size: 16pt; margin: 0 0 1mm; }
      h2 { font-size: 11pt; margin: 5mm 0 2mm; }
      .meta { color: #64748B; font-size: 8pt; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2mm; }
      .cell { border: 0.2mm solid #D7E1F0; border-radius: 2mm; padding: 1.6mm 2mm; }
      .cell span { display: block; color: #64748B; font-size: 7.5pt; margin-bottom: 0.6mm; }
      .cell strong { font-size: 9pt; }
      .cards { display: flex; gap: 3mm; margin-top: 3mm; }
      .card { border: 0.2mm solid #D7E1F0; border-radius: 2mm; padding: 2mm 3mm; min-width: 48mm; }
      .card span { display: block; color: #64748B; font-size: 7.5pt; }
      .card strong { font-size: 12pt; }
      table { width: 100%; border-collapse: collapse; margin-top: 2mm; }
      thead { display: table-header-group; }
      th { background: #2563EB; color: #fff; padding: 1.8mm; font-size: 8.5pt; text-align: right; }
      td { padding: 1.6mm 1.8mm; border-bottom: 0.2mm solid #E7EDF7; text-align: right; }
      td.money { font-variant-numeric: tabular-nums; text-align: left; direction: ltr; }
      tr:nth-child(even) td { background: #F7F9FD; }
      .empty { text-align: center; color: #64748B; padding: 6mm; }
      .footer { margin-top: 6mm; color: #94A3B8; font-size: 8pt; text-align: center; }
    </style></head><body>
      <div class="head">
        ${context.logoDataUrl ? `<img class="brand" src="${context.logoDataUrl}" alt="" />` : ''}
        <div class="titles">
          <h1>كشف حساب الطالب — ${escapeHtml(detail.name)}</h1>
          <div class="meta">${escapeHtml(context.centerName)}${context.schoolYear ? ` — السنة الدراسية ${escapeHtml(context.schoolYear)}` : ''} · ${escapeHtml(monthLabel(month))}</div>
        </div>
      </div>
      <div class="grid">${identity}</div>
      <div class="cards">
        <div class="card"><span>نسبة الحضور (${escapeHtml(monthLabel(month))})</span><strong>${rate == null ? '—' : `${rate}%`}</strong></div>
        <div class="card"><span>حاضر / غائب</span><strong>${attended} / ${absent}</strong></div>
        ${moneyCards}
      </div>
      <h2>الحركات المالية</h2>
      <table><thead><tr><th>التاريخ</th><th>النوع</th><th>الشهر / المذكرة</th><th>المبلغ (ج.م)</th><th>الحالة</th></tr></thead>
        <tbody>${paymentRows}</tbody></table>
      <h2>سجل الحضور</h2>
      <table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الحالة</th><th>النوع</th></tr></thead>
        <tbody>${attendanceRows}</tbody></table>
      <h2>الدرجات والمتابعات</h2>
      <table><thead><tr><th>التاريخ</th><th>العنوان</th><th>النوع</th><th>الدرجة</th></tr></thead>
        <tbody>${examRows}</tbody></table>
      <div class="footer">${escapeHtml(context.centerName)}${context.stamp ? ` — ${escapeHtml(context.stamp)}` : ''}</div>
    </body></html>`;
}
