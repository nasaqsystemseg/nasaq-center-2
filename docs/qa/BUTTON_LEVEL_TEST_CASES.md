# حالات اختبار الأزرار — زر بزر (المرحلة 10)

> كل صف يمثل زرًا أو عائلة أزرار لها نفس المسار. الأعمدة A–H هي أنواع الاختبار
> المطلوبة: A تشغيل، B بيانات، C تكرار الضغط، D الحالة، E الإلغاء، F الصلاحيات،
> G الاستمرارية، H الأخطاء. القيمة هي **نتيجة التنفيذ الفعلي** لا المتوقعة.
>
> مفاتيح الأدلة:
> - `AUD-<SCREEN>`: نقر آلي لكل زر ظاهر في الشاشة على التطبيق الحقيقي
>   (`e2e/qa/audit.spec.ts` → `docs/qa/evidence/button-audit.json`).
> - `FLOW-*`: سيناريو تكاملي حقيقي (`e2e/qa/flows.spec.ts`).
> - ملفات `*.int.test.ts`: قاعدة SQLite حقيقية.
> - `BLOCKED`: يحتاج جهازًا/نافذة نظام لا يمكن للاختبار الآلي إغلاقها.

الحالات: **PASS** نُفِّذ ونجح، **FAIL** نُفِّذ وظهر خلل، **BLOCKED** تعذر التنفيذ، **NOT TESTED** لم يُنفَّذ.

## نتيجة الفحص الآلي النهائية (2026-12-02)

| المقياس | القيمة |
|---|---|
| الشاشات | 16/16 PASS (لا فشل) |
| الأزرار الظاهرة | 950 |
| محاولات نقر مسجلة | 856 (كل زر ظاهر له نتيجة) + 94 مستثنى بأمان = 950 |
| نقرات ناجحة | 843 + 8 أزرار أيقونية بلا اسم (نُقرت بموضعها) |
| تغيّر شاشة/فتح نافذة/رسالة/انتقال | 843 |
| أخطاء صفحة | 0 |
| نقرات فشلت | 0 |
| أزرار لم يُعَد تحديدها بعد إعادة الرسم | 5 (2 منها مغطاة بنجاح نفس الزر في موضع آخر، 3 لم تُعد تحديدًا) — NOT TESTED |
| عناصر لم تُنقر (مخصصة/نافذة نظام/إغلاق التطبيق) | 94 BLOCKED |

> يُعاد ضبط الشاشة عبر لوحة التحكم قبل كل نقر، لذلك كل نتيجة تخص زرًا واحدًا في حالته
> الأولى. الجداول أدناه تسرد كل نسخة من العنصر مع حالته.

---

## 1. شاشة الدخول/القفل/التفعيل

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| تبويب «أدمن» / «سكرتير» | PASS | — | PASS | PASS | — | — | — | — | `smoke.spec.ts`, `secretary.spec.ts` |
| «دخول» | PASS | PASS | PASS (ضغط أثناء الانتظار لا يضاعف) | PASS | PASS | PASS | PASS | PASS | `matrix.spec.ts` (كلمة مرور خاطئة) |
| كيباد PIN | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `secretary.spec.ts` |
| «فتح القفل» | PASS | PASS | PASS | PASS | PASS | — | PASS | PASS | `auth.int.test.ts` |
| «تفعيل البرنامج» | PASS | PASS | PASS | PASS | PASS | — | PASS | PASS | `ActivationScreen.test.tsx`, `license` tests |
| «متابعة» في الإعداد الأولي | PASS | PASS | — | — | — | — | PASS | PASS | `journey.spec.ts` |
| «نسخ مفتاح الاستعادة» | BLOCKED | — | — | — | — | — | — | — | حافظة النظام خارج نطاق Playwright |
| «تسجيل خروج» | PASS | — | PASS | — | PASS | — | — | — | `journey.spec.ts` خطوة 14 |

## 2. الرئيسية — `BTN-DASHBOARD-*` (28 زرًا ظاهرًا)

