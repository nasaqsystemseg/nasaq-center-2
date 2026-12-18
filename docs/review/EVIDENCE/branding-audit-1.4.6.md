# 1.4.6 — الشعار الجديد وجرد المميزات

**التاريخ:** 2026-12-09 · **الإصدار:** 1.4.6 · **القرارات:** C-065، C-066، C-067

## 1. الشعار

**1.4.7 (C-068):** ملف المالك الثاني `reference/logo/Code_Generated_Image.png` (561×527، خلفية شفافة) صار شعار الواجهة على الأسطح الفاتحة، ونسخة المربّع تبقى للوضع الداكن وأيقونة المثبّت. `scripts/make-logo.mjs` يقص الشفافية تلقائياً (left 9, top 10, 543×508) ويكتب `src/assets/logo-mark-transparent.png` (512×479). اللقطات: `artifacts/visual/login.png`, `artifacts/visual/dashboard.png`, `artifacts/visual/dashboard-dark.png`.

| المكان | قبل | بعد |
| --- | --- | --- |
| شريط العنوان | مربّع بحرف «ن» | `Logo variant="mark"` (صورة الشعار) |
| القائمة الجانبية (مفتوحة) | نص SVG مرسوم | صورة + «نسق سنتر / NASAQ CENTER» |
| القائمة الجانبية (مطوية) | نص «نسق / NASAQ» | مربّع الشعار |
| شاشة الدخول/التهيئة/التفعيل/القفل | نص SVG | `size="lg"` |
| شاشة التحميل | نص SVG | `size="lg"` |
| كروت الباركود (بدون شعار سنتر) | نص | مربّع الشعار |
| معرض المكونات | ثلاثة أشكال نصية | ثلاثة أشكال صور |
| أيقونة المثبّت/الاختصار/شريط المهام | `icon.ico` قديم | `build/icon.ico` من الشعار الجديد |

- `scripts/make-logo.mjs`: يقرأ `reference/logo/Gemini_Generated_Image_p572aup572aup572.jpg` (2048×2048)، يجد حدود الرمز الأبيض (minX 512, minY 490, 1023×954)، يقص مربّعاً 1432×1432 بهامش، ويكتب `src/assets/logo-mark.png` + `build/icon-16..512.png` + `build/icon.ico`.
- فحص الأيقونة: `ExtractAssociatedIcon` من `release/win-unpacked/Nasaq Center.exe` أعاد الشعار الجديد.
- اللقطات: `artifacts/visual/login.png`, `artifacts/visual/dashboard.png`, `artifacts/visual/system.png` (تم فتحها ومراجعتها بصرياً).

## 2. جرد المميزات

### ما فُحص
1. **المسارات:** كل `RouteName` في `src/store/app.ts` له شاشة في `AppShell` وله عنصر في `src/lib/nav.tsx` (ما عدا `gallery` = معرض تطوير، يُفتح بالرابط فقط بقصد).
2. **قنوات IPC:** 152 قناة مسجّلة في `electron/main/ipc`؛ كل قناة تُستدعى من `src/` إلا سبعاً داخلية (`attendance.counters`, `sessions.counters`, `sessions.summary`, `auth.status`, `license.get`, `license.status`, `payments.revenue`) تُستخدم من العملية الرئيسية أو تُستبدل بـ`app.bootstrap`.
3. **أزرار بلا وظيفة:** بحث عن `onClick={() => undefined}` و`onClick={undefined}` و`href="#"` و`toast('info', 'سيتم…')`.
4. **الطلاب والمحذوفون:** فلتر الحالة (نشط/موقوف/مؤرشف/الكل)، استعادة المؤرشف، الحذف النهائي (أدمن، سبب + كود تأكيد)، وأثر الحذف في سجل النظام.

### ما وُجد وأُصلح
| الموضع | المشكلة | الإصلاح |
| --- | --- | --- |
| `ArchiveScreen` رأس الصفحة | زر «تصدير» يعرض «سيتم تجهيز ملف التصدير بعد ربط التقارير» | حُذف؛ التصدير الحقيقي Excel/PDF في عمود «تصدير اليوم» |
| `AlertsScreen` بطاقة الطالب | `onEdit/onPay/onArchive` = `undefined` | نموذج التعديل + نافذة الدفع + نافذة سبب الأرشفة (نفس مكوّنات شاشة الطلاب) |
| `AttendanceScreen` بطاقة الطالب | `onEdit/onArchive` = `undefined` | ينتقل إلى شاشة الطلاب مفتوحة على الطالب |
| `PerformanceScreen` بطاقة الطالب | رسائل «يمكن التعديل من شاشة الطلاب» فقط | انتقال فعلي إلى شاشة الطلاب |
| `SystemScreen` بطاقة التحديث | «يدوي — مؤجل لإصدار لاحق» | «طريقة التحديث: يدوي — لا يوجد تحديث تلقائي في هذا الإصدار» + رقم الإصدار |
| `SystemScreen` بطاقة الترخيص | «الأجهزة المفعلة 1 / 1» ثابتة | «الجهاز المرخّص» + معرف الجهاز الحقيقي |

### ما بقي كما هو بقصد
- **الطلاب المحذوفون نهائياً** لا يظهرون في أي قائمة: الحذف يخفي الهوية ويحذف الحضور والدرجات والعضوية والصورة، ويبقي صف الطالب بكوده حتى يُعاد استخدامه (C-061). الأثر الوحيد المقروء هو سطر `students.delete` في «سجلات النظام» (بلا اسم). المؤرشفون يظهرون بفلتر «مؤرشف» ويمكن استعادتهم.
- **معرض المكونات** (`gallery`) صفحة تطوير بلا عنصر قائمة، تُفتح بالرابط `#/gallery` فقط.
- **الاستيراد من Excel** موجود وفعّال (قائمة «إضافة طالب» ← «استيراد من Excel»).

## 3. الفحوص

- `npm run verify` = 0 — 173 وحدة / 367 تكامل (`artifacts/verify-1.4.6.log`).
- `npm run test:e2e:fresh` = 10/10 (`artifacts/e2e-1.4.6.log`).
- `npm run visual` — 16 شاشة، `dashboard` 8.13% (حد 9% بسبب الشعار)، `barcode` 11.14% (استثناء قديم)، الباقي 5.1–5.9%.
- `npm run visual:check` = PASS لكل الشاشات بعد `npm run visual:approve`.
- الحزم: `release/Nasaq-Center-1.4.6-Setup.exe` (146,249,577 بايت، `aa3815b3…fbb81f`)، `release-keygen/Nasaq-Keygen-1.4.6-Setup.exe` (145,155,066 بايت، `f6671781…567df9`).

## 4. ملاحظات
- إصلاحان للاختبارات: `e2e/fresh/matrix.spec.ts` صار يحدد زر الإنشاء داخل `exams-empty` (الزر مكرر في الرأس منذ 1.4.5)، واختبار symlink في `studentPhotos.test.ts` أُعطي مهلة 30 ثانية لأن إنشاء الرابط تحت `%TEMP%` يستغرق ثوانيَ تحت فحص 360 Total Security.
- بناء الأداة: 360 Total Security يمنع إنشاء `d3dcompiler_47.dll`؛ يُنشأ مسبقاً داخل `release-keygen/win-unpacked.tmp` باسم مؤقت ثم يُعاد تسميته (C-067).
- لم تُثبَّت الحزمة على جهاز نظيف، ولم تُطبع كروت الباركود على طابعة حقيقية.
