import { useEffect, useMemo, useRef, useState } from 'react';
import { Barcode as BarcodeIcon, FileText, LayoutGrid, List, Printer, Search, UserRound } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Checkbox, Radio } from '@/components/ui/toggle';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Barcode, barcodeDataUrl } from '@/components/ui/barcode';
import { Logo } from '@/components/ui/logo';
import { useQuery, invoke } from '@/services/api';
import { exportBarcodePdf, listPrinters, printBarcodeCards, type PrinterInfo } from '@/services/export';
import { errorText, formatCode, today } from '@/lib/format';
import { useAppStore } from '@/store/app';
import type { Grade, Group, StudentListItem } from '@shared/types';

type BarcodeType = 'code128' | 'qrcode';
type CardSize = 'small' | 'medium' | 'large';

const CARD_SIZES: Record<CardSize, { label: string; width: number; height: number }> = {
  small: { label: 'بطاقة صغيرة (86 × 54 mm)', width: 86, height: 54 },
  medium: { label: 'بطاقة متوسطة (100 × 65 mm)', width: 100, height: 65 },
  large: { label: 'بطاقة كبيرة (120 × 80 mm)', width: 120, height: 80 },
};

/** A4 with the 8mm print margins; used to fit the chosen card and columns. */
const PRINTABLE_WIDTH_MM = 194;
const SAVED_PRINTER_KEY = 'nasaq.print.printer';
/** Printing every matching student in one job; above this the page count stops. */
const PRINT_CAP = 2000;

