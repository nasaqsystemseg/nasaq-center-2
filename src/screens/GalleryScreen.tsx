import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Info,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardHeader, SectionTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip, PaymentChip } from '@/components/ui/chip';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Checkbox, Radio, Switch } from '@/components/ui/toggle';
import { Tabs } from '@/components/ui/tabs';
import { KpiCard, MiniStat } from '@/components/ui/kpi-card';
import { Banner, EmptyState, ErrorState, NoPermission, ProgressRing, Skeleton, Stepper, SuccessNote } from '@/components/ui/feedback';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Keypad } from '@/components/ui/keypad';
import { BigCodeInput } from '@/components/ui/big-code-input';
import { Barcode } from '@/components/ui/barcode';
import { Logo } from '@/components/ui/logo';
import { Popup } from '@/components/ui/popup';
import { SidePanel } from '@/components/ui/side-panel';
import { SessionCard, type SessionCardData } from '@/components/ui/session-card';
import { BarChartBox, DonutChart, LineChartBox, ScatterChartBox, Sparkline, TinyTrend } from '@/components/ui/charts';
import { useAppStore } from '@/store/app';

interface DemoRow {
  id: number;
  name: string;
  code: number;
  state: 'paid' | 'due' | 'late' | 'exempt';
}

const DEMO_ROWS: DemoRow[] = [
  { id: 1, name: 'أحمد محمد علي', code: 1001, state: 'paid' },
  { id: 2, name: 'محمود سامي حسن', code: 1002, state: 'due' },
  { id: 3, name: 'يوسف إبراهيم', code: 1003, state: 'late' },
  { id: 4, name: 'كريم عادل', code: 1004, state: 'exempt' },
];

const DEMO_SESSION: SessionCardData = {
  id: 1,
  groupName: 'مجموعة الأحد',
  gradeName: 'الصف الثالث الثانوي',
  gradeShort: 'ث ث',
  date: '2026-01-04',
  startTime: '16:00',
  endTime: '18:00',
  status: 'running',
  kind: 'regular',
  present: 18,
  makeup: 2,
  total: 24,
  absent: 4,
};