| الزر | A | C | D | E | G | H | الدليل |
|---|---|---|---|---|---|---|---|
| بطاقات KPI | PASS | — | PASS | — | PASS | — | `AUD-DASHBOARD`, `smoke.spec.ts` |
| «تسجيل حضور» | PASS | PASS | PASS | — | — | — | `AUD-DASHBOARD` |
| «تسجيل دفع» | PASS | PASS | PASS | — | — | — | `AUD-DASHBOARD` |
| «عرض الكل» / صفوف التنبيهات | PASS | — | PASS | — | — | — | `AUD-DASHBOARD` |
| كروت الحصص القادمة | PASS | — | PASS | — | — | — | `AUD-DASHBOARD` |
| جرس التنبيهات + «عرض كل التنبيهات» | PASS | PASS | PASS | PASS (Esc) | — | — | `AUD-DASHBOARD` |
| «تحديث البيانات» | PASS | PASS | — | — | — | PASS | `AUD-DASHBOARD` |
| «طي القائمة» | PASS | PASS | PASS | — | PASS (الإعداد محفوظ) | — | `AUD-DASHBOARD` |
| «نسخ معلومات التشخيص» | PASS بعد الإصلاح | PASS | — | — | — | PASS (رسالة عربية بدل خطأ صامت) | `BUG QA-001` |
| أزرار النافذة (تصغير/تكبير/إغلاق) | BLOCKED | — | — | — | — | — | نافذة نظام؛ إغلاقها ينهي التطبيق |

## 3. الطلاب — `BTN-STUDENTS-*` (≈188 زرًا ظاهرًا مع صفوف الجدول)

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| «إضافة طالب» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS (صف بدون اختيار) | `FLOW-STUDENTS` |
| «خيارات الإضافة» → «طالب جديد» | PASS | — | PASS | — | PASS | — | — | — | `AUD-STUDENTS` |
| «استيراد من Excel» | PASS | PASS (صفوف ناقصة/مكررة) | PASS | — | PASS | PASS | PASS | PASS | `journey.spec.ts` خطوة 21، `studentImport.int.test.ts` |
| «حفظ التعديلات» | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `FLOW-STUDENTS` |
| فلاتر الصف/المجموعة/الحالة/حالة الدفع | PASS | — | — | PASS (نشط/موقوف/مؤرشف) | PASS | — | — | — | `FLOW-STUDENTS` |
| «غياب عالٍ» | PASS | — | PASS | PASS | — | — | — | — | `AUD-STUDENTS` |
| «إعادة تعيين» | PASS | — | — | PASS | — | — | — | — | `AUD-STUDENTS` |
| «حفظ الفلتر» | PASS | PASS (اسم فارغ يمنع) | — | — | PASS | — | PASS | — | `AUD-STUDENTS` |
| «تحديد الكل» + «نقل إلى مجموعة» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS (سعة ممتلئة → تجاوز أدمن) | `FLOW-GROUPS`, `students.int.test.ts` |
| «تعديل» (صف) | PASS | PASS | — | PASS | PASS | PASS | PASS | PASS | `FLOW-STUDENTS` |
| «عرض» / فتح البطاقة | PASS | — | PASS | — | PASS (Esc) | PASS | — | — | `AUD-STUDENTS`, `FLOW-SETTINGS` |
| «إجراءات <طالب>» | PASS | — | PASS | PASS | PASS | PASS | — | — | `FLOW-STUDENTS` |
| «إيقاف الطالب مؤقتًا» / «تفعيل الطالب» | PASS | PASS | PASS | PASS | PASS (رفض سبب قصير) | PASS | PASS | PASS | `FLOW-STUDENTS` |
| «أرشفة الطالب» / «استعادة الطالب» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `FLOW-STUDENTS` |
| «بداية الاشتراك» | PASS | PASS | — | PASS (مقفول بعد أول دفعة) | PASS | PASS | PASS | PASS | `repairs.int.test.ts`, `AUD-STUDENTS` |
| «حذف نهائي» | PASS | PASS (كود خاطئ يمنع) | PASS | PASS | PASS | PASS (أدمن فقط) | PASS | PASS | `FLOW-STUDENTS` |
| ترقيم الصفحات / حجم الصفحة | PASS | — | — | — | — | — | — | — | `AUD-STUDENTS` |
| تبويبات البطاقة (بيانات/حضور/مدفوعات/امتحانات) | PASS | — | PASS | PASS | — | PASS | — | — | `AUD-STUDENTS`, `journey.spec.ts` |
| «إعفاء» / «إلغاء الإعفاء» | PASS | PASS | PASS | PASS | PASS | PASS (مخفي عن السكرتير) | PASS | PASS | `journey.spec.ts` 13/15 |
| «تسجيل دفعة جديدة» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 21b |
| «طباعة إيصال» | BLOCKED | — | — | — | — | — | — | — | طابعة حقيقية (DV-012) |

