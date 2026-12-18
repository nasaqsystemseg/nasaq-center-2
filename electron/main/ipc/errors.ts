const MESSAGES: Record<string, string> = {
  INVALID_INPUT: 'بيانات غير صالحة',
  INVALID_CHANNEL: 'طلب غير معروف',
  NOT_AUTHENTICATED: 'يجب تسجيل الدخول أولًا',
  FORBIDDEN: 'لا توجد صلاحية لتنفيذ هذا الإجراء',
  LOCKED: 'الشاشة مقفولة. أدخل بيانات الدخول للمتابعة',
  LOCKED_OUT: 'تم قفل الدخول مؤقتًا بسبب محاولات خاطئة. حاول بعد قليل',
  INVALID_CREDENTIALS: 'بيانات الدخول غير صحيحة',
  NOT_FOUND: 'العنصر غير موجود',
  DUPLICATE: 'مسجل بالفعل',
  ALREADY_PAID: 'مدفوع بالفعل',
  // B-A: a concurrent click with the same request id is answered with the
  // receipt it already wrote; the code only escapes if that receipt vanished.
  REQUEST_REPLAYED: 'تم تسجيل هذه الدفعة بالفعل — راجع آخر إيصال',
  ALREADY_CANCELLED: 'ملغي بالفعل — لا يمكن تنفيذ الإجراء مرتين',
  NOT_CANCELLED: 'الحصة غير ملغية — لا حاجة لإعادة فتحها',
  MIGRATION_BACKUP_FAILED: 'تعذّر حفظ نسخة احتياطية قبل تحديث قاعدة البيانات — تحقق من المساحة والصلاحيات',
  MIGRATION_FOREIGN_KEY_BROKEN: 'تحديث قاعدة البيانات لم يكتمل وتراجعت العملية — لا تُغيّر أي بيانات وأعد تشغيل البرنامج',
  CODE_AMBIGUOUS: 'هذا الرقم موجود في أكثر من صف — اختر الصف أولًا ثم اكتب الرقم',
  DAY_HAS_ACTIVE_SESSION: 'توجد حصة أخرى للمجموعة في هذا اليوم — أعد فتح اليوم كاملًا',
  ALREADY_ACTIVE: 'الحالة المطلوبة مطبقة بالفعل',
  ALREADY_PAUSED: 'الطالب موقوف بالفعل',
  ALREADY_ARCHIVED: 'الطالب مؤرشف بالفعل',
  NOT_DUE: 'الاشتراك غير مستحق بعد — أول شهر مستحق أحدث من الشهر الحالي',
  NOTE_REQUIRED: 'المبلغ صفر — اكتب ملاحظة توضح السبب',
  NOT_ARCHIVED: 'الطالب غير مؤرشف — لا يمكن استعادته',
  BILLING_START_LOCKED: 'بداية الاشتراك مقفولة بعد أول دفعة — ألغِ الدفعة أولًا لتعديلها',
  NO_RECOVERY_FILE: 'النسخة الاحتياطية لا تحتوي ملف مفتاح الاسترجاع — استخدم نسخة أحدث',
  BACKUP_SOURCE_UNSUPPORTED: 'تعذر إنشاء نسخة احتياطية من قاعدة البيانات الحالية',
  DEGREE_OUT_OF_RANGE: 'الدرجة خارج النطاق المسموح للامتحان',
  INVALID_RECOVERY_KEY: 'مفتاح الاسترجاع غير صحيح — راجع المفتاح المطبوع عند الإعداد',
  INVALID_DEVICE_ID: 'رقم الجهاز غير صالح',
  DEMO_SEED_REFUSES_NON_DEMO_DB: 'لا يمكن إدخال بيانات العرض في قاعدة عمل حقيقية',
  INVALID_DEPOSIT: 'قيمة العربون غير صحيحة',
  AMOUNT_EXCEEDS_REMAINING: 'المبلغ أكبر من المتبقي',
  CODE_MISMATCH: 'كود الطالب غير مطابق — أكد الحذف بالكود الصحيح',
  ALREADY_EXEMPT: 'الطالب معفي',
  OUTSIDE_GROUP: 'الطالب مش في المجموعة دي',
  SESSION_NOT_RUNNING: 'الحصة ليست شغالة',
  SESSION_FINISHED: 'الحصة منتهية. استخدم وضع التعديل',
  SESSION_HAS_ATTENDANCE: 'لا يمكن إلغاء حصة فيها حضور',
  INVALID_SESSION_TRANSITION: 'لا يمكن تنفيذ هذا الانتقال على حالة الحصة',
  INVALID_STUDENT: 'كود الطالب غير موجود في هذا الصف',
  WRONG_GRADE: 'الطالب مش من الصف المختار',
  INVALID_DEGREE: 'الدرجة خارج النطاق المسموح',
  INVALID_TIME: 'الوقت غير صالح — استخدم صيغة ساعة:دقيقة مثل 14:30',
  INVALID_NOTES: 'ملاحظة الحصة أطول من المسموح (1000 حرف)',
  DEGREE_EXISTS: 'الدرجة مسجلة بالفعل لهذا الطالب',
  PIN_TAKEN: 'الرقم السري مستخدم بالفعل',
  INVALID_PIN: 'الرقم السري يجب أن يكون 4 إلى 6 أرقام',
  WEAK_PASSWORD: 'كلمة المرور قصيرة (6 أحرف على الأقل)',
  USERNAME_TAKEN: 'اسم المستخدم مستخدم بالفعل',
  INVALID_USERNAME: 'اسم المستخدم غير صالح (3 أحرف لاتينية على الأقل)',
  INVALID_DISPLAY_NAME: 'الاسم غير صالح',
  LAST_ADMIN: 'لا يمكن إيقاف آخر حساب أدمن',
  SETUP_ALREADY_DONE: 'تم إنشاء حساب الأدمن بالفعل',
  NOT_ACTIVATED: 'البرنامج غير مفعل',
  LICENSE_READ_ONLY: 'النسخة منتهية — الوضع للقراءة فقط',
  MALFORMED_KEY: 'مفتاح التفعيل غير صالح',
  INVALID_SIGNATURE: 'توقيع المفتاح غير صالح',
  DEVICE_MISMATCH: 'المفتاح يخص جهازًا آخر',
  EXPIRED: 'انتهت صلاحية المفتاح',
  UNSUPPORTED_VERSION: 'إصدار المفتاح غير مدعوم',
  CLOCK_ROLLBACK: 'تم اكتشاف تغيير ساعة النظام للخلف',
  WRONG_USER: 'بيانات الدخول لا تخص المستخدم الحالي',
  WRONG_UNLOCK_METHOD: 'طريقة الفتح غير صحيحة',
  INVALID_SETTING: 'قيمة إعداد غير صالحة',
  UNKNOWN_SETTING: 'إعداد غير معروف',
  INSUFFICIENT_BALANCE: 'لا يوجد رصيد كافٍ',
  HANDOUT_NOT_PAID: 'لا يمكن التسليم قبل الدفع',
  RESERVATION_REQUIRED: 'يجب حجز المذكرة أولًا',
  IMPORT_INVALID: 'ملف الاستيراد غير صالح',
  BACKUP_INVALID: 'النسخة الاحتياطية غير صالحة',
  RESTORE_FAILED: 'فشل الاسترجاع',
  INTERNAL: 'حدث خطأ غير متوقع. تم تسجيل التفاصيل',
  PASSCODE_REQUIRED: 'كلمة سر الأدمن مطلوبة',
  CONFIRMATION_MISMATCH: 'عبارة التأكيد غير مطابقة',
  CAPACITY_FULL: 'المجموعة وصلت للحد الأقصى. يمكن للأدمن تجاوز السعة',
  REASON_REQUIRED: 'السبب مطلوب',
  SESSION_NOT_FOUND: 'الحصة غير موجودة',
  EXAM_NOT_FOUND: 'الامتحان غير موجود',
  INVALID_SESSION_KIND: 'نوع الحصة غير صالح',
  HANDOUT_NOT_FOUND: 'المذكرة غير موجودة',
  PAYMENT_NOT_FOUND: 'عملية الدفع غير موجودة',
  INVALID_DATE_RANGE: 'نطاق التاريخ غير صالح',
  BACKUP_NOT_FOUND: 'النسخة الاحتياطية غير موجودة',
  WRONG_PASSWORD: 'كلمة المرور غير صحيحة',
  DEMO_ONLY: 'هذه العملية متاحة في نسخة العرض فقط',
  LATE_NOT_ALLOWED: 'تسجيل «متأخر» غير مفعّل في الإعدادات',
  MAKEUP_DISABLED: 'التعويض غير مفعّل في الإعدادات',
  LATE_PAYMENT_BLOCKED: 'الطالب متأخر في الدفع — سجّل حضوره بعد سداد المستحق أو بكلمة سر الأدمن',
  AFTER_HOURS: 'العمل بعد وقت الإغلاق غير مسموح — اطلب من الأدمن فتح العملية بكلمة المرور',
  EXEMPTION_DISABLED: 'الإعفاء غير مفعّل في الإعدادات',
  EXEMPTION_TYPE_DISABLED: 'نوع الإعفاء غير مسموح حسب الإعدادات',
  PRINT_RECEIPT_DISABLED: 'طباعة الإيصال غير مفعّلة في الإعدادات',
  LOCKED_SETTING: 'هذا الإعداد مقفول بقرار من النظام ولا يمكن تغييره',
  INVALID_SETTINGS_FILE: 'ملف الإعدادات غير صالح — استخدم ملفًا صادرًا من نسق سنتر',
  UNSUPPORTED_SETTINGS_VERSION: 'إصدار ملف الإعدادات غير مدعوم — حدّث البرنامج أولًا',
  SETTING_NOT_TRANSFERABLE: 'هذا الإعداد خاص بالجهاز ولا يمكن استيراده من ملف',
  INVALID_PASSWORD: 'كلمة مرور الأدمن غير صحيحة',
  INVALID_LOGO_TYPE: 'صيغة الشعار غير مدعومة — استخدم PNG أو JPG أو SVG',
  INVALID_LOGO_FILE: 'ملف الشعار غير صالح أو تالف',
  LOGO_TOO_LARGE: 'حجم الشعار أكبر من 1 ميجابايت',
};

export interface EnvelopeOk<T> {
  ok: true;
  data: T;
}
export interface EnvelopeErr {
  ok: false;
  error: { code: string; message: string };
}
export type Envelope<T> = EnvelopeOk<T> | EnvelopeErr;

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export function toMessage(code: string): string {
  return MESSAGES[code] ?? MESSAGES.INTERNAL!;
}

/** Contract test hook: every code thrown in main must be present here. */
export function hasMessage(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(MESSAGES, code);
}

export function failure(code: string): EnvelopeErr {
  const clean = code.split(':')[0] ?? 'INTERNAL';
  return { ok: false, error: { code: clean, message: toMessage(clean) } };
}

export function success<T>(data: T): EnvelopeOk<T> {
  return { ok: true, data };
}