export function GalleryScreen() {
  const toast = useAppStore((s) => s.toast);
  const [switchOn, setSwitchOn] = useState(true);
  const [checked, setChecked] = useState(true);
  const [radio, setRadio] = useState('a');
  const [tab, setTab] = useState('one');
  const [pill, setPill] = useState('all');
  const [stepper, setStepper] = useState(3);
  const [code, setCode] = useState('');
  const [keypad, setKeypad] = useState('');
  const [popupOpen, setPopupOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [page, setPage] = useState(1);

  if (!import.meta.env.DEV) return <NoPermission />;

  const columns: Column<DemoRow>[] = [
    { key: 'code', header: 'الكود', width: '90px', render: (row) => <span className="num text-ink-muted">{row.code}</span> },
    { key: 'name', header: 'الطالب', render: (row) => <span className="font-semibold text-ink-strong">{row.name}</span> },
    { key: 'state', header: 'حالة الدفع', width: '120px', render: (row) => <PaymentChip state={row.state} /> },
    {
      key: 'actions',
      header: '',
      width: '70px',
      align: 'end',
      render: () => (
        <Button variant="ghost" size="icon" aria-label="حذف">
          <Trash2 size={15} />
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader subtitle="معرض مكونات الواجهة والحالات — متاح في وضع التطوير فقط" />

      <div className="flex flex-col gap-3">
        <Card className="p-4">
          <SectionTitle>الأزرار (Buttons)</SectionTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button>أساسي</Button>
            <Button variant="secondary">ثانوي</Button>
            <Button variant="danger">خطر</Button>
            <Button variant="ghost">شفاف</Button>
            <Button variant="purple">بنفسجي</Button>
            <Button variant="success">نجاح</Button>
            <Button variant="warning">تحذير</Button>
            <Button loading>جارٍ</Button>
            <Button disabled>معطل</Button>
            <Button icon={<Plus size={16} />}>إضافة</Button>
            <Button variant="secondary" iconEnd={<ArrowLeft size={15} />}>التالي</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Button size="sm">صغير</Button>
            <Button size="md">متوسط</Button>
            <Button size="lg">كبير</Button>
            <Button size="xl">كبير جدًا</Button>
            <Button size="icon" aria-label="بحث"><Search size={16} /></Button>
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle>الشرائح والحالات (Chips)</SectionTitle>
          <div className="flex flex-wrap items-center gap-2">
            {(['success', 'danger', 'warning', 'neutral', 'primary', 'purple', 'info'] as const).map((color) => (
              <Chip key={color} color={color}>{color}</Chip>
            ))}
            <Chip size="sm" color="primary">صغير</Chip>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {(['paid', 'due', 'late', 'exempt', 'active', 'cancelled'] as const).map((state) => (
              <PaymentChip key={state} state={state} />
            ))}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4">
            <SectionTitle>المدخلات (Inputs)</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <Input label="اسم الطالب" placeholder="اكتب الاسم" />
              <Input label="بحث" placeholder="ابحث..." icon={<Search size={15} />} />
              <Input label="حقل خطأ" defaultValue="قيمة غير صحيحة" error="هذا الحقل مطلوب" />
              <Input label="مع تلميح" hint="الكود من 4 أرقام" placeholder="1001" dir="ltr" className="text-center" />
              <Select
                label="الصف"
                options={[{ value: 1, label: 'الصف الأول' }, { value: 2, label: 'الصف الثاني' }]}
                placeholder="اختر الصف"
              />
              <Input label="معطل" disabled placeholder="غير متاح" />
            </div>
            <div className="mt-3">
              <Textarea label="ملاحظات" placeholder="اكتب ملاحظة..." rows={2} />
            </div>
          </Card>

          <Card className="p-4">
            <SectionTitle>المفاتيح (Toggles)</SectionTitle>
            <div className="flex flex-col gap-3">
              <Switch checked={switchOn} onChange={setSwitchOn} label="مفتاح تشغيل" />
              <Switch checked={false} onChange={() => undefined} label="مفتاح معطل" disabled />
              <Checkbox checked={checked} onChange={setChecked} label="خيار محدد" />
              <Checkbox checked={false} onChange={() => undefined} label="خيار معطل" disabled />
              <div className="flex gap-4">
                <Radio name="demo" checked={radio === 'a'} onChange={() => setRadio('a')} label="اختيار أ" />
                <Radio name="demo" checked={radio === 'b'} onChange={() => setRadio('b')} label="اختيار ب" />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <span className="text-xs text-ink-muted">Stepper</span>
              <Stepper value={stepper} onChange={setStepper} min={1} max={10} />
              <span className="num text-sm font-bold text-ink-strong">{stepper}</span>
            </div>
          </Card>
        </div>

        <Card className="p-4">
          <SectionTitle>التابات (Tabs)</SectionTitle>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { key: 'one', label: 'نظرة عامة', icon: <Users size={15} /> },
              { key: 'two', label: 'المالية', icon: <Wallet size={15} />, badge: <Chip size="sm" color="primary">3</Chip> },
              { key: 'three', label: 'معطل', icon: <Info size={15} />, disabled: true },
            ]}
          />
          <div className="mt-3">
            <Tabs
              variant="pill"
              value={pill}
              onChange={setPill}
              items={[
                { key: 'all', label: 'الكل' },
                { key: 'present', label: 'حضر' },
                { key: 'absent', label: 'غاب' },
              ]}
            />
          </div>
          <div className="mt-2 text-xs text-ink-muted">التاب النشط: {tab} · الفلتر: {pill}</div>
        </Card>

        <Card className="p-4">
          <SectionTitle>البطاقات والمؤشرات (Cards & KPIs)</SectionTitle>
          <div className="grid grid-cols-4 gap-3">
            <KpiCard title="إجمالي الطلاب" value="342" subtitle="طالب نشط" icon={<Users size={18} />} tone="primary" sparkline={<Sparkline values={[4, 6, 5, 9, 7, 11]} color="#2563EB" />} />
            <KpiCard title="حضور اليوم" value="286" subtitle="من 342" icon={<CalendarCheck size={18} />} tone="success" linkLabel="عرض" />
            <KpiCard title="إيراد الشهر" value="12,500 ج.م" subtitle="بدون مصروفات" icon={<Wallet size={18} />} tone="purple" />
            <KpiCard title="متأخرات" value="8" subtitle="طالب" icon={<AlertTriangle size={18} />} tone="danger" />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-3">
            <Card className="p-3"><MiniStat label="حضور" value={120} tone="success" /></Card>
            <Card className="p-3"><MiniStat label="غياب" value={8} tone="danger" /></Card>
            <Card className="p-3"><MiniStat label="تعويض" value={3} tone="warning" /></Card>
            <Card className="p-3"><MiniStat label="متبقي" value={12} tone="warning" /></Card>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4">
            <SectionTitle>التنبيهات (Banners)</SectionTitle>
            <div className="flex flex-col gap-2">
              <Banner tone="info" icon={<Info size={15} />}>رسالة معلوماتية للمستخدم.</Banner>
              <Banner tone="success" icon={<CheckCircle2 size={15} />}>تم الحفظ بنجاح.</Banner>
              <Banner tone="warning" icon={<AlertTriangle size={15} />}>هذا الإجراء يحتاج مراجعة.</Banner>
              <Banner tone="danger" icon={<AlertTriangle size={15} />}>لا يمكن التراجع عن هذا الإجراء.</Banner>
            </div>
            <div className="mt-3"><SuccessNote>تم تسجيل الحضور</SuccessNote></div>
          </Card>

          <Card className="p-4">
            <SectionTitle>الحالات (States)</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-control border border-line p-2"><Skeleton className="mb-2 h-3 w-2/3" /><Skeleton className="h-3 w-1/2" /></div>
              <div className="rounded-control border border-line p-2"><EmptyState title="لا توجد بيانات" description="لم يتم تسجيل أي عنصر بعد" /></div>
              <div className="rounded-control border border-line p-2"><ErrorState message="تعذر تحميل البيانات" onRetry={() => toast('info', 'إعادة المحاولة')} /></div>
              <div className="flex items-center justify-center rounded-control border border-line p-2">
                <ProgressRing percent={72} size={64} stroke={7} />
              </div>
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <CardHeader title="جدول البيانات (DataTable)" subtitle="ترقيم صفحات، تحميل، وحالة فارغة" action={<Button size="sm" icon={<Plus size={14} />}>إضافة</Button>} />
          <DataTable
            columns={columns}
            rows={DEMO_ROWS}
            rowKey={(row) => row.id}
            onRowClick={(row) => toast('info', `تم اختيار ${row.name}`)}
            pagination={{ page, pageSize: 20, total: 42, onPage: setPage }}
          />
        </Card>

        <div className="grid grid-cols-3 gap-3">
          <Card className="p-4">
            <SectionTitle>لوحة المفاتيح (Keypad)</SectionTitle>
            <Keypad value={keypad} onChange={setKeypad} onSubmit={() => toast('info', `تم إدخال ${keypad}`)} />
            <div className="mt-2 text-center text-xs text-ink-muted">القيمة: <b className="num text-ink-strong">{keypad || '—'}</b></div>
          </Card>

          <Card className="p-4">
            <SectionTitle>إدخال الكود (BigCodeInput)</SectionTitle>
            <BigCodeInput value={code} onChange={setCode} onSubmit={() => toast('success', `كود ${code}`)} hint="اضغط Enter للتسجيل" />
            <div className="mt-2 text-center text-xs text-ink-muted">القيمة: <b className="num text-ink-strong">{code || '—'}</b></div>
          </Card>

          <Card className="p-4">
            <SectionTitle>الباركود والشعار (Barcode & Logo)</SectionTitle>
            <div className="flex flex-col items-center gap-2">
              <Barcode value={1001} height={10} scale={1.6} className="w-full" />
              <Barcode value={1002} bcid="qrcode" scale={1.4} />
            </div>
            <div className="mt-3 flex items-center justify-around border-t border-line/60 pt-3">
              <Logo variant="mark" />
              <Logo variant="compact" />
              <Logo variant="full" className="h-10 w-24" />
            </div>
          </Card>
        </div>

        <Card className="p-4">
          <SectionTitle>الرسوم البيانية (Charts)</SectionTitle>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">خط زمني</div>
              <LineChartBox
                data={[{ label: 'يناير', a: 70, b: 82 }, { label: 'فبراير', a: 74, b: 86 }, { label: 'مارس', a: 78, b: 88 }]}
                xKey="label"
                lines={[{ key: 'a', name: 'درجات', color: '#2563EB' }, { key: 'b', name: 'حضور', color: '#10B981' }]}
                height={170}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">أعمدة</div>
              <BarChartBox
                data={[{ label: 'الأول', value: 30 }, { label: 'الثاني', value: 44 }, { label: 'الثالث', value: 38 }]}
                xKey="label"
                bars={[{ key: 'value', name: 'طلاب', color: '#7C3AED' }]}
                height={170}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">دونات</div>
              <DonutChart data={[{ name: 'مدفوع', value: 60 }, { name: 'مستحق', value: 25 }, { name: 'متأخر', value: 15 }]} height={170} innerRadius={40} outerRadius={62} />
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">نقاط مبعثرة</div>
              <ScatterChartBox data={[{ attendance: 90, degree: 82 }, { attendance: 70, degree: 64 }, { attendance: 55, degree: 48 }]} height={170} />
            </div>
            <div className="flex flex-col justify-center gap-2">
              <div className="text-[11px] font-semibold text-ink-muted">Sparkline</div>
              <Sparkline values={[3, 7, 5, 9, 6, 11, 8]} color="#2563EB" height={40} />
              <div className="text-[11px] font-semibold text-ink-muted">TinyTrend</div>
              <TinyTrend values={[2, 4, 3, 6, 5, 8]} color="#10B981" />
            </div>
            <div className="rounded-control border border-line p-2">
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">SessionCard — جارية</div>
              <SessionCard session={DEMO_SESSION} />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle>النوافذ (Popup & SidePanel)</SectionTitle>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setPopupOpen(true)}>فتح Popup</Button>
            <Button variant="secondary" onClick={() => setPanelOpen(true)}>فتح SidePanel</Button>
            <Button variant="success" onClick={() => toast('success', 'تمت العملية بنجاح')}>Toast نجاح</Button>
            <Button variant="danger" onClick={() => toast('error', 'حدث خطأ ما')}>Toast خطأ</Button>
            <Button variant="warning" onClick={() => toast('warning', 'تنبيه يحتاج مراجعة')}>Toast تحذير</Button>
            <Button variant="ghost" onClick={() => toast('info', 'معلومة إضافية')}>Toast معلومة</Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-ink-muted">
            <BookMarked size={16} />
            <CreditCard size={16} />
            <Save size={16} />
            <CheckCircle2 size={16} />
          </div>
        </Card>
      </div>

      <Popup open={popupOpen} onClose={() => setPopupOpen(false)} title="نافذة تجريبية" confirmLabel="تأكيد" onConfirm={() => { setPopupOpen(false); toast('success', 'تم التأكيد'); }}>
        <p className="text-sm text-ink-body">هذا محتوى نافذة منبثقة. اضغط Esc للإغلاق.</p>
      </Popup>

      <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} title="لوحة جانبية تجريبية" subtitle="لا تحجب الإدخال في الشاشة" footer={<Button fullWidth onClick={() => setPanelOpen(false)}>إغلاق</Button>}>
        <div className="flex flex-col gap-3">
          <Banner tone="info">تظهر اللوحة من جهة اليمين وتُغلق بـ Esc.</Banner>
          <Input label="حقل داخل اللوحة" placeholder="اكتب هنا..." />
          <DataTable columns={columns} rows={DEMO_ROWS.slice(0, 3)} rowKey={(row) => row.id} compact />
        </div>
      </SidePanel>
    </>
  );
}