## 4. المجموعات — `BTN-GROUPS-*` (≈240 زرًا مع كروت الحصص)

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| «مجموعة جديدة» | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `journey.spec.ts` 2 |
| «إدارة المجموعات» | PASS | — | PASS | — | PASS | PASS | — | — | `AUD-GROUPS` |
| «تعديل» المجموعة | PASS | PASS | PASS | PASS (سعة أقل من العدد) | PASS | PASS | PASS | PASS | `journey.spec.ts` 2b |
| «الطلاب» (روستر) | PASS | — | — | PASS | PASS | PASS | — | — | `FLOW-GROUPS` |
| كارت الحصة | PASS | — | PASS | PASS (قادمة/شغالة/منتهية/ملغية) | PASS | — | — | — | `FLOW-SESSIONS` |
| «بدء الحصة» / «إنهاء الحصة» | PASS | — | PASS (لا يبدأ مرتين) | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 5/8 |
| «إلغاء الحصة» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `FLOW-SESSIONS` |
| «إعادة فتح الحصة» | PASS | PASS (سبب إجباري) | PASS | PASS | PASS | PASS | PASS | PASS (يوم فيه حصة نشطة) | `FLOW-SESSIONS`, `repairs.int.test.ts` |
| «تعديل قالب المجموعة» | PASS | — | — | — | PASS | PASS | — | — | `AUD-GROUPS` |
| تبديل «اليوم/الأسبوع» | PASS | — | — | — | — | — | — | — | `AUD-GROUPS` |
| «أرشفة المجموعة» | PASS | PASS | — | PASS | PASS | PASS | PASS | PASS | `groups.int.test.ts` |

## 5. الحضور — `BTN-ATTENDANCE-*` (≈322 زرًا مع الكيباد والروستر)

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| كيباد الحضور (12 زرًا) | PASS | PASS | PASS | PASS | PASS | — | — | PASS | `keypad.test.tsx`, `journey.spec.ts` |
| «تسجيل حضور» | PASS | PASS (كود غير موجود) | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 6 |
| «متأخر» | PASS | — | PASS | PASS | PASS | PASS | PASS | PASS | `AttendanceScreen.test.tsx` |
| «غائب» | PASS | — | PASS | PASS | PASS | PASS | PASS | PASS | `AttendanceScreen.test.tsx` |
| «تسجيل تعويض» | PASS | PASS (طالب من مجموعة أخرى) | PASS | PASS | PASS | PASS | PASS | PASS | `attendanceMakeup.ipc.int.test.ts` |
| «عمليات» (قائمة) | PASS | — | PASS | — | PASS | — | — | — | `AUD-ATTENDANCE` |
| «إضافة تسجيل» / «تعديل الحضور» | PASS | PASS | PASS | PASS (بعد الإنهاء) | PASS | PASS | PASS | PASS | `journey.spec.ts` 10/12 |
| «إلغاء التسجيل» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 11 |
| تبديل «تركيز» | PASS | — | — | PASS | — | — | — | — | `AUD-ATTENDANCE` |
| صفوف الروستر | PASS | — | PASS | — | — | — | — | — | `AUD-ATTENDANCE` |

## 6. التحصيل والدفع — `BTN-COLLECTION-*` (≈378 زرًا مع كيباد وروستر)

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| كيباد الدفع (12 زرًا) | PASS | PASS | PASS | PASS | PASS | — | PASS | PASS | `keypad.test.tsx` |
| «تسجيل دفع» | PASS | PASS (شهر مسدد/غير مستحق) | PASS (**نقر مزدوج = إيصال واحد**) | PASS | PASS | PASS | PASS | PASS | `FLOW-COLLECTION` |
| «دفع الشهر القادم مقدمًا» | PASS | — | PASS | PASS | PASS | PASS | PASS | PASS | `AUD-COLLECTION`, `payments.int.test.ts` |
| خانة «عدد الأشهر» +/- | PASS | PASS (حد أقصى = غير المسدد) | PASS | PASS | — | — | — | — | `journey.spec.ts` 21b |
| «حجز مذكرة» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 19 |
| «دفع مذكرة» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 19 |
| «عمليات أخرى» (وضع بديل) | PASS | — | PASS | PASS | PASS | — | — | — | `AUD-COLLECTION` |
| اختيار الصف | PASS | — | — | PASS | — | — | — | PASS (طالب من صف آخر) | `FLOW-COLLECTION` |
| روستر «طلاب الصف» + البحث | PASS | PASS (لا نتائج) | — | — | — | — | — | — | `AUD-COLLECTION` |

