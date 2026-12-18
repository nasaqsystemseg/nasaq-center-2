import { useEffect, useMemo, useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import { Popup } from '@/components/ui/popup';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/feedback';
import { invoke } from '@/services/api';
import { exportPdf, printReport } from '@/services/export';
import { errorText, formatCode, formatDateShort, formatDateTime, formatMoney, monthLabel, percent, today } from '@/lib/format';
import { buildStudentReportHtml } from '@/lib/studentReport';
import { settingString } from '@/lib/settings';
import { useAppStore, usePerm } from '@/store/app';
import type { StudentDetail } from '@shared/types';

/**
 * Printable statement for one student: identity, payments, attendance and
 * scores for the chosen month. The data comes from `students.get`, so the main
 * process masks money and phone exactly as it does on every other screen.
 */
export function StudentReportDialog({ studentId, onClose }: { studentId: number | null; onClose: () => void }) {
  const toast = useAppStore((s) => s.toast);
  const logoDataUrl = useAppStore((s) => s.bootstrap?.logoDataUrl ?? null);
  const canExport = usePerm('reports.export');
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null);

  useEffect(() => {
    if (studentId == null) {
      setDetail(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    void invoke<StudentDetail>('students.get', { id: studentId })
      .then((value) => {
        if (alive) setDetail(value);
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
  }, [studentId]);

  const html = useMemo(() => {
    if (!detail) return '';
    return buildStudentReportHtml(detail, month, {
      centerName: settingString('center.name', 'نسق سنتر'),
      logoDataUrl,
      schoolYear: settingString('center.schoolYear', ''),
      stamp: formatDateTime(new Date().toISOString()),
    });
  }, [detail, month, logoDataUrl]);

  const run = async (kind: 'print' | 'pdf') => {
    if (!detail) return;
    setBusy(kind);
    try {
      const fileName = `كشف-حساب-${detail.name}-${month}`;
      if (kind === 'print') {
        const result = await printReport(html, fileName);
        if (!result.printed) toast('error', result.failureReason ? `تعذرت الطباعة: ${result.failureReason}` : 'تعذرت الطباعة');
      } else {
        const result = await exportPdf(html, fileName);
        if (!result.canceled) toast('success', 'تم حفظ ملف PDF');
      }
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const monthPayments = detail?.payments.filter((p) => (p.periodMonth ?? p.createdAt).slice(0, 7) === month) ?? [];
  const monthAttendance = detail?.attendance.filter((a) => a.date.slice(0, 7) === month) ?? [];
  const monthExams = detail?.exams.filter((e) => e.date.slice(0, 7) === month) ?? [];

  return (
    <Popup
      open={studentId != null}
      onClose={onClose}
      title={detail ? `كشف حساب ${detail.name}` : 'كشف حساب الطالب'}
      width={640}
      cancelLabel="إغلاق"
      confirmLabel="طباعة"
      onConfirm={() => void run('print')}
      confirmDisabled={!detail || !canExport}
      loading={busy === 'print'}
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 items-end gap-2">
          <Input label="الشهر (YYYY-MM)" value={month} onChange={(e) => setMonth(e.target.value)} placeholder="2026-01" className="num" />
          <div className="pb-2 text-[11px] text-ink-muted">{monthLabel(month)}</div>
        </div>

        {loading && <Skeleton className="h-40" />}
        {error && <div className="rounded-[9px] border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger">{error}</div>}

        {detail && (
          <>
            <div className="rounded-[10px] border border-line bg-surface p-3 text-xs leading-6 text-ink-body">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>الكود: <b className="num text-ink-strong">{formatCode(detail.code)}</b></span>
                <span>الصف: <b className="text-ink-strong">{detail.gradeName ?? '—'}</b></span>
                <span>المجموعة: <b className="text-ink-strong">{detail.groupName ?? '—'}</b></span>
                {detail.phone && <span>الموبايل: <b className="num text-ink-strong">{detail.phone}</b></span>}
                <span>التسجيل: <b className="num text-ink-strong">{formatDateShort(detail.registeredAt.slice(0, 10))}</b></span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-[9px] border border-line px-2 py-2">
                <div className="text-[10px] text-ink-muted">حضور الشهر</div>
                <div className="num text-sm font-bold text-ink-strong">{percent(detail.attendanceRate)}</div>
              </div>
              <div className="rounded-[9px] border border-line px-2 py-2">
                <div className="text-[10px] text-ink-muted">سجلات الشهر</div>
                <div className="num text-sm font-bold text-ink-strong">{monthAttendance.length}</div>
              </div>
              <div className="rounded-[9px] border border-line px-2 py-2">
                <div className="text-[10px] text-ink-muted">مدفوعات الشهر</div>
                <div className="num text-sm font-bold text-ink-strong">{monthPayments.length}</div>
              </div>
              <div className="rounded-[9px] border border-line px-2 py-2">
                <div className="text-[10px] text-ink-muted">درجات الشهر</div>
                <div className="num text-sm font-bold text-ink-strong">{monthExams.length}</div>
              </div>
            </div>

            {monthPayments.length > 0 && (
              <div className="text-[11px] text-ink-muted">
                إجمالي المدفوعات النشطة:{' '}
                <b className="num text-ink-body">
                  {formatMoney(monthPayments.filter((p) => p.status === 'active').reduce((sum, p) => sum + p.amountCents, 0))}
                </b>{' '}
                · المتبقي: <b className="num text-ink-body">{formatMoney(detail.payment.amountDueCents)}</b>
              </div>
            )}

            {!canExport && (
              <div className="rounded-[9px] bg-info-bg px-3 py-2 text-[11px] text-primary-700">
                تحتاج صلاحية «تصدير التقارير» لطباعة الكشف أو حفظه PDF.
              </div>
            )}
            {canExport && (
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" icon={<FileText size={14} />} loading={busy === 'pdf'} onClick={() => void run('pdf')}>
                  حفظ PDF
                </Button>
                <Button variant="secondary" size="sm" icon={<Printer size={14} />} onClick={() => void run('print')} loading={busy === 'print'}>
                  طباعة
                </Button>
                <span className="text-[10px] text-ink-muted">A4 · يشمل بيانات الطالب ومدفوعاته وحضوره ودرجاته لشهر {monthLabel(month)}</span>
              </div>
            )}
          </>
        )}
      </div>
    </Popup>
  );
}
