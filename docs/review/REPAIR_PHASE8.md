# REPAIR_PHASE8 — ملف الإصلاح الموحد (نسق سنتر 1.1.1)

مكانه في المشروع: `docs/review/REPAIR_PHASE8.md`. يجمع نتائج مراجعة التسليم 1.1.1 (عيوب المجموعات والدفع) وعيب «الطالب الجديد يظهر مدفوعًا» وميزة **اشتراك الشهر الأول الجزئي** (نصف شهر لمن ينضم في منتصف الشهر) تحت تحكم الأدمن.

**حدود المراجعة:** فحص ساكن بالقراءة والبحث؛ لم يُشغَّل التطبيق. لكل عيب رقم السطر، ولكل عيب اختبار يفشل أولًا يثبته أو ينفيه قبل الإصلاح.

**طريقة التطبيق:** انسخ كتل المهام بين العلامتين `TASKS:BEGIN` و`TASKS:END` (القسم 6) إلى `docs/plan/TASKS.md` تحت عنوان `## PHASE 8 — Repair 2`، وضع T-130..T-136 في أول «Mandatory order» داخل `NEXT.md`، وسجّل قرارات القسم 4 في `docs/DECISIONS.md`.

---

## 1) الخلاصة

التسليم 1.1.1 أفضل بكثير من 1.0.0: الوصول من الواجهة اتحل، والأدلة حقيقية، ولا انحرافات مفتوحة. لكن فيه **عيبان خطيران** (حصة ملغاة ترجع تتولد، وربط التعويض يكسر قاعدة البيانات)، و**عيوب في الدفع**، و**منطق حالة الطالب الجديد** غير سليم، ونحتاج **تسعير الشهر الأول الجزئي**. الاختبارات الحالية ما كشفتهمش لأنها تضيف الحصص يدويًا وبأرقام صغيرة.

## 2) ما تأكدت منه وهو سليم

- كل قناة خلفية لها زر (11 داخلية فقط)، وكل إعداد له أثر أو مقفول بسبب (5).
- الأمان: fuse تحقق ASAR، وفحص سلامة عند الإقلاع، وCSP، ولا أسرار داخل الملف المسلَّم.
- الأدلة: سجلات تشغيل لكل مهمة، ومصفوفة التحقق 83 PASS و3 مقبولة بسبب، وتغطية 87.96%.
- منطق الدفع الأساسي، وتعارض أوقات المجموعات، وتصحيح الحصص القادمة عند تعديل المجموعة، وحجز المذكرة بأنماطه، وcheckpoint للنسخ الاحتياطي.
- **لم تُراجع بعمق:** التقارير والتحليلات، والداشبورد، والامتحانات والمصروفات، والتراخيص، وشكل الشاشات. وبقيت على المالك: فك الباركود المطبوع، واجهة أداة المفاتيح، وتقييم التصميم بأربعة مقاسات.

## 3) العيوب

