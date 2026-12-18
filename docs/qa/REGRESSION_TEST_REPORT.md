# تقرير اختبارات منع التراجع — المرحلة 10

> أُعيد تشغيل كل ما يمكن تشغيله بعد إصلاحي QA-001 وQA-002، لا الاعتماد على نجاح سابق.
> التاريخ: 2026-12-01/02 — الجهاز: Windows، Electron 45، بروفايل تجريبي كامل.

## 1. ما تغيّر في المصدر

| الملف | التغيير | المخاطر |
|---|---|---|
| `electron/main/ipc/payments.ts` | `mapPaymentDetail` يعيد `recordType` المطلوب بدل اشتقاقه من `kind` | عقد `payments.detail` فقط؛ لا منطق مالي |
| `src/components/layout/TitleBar.tsx` | نسخ التشخيص مع بديل ورسالة نجاح/فشل | شريط العنوان فقط |
| `electron/main/ipc/ipc.int.test.ts` | اختبار انحدار جديد لعقد `recordType` | — |
| `e2e/qa/*`, `playwright.qa.config.ts`, `scripts/qa-inventory.mjs` | بنية الفحص الجديدة | لا تدخل حزمة الإنتاج (خارج `src/` و`electron/`) |

## 2. نتائج إعادة التشغيل

| الفحص | الأمر | النتيجة | الدليل |
|---|---|---|---|
| الفحص الساكن والوحدات والتكامل | `npm run verify` | **PASS** (VERIFY_EXIT=0) | `artifacts/verify-phase10.log` |
| عقد IPC (بما فيه الانحدار) | `npx vitest run --config vitest.int.config.ts electron/main/ipc/ipc.int.test.ts` | **17/17 PASS** | `artifacts/qa-ipc-int.log` |
| سيناريوهات التكامل الحقيقية | `npx playwright test -c playwright.qa.config.ts e2e/qa/flows.spec.ts` | **9/9 PASS** (بعد إضافة سيناريو شريط الأدوات) | `artifacts/qa-flows.log` |
| فحص كل زر على كل شاشة | `npx playwright test -c playwright.qa.config.ts e2e/qa/audit.spec.ts` | **16/16 PASS** — 856 محاولة، 0 أخطاء صفحة، 0 نقرات فاشلة | `artifacts/qa-audit.log` |
| الرحلة الوظيفية من بروفايل فارغ | `npm run test:e2e:fresh` | **7/7 PASS** | `artifacts/e2e-fresh-phase10.log` |
| المناطق الزمنية | `node scripts/run-tz.mjs` | **4/4 PASS** | `artifacts/tz-phase10.log` |

## 3. النتائج النهائية

| الفحص | النتيجة |
|---|---|
| Secret scan | 431 ملفًا، لا مفتاح خاص ولا كلمة مرور تطوير |
| Lint | 0 أخطاء، 0 تحذيرات |
| Typecheck (node/web) | 0 |
| Unit | 29 ملفًا / **162 PASS** |
| Integration | 30 ملفًا / **337 PASS** |
| Build | PASS |
| QA audit | **16/16 PASS** (856 نقرًا، 0 فشل) |
| QA flows | **9/9 PASS** |
| Fresh e2e | **7/7 PASS** |
| Timezones | **4/4 PASS** |

## 4. الوظائف المرتبطة التي أُعيد اختبارها بعد كل إصلاح

| الإصلاح | ما أُعيد اختباره |
|---|---|
| QA-002 (`recordType`) | سجل المدفوعات (فتح التفاصيل/إلغاء/الفلاتر)، حالة الطالب بعد الإلغاء، الإيراد، بطاقة الطالب، سيناريو `FLOW-COLLECTION` كاملًا، واختبارات `payments.int.test.ts` و`ipc.int.test.ts` |
| QA-001 (نسخ التشخيص) | زر النسخ، زر التحديث، طي القائمة، جرس التنبيهات، وكل الشاشات في الفحص الآلي (0 أخطاء صفحة) |

## 5. ما لم يُعد اختباره (وسببه)

| العنصر | السبب |
|---|---|
| الطباعة على ورق/ماسح باركود | لا جهاز (DV-010، DV-012) — BLOCKED كما كان |
| استعادة نسخة على جهاز ثانٍ | جهاز واحد |
| ترخيص إنتاجي | مفتاح تطوير في الشجرة (RELEASE_KEY_ROTATION) |
