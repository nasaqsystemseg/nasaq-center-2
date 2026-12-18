import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  CloudDownload,
  Code2,
  Copy,
  Database,
  DatabaseBackup,
  Eraser,
  FileClock,
  Gauge,
  HardDrive,
  Info,
  KeyRound,
  Monitor,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Popup } from '@/components/ui/popup';
import { SidePanel } from '@/components/ui/side-panel';
import { ProgressRing, Banner, Skeleton, ErrorState, EmptyState } from '@/components/ui/feedback';
import { Sparkline } from '@/components/ui/charts';
import { invoke, useQuery } from '@/services/api';
import { useAppStore, usePerm } from '@/store/app';
import { errorText, formatDateTime, formatTime12, percent } from '@/lib/format';
import { settingBool } from '@/lib/settings';

interface LogRow {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  details_json: string | null;
  user_id: number | null;
  at: string;
  user_name?: string | null;
}

interface SystemInfo {
  device: {
    hostname: string;
    platform: string;
    arch: string;
    version: string;
    cpuModel: string;
    cpuCores: number;
    memoryTotal: number;
    memoryFree: number;
    diskFree: number;
    uptimeSeconds: number;
  };
  database: {
    path: string;
    size: number;
    walSize: number;
    tables: number;
    lastWrite: string | null;
    integrity: string;
    encrypted: boolean;
  };
  version: { app: string; electron: string; node: string; chrome: string; build: string; packaged: boolean };
  performance: { processMemory: number; systemMemory: number; loadAverage: number[] };
  backups: { lastAt: string | null; count: number; totalSize: number; lastStatus: string | null };
  license: {
    status: string;
    deviceId: string;
    activatedAt: string | null;
    expiresAt: string | null;
    daysLeft: number | null;
    graceDaysLeft?: number | null;
  };
  errors: { at: string; action: string; message: string }[];
  health: { score: number; errors: number; performance: number; backup: number };
  generatedAt: string;
}

interface BackupEntry {
  id: number | null;
  fileName: string;
  path: string;
  size: number;
  at: string;
  status: string;
  integrityOk: boolean;
}

interface Sample {
  memory: number;
  systemMemory: number;
  load: number;
}

const ACTION_LABEL: Record<string, string> = {
  'auth.loginAdmin': 'تسجيل دخول',
  'auth.loginPin': 'تسجيل دخول',
  'auth.logout': 'تسجيل خروج',
  'students.create': 'إضافة طالب',
  'students.update': 'تعديل طالب',
  'students.archive': 'أرشفة طالب',
  'attendance.register': 'تسجيل حضور',
  'attendance.undo': 'إلغاء تسجيل',
  'payments.register': 'تسجيل دفع',
  'payments.cancel': 'إلغاء دفع',
  'expenses.create': 'إضافة مصروف',
  'backup.create': 'نسخة احتياطية',
  'settings.update': 'تعديل إعدادات',
};

