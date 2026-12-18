import {
  ARABIC_MONTHS,
  ARABIC_WEEKDAYS,
  addDays,
  formatDateLong,
  formatDateShort as sharedFormatDateShort,
  formatDateTime as sharedFormatDateTime,
  formatTime as sharedFormatTime,
  monthLabel,
  todayDateOnly,
  weekdayKey,
  weekdayName,
} from '@shared/domain/time';
import { zonedDateOnly } from '@shared/domain/timezone';
import { formatMoney, formatNumber, parseMoneyToCents } from '@shared/domain/money';
import { settingNumber, settingString } from '@/lib/settings';
import { ApiError } from '@/services/api';

export {
  ARABIC_MONTHS,
  ARABIC_WEEKDAYS,
  addDays,
  formatDateLong,
  formatMoney,
  formatNumber,
  monthLabel,
  parseMoneyToCents,
  todayDateOnly,
  weekdayKey,
  weekdayName,
};

/** `general.dateFormat`: `YYYY/MM/DD` (default) or `DD/MM/YYYY`. */
export function formatDateShort(dateOnly: string): string {
  return sharedFormatDateShort(dateOnly, settingString('general.dateFormat', 'YYYY/MM/DD'));
}

/** `general.timeFormat`: 12h Arabic with ص/م (default) or 24h. */
export function formatTime12(value: string): string {
  return sharedFormatTime(value, settingString('general.timeFormat', '12h'));
}

export const time12 = formatTime12;

export function formatDateTime(value: string): string {
  return sharedFormatDateTime(value, {
    dateFormat: settingString('general.dateFormat', 'YYYY/MM/DD'),
    timeFormat: settingString('general.timeFormat', '12h'),
  });
}

/**
 * `students.codeDigits` is a display concern only: the stored code and every
 * search/barcode keep the real number.
 */
export function formatCode(code: number | string | null | undefined): string {
  if (code == null || code === '') return '—';
  const digits = Math.max(1, Math.min(8, settingNumber('students.codeDigits', 4)));
  return String(code).padStart(digits, '0');
}

/** Exam score chip color honouring `exams.greenAtLeastPct` and `exams.passPercent`. */
export function scoreChipColor(percentValue: number | null | undefined): 'success' | 'warning' | 'danger' {
  const value = Number(percentValue ?? 0);
  const greenAtLeastPct = settingNumber('exams.greenAtLeastPct', 85);
  const passPercent = settingNumber('exams.passPercent', 50);
  if (value >= greenAtLeastPct) return 'success';
  if (value >= passPercent) return 'warning';
  return 'danger';
}

/** Center-local today (`general.timezone`), not the machine clock. */
export function today(): string {
  return zonedDateOnly(settingString('general.timezone', 'Africa/Cairo'));
}

