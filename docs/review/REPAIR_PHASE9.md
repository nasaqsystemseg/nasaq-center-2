# REPAIR_PHASE9 — ملف الإصلاح (مراجعة نسخة 1.3.0)

مكانه في المشروع: `docs/review/REPAIR_PHASE9.md`.

**حدود المراجعة:** فحص ساكن بالقراءة والبحث وتشغيل محاكاة SQL صغيرة؛ لم يُشغَّل التطبيق ولا الاختبارات (لا إنترنت لتثبيت الحزم). لكل عيب رقم الملف والسطر، ولكل عيب اختبار يفشل أولًا يثبته قبل الإصلاح.

**طريقة التطبيق:** انسخ كتل المهام بين `TASKS:BEGIN` و`TASKS:END` (القسم 5) إلى `docs/plan/TASKS.md` تحت `## PHASE 9 — Repair 3`، وضع T-140..T-144 في أول «Mandatory order» داخل `NEXT.md`، وسجّل قرارات القسم 4 في `docs/DECISIONS.md`.

---

## 1) الخلاصة

**كل عيوب REPAIR_PHASE8 (N-01 إلى N-15) اتنفذت فعلًا في الكود وعليها اختبارات** (راجعتها واحدة واحدة: الحصة الملغاة لا تتولد، وربط التعويض بالحصة مع هجرة، والدفع بالحصة مع الإعفاء، والضغط المزدوج بمعرّف طلب، وإلغاء الإيصال كله، والأشهر الفائتة، واستعادة الطالب، والوقت المحلي، وحالة الطالب الجديد، والشهر الأول الجزئي). والوصول من الواجهة سليم (11 قناة داخلية فقط، و5 إعدادات مقفولة فقط).

لكن لقيت **عيبًا خطيرًا واحدًا جديدًا** (الدفع لأكثر من شهر من الواجهة يفشل)، وعدة عيوب أصغر، وفجوات في **السجلات والإثبات**.

## 2) ما تأكدت منه وهو سليم

- N-01: التوليد يعتبر الحصة الملغاة «مشغولة» (groups.ts سطر 108-125) وعليه اختباران.
- N-02: ربط التعويض يخزّن رقم **الحصة** مع هجرة تحوّل الصفوف القديمة (migrations سطر 351-359).
- N-03/N-04/N-05/N-06/N-10: ظاهرة في payments.ts وعليها اختبارات، وإلغاء الدفعة على مستوى الإيصال.
- N-07/N-09: استعادة الطالب بسبب للأدمن، واستبعاد غير النشطين من الغياب.
- N-08: الخدمات تكتب بالوقت المحلي (`toISOString` متبقٍ فقط في قفل الدخول وتقرير السلامة).
- N-11..N-15: حالة «غير مستحق بعد»، والسماح من يوم التسجيل، والشهر الأول الجزئي مجمّد على الطالب، والإيصال يذكره.
- الحذف النهائي للطالب (طلب المالك): للأدمن فقط بسبب وتأكيد الكود، داخل معاملة، والمدفوعات تبقى مرتبطة بطالب مجهول، وملف الصورة يُحذف.

## 3) العيوب الجديدة

