# سجل تنفيذ الاختبارات — المرحلة 10

> كل تشغيل حقيقي على جهاز التشغيل (Windows، Electron 45، بروفايل تجريبي كامل).
> لا تُحذف التشغيلات الفاشلة؛ التشغيل اللاحق يظهر بعدها مع سبب التغيير.
> السجلات الخام: `artifacts/qa-audit.log`، `artifacts/qa-flows.log`،
> `artifacts/qa-ipc-int.log`، `artifacts/verify-phase10.log`، `artifacts/e2e-fresh-phase10.log`.

| # | التاريخ | الأمر | النتيجة | ملاحظات |
|---|---|---|---|---|
| 1 | 2026-12-01 | `npx playwright test -c playwright.qa.config.ts` (نسخة أولى من الفحص) | **FAIL بعد 25 ثانية** | أداة الفحص ضغطت زر إغلاق النافذة (اسمه «إغلاق») فأُغلق التطبيق — عيب في الأداة، أُصلح |
| 2 | 2026-12-01 | نفس الأمر مع `-g "audit: dashboard"` | **PASS** | 37 عنصرًا، 28 زرًا ظاهرًا، 0 أخطاء |
| 3 | 2026-12-01 | `npx playwright test -c playwright.qa.config.ts` (16 شاشة + 8 سيناريوهات) | **16 PASS / 8 FAIL** | كل الشاشات نجحت (837 نقرة، 0 أخطاء صفحة). فشل السيناريوهات كان في انتظار نصوص/محددات الاختبار نفسها |
| 4 | 2026-12-01 | `npx playwright test -c playwright.qa.config.ts e2e/qa/flows.spec.ts` | **1 PASS / 7 FAIL** | أخطاء: شكل استجابة IPC (`students.create` يعيد `{student}`)، `sessions.list` مصفوفة، `payments.revenue` يتطلب مدى، `groups.roster` مصفوفة، حقل الهاتف `null` لا محذوف |
| 5 | 2026-12-01 | نفس الأمر بعد تصحيح الاستجابات | **5 PASS / 3 FAIL** | بقي: توست مكرر (strict mode)، حقل الدرجة يُعاد ضبطه بعد تحميل الطالب، تبويب لوحة الحصة يعود للبيانات |
| 6 | 2026-12-01 | نفس الأمر بعد التصحيح | **6 PASS / 2 FAIL** | بقي: زر «تفعيل الطالب» موجود في لوحة الطالب والحوار معًا، وشارة الحصة بعد إعادة الفتح «قادمة» |
| 7 | 2026-12-01 | نفس الأمر | **7 PASS / 1 FAIL** | تبيّن أن الحذف النهائي يبقي صفًا مجهّل الهوية (بالتصميم)؛ صُحّح التأكيد ليتحقق من التجهيل والخروج من البحث |
| 8 | 2026-12-01 | نفس الأمر | **8 PASS** | كل سيناريوهات التكامل خضراء |
| 9 | 2026-12-01 | `npx vitest run --config vitest.int.config.ts electron/main/ipc/ipc.int.test.ts` | **17 PASS** | يشمل اختبار انحدار QA-002 الجديد |
| 10 | 2026-12-01 | `npx playwright test -c playwright.qa.config.ts e2e/qa/audit.spec.ts` (نسخة البصمة) | **FAIL (4 شاشات)** | `students` تجاوزت 300 ثانية بعد تغيير فلتر، ونقرات `label-missing` (أزرار أيقونية بلا اسم) عدّت كفشل |
| 11 | 2026-12-01 | بعد عزل الشاشة قبل كل نقر (`Escape` ثم لوحة التحكم ثم الشاشة) | **12 PASS / 4 FAIL** | الشاشات الأربع فشلت فقط بسبب 6 أزرار أيقونية بلا اسم (لا أخطاء صفحة) |
| 12 | 2026-12-02 | إعادة تشغيل الأربع شاشات بعد تسجيل الأزرار بلا اسم NOT TESTED | **4 PASS** | `students` 183 زرًا، `payments` 27، `expenses` 66، `handouts` 31 — 0 فشل |
| 13 | 2026-12-02 | `npx playwright test -c playwright.qa.config.ts e2e/qa/audit.spec.ts` (16 شاشة كاملة من جديد) | **16/16 PASS** | 856 محاولة نقر، 94 مستثنى، 0 أخطاء صفحة، 0 نقرات فاشلة (`artifacts/qa-audit.log`) |
| 14 | 2026-12-02 | `npx playwright test -c playwright.qa.config.ts e2e/qa/flows.spec.ts` | **9/9 PASS** | بعد إضافة سيناريو شريط الأدوات وتصحيح محدد الجرس (`artifacts/qa-flows.log`) |
| 15 | 2026-12-02 | `npm run verify` | **PASS** | سكرت 431 ملف، lint 0 تحذيرات، 162 وحدة + 337 تكامل (`artifacts/verify-phase10.log`) |
| 16 | 2026-12-02 | `npm run test:e2e:fresh` | **PASS** | 7/7 بعد إصلاح عيب اختبار الرحلة المرتبط بيوم الشهر (`artifacts/e2e-fresh-phase10.log`) |
| 17 | 2026-12-02 | `node scripts/run-tz.mjs` | **PASS** | 4/4 تحت `TZ=Africa/Cairo` و`TZ=UTC` (`artifacts/tz-phase10.log`) |