| # | الخطورة | العيب | الدليل | الإصلاح |
| --- | --- | --- | --- | --- |
| N-01 | **عالية** | الحصة أو اليوم الملغي **يرجع يتولد**: فحص «موجودة؟» في التوليد يتجاهل الملغاة، وشاشة المجموعات تستدعي التوليد عند كل عرض. إلغاء يوم إجازة ينهار عند أول تحديث | groups.ts سطر 108، فهرس ux_sessions_group_slot، ipc/students.ts سطر 400 | الملغاة تحجز مكانها (لا توليد تلقائي لحصة جديدة)، مع اختبار: ولّد ← ألغِ ← اعرض القائمة 3 مرات ← أعد التشغيل ← لا حصة جديدة |
| N-02 | **عالية** | `makes_up_session_id` مرجعه جدول الحصص، والكود يحفظ فيه **رقم سجل الحضور**. مع المفاتيح الأجنبية يفشل غالبًا أو يربط بحصة غير مقصودة، والأرشيف يعرض رقمًا خاطئًا. الاختبار ينجح لأن الأرقام صغيرة | migrations سطر 122، attendance.ts سطر 336-342 | تخزين رقم **الحصة** الفائتة، البحث عن سجل الغياب بالحصة والطالب، هجرة تحوّل الصفوف الحالية، اختبار برقم سجل > 10000 |
| N-03 | متوسطة | الدفع بالحصة يتجاهل الإعفاء النسبي (المبلغ المسجل ≠ المعروض) | payments.ts سطر 76 | تطبيق الإعفاء على المبلغ + اختبار |
| N-04 | متوسطة | الضغط المزدوج على Enter بعد الدفع يسجّل **الشهر التالي** بصمت (الخدمة تقدّم تلقائيًا) | payments.ts سطر 100-108، الاختبار سطر 96 | الدفع المسبق بعلامة `advance` صريحة وإلا ALREADY_PAID، وتعطيل الزر أثناء الطلب، ومعرّف طلب |
| N-05 | متوسطة | إلغاء دفعة متعددة الأشهر **جزئي**؛ المبلغ المعدّل في الصف الأول فقط، ولا «إلغاء الإيصال كله» | payments.ts | إلغاء على مستوى الإيصال، وتوزيع المبلغ المعدّل، ورفض الصفر بلا ملاحظة |
| N-06 | متوسطة | لا يمكن تحصيل **الأشهر الفائتة** (`arrearsMonths` بلا استدعاء)؛ من فاته شهر ودفع التالي يظهر «مدفوع» | paymentStatus.ts، payments.ts | عرض الأشهر المتأخرة وإتاحة دفعها (إعداد `collection.allowArrears` افتراضيًا مفعّل) |
| N-07 | متوسطة | لا «استعادة» لطالب أُرشف بالخطأ | students.ts | استعادة للأدمن بسبب، تعيده نشطًا بنفس الكود وبلا مجموعة |
| N-08 | منخفضة | المدفوعات تُجمَّع بتاريخ UTC (`substr(created_at,1,10)`) والحضور بصيغة محلية: دفعة بين 00:00 و03:00 تذهب ليوم/شهر سابق | analytics.ts 226، dashboard.ts 273-278، payments.ts 363-414، reports.ts 149-160 | صيغة وقت موحدة ومحلية، واختبارات على TZ=Africa/Cairo وTZ=UTC |
| N-09 | منخفضة | غياب يتولد لطالب أُرشف/أُوقف أثناء الحصة | sessions.ts generateAbsences | استبعاد غير النشطين عند الإنهاء |
| N-10 | منخفضة | رقم الإيصال يُستهلك خارج المعاملة، والمبلغ المعدّل يقبل صفرًا | payments.ts | داخل المعاملة، ورفض الصفر بلا ملاحظة |
| N-11 | **عالية** | الطالب المسجّل بعد يوم 15 (الحالة `not_due`) يُعرض **«مدفوع»** بالأخضر للجميع حتى الأدمن، ولم يدفع شيئًا | paymentStatus.ts 132-143، chip.tsx سطر 47 | «غير مستحق بعد» (رقاقة رمادية/زرقاء) ولا تُعرض «مدفوع» أبدًا لمن ليس له دفعة فعّالة (إلا المعفي) |
| N-12 | **عالية** | لا يمكن تحصيل **أول اشتراك** لهذا الطالب: الخدمة ترفض `NOT_DUE` والزر معطل | payments.ts سطر 91، CollectionScreen.tsx سطر 135 | السماح بدفع بداية الاشتراك مقدمًا |
| N-13 | متوسطة | المسجّل يوم 8–15 يظهر **«متأخر»** فورًا (السماح من أول الشهر لا من يوم التسجيل) | paymentStatus.ts 163-165 | الاستحقاق = الأكبر بين أول الشهر وتاريخ التسجيل، والتأخر بعد أيام السماح من ذلك التاريخ |
| N-14 | متوسطة | في الدفع بالحصة: الطالب الجديد (رصيد صفر) يظهر «مدفوع» | paymentStatus.ts سطر 113 | الرصيد > 0 «مدفوع»، = 0 «مستحق»، بين 0 و−N «مستحق»، أقل من −N «متأخر» |
| N-15 | ميزة | لا يوجد اشتراك جزئي للمنضم في منتصف الشهر | — | القسم 5 |

