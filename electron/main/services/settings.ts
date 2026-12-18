import { z } from 'zod';
import type { DB } from '../db/connection';
import { writeLog } from './logs';
import { applyStudentCodeStart } from './students';
import { toLocalISO } from '@shared/domain/time';

export interface SettingDefinition<T = unknown> {
  key: string;
  schema: z.ZodType<T>;
  default: T;
  label: string;
  group: string;
}

const bool = z.boolean();
const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const SETTINGS: SettingDefinition[] = [
  // General / center
  { key: 'center.name', schema: z.string().min(1).max(200), default: 'نسق سنتر', label: 'اسم السنتر', group: 'general' },
  { key: 'center.logoPath', schema: z.string().max(500), default: '', label: 'شعار السنتر', group: 'general' },
  { key: 'center.currency', schema: z.string().max(10), default: 'ج.م', label: 'العملة', group: 'general' },
  { key: 'center.schoolYear', schema: z.string().max(20), default: '2025/2026', label: 'السنة الدراسية', group: 'general' },
  { key: 'center.offDays', schema: z.array(z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])), default: ['fri'], label: 'أيام الإجازة', group: 'general' },
  { key: 'center.workStart', schema: z.string().regex(/^\d{2}:\d{2}$/), default: '09:00', label: 'بداية العمل', group: 'general' },
  { key: 'center.workEnd', schema: z.string().regex(/^\d{2}:\d{2}$/), default: '22:00', label: 'نهاية العمل', group: 'general' },
  { key: 'general.language', schema: z.enum(['ar']), default: 'ar', label: 'اللغة', group: 'general' },
  { key: 'general.timezone', schema: z.string().max(60), default: 'Africa/Cairo', label: 'المنطقة الزمنية', group: 'general' },
  { key: 'general.dateFormat', schema: z.string().max(20), default: 'YYYY/MM/DD', label: 'تنسيق التاريخ', group: 'general' },
  { key: 'general.timeFormat', schema: z.enum(['12h', '24h']), default: '12h', label: 'تنسيق الوقت', group: 'general' },
  { key: 'general.idleLockMinutes', schema: int(1, 240), default: 15, label: 'قفل الشاشة بعد خمول (دقيقة)', group: 'general' },
  { key: 'general.preventWorkAfterClose', schema: bool, default: false, label: 'منع العمل بعد وقت الإغلاق', group: 'general' },
  { key: 'general.liveAlerts', schema: bool, default: true, label: 'عرض التنبيهات الفورية', group: 'general' },

  // System / theme
  { key: 'system.logActions', schema: bool, default: true, label: 'تسجيل العمليات', group: 'system' },
  { key: 'system.confirmSensitive', schema: bool, default: true, label: 'تأكيد العمليات الحساسة', group: 'system' },
  { key: 'system.showHints', schema: bool, default: true, label: 'إظهار التلميحات', group: 'system' },
  { key: 'system.sounds', schema: bool, default: true, label: 'الأصوات', group: 'system' },
  { key: 'system.instantRefresh', schema: bool, default: true, label: 'التحديث الفوري', group: 'system' },
  { key: 'theme.primary', schema: z.string().regex(/^#[0-9a-fA-F]{6}$/), default: '#2563EB', label: 'اللون الأساسي', group: 'theme' },
  { key: 'theme.secondary', schema: z.string().regex(/^#[0-9a-fA-F]{6}$/), default: '#10B981', label: 'اللون الثانوي', group: 'theme' },
  { key: 'theme.mode', schema: z.enum(['light', 'dark']), default: 'light', label: 'الوضع', group: 'theme' },
  { key: 'theme.fontScale', schema: int(85, 125), default: 100, label: 'حجم الخط %', group: 'theme' },
  { key: 'theme.keypadOrder', schema: z.enum(['calc', 'asc']), default: 'calc', label: 'ترتيب الكيباد', group: 'theme' },
  { key: 'theme.reduceMotion', schema: bool, default: false, label: 'تقليل الحركة', group: 'theme' },
  { key: 'ui.sidebarCollapsed', schema: bool, default: false, label: 'طي القائمة الجانبية', group: 'theme' },

  // Students
  { key: 'students.codeStart', schema: int(1, 999999), default: 1001, label: 'رقم بداية الكود', group: 'students' },
  { key: 'students.codeDigits', schema: int(1, 8), default: 4, label: 'عدد أرقام الكود', group: 'students' },
  { key: 'students.duplicatePrevention', schema: bool, default: true, label: 'منع تكرار الكود', group: 'students' },

  // Attendance
  { key: 'attendance.barcodeEnabled', schema: bool, default: true, label: 'تفعيل الباركود', group: 'attendance' },
  { key: 'attendance.keypadEnabled', schema: bool, default: true, label: 'تفعيل الكيباد', group: 'attendance' },
  // Lateness is part of the normal school day, so the «متأخر» action is on by
  // default; the setting still lets a centre turn it off.
  { key: 'attendance.allowLate', schema: bool, default: true, label: 'تسجيل متأخر', group: 'attendance' },
  { key: 'attendance.absenceThreshold', schema: int(1, 30), default: 4, label: 'عدد الغيابات للتنبيه', group: 'attendance' },
  { key: 'attendance.consecutiveAbsenceThreshold', schema: int(1, 20), default: 3, label: 'الغيابات المتتالية', group: 'attendance' },
  { key: 'attendance.makeupEnabled', schema: bool, default: true, label: 'تفعيل التعويض', group: 'attendance' },
  { key: 'attendance.outsideGroupWarning', schema: bool, default: true, label: 'تحذير خارج المجموعة', group: 'attendance' },
  { key: 'attendance.blockLatePayment', schema: bool, default: false, label: 'منع حضور المتأخر في الدفع', group: 'attendance' },
  { key: 'attendance.soundsEnabled', schema: bool, default: true, label: 'أصوات الحضور', group: 'attendance' },

  // Collection / exemption
  { key: 'collection.mode', schema: z.enum(['monthly', 'per_session']), default: 'monthly', label: 'نظام الدفع', group: 'collection' },
  { key: 'collection.graceDays', schema: int(0, 31), default: 7, label: 'فترة السماح (يوم)', group: 'collection' },
  { key: 'collection.debtSessions', schema: int(0, 30), default: 1, label: 'الحصص المسموح بدينها', group: 'collection' },
  { key: 'collection.startAfterDay', schema: int(1, 28), default: 15, label: 'بدء الاستحقاق بعد يوم', group: 'collection' },
  { key: 'collection.payFromAttendance', schema: bool, default: true, label: 'تسجيل الدفع من الحضور', group: 'collection' },
  // Owner report 2: operation buttons beside the keypad instead of a dropdown.
  { key: 'collection.operationButtons', schema: bool, default: true, label: 'أزرار العمليات بجانب الكيباد', group: 'collection' },
  { key: 'collection.printReceipt', schema: bool, default: false, label: 'طباعة الإيصال', group: 'collection' },
  { key: 'collection.reservationMode', schema: z.enum(['none', 'deposit', 'full']), default: 'none', label: 'نمط حجز المذكرة', group: 'collection' },
  { key: 'collection.exemptionEnabled', schema: bool, default: true, label: 'تفعيل الإعفاء', group: 'collection' },
  { key: 'collection.exemptionType', schema: z.enum(['full', 'percent', 'both']), default: 'both', label: 'نوع الإعفاء', group: 'collection' },
  // N-06 / N-15 (REPAIR_PHASE8 §4-5).
  { key: 'collection.allowArrears', schema: bool, default: true, label: 'تحصيل الأشهر الفائتة', group: 'collection' },
  {
    key: 'collection.lateJoinMode',
    schema: z.enum(['next_month', 'prorate', 'full']),
    default: 'prorate',
    label: 'اشتراك الطالب الجديد',
    group: 'collection',
  },
  {
    key: 'collection.prorateMethod',
    schema: z.enum(['half', 'daily', 'sessions']),
    default: 'half',
    label: 'طريقة حساب الشهر الأول',
    group: 'collection',
  },
  { key: 'collection.fullMonthUntilDay', schema: int(1, 28), default: 15, label: 'شهر كامل حتى يوم', group: 'collection' },
  { key: 'collection.nextMonthAfterDay', schema: int(1, 31), default: 25, label: 'بعد هذا اليوم يُحسب المتبقي بالسعر اليومي', group: 'collection' },
  { key: 'collection.prorateRounding', schema: int(1, 10000), default: 100, label: 'تقريب مبلغ الاشتراك الجزئي (قرش)', group: 'collection' },

  // Groups
  { key: 'groups.preventTimeConflict', schema: bool, default: true, label: 'منع تعارض الأوقات', group: 'groups' },

  // Handouts
  { key: 'handouts.allowReserveBeforePay', schema: bool, default: true, label: 'حجز قبل الدفع', group: 'handouts' },
  { key: 'handouts.blockDeliveryWithoutPayment', schema: bool, default: false, label: 'منع التسليم بدون دفع', group: 'handouts' },
  { key: 'handouts.reserveLateDays', schema: int(1, 60), default: 7, label: 'اعتبار الحجز متأخرًا بعد (يوم)', group: 'handouts' },
  { key: 'handouts.depositType', schema: z.enum(['percent', 'fixed']), default: 'percent', label: 'نوع العربون', group: 'handouts' },
  { key: 'handouts.depositPercent', schema: int(1, 99), default: 25, label: 'نسبة العربون %', group: 'handouts' },
  { key: 'handouts.depositFixedCents', schema: int(1, 10_000_000), default: 5000, label: 'قيمة العربون الثابتة (قرش)', group: 'handouts' },

  // Exams
  { key: 'exams.passPercent', schema: int(1, 100), default: 50, label: 'درجة النجاح %', group: 'exams' },
  { key: 'exams.greenAtLeastPct', schema: int(1, 100), default: 85, label: 'حد اللون الأخضر %', group: 'exams' },

  // Follow-ups (FEATURE-FOLLOWUPS)
  {
    key: 'followups.defaultMaxDegree',
    schema: int(1, 1000),
    default: 10,
    label: 'الدرجة العظمى الافتراضية للمتابعة',
    group: 'followups',
  },

  // Analytics and alerts
  { key: 'analytics.degreeWeight', schema: int(0, 100), default: 70, label: 'وزن الدرجات %', group: 'analytics' },
  { key: 'analytics.attendanceWeight', schema: int(0, 100), default: 30, label: 'وزن الحضور %', group: 'analytics' },
  // Follow-ups count towards the academic part: these two split it, and the
  // next two split the follow-up part between daily and weekly.
  { key: 'analytics.examsShare', schema: int(0, 100), default: 60, label: 'نسبة الامتحانات من الدرجات %', group: 'analytics' },
  { key: 'analytics.followupsShare', schema: int(0, 100), default: 40, label: 'نسبة المتابعات من الدرجات %', group: 'analytics' },
  { key: 'analytics.dailyShare', schema: int(0, 100), default: 50, label: 'نسبة المتابعة اليومية %', group: 'analytics' },
  { key: 'analytics.weeklyShare', schema: int(0, 100), default: 50, label: 'نسبة المتابعة الأسبوعية %', group: 'analytics' },
  { key: 'analytics.riskAttendancePercent', schema: int(0, 100), default: 70, label: 'حد خطر حضور المجموعة %', group: 'analytics' },
  { key: 'analytics.declinePoints', schema: int(1, 100), default: 10, label: 'نقاط التراجع', group: 'analytics' },
  { key: 'alerts.payment', schema: bool, default: true, label: 'تنبيهات الدفع', group: 'analytics' },
  { key: 'alerts.absence', schema: bool, default: true, label: 'تنبيهات الغياب', group: 'analytics' },
  { key: 'alerts.handouts', schema: bool, default: true, label: 'تنبيهات المذكرات', group: 'analytics' },
  { key: 'alerts.groupAttendance', schema: bool, default: true, label: 'تنبيه حضور المجموعات', group: 'analytics' },

  // Archive
  { key: 'archive.retentionDays', schema: int(0, 36500), default: 0, label: 'مدة الاحتفاظ (يوم، 0=دائم)', group: 'archive' },

  // Backup
  { key: 'backup.dailyEnabled', schema: bool, default: true, label: 'نسخ احتياطي يومي', group: 'backup' },
  { key: 'backup.dailyTime', schema: z.string().regex(/^\d{2}:\d{2}$/), default: '22:00', label: 'وقت النسخ اليومي', group: 'backup' },
  { key: 'backup.retention', schema: int(7, 365), default: 14, label: 'عدد النسخ المحتفظ بها', group: 'backup' },
  { key: 'backup.location', schema: z.string().max(500), default: '', label: 'مكان النسخ', group: 'backup' },
  { key: 'backup.lastRunAt', schema: z.string().max(40), default: '', label: 'آخر نسخة', group: 'backup' },
  { key: 'backup.lastStatus', schema: z.string().max(40), default: '', label: 'حالة آخر نسخة', group: 'backup' },
];

/**
 * Settings that must not be configurable (SETTINGS_MATRIX section C). They keep
 * their default, `update()` refuses them, and the Settings screen shows them
 * read-only with the same reason. A lock is a decision, never a silent no-op.
 */
export const LOCKED_SETTINGS: Record<string, string> = {
  'general.language': 'المنتج عربي فقط في الإصدار الأول؛ لا تُضاف لغات أخرى في v1 (DECISIONS D-010).',
  'center.currency': 'العملة ثابتة جنيهًا مصريًا وتُخزَّن المبالغ بالقروش (DECISIONS D-010).',
  'students.duplicatePrevention': 'أكواد الطلاب فريدة كقاعدة أساسية في النظام؛ لا يمكن تعطيل منع التكرار.',
  'system.logActions': 'كل العمليات الحساسة تُسجَّل دائمًا (المواصفات 4.3)؛ لا يمكن إيقاف سجل العمليات.',
  'archive.retentionDays': 'لا حذف نهائي لسجلات العمل؛ مدة الاحتفاظ «دائم» دائمًا.',
};

const byKey = new Map(SETTINGS.map((s) => [s.key, s]));

export type SettingsMap = Record<string, unknown>;

export class SettingsService {
  constructor(
    private readonly db: DB,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private readRaw(): Map<string, unknown> {
    const rows = this.db.prepare('SELECT key, value_json FROM settings').all() as { key: string; value_json: string }[];
    const map = new Map<string, unknown>();
    for (const row of rows) {
      try {
        map.set(row.key, JSON.parse(row.value_json));
      } catch {
        // ignore corrupt single value; defaults take over
      }
    }
    return map;
  }

  getAll(): SettingsMap {
    const raw = this.readRaw();
    const out: SettingsMap = {};
    for (const def of SETTINGS) out[def.key] = raw.has(def.key) ? raw.get(def.key) : def.default;
    return out;
  }

  get<K extends string>(key: K): unknown {
    const def = byKey.get(key);
    if (!def) throw new Error(`UNKNOWN_SETTING:${key}`);
    const row = this.db.prepare('SELECT value_json FROM settings WHERE key=?').get(key) as { value_json: string } | undefined;
    if (!row) return def.default;
    try {
      const parsed = def.schema.safeParse(JSON.parse(row.value_json));
      return parsed.success ? parsed.data : def.default;
    } catch {
      return def.default;
    }
  }

  getNumber(key: string): number {
    return Number(this.get(key));
  }

  getBool(key: string): boolean {
    return Boolean(this.get(key));
  }

  getString(key: string): string {
    return String(this.get(key));
  }

  getArray<T = string>(key: string): T[] {
    const v = this.get(key);
    return Array.isArray(v) ? (v as T[]) : [];
  }

  /**
   * Validates and persists a batch; writes one log row per changed key unless
   * `log` is false (the settings import writes one aggregate `settings.import`
   * row instead, so the change log shows a single deliberate operation).
   */
  update(values: SettingsMap, userId: number | null, options: { log?: boolean } = {}): { changed: string[] } {
    const changed: string[] = [];
    const at = toLocalISO(this.now());
    const previous = this.getAll();
    let newCodeStart: number | null = null;
    for (const [key, value] of Object.entries(values)) {
      const def = byKey.get(key);
      if (!def) throw new Error(`UNKNOWN_SETTING:${key}`);
      if (key in LOCKED_SETTINGS) throw new Error(`LOCKED_SETTING:${key}`);
      const parsed = def.schema.safeParse(value);
      if (!parsed.success) throw new Error(`INVALID_SETTING:${key}`);
      if (JSON.stringify(previous[key]) === JSON.stringify(parsed.data)) continue;
      this.db
        .prepare(
          `INSERT INTO settings (key, value_json, updated_by, updated_at) VALUES (?,?,?,?)
           ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
        )
        .run(key, JSON.stringify(parsed.data), userId, at);
      if (options.log !== false) {
        writeLog(this.db, {
          action: 'settings.update',
          entity: 'settings',
          entityId: key,
          details: { key, label: def.label, before: previous[key], after: parsed.data },
          userId,
          at,
        });
      }
      changed.push(key);
      // Owner report 4: a new start number begins a new sequence for students
      // created from now on. Existing codes are never touched here.
      if (key === 'students.codeStart') newCodeStart = parsed.data as number;
    }
    if (newCodeStart != null) applyStudentCodeStart(this.db, newCodeStart, userId, at);
    return { changed };
  }

  reset(userId: number | null): void {
    this.db.prepare('DELETE FROM settings').run();
    writeLog(this.db, {
      action: 'settings.reset',
      entity: 'settings',
      entityId: null,
      details: {},
      userId,
      at: toLocalISO(this.now()),
    });
  }

  ensureDefaults(): void {
    const raw = this.readRaw();
    const at = toLocalISO(this.now());
    const insert = this.db.prepare('INSERT OR IGNORE INTO settings (key, value_json, updated_by, updated_at) VALUES (?,?,?,?)');
    for (const def of SETTINGS) {
      if (!raw.has(def.key)) insert.run(def.key, JSON.stringify(def.default), null, at);
    }
  }
}