| # | الخطورة | العيب | الدليل | الإصلاح |
| --- | --- | --- | --- | --- |
| B-A | **عالية** | **الدفع لأكثر من شهر من الواجهة يفشل.** الواجهة ترسل `requestId` دائمًا، والخدمة تكتب صفًا لكل شهر **بنفس الـ requestId**، وفهرس `ux_payments_request` فريد على هذا العمود، فيُرفض الصف الثاني ويتراجع الإيصال كله برسالة عامة. يشمل: عدّاد الأشهر > 1، **ودفع الأشهر الفائتة مع الحالي (ميزة N-06 المفعّلة افتراضيًا)**. أثبتّها بمحاكاة SQL مطابقة (UNIQUE constraint failed: payments.request_id). الاختبارات لم تكشفها لأن دالة `pay()` في الاختبار لا ترسل requestId أبدًا، والاختبار الوحيد بـ requestId لشهر واحد | payments.ts سطر 235-262، migrations سطر 379-381، PaymentDialog.tsx سطر 137، CollectionScreen.tsx سطر 222، payments.int.test.ts سطر 27-35 | جدول `payment_requests(request_id PK, receipt_no, created_at)` يُكتب مرة واحدة لكل إيصال داخل نفس المعاملة (وحذف الفهرس الفريد على الصفوف)، وإعادة التشغيل ترجع نفس الإيصال |
| B-B | متوسطة | **الحذف النهائي يترك اسم الطالب في سجل التدقيق** (`details.name`)، وأي سجلات سابقة بالاسم والهاتف تبقى؛ فالإخفاء غير كامل. والحذف الفعلي للحضور والدرجات يخالف قاعدة «لا حذف نهائي» ولم أجد قرارًا ولا انحرافًا مسجّلًا له | students.ts سطر 868-925، DECISIONS.md وDEVIATIONS.md بلا ذكر | عدم تسجيل الاسم (كود وصف فقط)، وتنظيف سجلات الطالب السابقة من الاسم والهاتف، وتسجيل القرار والانحراف |
| B-C | متوسطة | **حذف فهرس منع تكرار الشهر** (`ux_payments_month_active`) للسماح بالدفع الجزئي؛ فالحماية الآن في الخدمة فقط، بلا شبكة أمان في القاعدة | migrations سطر 7 | فحص «مجموع الشهر ≤ سعره» داخل المعاملة نفسها، واختبار ثوابت (invariant) على القاعدة كلها، وقيد/محفّز يرفض مجموعًا أكبر من السعر المسجّل |
| B-D | منخفضة | **لقطة السعر تفشل مع دفعتين جزئيتين** لنفس الشهر قبل رفع السعر: كل صف أقل من المتوقع ومجموعهما أقل من السعر الجديد، فيظهر الطالب مدينًا بالفرق | paymentStatus.ts سطر 196-207 | اعتبار الشهر مسددًا إذا غطّى **مجموع صفوفه** أكبر سعر مسجل (list×ratio) بين صفوفه |
| B-E | منخفضة | **التقريب يُطبَّق على الشهر الكامل أيضًا** (`full()`)، فسعر مثل 125.50 يُحصَّل 126 في الشهر الأول | firstMonth.ts سطر 122-131 | الشهر الكامل بلا تقريب، والتقريب للجزئي فقط |
| B-F | منخفضة | **الهجرات:** (1) هجرة 6 تفعّل «تسجيل متأخر» قسرًا حتى لو الأدمن أطفأها؛ (2) هجرة 5 تحوّل أوقات الدفعات بافتراض أنها UTC حقيقي، وهو غير صحيح لقواعد أُنشئت على جهاز بتوقيت UTC، وتعتمد على `localtime` للنظام لا على إعداد السنتر | migrations سطر 361-364 و404-409 | الاحتفاظ باختيار الأدمن الصريح، وتحويل الأوقات بتوقيت السنتر المخزّن، ونسخة احتياطية تلقائية قبل الهجرة، واختبار هجرة على قاعدة قديمة تحت TZ=UTC وTZ=Africa/Cairo |
| B-G | منخفضة | **لا يمكن إعادة فتح حصة ملغاة بالخطأ** (أثر N-01: الملغاة تحجز مكانها للأبد، وبديلها الوحيد حصة إضافية يدوية) | لا ذكر لإعادة الفتح في الكود | «إعادة فتح الحصة» للأدمن بسبب (تعود «لم تبدأ» إن لم تتعارض مع حصة أخرى) |
| B-H | منخفضة | **لا اختبارات بمنطقة زمنية** رغم أنها مطلوبة في N-08 (TZ=Africa/Cairo وUTC)، فلا شيء يثبت أن دفعة 00:30 تقع في يومها | لا نتائج لـ TZ في الاختبارات ولا CI | تشغيل الاختبارات تحت TZ مختلفة |