function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days} يوم ${hours} ساعة`;
  if (hours > 0) return `${hours} ساعة ${minutes} دقيقة`;
  return `${minutes} دقيقة`;
}

function healthMeta(score: number) {
  if (score >= 85) return { label: 'ممتاز', tone: 'success' as const, color: 'var(--color-success)' };
  if (score >= 60) return { label: 'جيد', tone: 'warning' as const, color: 'var(--color-warning)' };
  return { label: 'يحتاج مراجعة', tone: 'danger' as const, color: 'var(--color-danger)' };
}

export function SystemScreen() {
  const toast = useAppStore((s) => s.toast);
  const navigate = useAppStore((s) => s.navigate);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const canBackup = usePerm('backup.manage');
  const canLogs = usePerm('settings.manage');

  const [restartOpen, setRestartOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BackupEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const lastSample = useRef<number>(0);

  const { data: info, loading, error, reload } = useQuery<SystemInfo>('system.info');
  const { data: backups, reload: reloadBackups } = useQuery<BackupEntry[]>('backup.list', undefined, [], canBackup);
  const { data: logs, reload: reloadLogs } = useQuery<LogRow[]>('logs.list', { limit: 5 }, [], canLogs);
  const { data: allLogs } = useQuery<LogRow[]>('logs.list', { limit: 100 }, [], canLogs && logsOpen);

  useEffect(() => {
    if (!info) return;
    if (Date.now() - lastSample.current < 4_000) return;
    lastSample.current = Date.now();
    setSamples((prev) => [
      ...prev.slice(-29),
      {
        memory: Math.round(info.performance.processMemory / 1024 / 1024),
        systemMemory: Math.round(info.performance.systemMemory / 1024 / 1024),
        load: Math.round((info.performance.loadAverage[0] ?? 0) * 100) / 100,
      },
    ]);
  }, [info]);

  useEffect(() => {
    const timer = window.setInterval(() => reload(), 15_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const latestBackup = backups?.[0] ?? null;
  const meta = healthMeta(info?.health.score ?? 0);
  const licenseStatus = info?.license.status;
  const licenseLabel =
    licenseStatus === 'active' ? 'مفعل' : licenseStatus === 'grace' ? 'فترة سماح' : licenseStatus === 'expired' ? 'منتهي' : 'غير مفعل';
  const dailyBackup = bootstrap?.settings['backup.dailyEnabled'] !== false;

  const run = async (key: string, channel: string, payload: unknown, success: string) => {
    setBusy(key);
    try {
      await invoke(channel, payload);
      toast('success', success);
      // `system.instantRefresh` OFF: panels reload only from the header button.
      if (settingBool('system.instantRefresh', true)) {
        if (channel.startsWith('backup.')) reloadBackups();
        reload();
        reloadLogs();
      }
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const removeBackup = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await invoke('backup.delete', { path: deleteTarget.path });
      toast('success', 'تم حذف النسخة الاحتياطية');
      setDeleteTarget(null);
      if (settingBool('system.instantRefresh', true)) {
        reloadBackups();
        reload();
        reloadLogs();
      }
    } catch (err) {
      toast('error', errorText(err));
    } finally {
      setDeleting(false);
    }
  };

  const copyDevice = async () => {
    const id = info?.license.deviceId ?? bootstrap?.license.deviceIdFormatted;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      toast('success', 'تم نسخ معرف الجهاز');
    } catch {
      toast('warning', 'تعذر النسخ — انسخه يدويًا');
    }
  };

  const memorySeries = useMemo(() => (samples.length > 1 ? samples.map((s) => s.memory) : [0, 0]), [samples]);
  const systemMemorySeries = useMemo(() => (samples.length > 1 ? samples.map((s) => s.systemMemory) : [0, 0]), [samples]);
  const loadSeries = useMemo(() => (samples.length > 1 ? samples.map((s) => s.load) : [0, 0]), [samples]);

  return (
    <>
      <PageHeader
        subtitle="حالة البرنامج والجهاز وقاعدة البيانات"
        actions={
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={reload} loading={loading}>
            تحديث
          </Button>
        }
      />

      {error && <Card className="mb-3"><ErrorState message={errorText(error)} onRetry={reload} /></Card>}

      {loading && !info && (
        <div className="grid grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
      )}

      {info && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-4 gap-3">
            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-warning">حالة النظام</div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-success" />
                    <span className="text-xl font-extrabold text-success">{meta.label}</span>
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[11px] bg-warning-bg text-warning">
                  <Activity size={22} />
                </div>
              </div>
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="text-ink-muted">مؤشر الحالة</span>
                  <b className="num text-ink-strong">{info.health.score}%</b>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-neutral-bg">
                  <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, info.health.score)}%` }} />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2 text-[10px]">
                <span className="text-ink-muted">الأخطاء المسجلة</span>
                <span className="num font-semibold text-ink-strong">{info.errors.length}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px]">
                <span className="text-ink-muted">آخر قياس</span>
                <span className="num font-semibold text-ink-strong">{formatTime12(info.generatedAt)}</span>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-success">طريقة التحديث</div>
                  <div className="mt-2 text-xl font-extrabold text-ink-strong">يدوي</div>
                  <div className="mt-0.5 text-[10px] text-ink-muted">لا يوجد تحديث تلقائي في هذا الإصدار</div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[11px] bg-success-bg text-success">
                  <CloudDownload size={22} />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2 text-[10px]">
                <span className="text-ink-muted">التحديث يتم بتثبيت ملف الإعداد الجديد</span>
                <Chip size="sm" color="neutral">{info.version.app}</Chip>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-purple">حالة الترخيص</div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className="text-xl font-extrabold text-success">{licenseLabel}</span>
                    {licenseStatus === 'active' && <CheckCircle2 size={17} className="text-success" />}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[11px] bg-purple-bg text-purple">
                  <ShieldCheck size={22} />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2 text-[10px]">
                <span className="text-ink-muted">تاريخ الانتهاء</span>
                <span className="num font-semibold text-ink-strong">{info.license.expiresAt?.slice(0, 10) ?? '—'}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
                <span className="shrink-0 text-ink-muted">الجهاز المرخّص</span>
                <span className="num truncate font-semibold text-ink-strong" dir="ltr" title={info.license.deviceId}>
                  {info.license.deviceId ? `${info.license.deviceId.slice(0, 12)}…` : '—'}
                </span>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-primary-700">إصدار البرنامج</div>
                  <div className="num mt-2 text-xl font-extrabold text-ink-strong">{info.version.app}</div>
                  <div className="num mt-0.5 text-[10px] text-ink-muted">(Build {info.version.build})</div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[11px] bg-primary-50 text-primary-700">
                  <Code2 size={22} />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2 text-[10px]">
                <span className="text-ink-muted">حالة الحزمة</span>
                <span className="font-semibold text-ink-strong">{info.version.packaged ? 'مثبتة' : 'وضع التطوير'}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px]">
                <span className="text-ink-muted">Electron</span>
                <span className="num font-semibold text-ink-strong">{info.version.electron || '—'}</span>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <Card className="overflow-hidden">
              <CardTitle icon={<Monitor size={16} />} title="معلومات الجهاز" />
              <div className="flex flex-col gap-0.5 p-3">
                <InfoRow label="اسم الجهاز" value={info.device.hostname} />
                <InfoRow label="نظام التشغيل" value={`${info.device.platform} (${info.device.arch})`} />
                <InfoRow label="المعالج" value={info.device.cpuModel || '—'} />
                <InfoRow label={`الرام (${info.device.cpuCores} أنوية)`} value={`${formatBytes(info.device.memoryTotal)} (${formatBytes(info.device.memoryFree)} متاح)`} />
                <InfoRow label="مساحة التخزين" value={info.device.diskFree > 0 ? `${formatBytes(info.device.diskFree)} متاح` : '—'} />
                <InfoRow label="مدة التشغيل" value={formatUptime(info.device.uptimeSeconds)} />
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardTitle icon={<Database size={16} />} title="قاعدة البيانات" />
              <div className="flex flex-col gap-0.5 p-3">
                <InfoRow label="نوع القاعدة" value={info.database.encrypted ? 'SQLite مشفّرة (SQLCipher)' : 'SQLite'} />
                <InfoRow label="حجم قاعدة البيانات" value={formatBytes(info.database.size)} />
                <InfoRow label="عدد الجداول" value={String(info.database.tables)} />
                <InfoRow label="آخر عملية كتابة" value={info.database.lastWrite ? formatDateTime(info.database.lastWrite) : '—'} />
                <InfoRow label="حجم WAL" value={formatBytes(info.database.walSize)} />
                <div className="flex items-center justify-between border-b border-line/40 py-1.5 text-[11px] last:border-0">
                  <span className="text-ink-muted">حالة الاتصال</span>
                  <span className="flex items-center gap-1 font-semibold text-success">
                    متصل <span className="h-2 w-2 rounded-full bg-success" />
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 text-[11px]">
                  <span className="text-ink-muted">سلامة البيانات</span>
                  <Chip size="sm" color={info.database.integrity === 'ok' ? 'success' : 'danger'}>
                    {info.database.integrity === 'ok' ? 'سليمة' : info.database.integrity}
                  </Chip>
                </div>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardTitle icon={<Gauge size={16} />} title="الأداء (Performance)" />
              <div className="flex flex-col gap-0.5 p-3">
                <PerfRow label="استهلاك الذاكرة" value={`${Math.round(info.performance.processMemory / 1024 / 1024)} MB`} series={memorySeries} color="#2563EB" />
                <PerfRow label="ذاكرة النظام المستخدمة" value={formatBytes(info.performance.systemMemory)} series={systemMemorySeries} color="#10B981" />
                <PerfRow label="متوسط التحميل" value={(info.performance.loadAverage[0] ?? 0).toFixed(2)} series={loadSeries} color="#7C3AED" />
                <PerfRow
                  label="الذاكرة المتاحة"
                  value={formatBytes(info.device.memoryFree)}
                  series={[info.device.memoryFree / 1024 / 1024, info.device.memoryFree / 1024 / 1024]}
                  color="#F59E0B"
                />
                <InfoRow label="مدة التشغيل" value={formatUptime(info.device.uptimeSeconds)} />
              </div>
            </Card>

            <Card className="flex flex-col overflow-hidden">
              <CardTitle icon={<AlertTriangle size={16} />} title="آخر الأخطاء (Errors)" tone="danger" />
              <div className="min-h-0 flex-1">
                <table className="w-full text-right">
                  <thead className="bg-tablehead text-[9px] text-ink-muted">
                    <tr className="h-7">
                      <th className="px-2 font-semibold">الوقت</th>
                      <th className="px-2 font-semibold">النوع</th>
                      <th className="px-2 font-semibold">الرسالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {info.errors.map((row, index) => (
                      <tr key={`${row.at}-${index}`} className="border-b border-line/40 text-[10px]">
                        <td className="num whitespace-nowrap px-2 py-1.5 text-ink-muted">{formatTime12(row.at)}</td>
                        <td className="px-2 py-1.5 font-semibold text-danger">{row.action.replace(/^error\./, '')}</td>
                        <td className="max-w-[140px] truncate px-2 py-1.5 text-ink-body" title={row.message}>
                          {row.message || '—'}
                        </td>
                      </tr>
                    ))}
                    {info.errors.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-[10px] text-success">لا توجد أخطاء مسجلة</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() => setLogsOpen(true)}
                className="border-t border-line py-2 text-[11px] font-bold text-primary-700 hover:bg-primary-50"
              >
                عرض كل الأخطاء
              </button>
            </Card>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <Card className="flex flex-col overflow-hidden">
              <CardTitle icon={<FileClock size={16} />} title="سجل (العمليات)" />
              <div className="min-h-0 flex-1">
                <table className="w-full text-right">
                  <thead className="bg-tablehead text-[9px] text-ink-muted">
                    <tr className="h-7">
                      <th className="px-2 font-semibold">الوقت</th>
                      <th className="px-2 font-semibold">العملية</th>
                      <th className="px-2 font-semibold">المستخدم</th>
                      <th className="px-2 font-semibold">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(logs ?? []).map((row) => (
                      <tr key={row.id} className="border-b border-line/40 text-[10px]">
                        <td className="num whitespace-nowrap px-2 py-1.5 text-ink-muted">{formatDateTime(row.at)}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-ink-strong">{ACTION_LABEL[row.action] ?? row.action}</td>
                        <td className="px-2 py-1.5 text-ink-muted">{row.user_name ?? 'النظام'}</td>
                        <td className="max-w-[120px] truncate px-2 py-1.5 text-ink-muted">{row.entity}{row.entity_id ? ` #${row.entity_id}` : ''}</td>
                      </tr>
                    ))}
                    {(logs ?? []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-[10px] text-ink-muted">لا توجد عمليات مسجلة</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() => setLogsOpen(true)}
                disabled={!canLogs}
                className="border-t border-line py-2 text-[11px] font-bold text-primary-700 hover:bg-primary-50 disabled:text-ink-faint"
              >
                عرض كل السجل
              </button>
            </Card>

            <Card className="flex flex-col overflow-hidden">
              <CardTitle icon={<DatabaseBackup size={16} />} title="النسخ الاحتياطي" />
              <div className="flex flex-1 flex-col gap-0.5 p-3">
                <InfoRow label="آخر نسخة احتياطية" value={info.backups.lastAt ? formatDateTime(info.backups.lastAt) : 'لا توجد'} />
                <div className="flex items-center justify-between border-b border-line/40 py-1.5 text-[11px]">
                  <span className="text-ink-muted">حالة النسخ التلقائي</span>
                  <Chip size="sm" color={dailyBackup ? 'success' : 'neutral'}>{dailyBackup ? 'مفعل' : 'معطل'}</Chip>
                </div>
                <InfoRow label="المكان" value={String(bootstrap?.settings['backup.location'] || 'المسار الافتراضي')} />
                <InfoRow label="الحجم الأخير" value={formatBytes(latestBackup?.size ?? info.backups.totalSize)} />
                <InfoRow label="النسخ المحفوظة" value={`${info.backups.count} نسخة`} />
                <InfoRow label="الحالة" value={info.backups.lastStatus === 'success' ? 'سليمة' : info.backups.lastStatus ?? '—'} />
              </div>
              <div className="flex flex-col gap-2 p-2.5 pt-0">
                <Button
                  fullWidth
                  variant="secondary"
                  icon={<DatabaseBackup size={15} />}
                  loading={busy === 'backup'}
                  disabled={!canBackup}
                  onClick={() => void run('backup', 'backup.create', undefined, 'تم إنشاء نسخة احتياطية')}
                >
                  إنشاء نسخة احتياطية الآن
                </Button>
                <Button
                  fullWidth
                  variant="ghost"
                  data-testid="backups-open"
                  disabled={!canBackup}
                  onClick={() => setBackupsOpen(true)}
                >
                  النسخ المحفوظة ({info.backups.count})
                </Button>
              </div>
            </Card>

            <Card className="flex flex-col overflow-hidden">
              <CardTitle icon={<KeyRound size={16} />} title="الترخيص (License)" />
              <div className="flex flex-1 flex-col gap-0.5 p-3">
                <div className="flex items-center justify-between border-b border-line/40 py-1.5 text-[11px]">
                  <span className="text-ink-muted">حالة الترخيص</span>
                  <span className="flex items-center gap-1 font-semibold text-success">
                    {licenseLabel} <CheckCircle2 size={13} />
                  </span>
                </div>
                <InfoRow label="نوع الترخيص" value="رسمي" />
                <InfoRow label="تاريخ التفعيل" value={info.license.activatedAt ? formatDateTime(info.license.activatedAt) : '—'} />
                <InfoRow label="تاريخ الانتهاء" value={info.license.expiresAt?.slice(0, 10) ?? '—'} />
                <InfoRow
                  label="الأيام المتبقية"
                  value={
                    info.license.daysLeft
                      ? `${info.license.daysLeft} يوم`
                      : info.license.graceDaysLeft
                        ? `${info.license.graceDaysLeft} يوم سماح`
                        : info.license.daysLeft == null
                          ? '—'
                          : '0 يوم'
                  }
                />
                <div className="mt-1 flex items-center gap-1.5 rounded-[7px] bg-neutral-bg px-2 py-1.5">
                  <span className="truncate text-[9px] text-ink-muted" dir="ltr">{info.license.deviceId}</span>
                  <button type="button" onClick={() => void copyDevice()} aria-label="نسخ معرف الجهاز" className="shrink-0 text-ink-muted hover:text-primary-700">
                    <Copy size={12} />
                  </button>
                </div>
              </div>
              <div className="p-2.5 pt-0">
                <Button fullWidth variant="secondary" icon={<ShieldCheck size={15} />} onClick={() => navigate('settings', 'license')}>
                  إدارة الترخيص
                </Button>
              </div>
            </Card>

            <Card className="flex flex-col overflow-hidden">
              <CardTitle icon={<Activity size={16} />} title="مؤشر صحة النظام" />
              <div className="flex items-center gap-4 p-4">
                <ProgressRing percent={info.health.score} size={92} stroke={9} color={meta.color} label={<span className="num text-base font-extrabold">{info.health.score}%</span>} />
                <div className="flex-1">
                  <HealthRow label="الأخطاء" value={info.health.errors} />
                  <HealthRow label="الأداء" value={info.health.performance} />
                  <HealthRow label="النسخ الاحتياطي" value={info.health.backup} />
                </div>
              </div>
              <div className={`mx-3 mb-3 flex items-center justify-center gap-1.5 rounded-[8px] py-2 text-[11px] font-semibold ${meta.tone === 'success' ? 'bg-success-bg text-success' : meta.tone === 'warning' ? 'bg-warning-bg text-warning' : 'bg-danger-bg text-danger'}`}>
                <CheckCircle2 size={14} />
                {meta.tone === 'success' ? 'النظام يعمل بكفاءة عالية' : meta.tone === 'warning' ? 'النظام يعمل — راجع مؤشرات الأداء' : 'النظام يحتاج مراجعة'}
              </div>
            </Card>
          </div>

          <Card className="p-3">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <h3 className="text-xs font-bold text-ink-strong">أدوات سريعة</h3>
              <span className="text-[9px] text-ink-muted">لا تظهر بيانات طلاب في هذه الصفحة</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              <QuickTool
                icon={<RotateCcw size={19} />}
                label="إعادة تشغيل النظام"
                tone="danger"
                onClick={() => setRestartOpen(true)}
              />
              <QuickTool
                icon={<Calculator size={19} />}
                label="إعادة حساب التحليلات"
                loading={busy === 'recompute'}
                onClick={() => void run('recompute', 'performance.recompute', undefined, 'تم إعادة حساب التحليلات')}
              />
              <QuickTool
                icon={<DatabaseBackup size={19} />}
                label="إنشاء نسخة احتياطية"
                loading={busy === 'backup'}
                onClick={() => void run('backup', 'backup.create', undefined, 'تم إنشاء نسخة احتياطية')}
              />
              <QuickTool
                icon={<Eraser size={19} />}
                label="تنظيف الكاش"
                loading={busy === 'cleanup'}
                onClick={() => void run('cleanup', 'system.cleanup', undefined, 'تم تنظيف الملفات المؤقتة')}
              />
              <QuickTool
                icon={<ScrollText size={19} />}
                label="عرض سجلات النظام"
                onClick={() => setLogsOpen(true)}
              />
            </div>
          </Card>

          <div className="flex items-center justify-between px-1 text-[10px] text-ink-muted">
            <span className="flex items-center gap-1"><Info size={12} /> آخر تحديث للبيانات: {formatDateTime(info.generatedAt)}</span>
            <span className="flex items-center gap-1"><HardDrive size={12} /> المسار: <span dir="ltr" className="truncate">{info.database.path}</span></span>
          </div>
        </div>
      )}

      <SidePanel
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        width={560}
        title="سجلات النظام"
        subtitle="آخر 100 عملية — للقراءة فقط"
        headerExtra={<Chip size="sm" color="primary">{allLogs?.length ?? 0}</Chip>}
      >
        {!canLogs && <Banner tone="warning" icon={<Info size={15} />}>سجلات النظام متاحة للأدمن فقط.</Banner>}
        {canLogs && (allLogs ?? []).length === 0 && <EmptyState title="لا توجد سجلات" description="ستظهر هنا كل العمليات التي تُسجَّل في النظام" />}
        <div className="flex flex-col">
          {(allLogs ?? []).map((row) => (
            <div key={row.id} className="border-b border-line/50 py-2 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-ink-strong">{ACTION_LABEL[row.action] ?? row.action}</span>
                <span className="num text-[9px] text-ink-faint">{formatDateTime(row.at)}</span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-ink-muted">
                <span>{row.user_name ?? 'النظام'} · {row.entity}{row.entity_id ? ` #${row.entity_id}` : ''}</span>
                {row.details_json && <span className="max-w-[220px] truncate" dir="ltr">{row.details_json}</span>}
              </div>
            </div>
          ))}
        </div>
      </SidePanel>

      <SidePanel
        open={backupsOpen}
        onClose={() => setBackupsOpen(false)}
        width={520}
        title="النسخ الاحتياطية المحفوظة"
        subtitle="حذف النسخ القديمة أو التالفة — لا يمكن حذف آخر نسخة سليمة"
        headerExtra={<Chip size="sm" color="primary">{backups?.length ?? 0}</Chip>}
      >
        <div className="flex flex-col gap-3">
          {(backups ?? []).length === 0 && (
            <EmptyState title="لا توجد نسخ محفوظة" description="أنشئ نسخة احتياطية من صفحة النظام." icon={<DatabaseBackup size={24} />} />
          )}
          <div className="flex flex-col">
            {(backups ?? []).map((row) => (
              <div key={`${row.path}-${row.id ?? 'fs'}`} data-testid="backup-row" className="flex items-center gap-2 border-b border-line/50 py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-semibold text-ink-strong" dir="ltr">{row.fileName}</div>
                  <div className="num mt-0.5 text-[10px] text-ink-muted">
                    {formatDateTime(row.at)} · {formatBytes(row.size)}
                  </div>
                </div>
                <Chip size="sm" color={row.status === 'success' && row.integrityOk ? 'success' : row.status === 'failed' ? 'danger' : 'warning'}>
                  {row.status === 'success' && row.integrityOk ? 'سليمة' : row.status === 'failed' ? 'فاشلة' : 'غير موثّقة'}
                </Chip>
                <button
                  type="button"
                  aria-label={`حذف ${row.fileName}`}
                  data-testid="backup-delete"
                  disabled={!canBackup}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted hover:text-danger disabled:opacity-40"
                  onClick={() => setDeleteTarget(row)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <div className="rounded-[9px] bg-warning-bg/60 px-3 py-2 text-[11px] leading-5 text-warning">
            الحذف نهائي للملف ولا يمكن التراجع عنه. يبقى أثر العملية في سجل النظام، ويرفض النظام حذف آخر نسخة سليمة.
          </div>
        </div>
      </SidePanel>

      <Popup
        open={deleteTarget != null}
        onClose={() => setDeleteTarget(null)}
        title="حذف نسخة احتياطية"
        confirmLabel="حذف النسخة"
        danger
        loading={deleting}
        onConfirm={() => void removeBackup()}
      >
        <div className="flex flex-col gap-2 text-xs text-ink-body">
          <div>سيتم حذف الملف التالي نهائيًا:</div>
          <div className="rounded-[9px] bg-neutral-bg px-3 py-2 text-[11px] font-semibold" dir="ltr">{deleteTarget?.fileName}</div>
          <div className="text-[11px] text-ink-muted">
            {formatDateTime(deleteTarget?.at ?? '')} · {formatBytes(deleteTarget?.size)}
          </div>
        </div>
      </Popup>

      <Popup
        open={restartOpen}
        onClose={() => setRestartOpen(false)}
        title="إعادة تشغيل النظام"
        confirmLabel="إعادة التشغيل"
        danger
        onConfirm={() => {
          setRestartOpen(false);
          void invoke('system.restart').catch((err) => toast('error', errorText(err)));
        }}
      >
        <Banner tone="danger" icon={<AlertTriangle size={15} />}>
          سيُغلق البرنامج ويعاد تشغيله تلقائيًا. احفظ أي عمل غير محفوظ قبل المتابعة. البيانات لن تتأثر.
        </Banner>
      </Popup>
    </>
  );
}

function CardTitle({ icon, title, tone = 'default' }: { icon: React.ReactNode; title: string; tone?: 'default' | 'danger' }) {
  return (
    <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
      <h3 className={`flex items-center gap-1.5 text-[11px] font-bold ${tone === 'danger' ? 'text-danger' : 'text-ink-strong'}`}>
        <span className={tone === 'danger' ? 'text-danger' : 'text-primary-700'}>{icon}</span>
        {title}
      </h3>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line/40 py-1.5 text-[11px] last:border-0">
      <span className="shrink-0 text-ink-muted">{label}</span>
      <span className="truncate text-left font-semibold text-ink-strong" title={value}>{value}</span>
    </div>
  );
}

function PerfRow({ label, value, series, color }: { label: string; value: string; series: number[]; color: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line/40 py-1.5 last:border-0">
      <div className="min-w-0">
        <div className="truncate text-[10px] text-ink-muted">{label}</div>
        <div className="num text-[11px] font-bold text-ink-strong">{value}</div>
      </div>
      <div className="w-[64px] shrink-0">
        <Sparkline values={series} color={color} height={24} />
      </div>
    </div>
  );
}

function HealthRow({ label, value }: { label: string; value: number }) {
  const color = value >= 85 ? 'bg-success' : value >= 60 ? 'bg-warning' : 'bg-danger';
  return (
    <div className="mb-1.5 last:mb-0">
      <div className="mb-0.5 flex items-center justify-between text-[10px]">
        <span className="flex items-center gap-1 text-ink-muted">
          <span className={`h-2 w-2 rounded-full ${color}`} />
          {label}
        </span>
        <span className="num font-bold text-ink-strong">{percent(value)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-bg">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, value)}%` }} />
      </div>
    </div>
  );
}

function QuickTool({ icon, label, onClick, tone = 'primary', loading }: { icon: React.ReactNode; label: string; onClick: () => void; tone?: 'primary' | 'danger'; loading?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={`flex items-center justify-center gap-2 rounded-[9px] border bg-surface px-3 py-4 text-[11px] font-semibold shadow-card transition-colors disabled:opacity-60 ${
        tone === 'danger' ? 'border-danger-border text-danger hover:bg-danger-bg/40' : 'border-line text-ink-body hover:bg-primary-50'
      }`}
    >
      <span className={tone === 'danger' ? 'text-danger' : 'text-primary-700'}>{icon}</span>
      {label}
    </button>
  );
}