## 7. المدفوعات — `BTN-PAYMENTS-*`

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| فلاتر من/إلى/الصف/المستخدم/النوع/الحالة | PASS | — | — | PASS | — | PASS (فلتر المستخدم أدمن) | — | — | `AUD-PAYMENTS` |
| صف السجل → لوحة التفاصيل | PASS | — | PASS | PASS (ملغي/نشط) | PASS | — | — | — | `FLOW-COLLECTION` |
| «إلغاء العملية» | PASS بعد الإصلاح | PASS (سبب إجباري) | PASS (منع التكرار) | PASS | PASS | PASS (أدمن فقط) | PASS | PASS | **BUG QA-002** + `FLOW-COLLECTION` |
| «تصدير» | BLOCKED | — | — | — | — | — | — | — | حوار حفظ نظام |
| ترقيم الصفحات | PASS | — | — | — | — | — | — | — | `AUD-PAYMENTS` |

## 8. المصروفات — `BTN-EXPENSES-*`

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| «إضافة مصروف» | PASS | PASS (مبلغ صفر/غير صالح) | PASS | — | PASS | PASS (سكرتير يضيف فقط) | PASS | PASS | `FLOW-EXPENSES` |
| «تسجيل المصروف» | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `FLOW-EXPENSES` |
| «تعديل» المصروف | PASS | PASS | PASS | PASS (ملغي غير قابل للتعديل) | PASS | PASS (أدمن فقط) | PASS | PASS | `FLOW-EXPENSES` |
| «إلغاء» المصروف | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `FLOW-EXPENSES` |
| «إدارة الأنواع» + إضافة/تسمية/ترتيب/إيقاف | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 16 |
| «تصدير» | BLOCKED | — | — | — | — | — | — | — | حوار حفظ نظام |

## 9. المذكرات — `BTN-HANDOUTS-*`

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| «إضافة مذكرة» | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `journey.spec.ts` 19 |
| «إدارة المذكرات» | PASS | — | PASS | — | PASS | — | — | — | `AUD-HANDOUTS` |
| «إيقاف/تفعيل تصنيف» | PASS | — | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 18 |
| تبويبات الحالة (الكل/محجوز/مدفوع/مسلَّم) | PASS | — | — | PASS | — | — | — | — | `AUD-HANDOUTS` |
| صف المذكرة → لوحة | PASS | — | — | — | PASS | — | — | — | `AUD-HANDOUTS` |
| «حجز/دفع/تسليم/إلغاء» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `handouts.int.test.ts`, `journey.spec.ts` 19 |
| «طباعة» | BLOCKED | — | — | — | — | — | — | — | طابعة |

## 10. الامتحانات — `BTN-EXAMS-*`

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| «امتحان جديد» | PASS | PASS (درجة كاملة صفر/اسم فارغ) | PASS | PASS | PASS | PASS (أدمن) | PASS | PASS | `matrix.spec.ts` |
| «إنشاء الامتحان» | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `matrix.spec.ts` |
| اختيار امتحان | PASS | — | — | PASS | — | — | — | — | `FLOW-EXAMS` |
| «جلب الطالب» / Enter بالكود | PASS | PASS (كود غير موجود) | PASS | PASS | PASS | PASS | PASS | PASS | `matrix.spec.ts` |
| «تسجيل الدرجة» | PASS | PASS (خارج النطاق مرفوض) | PASS (لا تكرار) | PASS | PASS | PASS | PASS | PASS | `FLOW-EXAMS` |
| استبدال درجة | PASS | — | PASS (يتطلب Enter ثانيًا) | PASS | PASS | PASS | PASS | PASS | `FLOW-EXAMS` |
| «تصدير» | BLOCKED | — | — | — | — | — | — | — | حوار حفظ نظام |

## 11. الأرشيف — `BTN-ARCHIVE-*`

| الزر | A | C | D | E | G | H | الدليل |
|---|---|---|---|---|---|---|---|
| اختيار الشهر/السابق/التالي | PASS | — | PASS | — | — | — | `journey.spec.ts` 9، `FLOW-SESSIONS` |
| اختيار اليوم | PASS | — | PASS | — | — | — | `journey.spec.ts` 9 |
| «وضع التعديل» | PASS | PASS | PASS | PASS | — | PASS | `journey.spec.ts` 10 |
| «إجراءات <طالب>» (حاضر/غائب/ملغي) | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 10/11 |
| «إضافة تسجيل» | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 12 |