## 4) فجوات الإثبات والسجلات (إجرائية)

- مهام المرحلة 8 (T-130..T-136) **لم تُضَف إلى `TASKS.md`** (التقدم ما زال 75 مهمة / 377 نقطة)، وصفوف مصفوفة التحقق K-01..K-14 لم تُضَف إلى `FVM.md`، ولا توجد أدلة خام لإصلاحات N-01..N-15 في `docs/review/EVIDENCE/` (الدليل الوحيد: اختبارات التكامل وجولات الشخصية).
- قرارات فعلية بلا تسجيل: الحذف النهائي (يخالف قاعدة لا حذف)، وتحويل «بعد يوم 25» من «الشهر القادم» إلى السعر اليومي (`forceDaily`)، وإلغاء الفهرس الفريد، وتفعيل التسجيل المتأخر قسرًا.
- النسخة 1.3.0 فيها مثبّتان **غير موقّعين**، والمفتاح التطويري ما زال مضمّنًا (إجراء المالك في `RELEASE_KEY_ROTATION.md`).

القرارات (سجّلها في DECISIONS.md):
1. معرّف الطلب يُخزَّن في جدول مستقل مرة لكل إيصال.
2. الحذف النهائي قرار مالك مسجّل كانحراف عن قاعدة «لا حذف»، بشرط ألا يبقى اسم الطالب ولا هاتفه في أي سجل، ويبقى الكود والمدفوعات.
3. السعر اليومي بعد `nextMonthAfterDay` هو السلوك المعتمد (بدل الشهر القادم)، و`next_month` متاح بإعداد.
4. الإعدادات الصريحة للأدمن لا تُكتب فوقها هجرة.
5. إعادة فتح الحصة الملغاة إجراء أدمن بسبب.

## 5) المهام

<!-- TASKS:BEGIN -->
## PHASE 9 — Repair 3

### T-140 — Multi-month payments, idempotency and price snapshot (B-A, B-C, B-D, B-E)
- Pts: 8 | Gate: G5 | Deps: T-136 | Spec: 5.2-5.5, 8.7 | Image: s07
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- B-A (P1, test first, show it failing): add a migration that drops `ux_payments_request`, creates `payment_requests(request_id TEXT PRIMARY KEY, receipt_no INTEGER NOT NULL, created_at TEXT NOT NULL)` written ONCE per receipt inside the payment transaction; `replayRequest` reads it and returns the same receipt for the same id. Tests that use the real UI path (every call carries a requestId): months=3; arrears + current month in one payment; 3 months with a custom total; replay of the same id returns the same receipt without new rows; per-session payment with a requestId; an e2e on an empty profile that pays 2 months from the payment dialog.
- Fix the `pay()` test helper to send a unique requestId by default so no future multi-row path can hide.
- B-C: re-read the month's recorded total inside the transaction and refuse a total above the month price; add a DB-level safety net (trigger or equivalent) rejecting an active subscription row set whose sum exceeds the recorded list×ratio price unless is_custom; add an invariant test over the whole DB (sum per student/month ≤ price, no duplicate receipt/month).
- B-D: a month is covered when the SUM of its active rows reaches the largest recorded `list_price_cents × ratio_bp` among its rows; test two partial payments, then a price rise.
- B-E: a full first month is charged at the list price without rounding; rounding only for prorated amounts; test with a price of 12,550 piasters.
- Re-run FVM rows J5-02, J5-03, J5-06, K-04, K-05, K-09 and add K-15..K-17 (see §6).