## 4) القرارات (سجّلها في DECISIONS.md)

1. **حالة `not_due`:** تُعرض «غير مستحق بعد» للأدمن والسكرتير، ولا تُحوَّل إلى «مدفوع» في أي شاشة أو تقرير.
2. **الدفع المسبق:** يُسمح بتحصيل شهر البداية قبل أن يبدأ، وتبقى الحالة `not_due` حتى يبدأ الشهر ثم «مدفوع».
3. **السماح من التسجيل:** تاريخ الاستحقاق للشهر الأول = الأكبر بين أول الشهر وتاريخ التسجيل (بتوقيت السنتر)، والتأخر بعد `graceDays` منه.
4. **الدفع بالحصة:** قاعدة N-14 أعلاه.
5. **من يتحكم (أدمن):** إعدادات الشهر الجزئي، وتغيير «بداية الاشتراك» للطالب، وتعديل النسبة أو المبلغ، كلها **للأدمن فقط** (صلاحية `custom_amount` + `settings.manage`). السكرتير يسجّل الطالب ويحصّل، والمبلغ يُحسب تلقائيًا بالقاعدة، ولا يرى مبالغ ولا نسبًا (يرى «مستحق/متأخر/غير مستحق بعد» فقط). وأي تغيير من الأدمن يتطلب سببًا ويُسجَّل قبل/بعد.
6. **الأشهر الفائتة (N-06) واستعادة الطالب (N-07):** كما في الجدول؛ الاستعادة تُرجع الطالب بلا مجموعة.
7. **الوقت:** كل الأوقات تُخزَّن بصيغة واحدة محلية (بتوقيت السنتر) ويُجمَّع بالتاريخ المحلي نفسه.

## 5) اشتراك الشهر الأول الجزئي (للأدمن)

**الفكرة:** الطالب الذي ينضم في منتصف الشهر يدفع **جزءًا** من اشتراك الشهر الأول بدل شهر كامل أو الانتظار للشهر القادم. يُحدَّد وقت التسجيل ويُجمَّد على الطالب، فلا تتغير قيمته بتغيير الإعدادات لاحقًا.

**الإعدادات (الأدمن فقط، الإعدادات ← التحصيل والإعفاء):**

| المفتاح | القيم | الافتراضي |
| --- | --- | --- |
| `collection.lateJoinMode` | `next_month` (القاعدة القديمة) / `prorate` (جزئي) / `full` (شهر كامل) | `prorate` |
| `collection.prorateMethod` | `half` نصف الشهر / `daily` بالأيام المتبقية / `sessions` بحصص مجموعة الطالب المتبقية | `half` |
| `collection.fullMonthUntilDay` (ج1) | 1–28 | 15 |
| `collection.nextMonthAfterDay` (ج2) | ج1..31 | 25 |
| `collection.prorateRounding` | خطوة التقريب بالقروش (100 = جنيه، 500 = خمسة جنيهات) | 100 |

**قاعدة اليوم (يوم الانضمام d بتوقيت السنتر، وبالوضع `prorate`):**
- `d ≤ ج1` ← شهر كامل (نسبة 100%).
- `ج1 < d ≤ ج2` ← نسبة `r` حسب الطريقة. **مثال:** سعر 400 وانضمام يوم 20 بالطريقة `half` = **200**.
- `d > ج2` ← يبدأ الاشتراك الشهر القادم (`not_due` مع إمكان الدفع المسبق).

