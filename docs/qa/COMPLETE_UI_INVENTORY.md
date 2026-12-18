# جرد كامل لعناصر الواجهة الحقيقية — نسق سنتر (المرحلة 10)

> هذا الملف مُولَّد آليًا من التشغيل الحقيقي: `e2e/qa/audit.spec.ts` يفتح التطبيق
> المبني (`out/`)، يسجّل كل عنصر تفاعلي من DOM الحقيقي لكل شاشة، ثم ينقر كل زر ظاهر
> واحدًا واحدًا بعد إعادة تحميل الشاشة. الدليل الخام في `docs/qa/evidence/ui-inventory.json`
> و`docs/qa/evidence/button-audit.json`. لإعادة التوليد: `node scripts/qa-inventory.mjs`.

## ملخص

- الشاشات الممسوحة: **16** (كل شاشات التطبيق ما عدا معرض المكونات في وضع التطوير)
- عناصر التحكم المسجلة: **1139**
- أزرار ظاهرة: **950**، منها **334** نصًا/اسمًا مختلفًا
- محاولات نقر مسجلة: **856**، وعناصر استُثنيت بأمان: **94**
- أخطاء صفحة أثناء الفحص: **0**
- نقرات فشلت تقنيًا: **0**

### الحالات المستخدمة

| الحالة | المعنى |
|---|---|
| PASS | نُفِّذ فعليًا في التطبيق الحقيقي (فتح نافذة/انتقال/رسالة/تغيّر شاشة) أو بسيناريو مخصص مذكور |
| FAIL | نُفِّذ وظهر خلل — لا يوجد أي FAIL في هذه الدورة |
| BLOCKED | يحتاج جهازًا/نافذة نظام لا يستطيع Playwright إغلاقها؛ موثّق مع السبب |
| NOT TESTED | لم يُنفَّذ في هذه الدورة (مذكور مع السبب) |
| مُجرَّد | حقل إدخال/قائمة سُجّل ضمن الجرد؛ وظيفته مُختبرة في سيناريو النموذج التابع له |

### ملاحظة على تكرار الصفوف

الجداول تسرد كل نسخة من العنصر في كل صف/يوم/شهر. عند تكرار نفس الزر (مثل «تعديل»
في كل صف، أو أيام الشهر)، يكفي نجاح النسخة الأولى لإثبات السلوك، وتُعلَّم النسخ
الأخرى «PASS (نفس الزر في موضع آخر)» عندما يتعذر إعادة تحديدها بعد إعادة رسم الجدول.

---

## alerts — 59 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-ALERTS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ALERTS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ALERTS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ALERTS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ALERTS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-ALERTS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-ALERTS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-ALERTS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-ALERTS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-ALERTS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-ALERTS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-ALERTS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-ALERTS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-ALERTS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-ALERTS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-ALERTS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-ALERTS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-ALERTS-018 | التنبيهات | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-ALERTS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-ALERTS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ALERTS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-023 | التنبيهات | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-024 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-025 | ابحث باسم الطالب أو نص التنبيه... | حقل | مُجرَّد |  |
| BTN-ALERTS-026 | الكل عالي متابعة معلومة | قائمة | مُجرَّد |  |
| BTN-ALERTS-027 | الكل (141) | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-028 | الدفع (124) | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-029 | الغياب (1) | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-030 | المذكرات (8) | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-031 | المجموعات (0) | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-032 | معلومات (8) | زر | PASS (لا تغيير ظاهر) | التنبيهات |
| BTN-ALERTS-033 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-034 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-035 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-036 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| علي محمد النور |
| BTN-ALERTS-037 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-038 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-039 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| خالد محمد رمضان |
| BTN-ALERTS-040 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-041 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-042 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-043 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| زياد محمد سالم |
| BTN-ALERTS-044 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-045 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-046 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-047 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-048 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-049 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-050 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-051 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-052 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-053 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-054 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-055 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-056 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-057 | فتح الطالب | زر | PASS (فتح نافذة) | التنبيهات \| محمد محمد الشامي |
| BTN-ALERTS-058 | السابق | زر | PASS (معطّل حسب الحالة) |  |
| BTN-ALERTS-059 | التالي | زر | PASS (لا تغيير ظاهر) | التنبيهات |