### T-141 — Permanent delete privacy and cancelled-session reopen (B-B, B-G)
- Pts: 5 | Gate: G5 | Deps: T-140 | Spec: 5.5, 8.4, 8.3 | Image: s03, s04
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- B-B: stop writing the student's name in the delete log (code, grade id, counts only); scrub name and phone from every earlier log row of that student (`entity='students'` and entity_id, and any `details_json` that carries them) in the same transaction; add a test that searches the whole database file contents (logs, notes, exports) for the deleted name and phone and finds none. Record the decision and the deviation from "no hard deletes" in DECISIONS.md and DEVIATIONS.md.
- B-G: «إعادة فتح الحصة» (admin, mandatory reason, logged) for a cancelled session: returns to «لم تبدأ» when no other active session of the group exists on that date, otherwise refuses with a clear Arabic message; button in the session panel; test with N-01's regeneration scenario (cancel → reopen → list three times → exactly one session).

### T-142 — Migration safety and time-zone tests (B-F, B-H)
- Pts: 5 | Gate: G5 | Deps: T-140 | Spec: 5.9, 9.1 | Image: —
- Status: TODO
- Stages: L=0 D=- T=0 R=0
- B-F: migration 6 must not override an explicit admin choice (insert only when the key is absent); migration 5 must convert old UTC timestamps using the center timezone stored in settings (or skip rows whose format cannot be proven), never the OS `localtime`; take an automatic backup before applying pending migrations on an existing database; migration tests on legacy fixtures built under TZ=UTC and TZ=Africa/Cairo.
- B-H: run the whole unit and integration suites under both `TZ=Africa/Cairo` and `TZ=UTC` (npm scripts and CI); add tests where a payment at 00:30 local lands on the local day, and on the 1st in the local month, in dashboard, reports, payments log and archive.

### T-143 — Close the process gaps from Phase 8
- Pts: 3 | Gate: G5 | Deps: T-136 | Spec: docs | Image: —
- Status: TODO
- Stages: L=0 D=- T=0 R=0
- Add the Phase 8 tasks (T-130..T-136) to `docs/plan/TASKS.md` with their real status and evidence links; add FVM rows K-01..K-14 (from REPAIR_PHASE8.md §7) plus K-15..K-17 and run each on the running app, storing raw transcripts under `docs/review/EVIDENCE/`.
- Record in DECISIONS.md / DEVIATIONS.md every undocumented decision of §4 (permanent delete, daily proration after day 25, removal of the unique month index, forced allowLate migration), and update TRACE.md for N-01..N-15.

### T-144 — Verification and handoff v4
- Pts: 3 | Gate: G5 | Deps: T-140, T-141, T-142, T-143 | Spec: all | Image: all
- Status: TODO
- Stages: L=0 D=- T=0 R=0
- Re-run verify (both TZ values), the fresh e2e, the packaged smoke, the persona/simulation runs and the affected FVM rows on the final commit; store raw transcripts; rebuild installers; produce handoff v4 stating exactly what was re-run and when.
<!-- TASKS:END -->

## 6) صفوف مصفوفة التحقق (أضفها إلى FVM.md)

| ID | المجال | الخطوات | المتوقع |
| --- | --- | --- | --- |
| K-15 | الدفع | من نافذة الدفع اختر شهرين لطالب لديه شهر فائت | تنجح دفعة واحدة بإيصال واحد وصفين، ولا رسالة خطأ |
| K-16 | الدفع | اضغط Enter مرتين بسرعة بعد دفع شهرين | إيصال واحد فقط، والثاني يعيد نفس الإيصال |
| K-17 | الدفع | ادفع دفعتين جزئيتين لشهر ثم ارفع سعر الصف | الشهر يبقى مسددًا، ولا يظهر فرق |
| K-18 | الحذف | احذف طالبًا نهائيًا ثم ابحث في السجل والتقارير عن اسمه وهاتفه | لا أثر لهما، وتبقى المدفوعات والكود |
| K-19 | الحصص | ألغِ حصة بالخطأ ثم أعد فتحها | تعود «لم تبدأ» وحصة واحدة فقط |
| K-20 | الهجرة | افتح قاعدة 1.2.x قديمة بتوقيت UTC بعد الترقية | أوقات الدفعات صحيحة، واختيار «تسجيل متأخر» محفوظ، ونسخة احتياطية قبل الهجرة |