export function percent(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function orDash(value: string | number | null | undefined): string {
  if (value == null || value === '') return '—';
  return String(value);
}

/** Maps an Arabic error code to the message we show in the UI. */
export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const map: Record<string, string> = {
      INVALID_CREDENTIALS: 'بيانات الدخول غير صحيحة',
      LOCKED_OUT: 'تم إيقاف الدخول مؤقتًا بسبب المحاولات الخاطئة',
      LOCKED: 'الشاشة مقفولة — أدخل رمز الدخول',
      NOT_AUTHENTICATED: 'انتهت الجلسة، سجّل الدخول من جديد',
      FORBIDDEN: 'لا توجد صلاحية لتنفيذ هذه العملية',
      INVALID_INPUT: 'البيانات المدخلة غير صحيحة',
      NOT_FOUND: 'العنصر غير موجود',
      INTERNAL: 'حدث خطأ غير متوقع، حاول مرة أخرى',
      NETWORK: 'تعذر الاتصال بالتطبيق',
      NOT_ACTIVATED: 'البرنامج غير مفعّل',
      LICENSE_READ_ONLY: 'البرنامج في وضع القراءة فقط — جدّد الترخيص',
      INVALID_LICENSE: 'مفتاح الترخيص غير صحيح',
      LICENSE_DEVICE_MISMATCH: 'مفتاح الترخيص لا يخص هذا الجهاز',
      LICENSE_EXPIRED: 'انتهت صلاحية الترخيص',
      INVALID_SIGNATURE:
        'المفتاح غير صالح لهذا الإصدار من البرنامج — استخدم أداة التفعيل المرفقة بعد استيراد مفتاحها الصحيح',
      DEVICE_MISMATCH: 'المفتاح صادر لجهاز آخر — استخدم رقم الجهاز الظاهر في هذه الشاشة',
      MALFORMED_KEY: 'صيغة المفتاح غير صحيحة — انسخ المفتاح كاملًا أو استورد ملف الترخيص (nsqlic)',
      UNSUPPORTED_VERSION: 'المفتاح من إصدار غير مدعوم — حدّث البرنامج أو اطلب مفتاحًا جديدًا',
      CLOCK_ROLLBACK: 'تاريخ الجهاز تغيّر للخلف — اضبط التاريخ الصحيح ثم أعد المحاولة',
      EXPIRED: 'انتهت صلاحية الترخيص — جدّده بمفتاح جديد',
      INVALID_AMOUNT: 'المبلغ غير صحيح',
      INVALID_DATE: 'التاريخ غير صحيح',
      INVALID_NAME: 'الاسم غير صحيح',
      INVALID_DEGREE: 'الدرجة غير صحيحة',
      INVALID_KIND: 'نوع التقييم غير صحيح',
      DUPLICATE_NAME: 'الاسم مستخدم بالفعل',
      DUPLICATE_CODE: 'الكود مستخدم بالفعل',
      DUPLICATE_SCORE: 'الدرجة مسجلة بالفعل لهذا الطالب',
      DUPLICATE_PAYMENT: 'الاشتراك مدفوع بالفعل لهذا الشهر',
      ALREADY_PAID: 'تم سداد المبلغ بالكامل بالفعل',
      INVALID_DEPOSIT: 'قيمة العربون غير صحيحة — يجب أن تكون أكبر من صفر وأقل من سعر المذكرة',
      AMOUNT_EXCEEDS_REMAINING: 'المبلغ أكبر من المتبقي المطلوب',
      CODE_MISMATCH: 'كود الطالب غير مطابق — أكد الحذف بالكود الصحيح',
      ALREADY_RESERVED: 'المذكرة محجوزة بالفعل',
      ALREADY_DELIVERED: 'تم تسليم المذكرة بالفعل',
      NOT_RESERVED: 'لم يتم حجز المذكرة',
      PAYMENT_REQUIRED: 'يجب دفع المذكرة أولًا',
      RESERVE_NOT_ALLOWED: 'الحجز غير متاح حسب إعدادات السنتر',
      CATEGORY_INACTIVE: 'التصنيف غير نشط',
      HANDOUT_INACTIVE: 'المذكرة غير متاحة',
      GRADE_MISMATCH: 'الطالب من صف دراسي مختلف',
      CODE_AMBIGUOUS: 'هذا الرقم موجود في أكثر من صف — اختر الصف أولًا ثم اكتب الرقم',
      INVALID_STUDENT: 'كود الطالب غير موجود في هذا الصف',
      GROUP_MISMATCH: 'الطالب ليس ضمن هذه المجموعة',
      STUDENT_NOT_FOUND: 'كود الطالب غير موجود',
      SESSION_FINISHED: 'الحصة منتهية بالفعل',
      SESSION_CANCELLED: 'الحصة ملغية',
      SESSION_RUNNING: 'الحصة شغالة بالفعل',
      SESSION_NOT_RUNNING: 'الحصة لم تبدأ بعد',
      ALREADY_REGISTERED: 'الطالب مسجل بالفعل في هذه الحصة',
      INVALID_BACKUP: 'ملف النسخة الاحتياطية غير صالح',
      WRONG_KEY: 'النسخة الاحتياطية لا تخص هذا الجهاز أو تالفة',
      INVALID_PASSWORD: 'كلمة المرور غير صحيحة',
      INVALID_CONFIRMATION: 'عبارة التأكيد غير مطابقة',
      LICENSE_READONLY: 'البرنامج في وضع القراءة فقط',
      WRONG_USER: 'هذا الحساب لا يطابق الحساب المقفول',
      WRONG_UNLOCK_METHOD: 'طريقة فتح القفل غير صحيحة',
      SETUP_ALREADY_DONE: 'تم إعداد البرنامج بالفعل',
      INVALID_USERNAME: 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية على الأقل',
      WEAK_PASSWORD: 'كلمة المرور يجب ألا تقل عن 6 أحرف',
      INVALID_DISPLAY_NAME: 'الاسم المعروض غير صحيح',
      CAPACITY_FULL: 'المجموعة ممتلئة',
      CAPACITY_BELOW_STUDENTS: 'السعة أقل من عدد الطلاب الحاليين في المجموعة',
      GROUP_TIME_CONFLICT: 'يوجد تعارض مع مجموعة أخرى في نفس اليوم والوقت',
      INVALID_PRICE: 'سعر الصف يجب أن يكون أكبر من صفر',
      GRADE_IN_USE: 'لا يمكن إيقاف الصف لوجود طلاب أو مجموعات مرتبطة به',
      INVALID_STATUS: 'الحالة غير صحيحة',
      INVALID_TRANSITION: 'لا يمكن تنفيذ هذا الإجراء في الحالة الحالية',
      NO_ROSTER: 'لا يوجد طلاب في هذه الحصة',
      INVALID_SETTING: 'قيمة إعداد غير صحيحة',
      UNKNOWN_SETTING: 'إعداد غير معروف',
      FILE_NOT_FOUND: 'الملف غير موجود',
      EXPORT_FAILED: 'تعذر إنشاء الملف',
      LAST_BACKUP: 'لا يمكن حذف آخر نسخة احتياطية سليمة — أنشئ نسخة جديدة أولًا',
      REASON_REQUIRED: 'السبب مطلوب',
      ALREADY_ACTIVE: 'الطالب نشط بالفعل',
      ALREADY_PAUSED: 'الطالب موقوف بالفعل',
      ALREADY_ARCHIVED: 'الطالب مؤرشف بالفعل',
      ALREADY_CANCELLED: 'ملغي بالفعل — لا يمكن تنفيذ الإجراء مرتين',
      NOT_DUE: 'الاشتراك غير مستحق بعد — أول شهر مستحق أحدث من الشهر الحالي',
      NO_RECOVERY_FILE: 'النسخة الاحتياطية لا تحتوي ملف مفتاح الاسترجاع — استخدم نسخة أحدث',
      BACKUP_SOURCE_UNSUPPORTED: 'تعذر إنشاء نسخة احتياطية من قاعدة البيانات الحالية',
      DEGREE_OUT_OF_RANGE: 'الدرجة خارج النطاق المسموح للامتحان',
      INVALID_RECOVERY_KEY: 'مفتاح الاسترجاع غير صحيح — راجع المفتاح المطبوع عند الإعداد',
      INVALID_DEVICE_ID: 'رقم الجهاز غير صالح',
      DEMO_SEED_REFUSES_NON_DEMO_DB: 'لا يمكن إدخال بيانات العرض في قاعدة عمل حقيقية',
      INVALID_SORT: 'الترتيب غير صحيح',
      LATE_NOT_ALLOWED: 'تسجيل «متأخر» غير مفعّل في الإعدادات',
      MAKEUP_DISABLED: 'التعويض غير مفعّل في الإعدادات',
      LATE_PAYMENT_BLOCKED: 'الطالب متأخر في الدفع — سجّل حضوره بعد سداد المستحق أو بكلمة سر الأدمن',
      AFTER_HOURS: 'العمل بعد وقت الإغلاق غير مسموح — اطلب من الأدمن فتح العملية بكلمة المرور',
      EXEMPTION_DISABLED: 'الإعفاء غير مفعّل في الإعدادات',
      EXEMPTION_TYPE_DISABLED: 'نوع الإعفاء غير مسموح حسب الإعدادات',
      PRINT_RECEIPT_DISABLED: 'طباعة الإيصال غير مفعّلة في الإعدادات',
      UNSUPPORTED_FILE: 'اختر ملف Excel (xlsx) أو CSV فقط',
      IMPORT_EMPTY: 'الملف لا يحتوي على بيانات للاستيراد',
      IMPORT_TOO_LARGE: 'الحد الأقصى 5000 صف وحجم 10 ميجابايت لكل ملف',
      IMPORT_HAS_ERRORS: 'الملف يحتوي على صفوف بها أخطاء — صحّحها ثم أعد المحاولة',
      MISSING_MAPPING: 'حدّد عمود الاسم وعمود الصف على الأقل',
      UNKNOWN_COLUMN: 'أحد الأعمدة المختارة غير موجود في الملف',
      DUPLICATE_MAPPING: 'لا يمكن ربط عمودين لنفس الحقل',
      GRADE_NOT_FOUND: 'الصف غير موجود — استخدم اسم الصف كما هو في البرنامج',
      GROUP_NOT_FOUND: 'المجموعة غير موجودة أو غير مرتبطة بهذا الصف',
      DUPLICATE_STUDENT: 'هذا الطالب موجود بالفعل بنفس الاسم والموبايل',
      DUPLICATE_ROW: 'الطالب مكرر داخل الملف نفسه',
      INVALID_PHOTO_TYPE: 'اختر صورة PNG أو JPG أو WebP فقط',
      PHOTO_TOO_LARGE: 'حجم الصورة أكبر من 2 ميجابايت',
      INVALID_PHOTO: 'ملف الصورة غير صالح — اختر صورة أخرى',
      INVALID_PHOTO_SIZE: 'الصورة غير صالحة بعد التصغير — اختر صورة أخرى',
    };
    const base = error.code.split(':')[0] ?? error.code;
    return map[base] ?? error.message ?? 'حدث خطأ غير متوقع';
  }
  if (error instanceof Error) return error.message;
  return 'حدث خطأ غير متوقع';
}

/** Arabic text for a licence failure code carried by the bootstrap payload. */
export function licenseFailureText(failure?: string | null): string {
  if (!failure) return '';
  return errorText(new ApiError(failure, failure));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0] ?? '').join('');
}

export const PAYMENT_LABELS: Record<string, string> = {
  paid: 'مدفوع',
  due: 'مستحق',
  late: 'متأخر',
  exempt: 'معفي',
  not_due: 'غير مستحق بعد',
  active: 'نشط',
  cancelled: 'ملغي',
};

export const SESSION_STATUS_LABELS: Record<string, string> = {
  upcoming: 'قادمة',
  running: 'شغالة',
  finished: 'منتهية',
  cancelled: 'ملغية',
};

export const GROUP_DAY_LABELS: Record<string, string> = {
  sun: 'الأحد',
  mon: 'الإثنين',
  tue: 'الثلاثاء',
  wed: 'الأربعاء',
  thu: 'الخميس',
  fri: 'الجمعة',
  sat: 'السبت',
};