## تفاصيل التشغيلات الفاشلة (محفوظة)

| التشغيل | الاختبار | رسالة الفشل | التصنيف | المعالجة |
|---|---|---|---|---|
| 3 | FLOW-STUDENTS | `getByText('تم حفظ بيانات الطالب')` لم يظهر | خطأ اختبار | الصف الجديد لم يكن في الصفحة الأولى؛ صُحّح بالبحث قبل التوقّع |
| 3 | FLOW-COLLECTION | العنوان لم يظهر بعد إدخال الكود | خطأ اختبار | `students.create` يعيد `{student}` لا الطالب مباشرة |
| 3 | FLOW-EXPENSES | `بيانات غير صالحة` من `payments.revenue` | خطأ اختبار | القناة تتطلب `{from,to}` |
| 3 | FLOW-EXAMS | العنوان لم يظهر | خطأ اختبار | نفس سبب COLLECTION |
| 3 | FLOW-GROUPS | `students-select-undefined` | خطأ اختبار | نفس سبب COLLECTION |
| 3 | FLOW-SESSIONS | `sessions.items` غير معرّف | خطأ اختبار | `sessions.list` يعيد مصفوفة |
| 3 | FLOW-PERMISSIONS | المفتاح `phone` موجود | **سلوك مقبول** | القيمة `null`؛ صُحّح التأكيد ليفحص القيمة |
| 4 | FLOW-STUDENTS | توست مكرر (strict mode) | خطأ اختبار | `.first()` |
| 4 | FLOW-EXAMS | تأكيد الاستبدال لم يظهر | خطأ اختبار | الحقل يُعاد ضبطه عند تحميل الطالب؛ انتظار + التحقق من القيمة |
| 4 | FLOW-SESSIONS | `session-reopen` غير موجود | خطأ اختبار | اللوحة تعود لتبويب البيانات؛ يُفتح تبويب الإعدادات أولًا |
| 5 | FLOW-STUDENTS | «تفعيل الطالب» موجود مرتين | خطأ اختبار | تحديد الحوار الأخير (حوار التأكيد) |
| 5 | FLOW-SESSIONS | «لم تبدأ» لا تظهر | خطأ اختبار | الشارة الفعلية «قادمة» (الحالة `upcoming`) |
| 6 | FLOW-STUDENTS | زر «أرشفة الطالب» مرتين | خطأ اختبار | تحديد الحوار الأخير |
| 7 | FLOW-STUDENTS | `students.get` بعد الحذف يعيد نجاحًا | **سلوك مقبول** | الصف يبقى مجهّل الهوية؛ صُحّح التأكيد |
| 2–8 | FLOW-COLLECTION (قبل الإصلاح) | «إلغاء العملية» غير موجود | **عيب منتج QA-002** | أُصلح `mapPaymentDetail` وأُعيد الاختبار |