**طرق النسبة `r`:** `half` = 0.5. `daily` = (أيام الشهر − d + 1) ÷ أيام الشهر. `sessions` = الحصص المتبقية من يوم d إلى آخر الشهر ÷ إجمالي حصص الشهر لمجموعة الطالب حسب أيامها (باستثناء يوم الإجازة الأسبوعي، ودون الحصص الملغاة)، وإن لم تكن له مجموعة أو كان الإجمالي صفرًا يُستخدم `daily`.

**المبلغ:** `amount = round(سعر الصف × r)` إلى أقرب خطوة تقريب (بحد أدنى خطوة واحدة)، ثم يُطبَّق الإعفاء النسبي إن وُجد.

**الحفظ:** على الطالب: `billing_start_month`، `first_month_method`، `first_month_ratio_bp` (10000 = كامل)، `first_month_locked_at`. وعلى الدفعة: `list_price_cents` (السعر الكامل) و`ratio_bp` و`is_prorated`، و`amount_cents` هو المحصَّل فعلًا (ويدخل الإيراد). الإيصال يكتب: «اشتراك جزئي — من 20/11 إلى 30/11 (50%)».

**التحكم (أدمن):**
- يرى في نموذج الطالب حقل «بداية الاشتراك» (حسب القاعدة / هذا الشهر كاملًا / هذا الشهر بنسبة محددة / الشهر القادم) ومعاينة المبلغ، ويغيّره قبل أول دفعة فقط بسبب إجباري. بعد أول دفعة يُقفل (لتعديله تُلغى الدفعة أولًا).
- يستطيع في شاشة التحصيل «تعديل المبلغ» بسبب (صلاحية custom_amount الموجودة).
- في الإعدادات بطاقة معاينة: «انضمام يوم 20 بسعر 400 ← 200».
- **السكرتير:** يسجّل الطالب فتُطبَّق القاعدة تلقائيًا، ويحصّل بزر «تسجيل دفع» دون أي حقل مبلغ أو نسبة.

**التقارير (للأدمن):** إيراد الاشتراكات يشمل المبلغ المحصَّل فقط، مع عدّاد «اشتراكات جزئية» وإجمالي الفرق عن السعر الكامل.

## 6) المهام

<!-- TASKS:BEGIN -->
## PHASE 8 — Repair 2

### T-130 — Sessions and makeup integrity (N-01, N-02)
- Pts: 8 | Gate: G5 | Deps: T-120 | Spec: 5.6, 8.4, 8.6 | Image: s04, s05, s06
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- N-01: a cancelled auto-generated session (and a cancelled whole day) must never be regenerated. A cancelled session keeps its (group, date) slot for generation; manual extra sessions remain possible; keep the unique index consistent. Test first (fails now): generate → cancel one session and a whole day → call sessions.list three times and restart the app → no new session appears and the cancelled ones stay cancelled.
- N-02: `makes_up_session_id` is a FK to sessions(id) but the code stores an attendance id. Store the id of the SESSION the student missed, find the absence by (session_id, student_id), add a migration converting existing rows (attendance id → its session_id), fix the archive text. Test with attendance ids far larger than any session id (> 10000) and foreign_keys ON; the archive shows the right session.
- Re-run FVM rows J2-10 and J4-04.

### T-131 — Payment integrity (N-03, N-04, N-05, N-10)
- Pts: 8 | Gate: G5 | Deps: T-130 | Spec: 5.2-5.5, 8.7 | Image: s07
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- N-03: per-session payments apply percent and full exemptions; the amount equals what the collection dialog shows.
- N-04: paying when the current month is already paid returns ALREADY_PAID unless an explicit `advance` flag is sent (only from an explicit "advance payment" choice in the UI); disable the pay button while a request is in flight; add a request id so a double Enter/click cannot create a second payment. Update payments.int.test.ts:96 and add a double-submit test.
- N-05: cancel at receipt level (all rows together, one mandatory reason); distribute a custom amount across the months; reject a zero custom amount without a note; move receipt numbering inside the transaction.
- Re-run FVM rows J5-02, J5-03, J5-06.