export function BarcodeScreen() {
  const toast = useAppStore((s) => s.toast);
  const settings = useAppStore((s) => s.bootstrap?.settings ?? {});
  const logo = useAppStore((s) => s.bootstrap?.logoDataUrl ?? null);
  const [gradeId, setGradeId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('code');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [columns, setColumns] = useState(3);
  const [cardSize, setCardSize] = useState<CardSize>('small');
  const [barcodeType, setBarcodeType] = useState<BarcodeType>('code128');
  const [showName, setShowName] = useState(true);
  const [showCode, setShowCode] = useState(true);
  const [showLogo, setShowLogo] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 24;
  const printRef = useRef<HTMLDivElement>(null);

  const { data: grades } = useQuery<Grade[]>('grades.list');
  const { data: groups } = useQuery<Group[]>('groups.list', { includeArchived: false });

  const payload = useMemo(
    () => ({
      q: search.trim() || undefined,
      gradeId: gradeId ? Number(gradeId) : undefined,
      groupId: groupId ? Number(groupId) : undefined,
      status: 'active',
      page,
      pageSize,
      sort,
      direction: 'asc',
    }),
    [search, gradeId, groupId, page, sort],
  );

  const { data, loading } = useQuery<{ items: StudentListItem[]; total: number }>('students.list', payload, [payload]);
  const rows = data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));

  useEffect(() => {
    setPage(1);
  }, [gradeId, groupId, search, sort]);

  const [pdfBusy, setPdfBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [printersLoading, setPrintersLoading] = useState(true);
  const [printerTick, setPrinterTick] = useState(0);
  const [printer, setPrinter] = useState(() => window.localStorage.getItem(SAVED_PRINTER_KEY) ?? '');

  // Read the printers the computer already has (Windows spooler) so the user
  // picks the right device instead of guessing inside the system dialog.
  useEffect(() => {
    let alive = true;
    setPrintersLoading(true);
    listPrinters()
      .then((list) => {
        if (!alive) return;
        setPrinters(list);
        // A saved printer that was uninstalled falls back to the default.
        setPrinter((current) => (current && !list.some((p) => p.name === current) ? '' : current));
      })
      .catch(() => {
        if (alive) setPrinters([]);
      })
      .finally(() => {
        if (alive) setPrintersLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [printerTick]);

  useEffect(() => {
    window.localStorage.setItem(SAVED_PRINTER_KEY, printer);
  }, [printer]);

  const printerOptions = useMemo(
    () => printers.map((p) => ({ value: p.name, label: `${p.displayName}${p.isDefault ? ' — الافتراضية' : ''}` })),
    [printers],
  );
  const defaultPrinterLabel = printers.find((p) => p.isDefault)?.displayName ?? null;

  /**
   * Everything the current filter matches, not only the visible page: the
   * print and PDF buttons used to send the 24 cards on screen.
   */
  const collectForPrint = async (): Promise<StudentListItem[] | null> => {
    if (rows.length === 0) {
      toast('warning', 'لا يوجد طلاب لطباعة كروت لهم');
      return null;
    }
    const query = {
      q: search.trim() || undefined,
      gradeId: gradeId ? Number(gradeId) : undefined,
      groupId: groupId ? Number(groupId) : undefined,
      status: 'active',
      sort,
      direction: 'asc',
    };
    const all: StudentListItem[] = [];
    for (let pageNo = 1; all.length < PRINT_CAP; pageNo += 1) {
      const result = await invoke<{ items: StudentListItem[]; total: number }>('students.list', {
        ...query,
        page: pageNo,
        pageSize: 200,
      });
      all.push(...result.items);
      if (result.items.length < 200 || all.length >= result.total) break;
    }
    if (all.length > PRINT_CAP) {
      toast('warning', `العدد أكبر من الحد: ستُطبع أول ${PRINT_CAP} بطاقة`);
    }
    return all.slice(0, PRINT_CAP);
  };

  const printFailure = (printed: boolean, failureReason: string | null, count: number) => {
    if (printed) {
      toast('success', `تم إرسال ${count} بطاقة إلى الطابعة`);
      return;
    }
    if (!failureReason || /cancel/i.test(failureReason)) {
      toast('info', 'أُلغيت الطباعة');
      return;
    }
    toast('warning', `لم تتم الطباعة: ${failureReason}`);
  };

  const buildCardsHtml = (items: StudentListItem[]): string => {
    const centerName = String(settings['center.name'] ?? 'نسق سنتر');
    const cards = items
      .map((student) => {
        const image = barcodeDataUrl(student.code, barcodeType, barcodeType === 'qrcode' ? 0 : 10, 2);
        return `<div class="card">
          ${showLogo ? (logo ? `<img class="logo-img" src="${logo}" alt="" />` : `<div class="logo">${escapeHtml(centerName)}</div>`) : ''}
          <div class="head">
            ${showName ? `<div class="name">${escapeHtml(student.name)}</div>` : ''}
            ${showCode ? `<div class="code">${formatCode(student.code)}</div>` : ''}
          </div>
          ${image ? `<img class="barcode" src="${image}" alt="${formatCode(student.code)}" />` : ''}
          ${showCode ? `<div class="under">${formatCode(student.code)}</div>` : ''}
        </div>`;
      })
      .join('');
    const size = CARD_SIZES[cardSize];
    // 4 columns of 86mm cards ran off the A4 edge, so the requested column
    // count is clamped to what the paper can hold.
    const maxColumns = Math.max(1, Math.floor((PRINTABLE_WIDTH_MM + 5) / (size.width + 5)));
    const columnsOnPaper = Math.min(columns, maxColumns);
    const barcodeHeight = cardSize === 'large' ? 18 : cardSize === 'medium' ? 16 : 14;
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8" />
      <style>
        @page { size: A4; margin: 8mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F2350; }
        .grid { display: grid; grid-template-columns: repeat(${columnsOnPaper}, minmax(0, 1fr)); gap: 5mm; }
        .card { border: 1px solid #D7E1F0; border-radius: 4mm; padding: 3mm; text-align: center; break-inside: avoid;
                width: 100%; max-width: ${size.width}mm; min-height: ${size.height}mm; margin: 0 auto;
                display: flex; flex-direction: column; justify-content: space-between; align-items: center; }
        .logo { font-size: 7pt; font-weight: 700; color: #2563EB; }
        .logo-img { max-height: 9mm; max-width: 70%; object-fit: contain; margin: 0 auto 1mm; }
        .name { font-size: 10pt; font-weight: 700; margin-top: 1mm; }
        .code { font-size: 8pt; color: #64748B; }
        .card img.barcode { height: ${barcodeHeight}mm; width: auto; max-width: 100%; object-fit: contain; }
        .under { font-size: 9pt; font-weight: 700; letter-spacing: 0.5px; }
      </style></head><body><div class="grid">${cards}</div></body></html>`;
    return html;
  };

  // Owner report 8: the real print dialog comes from the main process, so the
  // same HTML that is exported to PDF is what reaches the printer.
  const printCards = async () => {
    if (printBusy) return;
    setPrintBusy(true);
    try {
      const items = await collectForPrint();
      if (!items) return;
      const result = await printBarcodeCards(buildCardsHtml(items), 'بطاقات-الطلاب', printer || null);
      printFailure(result.printed, result.failureReason, items.length);
    } catch (error) {
      toast('error', errorText(error));
    } finally {
      setPrintBusy(false);
    }
  };

  const savePdf = async () => {
    setPdfBusy(true);
    try {
      const items = await collectForPrint();
      if (!items) return;
      const result = await exportBarcodePdf(buildCardsHtml(items), `بطاقات-الطلاب-${today()}.pdf`);
      if (!result.canceled) toast('success', 'تم حفظ ملف PDF');
    } catch (error) {
      toast('error', errorText(error));
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        subtitle="طباعة كروت الطلاب بالباركود أو QR"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<FileText size={16} />} onClick={() => void savePdf()} loading={pdfBusy}>
              تصدير PDF
            </Button>
            <Button icon={<Printer size={17} />} onClick={() => void printCards()} loading={printBusy}>
              طباعة
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[290px_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <Card className="p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[160px]">
                <Select
                  label="الصف (مطلوب)"
                  value={gradeId}
                  onChange={(e) => setGradeId(e.target.value)}
                  options={(grades ?? []).map((g) => ({ value: g.id, label: g.name }))}
                  placeholder="الكل"
                />
              </div>
              <div className="min-w-[160px]">
                <Select
                  label="المجموعة (اختياري)"
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  options={(groups ?? []).filter((g) => !gradeId || g.gradeId === Number(gradeId)).map((g) => ({ value: g.id, label: g.name }))}
                  placeholder="الكل"
                />
              </div>
              <div className="relative min-w-[240px] flex-1">
                <Search size={15} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث باسم الطالب أو الكود..."
                  className="h-field w-full rounded-control border border-line bg-surface pe-9 ps-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary-600/25"
                />
              </div>
              <div className="min-w-[130px]">
                <Select label="ترتيب حسب" compact value={sort} onChange={(e) => setSort(e.target.value)} options={[
                  { value: 'code', label: 'الكود' },
                  { value: 'name', label: 'الاسم' },
                ]} />
              </div>
            </div>
          </Card>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setView('grid')}
                aria-label="عرض شبكي"
                className={`flex h-8 w-8 items-center justify-center rounded-md border ${view === 'grid' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line text-ink-muted'}`}
              >
                <LayoutGrid size={15} />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                aria-label="عرض قائمة"
                className={`flex h-8 w-8 items-center justify-center rounded-md border ${view === 'list' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line text-ink-muted'}`}
              >
                <List size={15} />
              </button>
              <span className="text-[11px] text-ink-muted">عدد الطلاب: <b className="num text-ink-strong">{data?.total ?? 0}</b> طالب</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                لكل صفحة
                <select
                  value={pageSize}
                  onChange={() => undefined}
                  className="h-8 rounded border border-line bg-surface px-1 text-xs"
                >
                  <option value={24}>24</option>
                </select>
              </label>
            </div>
          </div>

          {loading && (
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[120px]" />)}
            </div>
          )}

          {!loading && rows.length === 0 && (
            <Card>
              <EmptyState title="لا يوجد طلاب" description="اختر الصف أو عدّل البحث لعرض كروت الطلاب" />
            </Card>
          )}

          {!loading && rows.length > 0 && view === 'grid' && (
            <div ref={printRef} className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              {rows.map((student) => (
                <Card key={student.id} className="flex flex-col items-center gap-1.5 p-3 text-center">
                  {showLogo &&
                    (logo ? (
                      <img src={logo} alt="شعار السنتر" className="h-7 max-w-[80%] object-contain" />
                    ) : (
                      <Logo variant="compact" />
                    ))}
                  <div className="flex w-full items-center justify-between gap-1">
                    {showName && <span className="min-w-0 flex-1 truncate text-right text-[11px] font-bold text-ink-strong">{student.name}</span>}
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-700">
                      <UserRound size={11} />
                    </span>
                  </div>
                  {showCode && <div className="num text-[9px] text-ink-muted">{formatCode(student.code)}</div>}
                  <Barcode
                    value={student.code}
                    bcid={barcodeType}
                    height={cardSize === 'large' ? 20 : cardSize === 'medium' ? 18 : 16}
                    scale={1.5}
                    className="mx-auto h-11 w-auto max-w-full"
                  />
                  <div className="text-[9px] text-ink-faint">{student.gradeName ?? ''}{student.groupName ? ` · ${student.groupName}` : ''}</div>
                </Card>
              ))}
            </div>
          )}

          {!loading && rows.length > 0 && view === 'list' && (
            <Card className="overflow-hidden">
              <table className="w-full text-right">
                <thead className="bg-tablehead">
                  <tr className="h-10 text-[12px] text-ink-muted">
                    <th className="px-3 font-semibold">الكود</th>
                    <th className="px-3 font-semibold">الطالب</th>
                    <th className="px-3 font-semibold">الصف</th>
                    <th className="px-3 font-semibold">المجموعة</th>
                    <th className="px-3 font-semibold">الباركود</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((student) => (
                    <tr key={student.id} className="h-12 border-b border-line/50 text-xs">
                      <td className="num px-3 text-ink-muted">{formatCode(student.code)}</td>
                      <td className="px-3 font-semibold text-ink-strong">{student.name}</td>
                      <td className="px-3 text-ink-muted">{student.gradeName ?? '—'}</td>
                      <td className="px-3 text-ink-muted">{student.groupName ?? '—'}</td>
                      <td className="px-3">
                        <Barcode value={student.code} bcid={barcodeType} height={8} scale={1.2} className="h-7 w-[150px] object-contain" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <Card className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="text-[11px] text-ink-muted">
              عرض {(page - 1) * pageSize + 1} - {Math.min(page * pageSize, data?.total ?? 0)} من {data?.total ?? 0} طالب
            </span>
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>السابق</Button>
              {Array.from({ length: Math.min(5, totalPages) }).map((_, i) => {
                const p = i + 1;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`h-7 min-w-7 rounded px-1 text-xs font-semibold ${p === page ? 'bg-primary-600 text-white' : 'border border-line text-ink-body'}`}
                  >
                    {p}
                  </button>
                );
              })}
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>التالي</Button>
            </div>
          </Card>

          <div className="flex items-center gap-1.5 text-[10px] text-success">
            <BarcodeIcon size={13} />
            الأكواد فريدة داخل كل صف وجاهزة للاستخدام
          </div>
        </div>

        <div className="order-first flex flex-col gap-3">
          <Card>
            <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink-strong">
                <Printer size={14} className="text-primary-700" />
                خيارات الطباعة
              </h3>
            </div>
            <div className="flex flex-col gap-3 p-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-ink-muted">
                  <span>الطابعة</span>
                  <button
                    type="button"
                    onClick={() => setPrinterTick((t) => t + 1)}
                    aria-label="تحديث قائمة الطابعات"
                    className="rounded px-1 text-[10px] font-semibold text-primary-700 hover:underline"
                  >
                    تحديث
                  </button>
                </div>
                <Select
                  compact
                  value={printer}
                  onChange={(e) => setPrinter(e.target.value)}
                  options={printerOptions}
                  placeholder={
                    printersLoading
                      ? 'جارٍ قراءة الطابعات...'
                      : defaultPrinterLabel
                        ? `الافتراضية (${defaultPrinterLabel})`
                        : 'الطابعة الافتراضية'
                  }
                />
                <div className="mt-1 text-[10px] text-ink-muted">
                  {printersLoading
                    ? 'جارٍ قراءة الطابعات المثبتة...'
                    : printers.length === 0
                      ? 'لا توجد طابعات مثبتة على هذا الجهاز. ستظهر نافذة الطباعة لاختيار طابعة عند الطباعة.'
                      : `عدد الطابعات المثبتة: ${printers.length}. تُطبع كل نتائج البحث، وليس الصفحة الظاهرة فقط.`}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold text-ink-muted">حجم الباركود</div>
                <div className="flex gap-2">
                  {(['small', 'medium', 'large'] as const).map((size) => (
                    <Radio key={size} name="barcode-size" checked={cardSize === size} onChange={() => setCardSize(size)} label={size === 'small' ? 'صغير' : size === 'medium' ? 'متوسط' : 'كبير'} />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold text-ink-muted">عدد الأعمدة في الصفحة</div>
                <Select compact value={columns} onChange={(e) => setColumns(Number(e.target.value))} options={[2, 3, 4].map((n) => ({ value: n, label: `${n} أعمدة` }))} />
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold text-ink-muted">إظهار المعلومات</div>
                <div className="flex flex-col gap-1.5">
                  <Checkbox checked={showName} onChange={setShowName} label={<span className="text-xs">إظهار اسم الطالب</span>} />
                  <Checkbox checked={showCode} onChange={setShowCode} label={<span className="text-xs">إظهار الكود</span>} />
                  <Checkbox checked={showLogo} onChange={setShowLogo} label={<span className="text-xs">إظهار الشعار</span>} />
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold text-ink-muted">حجم الكارت</div>
                <Select
                  compact
                  value={cardSize}
                  onChange={(e) => setCardSize(e.target.value as CardSize)}
                  options={Object.entries(CARD_SIZES).map(([key, value]) => ({ value: key, label: value.label }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold text-ink-muted">نوع الباركود</div>
                <div className="flex flex-col gap-1.5">
                  <Radio name="barcode-type" checked={barcodeType === 'code128'} onChange={() => setBarcodeType('code128')} label={<span className="text-xs">باركود (Code 128)</span>} />
                  <Radio name="barcode-type" checked={barcodeType === 'qrcode'} onChange={() => setBarcodeType('qrcode')} label={<span className="text-xs">QR Code</span>} />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-3">
            <div className="mb-2 text-[11px] font-bold text-ink-muted">معاينة الكارت</div>
            <div className="rounded-[10px] border border-line bg-surface p-3 text-center shadow-card">
              {showLogo && <div className="text-[10px] font-bold text-primary-700">{String(settings['center.name'] ?? 'نسق سنتر')}</div>}
              {showName && <div className="mt-1 text-sm font-extrabold text-ink-strong">{rows[0]?.name ?? 'أحمد محمد علي'}</div>}
              {showCode && <div className="num text-[10px] text-ink-muted">{rows[0]?.code ?? 1001}</div>}
              <div className="mt-2 flex justify-center">
                <Barcode value={rows[0]?.code ?? 1001} bcid={barcodeType} height={12} scale={2} />
              </div>
              {showCode && <div className="num mt-1 text-xs font-bold text-ink-strong">{rows[0]?.code ?? 1001}</div>}
            </div>
            <Button fullWidth className="mt-3" icon={<Printer size={16} />} onClick={() => void printCards()} loading={printBusy}>
              طباعة كارت كامل
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
}