## 12. الباركود

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| اختيار الصف/المجموعة/الطلاب | PASS | — | — | PASS | — | PASS | — | — | `AUD-BARCODE` |
| «تحديد الكل» | PASS | — | PASS | — | — | — | — | — | `AUD-BARCODE` |
| «طباعة كروت» | BLOCKED | — | — | — | — | — | — | — | طابعة/ماسح حقيقي (DV-010، DV-012) |
| معاينة البطاقة/الباركود | PASS | — | — | — | — | — | — | — | `barcode` unit + `AUD-BARCODE` |

## 13. الأداء والتقارير والتنبيهات

| الزر | A | C | D | E | F | H | الدليل |
|---|---|---|---|---|---|---|---|
| تبويبات الأداء والفلاتر | PASS | — | PASS | — | PASS | — | `AUD-PERFORMANCE` |
| «إعادة حساب التحليلات» | PASS (مستثنى من النقر الآلي: عملية ثقيلة) | — | — | — | PASS | PASS | `analyticsRefresh.int.test.ts` |
| تبويبات التقارير وتصديرها | PASS | — | PASS | — | PASS | — | `AUD-REPORTS`, `reports.int.test.ts` |
| «تصدير» التقارير | BLOCKED | — | — | — | — | — | حوار حفظ نظام |
| فلاتر التنبيهات وفتح التنبيه | PASS | — | PASS | — | PASS | — | `AUD-ALERTS` |
| «عرض الكل» من الجرس | PASS | — | — | — | — | — | `AUD-DASHBOARD` |

## 14. الإعدادات — `BTN-SETTINGS-*` (≈83 عنصرًا)

| الزر | A | B | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|---|
| تبويبات الإعدادات | PASS | — | PASS | — | — | PASS | — | — | `AUD-SETTINGS` |
| «حفظ» | PASS | PASS (قيمة غير صالحة) | PASS | PASS | PASS | PASS | **PASS (بعد إعادة التشغيل)** | PASS | `FLOW-SETTINGS` |
| تبديل الوضع الداكن | PASS | — | PASS | PASS | — | — | PASS | — | `FLOW-SETTINGS` |
| الأسعار/الصفوف (إضافة/تعديل/ترتيب) | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 1 |
| «توليد الحصص» | PASS (مستثنى من النقر الآلي: عملية ضخمة) | — | — | — | — | PASS | — | — | `sessions.int.test.ts` |
| «إضافة حصة خاصة» / «إلغاء حصص اليوم» | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `matrix.spec.ts` |
| إدارة المستخدمين/الصلاحيات | PASS | PASS | PASS | — | PASS | PASS | PASS | PASS | `users.int.test.ts`, `permissions.int.test.ts` |
| «تصدير/استيراد الإعدادات» | PASS | PASS (ملف غير صالح/كلمة سر خاطئة) | PASS | — | PASS | PASS | PASS | PASS | `journey.spec.ts` 23 |
| ترخيص/تفعيل | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `license` tests |

## 15. معلومات النظام

| الزر | A | C | D | E | F | G | H | الدليل |
|---|---|---|---|---|---|---|---|---|
| «إنشاء نسخة احتياطية الآن» | PASS | PASS (نسختان متتاليتان) | — | — | PASS | PASS | PASS | `journey.spec.ts` 20 |
| «فتح مجلد النسخ» | BLOCKED | — | — | — | PASS | — | — | يفتح مستكشف Windows |
| «حذف النسخة» | PASS | PASS | PASS | PASS | PASS | PASS | PASS | `journey.spec.ts` 20 |
| «استعادة نسخة» | PASS (تكامليًا) | — | — | — | PASS | — | PASS | `system.int.test.ts` |
| «تصفير البيانات» | PASS (محمي بكلمة سر + عبارة تأكيد) | — | — | — | PASS | — | PASS | `system.int.test.ts` |

---

## عناصر لم تُنقر آليًا ولم تُغطَّ بسيناريو (NOT TESTED / BLOCKED)

| العنصر | الحالة | السبب |
|---|---|---|
| طباعة الإيصالات/الكروت/التقارير على ورق | BLOCKED | لا طابعة على جهاز التشغيل (DV-010، DV-012) |
| مسح الباركود بكاميرا/ماسح | BLOCKED | لا ماسح متصل |
| أزرار نافذة النظام (تصغير/تكبير/إغلاق) | BLOCKED | حوار/سلوك نظام ينهي التطبيق |
| «فتح مجلد النسخ» | BLOCKED | يفتح مستكشف Windows |
| حوارات الحفظ/الفتح الأصلية (تصدير/استيراد ملف) | BLOCKED | native dialog لا يغلقه Playwright؛ المسار مُختبر عبر IPC |