### T-132 — New-student status and first payment (N-11, N-12, N-13, N-14)
- Pts: 5 | Gate: G5 | Deps: T-131 | Spec: 5.2, 8.3, 8.7 | Image: s03, s07
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- Apply decisions 1-4 of REPAIR_PHASE8.md §4 in `getPaymentStatus` (change `stateForSecretary` to include `not_due`), `registerSubscriptionPayment` (allow not_due, pay the start month), and every screen/report that shows the state (students, student panel, collection, attendance, alerts, dashboard, reports).
- Boundary tests with a fixed clock: register on days 1, 7, 8, 15, 16, 25, 26, 31; register late in the month then pay; month rollover; per-session new student; full and percent exemption for a not_due student.
- Contract test: no screen shows «مدفوع» for a student without an active payment unless exempt (sweeps all screens through the UI on an empty profile).
- e2e on an empty profile: add a student on day 20 → «غير مستحق بعد» → pay the start month → stays «غير مستحق» → «مدفوع» when the system date moves to the next month; add a student on day 10 → «مستحق» (not «متأخر») → «متأخر» after the 17th.
- Re-run FVM rows J3-01, J5-01, J5-02.

### T-133 — First-month proration, admin controlled (N-15)
- Pts: 8 | Gate: G5 | Deps: T-132 | Spec: 5.2, 5.4, 8.3, 8.7, 8.13 | Image: s03, s07, s13
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- Implement REPAIR_PHASE8.md §5 exactly: settings `collection.lateJoinMode`, `prorateMethod`, `fullMonthUntilDay`, `nextMonthAfterDay`, `prorateRounding` (admin only, defaults prorate/half/15/25/100) with the example preview card; one pure domain function `firstMonthCharge(...)` used by status, the pay dialog, the student form preview and the receipt (single source of truth).
- Student fields frozen at registration (`billing_start_month`, `first_month_method`, `first_month_ratio_bp`, `first_month_locked_at`); payment fields `list_price_cents`, `ratio_bp`, `is_prorated` with a migration; the receipt line «اشتراك جزئي — من d1 إلى d2 (50%)»; percent exemption applies after proration; revenue counts the charged amount; reports (admin) show the prorated count and total discount.
- Admin only: change «بداية الاشتراك» before the first payment (reason mandatory, logged before/after), custom amount with reason (existing custom_amount); the secretary has no setting, no field and no amount or ratio anywhere (assert on raw IPC output).
- Tests: days 15/16/25/26 boundaries; `half` with an odd price and each rounding step; `daily` for 28/29/30/31-day months including a leap year; `sessions` with a group on Sat+Mon, weekly off day Friday and cancelled sessions ignored, fallback to `daily` without a group; exemption after proration; changing settings after registration does not change an existing student; locked after the first payment; cancel payment then edit; secretary redaction.
- e2e on an empty profile as admin and as secretary (join on day 20, price 400, `half` → 200 charged; next month 400).

### T-134 — Arrears and restore student (N-06, N-07)
- Pts: 5 | Gate: G5 | Deps: T-131 | Spec: 5.2, 8.3, 8.7 | Image: s03, s07
- Status: TODO
- Stages: L=0 D=0 T=0 R=0
- N-06: show the number of unpaid past months in collection and the student panel and allow paying them (`collection.allowArrears`, default ON, admin setting); the status function stays current-month based; receipts list the months.
- N-07: «استعادة الطالب» (admin, reason): archived → active, same code, no group, logged; filter shows archived students.
- Tests and e2e for both; re-run FVM J3-06.