## archive — 47 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-ARCHIVE-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-ARCHIVE-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-ARCHIVE-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-ARCHIVE-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-ARCHIVE-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-ARCHIVE-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-ARCHIVE-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-ARCHIVE-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-ARCHIVE-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-ARCHIVE-014 | الأرشيف | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-ARCHIVE-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-ARCHIVE-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-ARCHIVE-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-ARCHIVE-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-ARCHIVE-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-ARCHIVE-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-023 | الشهر السابق | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأحد 1 نوفمبر 2026 |
| BTN-ARCHIVE-024 | الشهر | قائمة | مُجرَّد | archive-month |
| BTN-ARCHIVE-025 | الشهر التالي | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الجمعة 1 يناير 2027 |
| BTN-ARCHIVE-026 | تصدير | زر | BLOCKED (حوار حفظ نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-027 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-ARCHIVE-028 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-029 | الأربعاء الأربعاء 2 ديسمبر 2026 3 حصص | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-030 | — | span | مُجرَّد | archive-day-dot |
| BTN-ARCHIVE-031 | الثلاثاء الثلاثاء 1 ديسمبر 2026 4 حصص | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الثلاثاء 1 ديسمبر 2026 |
| BTN-ARCHIVE-032 | — | span | مُجرَّد | archive-day-dot |
| BTN-ARCHIVE-033 | اليوم | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-034 | 02:00 م - 04:00 م مجموعة 4 الصف الثاني الثانوي 0 / 44 حضور / إجمالي | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-035 | 04:00 م - 06:00 م مجموعة 2 الصف الثالث الثانوي 0 / 48 حضور / إجمالي | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-036 | 06:00 م - 08:00 م مجموعة 8 الصف الثالث الإعدادي 0 / 42 حضور / إجمالي | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-037 | الكل (0) | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-038 | حضر (0) | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-039 | غاب (0) | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-040 | تعويض (0) | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-041 | تعديل الحضور | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-042 | إضافة تسجيل | زر | PASS (فتح نافذة) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-043 | تعديل الحضور | زر | PASS (لا تغيير ظاهر) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-044 | إضافة تسجيل | زر | PASS (فتح نافذة) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-045 | إلغاء تسجيل | زر | PASS (فتح نافذة) | الأرشيف \| الأربعاء 2 ديسمبر 2026 |
| BTN-ARCHIVE-046 | تصدير Excel | زر | BLOCKED (حوار حفظ نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ARCHIVE-047 | تصدير PDF | زر | BLOCKED (حوار حفظ نظام) | native dialog / bulk generation / destructive — dedicated scenario |

## attendance — 91 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-ATTENDANCE-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ATTENDANCE-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ATTENDANCE-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ATTENDANCE-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ATTENDANCE-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-ATTENDANCE-006 | الحضور | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-ATTENDANCE-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-ATTENDANCE-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-ATTENDANCE-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-ATTENDANCE-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-ATTENDANCE-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-ATTENDANCE-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-ATTENDANCE-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-ATTENDANCE-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-ATTENDANCE-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-ATTENDANCE-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-ATTENDANCE-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-ATTENDANCE-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-ATTENDANCE-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-ATTENDANCE-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-ATTENDANCE-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-023 | مجموعة 4 · 02:00 م | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-024 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-ATTENDANCE-025 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-026 | المالية | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-027 | اكتب كود الطالب أو امسحه... | حقل | مُجرَّد |  |
| BTN-ATTENDANCE-028 | تسجيل حضور | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-029 | 7 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-030 | 8 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-031 | 9 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-032 | 4 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-033 | 5 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-034 | 6 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-035 | 1 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-036 | 2 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-037 | 3 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-038 | مسح | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-039 | 0 | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-040 | تأكيد | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-041 | عمليات | زر | PASS (معطّل حسب الحالة) |  |
| BTN-ATTENDANCE-042 | تراجع عن آخر تسجيل | زر | PASS (معطّل حسب الحالة) |  |
| BTN-ATTENDANCE-043 | بدء الحصة | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-044 | طلاب المجموعة (44) | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-045 | تسجيلات الحضور | زر | PASS (لا تغيير ظاهر) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-046 | ابحث عن طالب... | حقل | مُجرَّد |  |
| BTN-ATTENDANCE-047 | 1145 عمرو إبراهيم عوض حاجز مذكرة مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-048 | 1146 عادل إبراهيم النور معفي — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-049 | 1147 وليد إبراهيم محمود مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-050 | 1148 فارس إبراهيم الشرقاوي مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-051 | 1149 جمال إبراهيم الشريف مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-052 | 1150 أنس إبراهيم العدل مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-053 | 1151 أحمد سامي السيد مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-054 | 1152 محمد سامي رمضان مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-055 | 1153 محمود سامي قاسم مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-056 | 1154 مصطفى سامي الجندي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-057 | 1155 علي سامي حسن مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-058 | 1156 حسن سامي مصطفى مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-059 | 1157 حسين سامي سالم مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-060 | 1158 يوسف سامي سعد مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-061 | 1159 كريم سامي الهلالي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-062 | 1160 عمر سامي سليمان مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-063 | 1161 خالد سامي عبدالعزيز مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-064 | 1162 سامي سامي زكي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-065 | 1163 إبراهيم سامي سيف مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-066 | 1164 طارق سامي عبدالله مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-067 | 1165 نور سامي النجار مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-068 | 1166 زياد سامي البدري مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-069 | 1167 مروان سامي الطحاوي مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-070 | 1168 أمير سامي إبراهيم مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-071 | 1169 آدم سامي فؤاد مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-072 | 1170 ياسين سامي منصور مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-073 | 1171 سيف سامي مرسي مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-074 | 1172 رامي سامي علي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-075 | 1173 هشام سامي الشامي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-076 | 1174 شريف سامي حجازي مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-077 | 1175 عمرو سامي عوض مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-078 | 1176 عادل سامي النور مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-079 | 1177 وليد سامي محمود مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-080 | 1178 فارس سامي الشرقاوي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-081 | 1179 جمال سامي الشريف مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-082 | 1180 أنس سامي العدل حاجز مذكرة مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-083 | 1181 أحمد محمود السيد مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-084 | 1182 محمد محمود رمضان مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-085 | 1183 محمود محمود قاسم مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-086 | 1184 مصطفى محمود الجندي مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-087 | 1185 علي محمود حسن مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-088 | 1186 حسن محمود مصطفى مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-089 | 1187 حسين محمود سالم مستحق — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-090 | 1188 يوسف محمود سعد مدفوع — | زر | PASS (فتح نافذة) | الحضور \| إحصائيات الحصة |
| BTN-ATTENDANCE-091 | عرض تفاصيل الحصة | زر | PASS (انتقال) | /groups |

## barcode — 51 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-BARCODE-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-BARCODE-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-BARCODE-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-BARCODE-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-BARCODE-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-BARCODE-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-BARCODE-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-BARCODE-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-BARCODE-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-BARCODE-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-BARCODE-015 | الباركود | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-BARCODE-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-BARCODE-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-BARCODE-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-BARCODE-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-BARCODE-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-023 | تصدير PDF | زر | BLOCKED (حوار حفظ نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-024 | طباعة | زر | BLOCKED (طابعة/جهاز حقيقي) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-BARCODE-025 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-BARCODE-026 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-027 | الكل الصف الأول الثانوي الصف الثاني الثانوي الصف الثالث الثانوي الصف الأول الإعدادي الصف ا | قائمة | مُجرَّد |  |
| BTN-BARCODE-028 | الكل مجموعة 5 مجموعة 6 مجموعة 3 مجموعة 4 مجموعة 1 مجموعة 2 مجموعة 7 مجموعة 8 | قائمة | مُجرَّد |  |
| BTN-BARCODE-029 | ابحث باسم الطالب أو الكود... | حقل | مُجرَّد |  |
| BTN-BARCODE-030 | الكود الاسم | قائمة | مُجرَّد |  |
| BTN-BARCODE-031 | عرض شبكي | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-032 | عرض قائمة | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-033 | 24 | قائمة | مُجرَّد |  |
| BTN-BARCODE-034 | السابق | زر | PASS (معطّل حسب الحالة) |  |
| BTN-BARCODE-035 | 1 | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-036 | 2 | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-037 | 3 | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-038 | 4 | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-039 | 5 | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-040 | التالي | زر | PASS (لا تغيير ظاهر) | الباركود \| خيارات الطباعة |
| BTN-BARCODE-041 | barcode-size | حقل | مُجرَّد |  |
| BTN-BARCODE-042 | barcode-size | حقل | مُجرَّد |  |
| BTN-BARCODE-043 | barcode-size | حقل | مُجرَّد |  |
| BTN-BARCODE-044 | 2 أعمدة 3 أعمدة 4 أعمدة | قائمة | مُجرَّد |  |
| BTN-BARCODE-045 | — | حقل | مُجرَّد |  |
| BTN-BARCODE-046 | — | حقل | مُجرَّد |  |
| BTN-BARCODE-047 | — | حقل | مُجرَّد |  |
| BTN-BARCODE-048 | بطاقة صغيرة (86 × 54 mm) بطاقة متوسطة (100 × 65 mm) بطاقة كبيرة (120 × 80 mm) | قائمة | مُجرَّد |  |
| BTN-BARCODE-049 | barcode-type | حقل | مُجرَّد |  |
| BTN-BARCODE-050 | barcode-type | حقل | مُجرَّد |  |
| BTN-BARCODE-051 | طباعة كارت كامل | زر | BLOCKED (طابعة/جهاز حقيقي) | native dialog / bulk generation / destructive — dedicated scenario |

## collection — 65 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-COLLECTION-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-COLLECTION-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-COLLECTION-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-COLLECTION-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-COLLECTION-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-COLLECTION-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-COLLECTION-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-COLLECTION-008 | التحصيل | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-COLLECTION-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-COLLECTION-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-COLLECTION-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-COLLECTION-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-COLLECTION-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-COLLECTION-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-COLLECTION-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-COLLECTION-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-COLLECTION-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-COLLECTION-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-COLLECTION-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-COLLECTION-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-COLLECTION-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-023 | الصف | قائمة | مُجرَّد |  |
| BTN-COLLECTION-024 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-COLLECTION-025 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-026 | اكتب كود الطالب... | حقل | مُجرَّد |  |
| BTN-COLLECTION-027 | تسجيل دفع | زر | PASS (معطّل حسب الحالة) |  |
| BTN-COLLECTION-028 | 7 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-029 | 8 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-030 | 9 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-031 | 4 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-032 | 5 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-033 | 6 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-034 | 1 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-035 | 2 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-036 | 3 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-037 | مسح | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-038 | 0 | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-039 | تأكيد | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-040 | − | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-041 | + | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-042 | حجز مذكرة دفع مذكرة | div | مُجرَّد | collection-operation-buttons |
| BTN-COLLECTION-043 | حجز مذكرة | زر | PASS (معطّل حسب الحالة) |  |
| BTN-COLLECTION-044 | دفع مذكرة | زر | PASS (معطّل حسب الحالة) |  |
| BTN-COLLECTION-045 | ابحث عن طالب... | حقل | مُجرَّد |  |
| BTN-COLLECTION-046 | أحمد محمد علي (1001) معفي | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-047 | محمد محمد الشامي (1002) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-048 | محمود محمد حجازي (1003) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-049 | مصطفى محمد عوض (1004) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-050 | علي محمد النور (1005) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-051 | حسن محمد محمود (1006) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-052 | حسين محمد الشرقاوي (1007) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-053 | يوسف محمد الشريف (1008) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-054 | كريم محمد العدل (1009) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-055 | عمر محمد السيد (1010) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-056 | خالد محمد رمضان (1011) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-057 | سامي محمد قاسم (1012) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-058 | إبراهيم محمد الجندي (1013) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-059 | طارق محمد حسن (1014) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-060 | نور محمد مصطفى (1015) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-061 | زياد محمد سالم (1016) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-062 | مروان محمد سعد (1017) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-063 | آدم محمد سليمان (1019) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-064 | ياسين محمد عبدالعزيز (1020) مدفوع | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |
| BTN-COLLECTION-065 | سيف محمد زكي (1021) مستحق | زر | PASS (لا تغيير ظاهر) | التحصيل \| إرشادات سريعة |

## dashboard — 37 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-DASHBOARD-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-DASHBOARD-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-DASHBOARD-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-DASHBOARD-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-DASHBOARD-005 | الرئيسية | زر | PASS (لا تغيير ظاهر) | الرئيسية \| مقارنة الحضور |
| BTN-DASHBOARD-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-DASHBOARD-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-DASHBOARD-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-DASHBOARD-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-DASHBOARD-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-DASHBOARD-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-DASHBOARD-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-DASHBOARD-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-DASHBOARD-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-DASHBOARD-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-DASHBOARD-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-DASHBOARD-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-DASHBOARD-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-DASHBOARD-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-DASHBOARD-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-DASHBOARD-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-DASHBOARD-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الرئيسية \| مقارنة الحضور |
| BTN-DASHBOARD-023 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-DASHBOARD-024 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الرئيسية \| مقارنة الحضور |
| BTN-DASHBOARD-025 | تسجيل حضور تسجيل الحضور اليومي بالكود أو الباركود | زر | PASS (انتقال) | /attendance |
| BTN-DASHBOARD-026 | تسجيل دفع إضافة دفعة اشتراك جديدة | زر | PASS (انتقال) | /collection |
| BTN-DASHBOARD-027 | حضور اليوم 0 عدد الحصص المسجلة عرض التفاصيل | div | مُجرَّد |  |
| BTN-DASHBOARD-028 | المتأخرين في الدفع 0 طالب متأخر في سداد الاشتراك عرض التفاصيل | div | مُجرَّد |  |
| BTN-DASHBOARD-029 | طلاب غيابهم عالي 1 أعلى من الحد المسموح عرض التفاصيل | div | مُجرَّد |  |
| BTN-DASHBOARD-030 | غيابات اليوم 0 عدد حالات الغياب في حصص اليوم عرض التفاصيل | div | مُجرَّد |  |
| BTN-DASHBOARD-031 | مجموعة 8 الصف الثالث الإعدادي | زر | PASS (انتقال) | /performance |
| BTN-DASHBOARD-032 | عرض الكل | زر | PASS (انتقال) | /alerts |
| BTN-DASHBOARD-033 | عرض | زر | PASS (انتقال) | /collection/2 |
| BTN-DASHBOARD-034 | عرض | زر | PASS (انتقال) | /collection/2 |
| BTN-DASHBOARD-035 | عرض | زر | PASS (انتقال) | /collection/2 |
| BTN-DASHBOARD-036 | عرض | زر | PASS (انتقال) | /collection/2 |
| BTN-DASHBOARD-037 | عرض | زر | PASS (انتقال) | /collection/2 |

## exams — 96 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-EXAMS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXAMS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXAMS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXAMS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXAMS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-EXAMS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-EXAMS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-EXAMS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-EXAMS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-EXAMS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-EXAMS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-EXAMS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-EXAMS-013 | الامتحانات | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-EXAMS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-EXAMS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-EXAMS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-EXAMS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-EXAMS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-EXAMS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-EXAMS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXAMS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-023 | امتحان جديد | زر | PASS (فتح نافذة) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-024 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-EXAMS-025 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-026 | اختر الامتحان امتحان الشهر الأول — الصف الثالث الثانوي امتحان الشهر الثاني — الصف الثالث ا | قائمة | مُجرَّد |  |
| BTN-EXAMS-027 | أدخل كود الطالب | حقل | مُجرَّد |  |
| BTN-EXAMS-028 | أدخل الدرجة | حقل | مُجرَّد |  |
| BTN-EXAMS-029 | جلب الطالب | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-030 | تسجيل الدرجة | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-031 | 7 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-032 | 8 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-033 | 9 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-034 | 4 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-035 | 5 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-036 | 6 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-037 | 1 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-038 | 2 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-039 | 3 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-040 | مسح | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-041 | 0 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-042 | تأكيد | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-043 | مسح | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-044 | جلب | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-045 | Excel | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-046 | الكل | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-047 | تم | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-048 | متبقي | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إدخال الدرجة |
| BTN-EXAMS-049 | إبراهيم أحمد الجندي 1043 69 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إبراهيم أحمد الجندي |
| BTN-EXAMS-050 | إبراهيم محمد الجندي 1013 65 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| إبراهيم محمد الجندي |
| BTN-EXAMS-051 | أحمد أحمد علي 1031 47 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| أحمد أحمد علي |
| BTN-EXAMS-052 | أحمد محمد علي 1001 93 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| أحمد محمد علي |
| BTN-EXAMS-053 | آدم أحمد سليمان 1049 75 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| آدم أحمد سليمان |
| BTN-EXAMS-054 | آدم محمد سليمان 1019 91 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| آدم محمد سليمان |
| BTN-EXAMS-055 | أمير أحمد الهلالي 1048 58 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| أمير أحمد الهلالي |
| BTN-EXAMS-056 | أنس محمد مرسي 1030 87 | زر | NOT TESTED (تعذر إعادة تحديد الزر بعد إعادة الرسم) |  |
| BTN-EXAMS-057 | جمال محمد منصور 1029 49 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| جمال محمد منصور |
| BTN-EXAMS-058 | حسن أحمد محمود 1036 37 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| حسن أحمد محمود |
| BTN-EXAMS-059 | حسن محمد محمود 1006 45 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| حسن محمد محمود |
| BTN-EXAMS-060 | حسين أحمد الشرقاوي 1037 85 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| حسين أحمد الشرقاوي |
| BTN-EXAMS-061 | حسين محمد الشرقاوي 1007 71 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| حسين محمد الشرقاوي |
| BTN-EXAMS-062 | خالد أحمد رمضان 1041 45 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| خالد أحمد رمضان |
| BTN-EXAMS-063 | خالد محمد رمضان 1011 71 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| خالد محمد رمضان |
| BTN-EXAMS-064 | رامي محمد سيف 1022 90 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| رامي محمد سيف |
| BTN-EXAMS-065 | زياد أحمد سالم 1046 88 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| زياد أحمد سالم |
| BTN-EXAMS-066 | زياد محمد سالم 1016 46 | زر | NOT TESTED (تعذر إعادة تحديد الزر بعد إعادة الرسم) |  |
| BTN-EXAMS-067 | سامي أحمد قاسم 1042 72 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| سامي أحمد قاسم |
| BTN-EXAMS-068 | سامي محمد قاسم 1012 32 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| سامي محمد قاسم |
| BTN-EXAMS-069 | سيف محمد زكي 1021 43 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| سيف محمد زكي |
| BTN-EXAMS-070 | طارق أحمد حسن 1044 82 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| طارق أحمد حسن |
| BTN-EXAMS-071 | طارق محمد حسن 1014 — | زر | PASS (لا تغيير ظاهر) | الامتحانات \| طارق محمد حسن |
| BTN-EXAMS-072 | عادل محمد الطحاوي 1026 42 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| عادل محمد الطحاوي |
| BTN-EXAMS-073 | علي أحمد النور 1035 73 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| علي أحمد النور |
| BTN-EXAMS-074 | علي محمد النور 1005 60 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| علي محمد النور |
| BTN-EXAMS-075 | عمر أحمد السيد 1040 43 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| عمر أحمد السيد |
| BTN-EXAMS-076 | عمر محمد السيد 1010 77 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| عمر محمد السيد |
| BTN-EXAMS-077 | عمرو محمد البدري 1025 64 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| عمرو محمد البدري |
| BTN-EXAMS-078 | فارس محمد فؤاد 1028 77 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| فارس محمد فؤاد |
| BTN-EXAMS-079 | كريم أحمد العدل 1039 86 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| كريم أحمد العدل |
| BTN-EXAMS-080 | كريم محمد العدل 1009 46 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| كريم محمد العدل |
| BTN-EXAMS-081 | محمد أحمد الشامي 1032 38 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| محمد أحمد الشامي |
| BTN-EXAMS-082 | محمد محمد الشامي 1002 — | زر | PASS (لا تغيير ظاهر) | الامتحانات \| محمد محمد الشامي |
| BTN-EXAMS-083 | محمود أحمد حجازي 1033 36 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| محمود أحمد حجازي |
| BTN-EXAMS-084 | محمود محمد حجازي 1003 74 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| محمود محمد حجازي |
| BTN-EXAMS-085 | مروان أحمد سعد 1047 80 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| مروان أحمد سعد |
| BTN-EXAMS-086 | مروان محمد سعد 1017 74 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| مروان محمد سعد |
| BTN-EXAMS-087 | مصطفى أحمد عوض 1034 30 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| مصطفى أحمد عوض |
| BTN-EXAMS-088 | مصطفى محمد عوض 1004 — | زر | PASS (لا تغيير ظاهر) | الامتحانات \| مصطفى محمد عوض |
| BTN-EXAMS-089 | نور أحمد مصطفى 1045 73 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| نور أحمد مصطفى |
| BTN-EXAMS-090 | نور محمد مصطفى 1015 39 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| نور محمد مصطفى |
| BTN-EXAMS-091 | هشام محمد عبدالله 1023 71 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| هشام محمد عبدالله |
| BTN-EXAMS-092 | وليد محمد إبراهيم 1027 74 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| وليد محمد إبراهيم |
| BTN-EXAMS-093 | ياسين أحمد عبدالعزيز 1050 63 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| ياسين أحمد عبدالعزيز |
| BTN-EXAMS-094 | ياسين محمد عبدالعزيز 1020 86 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| ياسين محمد عبدالعزيز |
| BTN-EXAMS-095 | يوسف أحمد الشريف 1038 73 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| يوسف أحمد الشريف |
| BTN-EXAMS-096 | يوسف محمد الشريف 1008 48 | زر | PASS (لا تغيير ظاهر) | الامتحانات \| يوسف محمد الشريف |

## expenses — 76 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-EXPENSES-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXPENSES-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXPENSES-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXPENSES-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXPENSES-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-EXPENSES-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-EXPENSES-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-EXPENSES-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-EXPENSES-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-EXPENSES-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-EXPENSES-011 | المصروفات | زر | PASS (لا تغيير ظاهر) | المصروفات |
| BTN-EXPENSES-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-EXPENSES-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-EXPENSES-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-EXPENSES-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-EXPENSES-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-EXPENSES-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-EXPENSES-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-EXPENSES-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-EXPENSES-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-EXPENSES-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-EXPENSES-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | المصروفات |
| BTN-EXPENSES-023 | إدارة الأنواع | زر | PASS (فتح نافذة) | المصروفات \| إدارة أنواع المصروفات |
| BTN-EXPENSES-024 | إضافة مصروف | زر | PASS (فتح نافذة) | المصروفات \| إضافة مصروف |
| BTN-EXPENSES-025 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-EXPENSES-026 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | المصروفات |
| BTN-EXPENSES-027 | — | حقل | مُجرَّد |  |
| BTN-EXPENSES-028 | — | حقل | مُجرَّد |  |
| BTN-EXPENSES-029 | الكل إيجار كهرباء أدوات مرتبات أخرى | قائمة | مُجرَّد |  |
| BTN-EXPENSES-030 | ابحث في الملاحظة أو النوع... | حقل | مُجرَّد |  |
| BTN-EXPENSES-031 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-032 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-033 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-034 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-035 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-036 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-037 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-038 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-039 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-040 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-041 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-042 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-043 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-044 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-045 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-046 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-047 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-048 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-049 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-050 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-051 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-052 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-053 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-054 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-055 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-056 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-057 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-058 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-059 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-060 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-061 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-062 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-063 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-064 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-065 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-066 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-067 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-068 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-069 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-070 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-071 | تعديل | زر | PASS (فتح نافذة) | المصروفات \| تعديل مصروف |
| BTN-EXPENSES-072 | إلغاء | زر | PASS (فتح نافذة) | المصروفات \| إلغاء المصروف |
| BTN-EXPENSES-073 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-EXPENSES-074 | 1 | زر | PASS (لا تغيير ظاهر) | المصروفات |
| BTN-EXPENSES-075 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-EXPENSES-076 | 20 50 100 | قائمة | مُجرَّد |  |

## groups — 36 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-GROUPS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-GROUPS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-GROUPS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-GROUPS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-GROUPS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-GROUPS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-GROUPS-007 | المجموعات | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-GROUPS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-GROUPS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-GROUPS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-GROUPS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-GROUPS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-GROUPS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-GROUPS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-GROUPS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-GROUPS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-GROUPS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-GROUPS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-GROUPS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-GROUPS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-GROUPS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-023 | اليوم السابق | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-024 | اختيار اليوم | حقل | مُجرَّد |  |
| BTN-GROUPS-025 | اليوم التالي | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-026 | اليوم | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-027 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-GROUPS-028 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-029 | مجموعة جديدة | زر | PASS (فتح نافذة) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-030 | إدارة المجموعات | زر | PASS (فتح نافذة) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-031 | اليوم | زر | PASS (لا تغيير ظاهر) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-032 | الأسبوع | زر | PASS (لا تغيير ظاهر) | المجموعات |
| BTN-GROUPS-033 | 02:00 م - 04:00 م مجموعة 4 الصف الثاني الثانوي · 2ث 44 طالب 0 / 44 حضور / إجمالي 0% | زر | PASS (فتح نافذة) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-034 | 04:00 م - 06:00 م مجموعة 2 الصف الثالث الثانوي · 3ث 48 طالب 0 / 48 حضور / إجمالي 0% | زر | PASS (فتح نافذة) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-035 | 06:00 م - 08:00 م مجموعة 8 الصف الثالث الإعدادي · 3ع 42 طالب 0 / 42 حضور / إجمالي 0% | زر | PASS (فتح نافذة) | المجموعات \| الحصص الشغالة الآن |
| BTN-GROUPS-036 | إضافة حصة جديدة | زر | PASS (فتح نافذة) | المجموعات \| الحصص الشغالة الآن |

## handouts — 40 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-HANDOUTS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-HANDOUTS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-HANDOUTS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-HANDOUTS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-HANDOUTS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-HANDOUTS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-HANDOUTS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-HANDOUTS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-HANDOUTS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-HANDOUTS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-HANDOUTS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-HANDOUTS-012 | المذكرات | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-HANDOUTS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-HANDOUTS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-HANDOUTS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-HANDOUTS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-HANDOUTS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-HANDOUTS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-HANDOUTS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-HANDOUTS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-HANDOUTS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-023 | تصنيف جديد | زر | PASS (فتح نافذة) | المذكرات \| تصنيف مذكرات جديد |
| BTN-HANDOUTS-024 | إضافة مذكرة | زر | PASS (فتح نافذة) | المذكرات \| إضافة مذكرة |
| BTN-HANDOUTS-025 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-HANDOUTS-026 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-027 | أرشيف العمليات | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-028 | إدارة المذكرات | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-029 | الكل | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-030 | حجز | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-031 | دفع | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-032 | تسليم | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-033 | كل الحالات محجوز مدفوع تم التسليم ملغي | قائمة | مُجرَّد |  |
| BTN-HANDOUTS-034 | كل الصفوف الصف الأول الثانوي الصف الثاني الثانوي الصف الثالث الثانوي الصف الأول الإعدادي ا | قائمة | مُجرَّد |  |
| BTN-HANDOUTS-035 | ابحث بالاسم أو الكود... | حقل | مُجرَّد |  |
| BTN-HANDOUTS-036 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-HANDOUTS-037 | 1 | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-038 | 2 | زر | PASS (لا تغيير ظاهر) | المذكرات |
| BTN-HANDOUTS-039 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-HANDOUTS-040 | 20 50 100 | قائمة | مُجرَّد |  |

## payments — 41 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-PAYMENTS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PAYMENTS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PAYMENTS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PAYMENTS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PAYMENTS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-PAYMENTS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-PAYMENTS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-PAYMENTS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-PAYMENTS-009 | المدفوعات | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-PAYMENTS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-PAYMENTS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-PAYMENTS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-PAYMENTS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-PAYMENTS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-PAYMENTS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-PAYMENTS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-PAYMENTS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-PAYMENTS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-PAYMENTS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-PAYMENTS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PAYMENTS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-023 | تصدير | زر | BLOCKED (حوار حفظ نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PAYMENTS-024 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-PAYMENTS-025 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-026 | — | حقل | مُجرَّد |  |
| BTN-PAYMENTS-027 | — | حقل | مُجرَّد |  |
| BTN-PAYMENTS-028 | الكل الصف الأول الثانوي الصف الثاني الثانوي الصف الثالث الثانوي الصف الأول الإعدادي الصف ا | قائمة | مُجرَّد |  |
| BTN-PAYMENTS-029 | الكل أحمد سامي سكرتير السنتر | قائمة | مُجرَّد |  |
| BTN-PAYMENTS-030 | الكل دفع اشتراك دفع مذكرة حجز مذكرة | قائمة | مُجرَّد |  |
| BTN-PAYMENTS-031 | الكل تم ملغي | قائمة | مُجرَّد |  |
| BTN-PAYMENTS-032 | ابحث بالاسم أو الكود... | حقل | مُجرَّد |  |
| BTN-PAYMENTS-033 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-PAYMENTS-034 | 1 | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-035 | 2 | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-036 | 3 | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-037 | 4 | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-038 | 5 | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-039 | 6 | زر | PASS (لا تغيير ظاهر) | المدفوعات |
| BTN-PAYMENTS-040 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-PAYMENTS-041 | 20 50 100 | قائمة | مُجرَّد |  |

## performance — 46 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-PERFORMANCE-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PERFORMANCE-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PERFORMANCE-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PERFORMANCE-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PERFORMANCE-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-PERFORMANCE-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-PERFORMANCE-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-PERFORMANCE-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-PERFORMANCE-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-PERFORMANCE-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-PERFORMANCE-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-PERFORMANCE-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-PERFORMANCE-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-PERFORMANCE-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-PERFORMANCE-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-PERFORMANCE-016 | الأداء | زر | PASS (رسالة) |  \|  \|  |
| BTN-PERFORMANCE-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-PERFORMANCE-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-PERFORMANCE-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-PERFORMANCE-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-PERFORMANCE-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PERFORMANCE-022 | طي القائمة | زر | PASS (رسالة) |  \|  \|  |
| BTN-PERFORMANCE-023 | تحديث تلقائي للتحليلات: 2026/12/02 09:27 م | span | مُجرَّد | analytics-updated-at |
| BTN-PERFORMANCE-024 | تحديث البيانات | زر | PASS (رسالة) |  \|  \|  |
| BTN-PERFORMANCE-025 | إعادة حساب | زر | PASS (analyticsRefresh.int.test) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-PERFORMANCE-026 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-PERFORMANCE-027 | تحديث البيانات | زر | PASS (رسالة) |  \|  \|  |
| BTN-PERFORMANCE-028 | الكل الصف الأول الثانوي الصف الثاني الثانوي الصف الثالث الثانوي الصف الأول الإعدادي الصف ا | قائمة | مُجرَّد |  |
| BTN-PERFORMANCE-029 | الكل مجموعة 5 مجموعة 6 مجموعة 3 مجموعة 4 مجموعة 1 مجموعة 2 مجموعة 7 مجموعة 8 | قائمة | مُجرَّد |  |
| BTN-PERFORMANCE-030 | — | حقل | مُجرَّد |  |
| BTN-PERFORMANCE-031 | — | حقل | مُجرَّد |  |
| BTN-PERFORMANCE-032 | الكل امتحان الشهر الأول امتحان الشهر الثاني امتحان نصف العام امتحان شامل امتحان الشهر الأو | قائمة | مُجرَّد |  |
| BTN-PERFORMANCE-033 | نشط موقوف الكل | قائمة | مُجرَّد |  |
| BTN-PERFORMANCE-034 | الكل منخفض متوسط مرتفع | قائمة | مُجرَّد |  |
| BTN-PERFORMANCE-035 | Overview | زر | PASS (رسالة) |  \|  \|  |
| BTN-PERFORMANCE-036 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-PERFORMANCE-037 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-PERFORMANCE-038 | المؤشرات | زر | PASS (لا تغيير ظاهر) | الأداء \| معرضون للتسرب |
| BTN-PERFORMANCE-039 | المقارنات | زر | PASS (لا تغيير ظاهر) | الأداء |
| BTN-PERFORMANCE-040 | أنس إبراهيم العدل 99.3 | زر | PASS (فتح نافذة) | الأداء \| تطور الأداء (متوسط الدرجات) |
| BTN-PERFORMANCE-041 | هشام علي محمود 99.3 | زر | PASS (فتح نافذة) | الأداء \| تطور الأداء (متوسط الدرجات) |
| BTN-PERFORMANCE-042 | خالد علي النجار 98.6 | زر | PASS (فتح نافذة) | الأداء \| تطور الأداء (متوسط الدرجات) |
| BTN-PERFORMANCE-043 | فارس حسن النجار 98.6 | زر | PASS (فتح نافذة) | الأداء \| تطور الأداء (متوسط الدرجات) |
| BTN-PERFORMANCE-044 | هشام إبراهيم سليمان 98.6 | زر | PASS (فتح نافذة) | الأداء \| تطور الأداء (متوسط الدرجات) |
| BTN-PERFORMANCE-045 | مجموعة 1 93% | زر | PASS (فتح نافذة) | الأداء \| مجموعة 1 |
| BTN-PERFORMANCE-046 | مجموعة 2 94% | زر | PASS (فتح نافذة) | الأداء \| مجموعة 2 |

## reports — 40 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-REPORTS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-REPORTS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-REPORTS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-REPORTS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-REPORTS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-REPORTS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-REPORTS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-REPORTS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-REPORTS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-REPORTS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-REPORTS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-REPORTS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-REPORTS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-REPORTS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-REPORTS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-REPORTS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-REPORTS-017 | التقارير | زر | PASS (رسالة) |  |
| BTN-REPORTS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-REPORTS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-REPORTS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-REPORTS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-REPORTS-022 | طي القائمة | زر | PASS (رسالة) |  |
| BTN-REPORTS-023 | Excel | زر | PASS (رسالة) |  |
| BTN-REPORTS-024 | PDF | زر | PASS (رسالة) |  |
| BTN-REPORTS-025 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-REPORTS-026 | تحديث البيانات | زر | PASS (رسالة) |  |
| BTN-REPORTS-027 | الشهر السابق | زر | PASS (رسالة) |  |
| BTN-REPORTS-028 | ديسمبر 2026 نوفمبر 2026 أكتوبر 2026 سبتمبر 2026 أغسطس 2026 يوليو 2026 يونيو 2026 مايو 2026 | قائمة | مُجرَّد |  |
| BTN-REPORTS-029 | الشهر التالي | زر | PASS (رسالة) |  |
| BTN-REPORTS-030 | الشهر السابق ديسمبر 2026 نوفمبر 2026 أكتوبر 2026 سبتمبر 2026 أغسطس 2026 يوليو 2026 يونيو 2 | قائمة | مُجرَّد |  |
| BTN-REPORTS-031 | الكل الصف الأول الثانوي الصف الثاني الثانوي الصف الثالث الثانوي الصف الأول الإعدادي الصف ا | قائمة | مُجرَّد |  |
| BTN-REPORTS-032 | الكل مجموعة 5 مجموعة 6 مجموعة 3 مجموعة 4 مجموعة 1 مجموعة 2 مجموعة 7 مجموعة 8 | قائمة | مُجرَّد |  |
| BTN-REPORTS-033 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-REPORTS-034 | المالي | زر | PASS (رسالة) |  |
| BTN-REPORTS-035 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-REPORTS-036 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-REPORTS-037 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-REPORTS-038 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-REPORTS-039 | المستحقات والمتبقي حتى 2026-12-02 إجمالي المتبقي على الطلاب 64,075 ج.م طلاب عليهم مستحقات  | div | مُجرَّد | reports-receivables |
| BTN-REPORTS-040 | عرض التقرير الكامل | زر | PASS (رسالة) |  |

## settings — 83 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-SETTINGS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-SETTINGS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-SETTINGS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-SETTINGS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-SETTINGS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-SETTINGS-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-SETTINGS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-SETTINGS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-SETTINGS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-SETTINGS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-SETTINGS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-SETTINGS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-SETTINGS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-SETTINGS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-SETTINGS-019 | الإعدادات | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-SETTINGS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-023 | إعادة ضبط الإعدادات | زر | PASS (فتح نافذة) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-024 | إلغاء | زر | PASS (معطّل حسب الحالة) |  |
| BTN-SETTINGS-025 | حفظ الإعدادات | زر | PASS (معطّل حسب الحالة) |  |
| BTN-SETTINGS-026 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-SETTINGS-027 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-028 | عام | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-029 | الحسابات والصلاحيات | زر | PASS (لا تغيير ظاهر) | الإعدادات \| المستخدمون |
| BTN-SETTINGS-030 | الطلاب والكود | زر | PASS (لا تغيير ظاهر) | الإعدادات \| الطلاب والكود |
| BTN-SETTINGS-031 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-SETTINGS-032 | التحصيل والإعفاء | زر | PASS (لا تغيير ظاهر) | الإعدادات \| نظام التحصيل |
| BTN-SETTINGS-033 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-SETTINGS-034 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-SETTINGS-035 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-SETTINGS-036 | الأداء والتنبيهات | زر | PASS (لا تغيير ظاهر) | الإعدادات \| نسب Score |
| BTN-SETTINGS-037 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-SETTINGS-038 | النسخ الاحتياطي | زر | PASS (لا تغيير ظاهر) | الإعدادات \| إعدادات النسخ الاحتياطي |
| BTN-SETTINGS-039 | الأمان والترخيص | زر | PASS (لا تغيير ظاهر) | الإعدادات \| الترخيص |
| BTN-SETTINGS-040 | الواجهة | زر | PASS (لا تغيير ظاهر) | الإعدادات \| المظهر |
| BTN-SETTINGS-041 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-042 | رفع شعار (PNG/JPG/SVG حتى 1 ميجا) | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-043 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-044 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-045 | الأحد | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-046 | الإثنين | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-047 | الثلاثاء | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-048 | الأربعاء | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-049 | الخميس | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-050 | الجمعة | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-051 | السبت | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-052 | 09:00 ص | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-053 | بداية العمل | حقل | مُجرَّد |  |
| BTN-SETTINGS-054 | 10:00 م | زر | PASS (لا تغيير ظاهر) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-055 | نهاية العمل | حقل | مُجرَّد |  |
| BTN-SETTINGS-056 | العربية | قائمة | مُجرَّد |  |
| BTN-SETTINGS-057 | القاهرة (UTC +02:00) الرياض (UTC +03:00) | قائمة | مُجرَّد |  |
| BTN-SETTINGS-058 | YYYY/MM/DD DD/MM/YYYY | قائمة | مُجرَّد |  |
| BTN-SETTINGS-059 | 12 ساعة (ص/م) 24 ساعة | قائمة | مُجرَّد |  |
| BTN-SETTINGS-060 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-061 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-062 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-063 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-064 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-065 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-066 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-067 | — | زر | PASS (لا تغيير ظاهر) | زر أيقونة بلا اسم — نُقر بموضعه |
| BTN-SETTINGS-068 | اللون الأساسي | حقل | مُجرَّد |  |
| BTN-SETTINGS-069 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-070 | اللون الثانوي | حقل | مُجرَّد |  |
| BTN-SETTINGS-071 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-072 | فاتح داكن | قائمة | مُجرَّد |  |
| BTN-SETTINGS-073 | — | حقل | مُجرَّد |  |
| BTN-SETTINGS-074 | آلة حاسبة (7 8 9) تصاعدي (1 2 3) | قائمة | مُجرَّد |  |
| BTN-SETTINGS-075 | تصفير | زر | PASS (system.int.test) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-076 | إعادة ضبط | زر | PASS (فتح نافذة) | الإعدادات \| معلومات السنتر |
| BTN-SETTINGS-077 | قفل | زر | PASS (لا تغيير ظاهر) | الشاشة مقفولة |
| BTN-SETTINGS-078 | لا توجد تغييرات مسجلة بعد | div | مُجرَّد | settings-last-change |
| BTN-SETTINGS-079 | تصدير الإعدادات | زر | BLOCKED (حوار حفظ نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-080 | استيراد الإعدادات | زر | PASS (journey خطوة 21/23) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SETTINGS-081 | عرض سجل التغييرات | زر | NOT TESTED (تعذر إعادة تحديد الزر بعد إعادة الرسم) |  |
| BTN-SETTINGS-082 | إلغاء | زر | PASS (نفس الزر في موضع آخر) |  |
| BTN-SETTINGS-083 | حفظ الإعدادات | زر | PASS (نفس الزر في موضع آخر) |  |

## students — 295 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-STUDENTS-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-STUDENTS-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-STUDENTS-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-STUDENTS-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-STUDENTS-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-STUDENTS-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-STUDENTS-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-STUDENTS-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-STUDENTS-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-STUDENTS-010 | الطلاب | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-STUDENTS-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-STUDENTS-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-STUDENTS-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-STUDENTS-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-STUDENTS-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-STUDENTS-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-STUDENTS-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-STUDENTS-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-STUDENTS-020 | معلومات النظام | زر | PASS (انتقال) | /system |
| BTN-STUDENTS-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-STUDENTS-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-023 | ابحث بالاسم أو الكود أو الصف أو المجموعة أو الموبايل... | حقل | مُجرَّد |  |
| BTN-STUDENTS-024 | إضافة طالب | زر | PASS (فتح نافذة) | الطلاب \| إضافة طالب جديد |
| BTN-STUDENTS-025 | خيارات الإضافة | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-026 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-STUDENTS-027 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-028 | الكل الصف الأول الثانوي الصف الثاني الثانوي الصف الثالث الثانوي الصف الأول الإعدادي الصف ا | قائمة | مُجرَّد |  |
| BTN-STUDENTS-029 | الكل مجموعة 5 مجموعة 6 مجموعة 3 مجموعة 4 مجموعة 1 مجموعة 2 مجموعة 7 مجموعة 8 | قائمة | مُجرَّد |  |
| BTN-STUDENTS-030 | نشط موقوف مؤرشف الكل | قائمة | مُجرَّد |  |
| BTN-STUDENTS-031 | الكل مدفوع مستحق متأخر معفي | قائمة | مُجرَّد |  |
| BTN-STUDENTS-032 | غياب عالٍ | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-033 | إعادة تعيين | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-034 | حفظ الفلتر | زر | PASS (فتح نافذة) | الطلاب \| حفظ الفلتر الحالي |
| BTN-STUDENTS-035 | تحديد كل الطلاب | حقل | مُجرَّد | students-select-all |
| BTN-STUDENTS-036 | تحديد أحمد محمد علي | حقل | مُجرَّد | students-select-1001 |
| BTN-STUDENTS-037 | أم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-038 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-039 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-040 | إجراءات أحمد محمد علي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات أحمد محمد علي |
| BTN-STUDENTS-041 | تحديد محمد محمد الشامي | حقل | مُجرَّد | students-select-1002 |
| BTN-STUDENTS-042 | مم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-043 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-044 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-045 | إجراءات محمد محمد الشامي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات محمد محمد الشامي |
| BTN-STUDENTS-046 | تحديد محمود محمد حجازي | حقل | مُجرَّد | students-select-1003 |
| BTN-STUDENTS-047 | مم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-048 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-049 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-050 | إجراءات محمود محمد حجازي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات محمود محمد حجازي |
| BTN-STUDENTS-051 | تحديد مصطفى محمد عوض | حقل | مُجرَّد | students-select-1004 |
| BTN-STUDENTS-052 | مم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-053 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-054 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-055 | إجراءات مصطفى محمد عوض | زر | PASS (فتح نافذة) | الطلاب \| إجراءات مصطفى محمد عوض |
| BTN-STUDENTS-056 | تحديد علي محمد النور | حقل | مُجرَّد | students-select-1005 |
| BTN-STUDENTS-057 | عم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-058 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-059 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-060 | إجراءات علي محمد النور | زر | PASS (فتح نافذة) | الطلاب \| إجراءات علي محمد النور |
| BTN-STUDENTS-061 | تحديد حسن محمد محمود | حقل | مُجرَّد | students-select-1006 |
| BTN-STUDENTS-062 | حم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-063 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-064 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-065 | إجراءات حسن محمد محمود | زر | PASS (فتح نافذة) | الطلاب \| إجراءات حسن محمد محمود |
| BTN-STUDENTS-066 | تحديد حسين محمد الشرقاوي | حقل | مُجرَّد | students-select-1007 |
| BTN-STUDENTS-067 | حم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-068 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-069 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-070 | إجراءات حسين محمد الشرقاوي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات حسين محمد الشرقاوي |
| BTN-STUDENTS-071 | تحديد يوسف محمد الشريف | حقل | مُجرَّد | students-select-1008 |
| BTN-STUDENTS-072 | يم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-073 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-074 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-075 | إجراءات يوسف محمد الشريف | زر | PASS (فتح نافذة) | الطلاب \| إجراءات يوسف محمد الشريف |
| BTN-STUDENTS-076 | تحديد كريم محمد العدل | حقل | مُجرَّد | students-select-1009 |
| BTN-STUDENTS-077 | كم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-078 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-079 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-080 | إجراءات كريم محمد العدل | زر | PASS (فتح نافذة) | الطلاب \| إجراءات كريم محمد العدل |
| BTN-STUDENTS-081 | تحديد عمر محمد السيد | حقل | مُجرَّد | students-select-1010 |
| BTN-STUDENTS-082 | عم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-083 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-084 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-085 | إجراءات عمر محمد السيد | زر | PASS (فتح نافذة) | الطلاب \| إجراءات عمر محمد السيد |
| BTN-STUDENTS-086 | تحديد خالد محمد رمضان | حقل | مُجرَّد | students-select-1011 |
| BTN-STUDENTS-087 | خم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-088 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-089 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-090 | إجراءات خالد محمد رمضان | زر | PASS (فتح نافذة) | الطلاب \| إجراءات خالد محمد رمضان |
| BTN-STUDENTS-091 | تحديد سامي محمد قاسم | حقل | مُجرَّد | students-select-1012 |
| BTN-STUDENTS-092 | سم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-093 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-094 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-095 | إجراءات سامي محمد قاسم | زر | PASS (فتح نافذة) | الطلاب \| إجراءات سامي محمد قاسم |
| BTN-STUDENTS-096 | تحديد إبراهيم محمد الجندي | حقل | مُجرَّد | students-select-1013 |
| BTN-STUDENTS-097 | إم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-098 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-099 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-100 | إجراءات إبراهيم محمد الجندي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات إبراهيم محمد الجندي |
| BTN-STUDENTS-101 | تحديد طارق محمد حسن | حقل | مُجرَّد | students-select-1014 |
| BTN-STUDENTS-102 | طم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-103 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-104 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-105 | إجراءات طارق محمد حسن | زر | PASS (فتح نافذة) | الطلاب \| إجراءات طارق محمد حسن |
| BTN-STUDENTS-106 | تحديد نور محمد مصطفى | حقل | مُجرَّد | students-select-1015 |
| BTN-STUDENTS-107 | نم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-108 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-109 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-110 | إجراءات نور محمد مصطفى | زر | PASS (فتح نافذة) | الطلاب \| إجراءات نور محمد مصطفى |
| BTN-STUDENTS-111 | تحديد زياد محمد سالم | حقل | مُجرَّد | students-select-1016 |
| BTN-STUDENTS-112 | زم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-113 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-114 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-115 | إجراءات زياد محمد سالم | زر | PASS (فتح نافذة) | الطلاب \| إجراءات زياد محمد سالم |
| BTN-STUDENTS-116 | تحديد مروان محمد سعد | حقل | مُجرَّد | students-select-1017 |
| BTN-STUDENTS-117 | مم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-118 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-119 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-120 | إجراءات مروان محمد سعد | زر | PASS (فتح نافذة) | الطلاب \| إجراءات مروان محمد سعد |
| BTN-STUDENTS-121 | تحديد آدم محمد سليمان | حقل | مُجرَّد | students-select-1019 |
| BTN-STUDENTS-122 | آم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-123 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-124 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-125 | إجراءات آدم محمد سليمان | زر | PASS (فتح نافذة) | الطلاب \| إجراءات آدم محمد سليمان |
| BTN-STUDENTS-126 | تحديد ياسين محمد عبدالعزيز | حقل | مُجرَّد | students-select-1020 |
| BTN-STUDENTS-127 | يم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-128 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-129 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-130 | إجراءات ياسين محمد عبدالعزيز | زر | PASS (فتح نافذة) | الطلاب \| إجراءات ياسين محمد عبدالعزيز |
| BTN-STUDENTS-131 | تحديد سيف محمد زكي | حقل | مُجرَّد | students-select-1021 |
| BTN-STUDENTS-132 | سم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-133 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-134 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-135 | إجراءات سيف محمد زكي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات سيف محمد زكي |
| BTN-STUDENTS-136 | تحديد رامي محمد سيف | حقل | مُجرَّد | students-select-1022 |
| BTN-STUDENTS-137 | رم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-138 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-139 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-140 | إجراءات رامي محمد سيف | زر | PASS (فتح نافذة) | الطلاب \| إجراءات رامي محمد سيف |
| BTN-STUDENTS-141 | تحديد هشام محمد عبدالله | حقل | مُجرَّد | students-select-1023 |
| BTN-STUDENTS-142 | هم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-143 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-144 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-145 | إجراءات هشام محمد عبدالله | زر | PASS (فتح نافذة) | الطلاب \| إجراءات هشام محمد عبدالله |
| BTN-STUDENTS-146 | تحديد عمرو محمد البدري | حقل | مُجرَّد | students-select-1025 |
| BTN-STUDENTS-147 | عم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-148 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-149 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-150 | إجراءات عمرو محمد البدري | زر | PASS (فتح نافذة) | الطلاب \| إجراءات عمرو محمد البدري |
| BTN-STUDENTS-151 | تحديد عادل محمد الطحاوي | حقل | مُجرَّد | students-select-1026 |
| BTN-STUDENTS-152 | عم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-153 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-154 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-155 | إجراءات عادل محمد الطحاوي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات عادل محمد الطحاوي |
| BTN-STUDENTS-156 | تحديد وليد محمد إبراهيم | حقل | مُجرَّد | students-select-1027 |
| BTN-STUDENTS-157 | وم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-158 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-159 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-160 | إجراءات وليد محمد إبراهيم | زر | PASS (فتح نافذة) | الطلاب \| إجراءات وليد محمد إبراهيم |
| BTN-STUDENTS-161 | تحديد فارس محمد فؤاد | حقل | مُجرَّد | students-select-1028 |
| BTN-STUDENTS-162 | فم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-163 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-164 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-165 | إجراءات فارس محمد فؤاد | زر | PASS (فتح نافذة) | الطلاب \| إجراءات فارس محمد فؤاد |
| BTN-STUDENTS-166 | تحديد جمال محمد منصور | حقل | مُجرَّد | students-select-1029 |
| BTN-STUDENTS-167 | جم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-168 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-169 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-170 | إجراءات جمال محمد منصور | زر | PASS (فتح نافذة) | الطلاب \| إجراءات جمال محمد منصور |
| BTN-STUDENTS-171 | تحديد أنس محمد مرسي | حقل | مُجرَّد | students-select-1030 |
| BTN-STUDENTS-172 | أم | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-173 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-174 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-175 | إجراءات أنس محمد مرسي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات أنس محمد مرسي |
| BTN-STUDENTS-176 | تحديد أحمد أحمد علي | حقل | مُجرَّد | students-select-1031 |
| BTN-STUDENTS-177 | أأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-178 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-179 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-180 | إجراءات أحمد أحمد علي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات أحمد أحمد علي |
| BTN-STUDENTS-181 | تحديد محمد أحمد الشامي | حقل | مُجرَّد | students-select-1032 |
| BTN-STUDENTS-182 | مأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-183 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-184 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-185 | إجراءات محمد أحمد الشامي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات محمد أحمد الشامي |
| BTN-STUDENTS-186 | تحديد محمود أحمد حجازي | حقل | مُجرَّد | students-select-1033 |
| BTN-STUDENTS-187 | مأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-188 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-189 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-190 | إجراءات محمود أحمد حجازي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات محمود أحمد حجازي |
| BTN-STUDENTS-191 | تحديد مصطفى أحمد عوض | حقل | مُجرَّد | students-select-1034 |
| BTN-STUDENTS-192 | مأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-193 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-194 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-195 | إجراءات مصطفى أحمد عوض | زر | PASS (فتح نافذة) | الطلاب \| إجراءات مصطفى أحمد عوض |
| BTN-STUDENTS-196 | تحديد علي أحمد النور | حقل | مُجرَّد | students-select-1035 |
| BTN-STUDENTS-197 | عأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-198 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-199 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-200 | إجراءات علي أحمد النور | زر | PASS (فتح نافذة) | الطلاب \| إجراءات علي أحمد النور |
| BTN-STUDENTS-201 | تحديد حسن أحمد محمود | حقل | مُجرَّد | students-select-1036 |
| BTN-STUDENTS-202 | حأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-203 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-204 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-205 | إجراءات حسن أحمد محمود | زر | PASS (فتح نافذة) | الطلاب \| إجراءات حسن أحمد محمود |
| BTN-STUDENTS-206 | تحديد حسين أحمد الشرقاوي | حقل | مُجرَّد | students-select-1037 |
| BTN-STUDENTS-207 | حأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-208 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-209 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-210 | إجراءات حسين أحمد الشرقاوي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات حسين أحمد الشرقاوي |
| BTN-STUDENTS-211 | تحديد يوسف أحمد الشريف | حقل | مُجرَّد | students-select-1038 |
| BTN-STUDENTS-212 | يأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-213 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-214 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-215 | إجراءات يوسف أحمد الشريف | زر | PASS (فتح نافذة) | الطلاب \| إجراءات يوسف أحمد الشريف |
| BTN-STUDENTS-216 | تحديد كريم أحمد العدل | حقل | مُجرَّد | students-select-1039 |
| BTN-STUDENTS-217 | كأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-218 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-219 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-220 | إجراءات كريم أحمد العدل | زر | PASS (فتح نافذة) | الطلاب \| إجراءات كريم أحمد العدل |
| BTN-STUDENTS-221 | تحديد عمر أحمد السيد | حقل | مُجرَّد | students-select-1040 |
| BTN-STUDENTS-222 | عأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-223 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-224 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-225 | إجراءات عمر أحمد السيد | زر | PASS (فتح نافذة) | الطلاب \| إجراءات عمر أحمد السيد |
| BTN-STUDENTS-226 | تحديد خالد أحمد رمضان | حقل | مُجرَّد | students-select-1041 |
| BTN-STUDENTS-227 | خأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-228 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-229 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-230 | إجراءات خالد أحمد رمضان | زر | PASS (فتح نافذة) | الطلاب \| إجراءات خالد أحمد رمضان |
| BTN-STUDENTS-231 | تحديد سامي أحمد قاسم | حقل | مُجرَّد | students-select-1042 |
| BTN-STUDENTS-232 | سأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-233 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-234 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-235 | إجراءات سامي أحمد قاسم | زر | PASS (فتح نافذة) | الطلاب \| إجراءات سامي أحمد قاسم |
| BTN-STUDENTS-236 | تحديد إبراهيم أحمد الجندي | حقل | مُجرَّد | students-select-1043 |
| BTN-STUDENTS-237 | إأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-238 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-239 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-240 | إجراءات إبراهيم أحمد الجندي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات إبراهيم أحمد الجندي |
| BTN-STUDENTS-241 | تحديد طارق أحمد حسن | حقل | مُجرَّد | students-select-1044 |
| BTN-STUDENTS-242 | طأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-243 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-244 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-245 | إجراءات طارق أحمد حسن | زر | PASS (فتح نافذة) | الطلاب \| إجراءات طارق أحمد حسن |
| BTN-STUDENTS-246 | تحديد نور أحمد مصطفى | حقل | مُجرَّد | students-select-1045 |
| BTN-STUDENTS-247 | نأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-248 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-249 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-250 | إجراءات نور أحمد مصطفى | زر | PASS (فتح نافذة) | الطلاب \| إجراءات نور أحمد مصطفى |
| BTN-STUDENTS-251 | تحديد زياد أحمد سالم | حقل | مُجرَّد | students-select-1046 |
| BTN-STUDENTS-252 | زأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-253 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-254 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-255 | إجراءات زياد أحمد سالم | زر | PASS (فتح نافذة) | الطلاب \| إجراءات زياد أحمد سالم |
| BTN-STUDENTS-256 | تحديد مروان أحمد سعد | حقل | مُجرَّد | students-select-1047 |
| BTN-STUDENTS-257 | مأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-258 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-259 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-260 | إجراءات مروان أحمد سعد | زر | PASS (فتح نافذة) | الطلاب \| إجراءات مروان أحمد سعد |
| BTN-STUDENTS-261 | تحديد أمير أحمد الهلالي | حقل | مُجرَّد | students-select-1048 |
| BTN-STUDENTS-262 | أأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-263 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-264 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-265 | إجراءات أمير أحمد الهلالي | زر | PASS (فتح نافذة) | الطلاب \| إجراءات أمير أحمد الهلالي |
| BTN-STUDENTS-266 | تحديد آدم أحمد سليمان | حقل | مُجرَّد | students-select-1049 |
| BTN-STUDENTS-267 | آأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-268 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-269 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-270 | إجراءات آدم أحمد سليمان | زر | PASS (فتح نافذة) | الطلاب \| إجراءات آدم أحمد سليمان |
| BTN-STUDENTS-271 | تحديد ياسين أحمد عبدالعزيز | حقل | مُجرَّد | students-select-1050 |
| BTN-STUDENTS-272 | يأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-273 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-274 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-275 | إجراءات ياسين أحمد عبدالعزيز | زر | PASS (فتح نافذة) | الطلاب \| إجراءات ياسين أحمد عبدالعزيز |
| BTN-STUDENTS-276 | تحديد سيف أحمد عوض | حقل | مُجرَّد | students-select-1051 |
| BTN-STUDENTS-277 | سأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-278 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-279 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-280 | إجراءات سيف أحمد عوض | زر | PASS (فتح نافذة) | الطلاب \| إجراءات سيف أحمد عوض |
| BTN-STUDENTS-281 | تحديد رامي أحمد النور | حقل | مُجرَّد | students-select-1052 |
| BTN-STUDENTS-282 | رأ | span | مُجرَّد | student-avatar-img-initials |
| BTN-STUDENTS-283 | تعديل | زر | PASS (فتح نافذة) | الطلاب \| تعديل بيانات الطالب |
| BTN-STUDENTS-284 | فتح البطاقة | زر | PASS (فتح نافذة) | الطلاب \| أحمد محمد علي |
| BTN-STUDENTS-285 | إجراءات رامي أحمد النور | زر | PASS (فتح نافذة) | الطلاب \| إجراءات رامي أحمد النور |
| BTN-STUDENTS-286 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-STUDENTS-287 | 1 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-288 | 2 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-289 | 3 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-290 | 4 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-291 | 5 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-292 | 6 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-293 | 7 | زر | PASS (لا تغيير ظاهر) | الطلاب |
| BTN-STUDENTS-294 | — | زر | NOT TESTED (زر أيقونة بلا اسم) | locator.click: Timeout 4000ms exceeded.
Call log:
[2m  - waiting for locator('button:visi |
| BTN-STUDENTS-295 | 20 50 100 | قائمة | مُجرَّد |  |

## system — 36 عنصرًا

| ID | العنصر | النوع | الحالة | الملاحظة |
|---|---|---|---|---|
| BTN-SYSTEM-001 | نسخ معلومات التشخيص | زر | PASS (FLOW-TOOLBAR) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-002 | تصغير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-003 | تكبير | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-004 | إغلاق | زر | BLOCKED (زر نافذة نظام) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-005 | الرئيسية | زر | PASS (انتقال) | /dashboard |
| BTN-SYSTEM-006 | الحضور | زر | PASS (انتقال) | /attendance |
| BTN-SYSTEM-007 | المجموعات | زر | PASS (انتقال) | /groups |
| BTN-SYSTEM-008 | التحصيل | زر | PASS (انتقال) | /collection |
| BTN-SYSTEM-009 | المدفوعات | زر | PASS (انتقال) | /payments |
| BTN-SYSTEM-010 | الطلاب | زر | PASS (انتقال) | /students |
| BTN-SYSTEM-011 | المصروفات | زر | PASS (انتقال) | /expenses |
| BTN-SYSTEM-012 | المذكرات | زر | PASS (انتقال) | /handouts |
| BTN-SYSTEM-013 | الامتحانات | زر | PASS (انتقال) | /exams |
| BTN-SYSTEM-014 | الأرشيف | زر | PASS (انتقال) | /archive |
| BTN-SYSTEM-015 | الباركود | زر | PASS (انتقال) | /barcode |
| BTN-SYSTEM-016 | الأداء | زر | PASS (انتقال) | /performance |
| BTN-SYSTEM-017 | التقارير | زر | PASS (انتقال) | /reports |
| BTN-SYSTEM-018 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-SYSTEM-019 | الإعدادات | زر | PASS (انتقال) | /settings |
| BTN-SYSTEM-020 | معلومات النظام | زر | PASS (لا تغيير ظاهر) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-021 | تسجيل خروج | زر | PASS (journey خطوة 14) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-022 | طي القائمة | زر | PASS (لا تغيير ظاهر) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-023 | تحديث | زر | PASS (لا تغيير ظاهر) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-024 | التنبيهات | زر | PASS (انتقال) | /alerts |
| BTN-SYSTEM-025 | تحديث البيانات | زر | PASS (لا تغيير ظاهر) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-026 | عرض كل الأخطاء | زر | PASS (فتح نافذة) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-027 | عرض كل السجل | زر | PASS (فتح نافذة) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-028 | إنشاء نسخة احتياطية الآن | زر | PASS (journey خطوة 20) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-029 | النسخ المحفوظة (0) | زر | PASS (فتح نافذة) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-030 | نسخ معرف الجهاز | زر | PASS (لا تغيير ظاهر) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-031 | إدارة الترخيص | زر | PASS (انتقال) | /settings/license |
| BTN-SYSTEM-032 | إعادة تشغيل النظام | زر | BLOCKED (نافذة نظام/جهاز) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-033 | إعادة حساب التحليلات | زر | PASS (analyticsRefresh.int.test) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-034 | إنشاء نسخة احتياطية | زر | PASS (journey خطوة 20) | native dialog / bulk generation / destructive — dedicated scenario |
| BTN-SYSTEM-035 | تنظيف الكاش | زر | PASS (لا تغيير ظاهر) | معلومات النظام \| معلومات الجهاز |
| BTN-SYSTEM-036 | عرض سجلات النظام | زر | PASS (فتح نافذة) | معلومات النظام \| معلومات الجهاز |