### T-135 — Time bucketing and roster at session end (N-08, N-09)
- Pts: 5 | Gate: G5 | Deps: T-130 | Spec: 5.9, 9.1 | Image: —
- Status: TODO
- Stages: L=0 D=- T=0 R=0
- N-08: one timestamp format (local, center timezone) for all tables and one local-date bucketing function used by dashboard, reports, analytics, payments log and archive; migrate existing rows. Run the unit/integration suites with TZ=Africa/Cairo and TZ=UTC in CI; a payment at 00:30 local lands on the local day and, on the 1st, in the local month.
- N-09: exclude archived/paused students when generating absences at session end.

### T-136 — Verification and handoff v3
- Pts: 5 | Gate: G5 | Deps: T-130, T-131, T-132, T-133, T-134, T-135 | Spec: all | Image: all
- Status: TODO
- Stages: L=0 D=- T=0 R=0
- Add the FVM rows of §7, re-run verify, coverage, fresh e2e, soak, disaster and every affected FVM row on the final commit; store raw transcripts in docs/review/EVIDENCE/; update TRACE.md; rebuild installers; produce handoff v3 stating exactly what was re-run and when.
<!-- TASKS:END -->

## 7) صفوف مصفوفة التحقق (أضفها إلى FVM.md)

| ID | المجال | الخطوات | المتوقع |
| --- | --- | --- | --- |
| K-01 | الحصص | ألغِ حصة اليوم ثم افتح المجموعات 3 مرات وأعد تشغيل البرنامج | تبقى ملغاة ولا تظهر حصة جديدة |
| K-02 | الحصص | ألغِ يوم إجازة لكل المجموعات | تبقى كلها ملغاة بعد التحديث |
| K-03 | التعويض | سجّل تعويضًا مربوطًا بحصة غياب (بيانات بأرقام كبيرة) | ينجح، والأرشيف يعرض الحصة الصحيحة |
| K-04 | الدفع | اضغط Enter مرتين بسرعة لطالب متأخر | دفعة واحدة فقط، لا دفعة للشهر التالي |
| K-05 | الدفع | سجّل دفعة 3 أشهر بمبلغ معدّل ثم ألغِ الإيصال | تُلغى كل الأشهر معًا بسبب واحد |
| K-06 | الدفع | إعفاء نسبي 50% ودفع بالحصة | المبلغ المسجل = المعروض |
| K-07 | طالب جديد | أضف طالبًا يوم 20 | «غير مستحق بعد» (وليس «مدفوع») ويمكن دفع بداية الاشتراك |
| K-08 | طالب جديد | أضف طالبًا يوم 10 | «مستحق» وليس «متأخر»، ثم «متأخر» بعد يوم 17 |
| K-09 | جزئي | أدمن: أضف طالبًا يوم 20 (سعر 400، طريقة half) | المعاينة 200 والدفع 200 والإيصال «اشتراك جزئي»، والشهر التالي 400 |
| K-10 | جزئي | غيّر الإعداد إلى daily بعد تسجيل الطالب | الطالب المسجّل لا يتغير مبلغه |
| K-11 | جزئي | سكرتير: أضف طالبًا يوم 20 | لا يرى مبلغًا ولا نسبة ولا حقل بداية الاشتراك، والتحصيل يعمل |
| K-12 | جزئي | أدمن: عدّل بداية الاشتراك قبل وبعد أول دفعة | قبلها مسموح بسبب، وبعدها مقفول |
| K-13 | استعادة | أرشف طالبًا ثم استعده | نشط بنفس الكود وبلا مجموعة |
| K-14 | الوقت | سجّل دفعة 00:30 بتوقيت القاهرة | تظهر في اليوم المحلي (وشهره في أول الشهر) |

---

## 8) حالة الإصلاح (منفّذ)

نُفِّذت عيوب N-01..N-15 في الكود مع هجرة رقم **5** (`phase8-repair`) واختبارات تثبت كل عيب. `npm run verify` أخضر: 161 وحدة + 306 تكامل، والبناء `npm run build` ينجح.

| # | الحالة | الموضع | الاختبار المثبت |
| --- | --- | --- | --- |
| N-01 | FIXED | `groups.ts` — فحص التوليد صار `group_id + date` بلا استثناء الملغاة | `groups.int.test.ts` «never regenerates a cancelled session» و«keeps a cancelled whole day cancelled» |
| N-02 | FIXED | `attendance.ts` — يُخزَّن رقم **الحصة** الفائتة، والبحث عن الغياب بـ(session, student)؛ هجرة تحوّل الصفوف القديمة | `attendance.int.test.ts` «links the right session when attendance ids are far larger» + فحص `foreign_key_check` |
| N-03 | FIXED | `payments.ts` — الإعفاء النسبي يُطبَّق على الدفع بالحصة | «applies a percent exemption to per-session payments» |
| N-04 | FIXED | `payments.ts` + `payments.register` (`advance`, `requestId`) + زر معطّل أثناء الطلب في `CollectionScreen`/`PaymentDialog` | «refuses a second press unless advance is explicit» و«never writes two payments for the same request id» |
| N-05 | FIXED | `cancelPayment` يلغي الإيصال كله بسبب واحد؛ توزيع المبلغ المخصص على الأشهر | «cancels every month of a receipt together» و«spreads a custom total across the months» |
| N-06 | FIXED | `unpaidMonthsFor` + بداية التحصيل من أول شهر غير مدفوع، إعداد `collection.allowArrears` | «starts from the arrears when the current month is already paid» |
| N-07 | FIXED | `restoreStudent` + `students.restore` + زر «استعادة الطالب» في شاشة الطلاب | `students.int.test.ts` «brings an archived student back active» |
| N-08 | FIXED | الدفعات والحضور والسجلات بصيغة محلية واحدة؛ تجميع الداشبورد/التقارير/السجل بالتاريخ المحلي؛ هجرة تحوّل الصفوف القديمة | تحقق عبر مسار الدفع المحلي في اختبارات التكامل |
| N-09 | FIXED | `generateAbsences` و`closeOrphanSessionsOnStartup` يستبعدان غير النشطين | `sessions.int.test.ts` «never generates an absence for an archived or paused student» |
| N-10 | FIXED | رقم الإيصال داخل المعاملة؛ رفض صفر بلا ملاحظة | «rejects a zero custom amount without a note» |
| N-11 | FIXED | `not_due` تبقى `not_due` للسكرتير أيضًا، والرقيقة «غير مستحق بعد» | `domain.test.ts` تحديث `stateForSecretary` |
| N-12 | FIXED | دفع بداية الاشتراك مقدمًا مسموح (`NOT_DUE` أُزيل) | «charges a late joiner the prorated first month and allows paying it» |
| N-13 | FIXED | الاستحقاق من `max(أول الشهر، يوم التسجيل)` + فترة السماح | «keeps the paid amount…» واختبار الحدود اليومية |
| N-14 | FIXED | الرصيد صفر = «مستحق» | `domain.test.ts` «is paid only with a positive balance (N-14)» |
| N-15 | FIXED | `shared/domain/firstMonth.ts` (دالة واحدة) + إعدادات `collection.lateJoinMode/prorateMethod/fullMonthUntilDay/nextMonthAfterDay/prorateRounding` + حقول مجمّدة على الطالب وأسعار على الدفعة + سطر الإيصال + «بداية الاشتراك» للأدمن + معاينة الإعدادات | `firstMonth.test.ts` (حدود 15/25/26، half/daily لـ28/29/30/31، sessions مع يوم إجازة وإلغاء، تقريب) واختبارات `students`/`payments` |

### ما لم يُنفَّذ من T-136 (خارج نطاق هذه الجلسة)

لم تُشغَّل: صفوف FVM الجديدة (K-01..K-14) كسجل تشغيل، وe2e على ملف فارغ، والـ soak ودورة الكوارث، وتقرير التغطية، وإعادة بناء المثبّتات، وhandoff v3. هذه كلها تحتاج تشغيل التطبيق/Playwright وبناء الحزم، ولا تُدَّعى هنا.
