# خريطة العلاقات الوظيفية — نسق سنتر (المرحلة 10)

> لكل مجموعة أزرار: الشاشة، الحدث، الدالة المسؤولة، الخدمة، الجداول المقروءة/المعدَّلة،
> الوظائف والتقارير المتأثرة، عناصر الواجهة التي يجب أن تتحدث، الصلاحية، الآثار الجانبية،
> وحالات الفشل. مستخرجة من الكود الفعلي (`electron/main/services/*`, `src/screens/*`)
> ومثبتة باختبارات `e2e/qa/flows.spec.ts` و`electron/main/**/*.int.test.ts`.

---

## 1. إضافة طالب — `BTN-STUDENTS-*` / «إضافة طالب»

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الطلاب (`StudentsScreen`)، نموذج `StudentForm` |
| 2 | الوظيفة | إنشاء طالب بكود تسلسلي، صف، مجموعة اختيارية، صورة اختيارية |
| 3 | الحدث | `students.create` عبر `window.api.invoke` |
| 4 | الدالة | `createStudent` (`services/students.ts`) + `nextStudentCode` |
| 5 | الخدمات | `students`, `settings` (بداية الكود)، `studentPhotos` (اختياري) |
| 6 | يقرأ | `grades`, `groups`, `student_group_assignments`, `students` (فحص التكرار/العدّاد), `settings` |
| 7 | يعدّل | `students` (+1), `student_group_assignments` (تعيين مفتوح), `student_code_sequence`, `logs` |
| 8 | تعتمد عليه | الحضور، التحصيل، المدفوعات، الامتحانات، الباركود، التقارير، الأداء، البحث، النسخ الاحتياطي |
| 9 | التقارير | عدد الطلاب، المستحقات، الحضور، لوحة التحكم، تحليلات المجموعات |
| 10 | الواجهة بعد التنفيذ | جدول الطلاب، عدّاد المجموعة، قائمة الحضور، قائمة التحصيل، البطاقة الجانبية |
| 11 | الصلاحية | `students.create` (+ `phone_view`/`money_view` للعرض فقط) |
| 12 | آثار جانبية | استهلاك رقم كود، إشعار طابور انتظار عند تجاوز السعة، سطر `logs`، بث `data:changed` |
| 13 | فشل محتمل | `DUPLICATE` (كود/هاتف)، `CAPACITY_FULL`، `INVALID_INPUT`، `INVALID_PHOTO`، فشل الملف المرحلي |

**اختبارات**: `FLOW-STUDENTS` (إضافة/بحث/تعديل/إيقاف/استعادة/أرشفة/حذف)، `ipc.int.test.ts` (حدود IPC)، `students.int.test.ts`.

---

## 2. تعديل/إيقاف/أرشفة/حذف طالب

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الطلاب + `StudentForm` + `StudentPanel` |
| 2 | الوظيفة | تحديث بيانات، إيقاف مؤقت، أرشفة، حذف نهائي مُجهّل الهوية |
| 3 | الحدث | `students.update`, `students.setStatus`, `students.archive`, `students.restore`, `students.delete` |
| 4 | الدوال | `updateStudent`, `setStudentStatus`, `archiveStudent`, `restoreStudent`, `deleteStudent` + `scrubStudentLogs` |
| 5 | الخدمات | `students`, `payments` (حماية بداية الاشتراك), `sessions` (إخراج من القوائم) |
| 6 | يقرأ | `students`, `payments`, `student_group_assignments`, `attendances`, `exam_scores`, `logs` |
| 7 | يعدّل | `students`, `attendances` (حذف عند الحذف النهائي), `exam_scores`, `session_roster`, `student_group_assignments`, `logs` |
| 8 | تعتمد عليه | كل القوائم، التحصيل، الحضور، الامتحانات، التحليلات، البحث |
| 9 | التقارير | أعداد النشطين/الموقوفين/المؤرشفين، المستحقات |
| 10 | الواجهة | صف الجدول، حالته المالية، بطاقة الطالب، قوائم الحضور/التحصيل |
| 11 | الصلاحية | `students.edit` (تعديل)، `students.archive` (أرشفة/استعادة)، `students.delete` (ADMIN فقط) |
| 12 | آثار جانبية | سطر `logs` بالسبب، إغلاق التعيين، تنقية اسم/هاتف في السجلات القديمة، حذف الصورة |
| 13 | فشل محتمل | `REASON_REQUIRED`, `CODE_MISMATCH`, `NOT_ARCHIVED`, `BILLING_START_LOCKED`, `FORBIDDEN` للمستخدم غير الأدمن |

**اختبارات**: `FLOW-STUDENTS` (الحذف بكود خاطئ مرفوض ثم صحيح)، `repairs.int.test.ts` (B-B)، `students.int.test.ts`.

---

## 3. تسجيل دفعة اشتراك — `BTN-COLLECTION-*` / «تسجيل دفع»

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | التحصيل + `PaymentDialog` + بطاقة الطالب في الطلاب |
| 2 | الوظيفة | دفعة شهر/أشهر/حصص، إيصال واحد، مبلغ محسوب من سعر الصف ولقطة السعر |
| 3 | الحدث | `payments.register` |
| 4 | الدالة | `registerPayment` → `runPaymentTransaction` / `claimRequest` (`services/payments.ts`) |
| 5 | الخدمات | `payments`, `paymentStatus`, `firstMonth` (تناسب الشهر الأول), `settings` |
| 6 | يقرأ | `students`, `grades`, `payments`, `exemptions`, `payment_requests`, `settings` |
| 7 | يعدّل | `payments` (+صف لكل شهر), `payment_requests` (+1 لكل إيصال), `logs` |
| 8 | تعتمد عليه | حالة الدفع، المتأخرات، لوحة التحكم، التقارير المالية، كشف الطالب، الإيصال، النسخ الاحتياطي |
| 9 | التقارير | الإيرادات (اشتراك)، المستحقات، المتأخرون، تقرير الشهر |
| 10 | الواجهة | كارت الحالة، «آخر إيصال»، آخر العمليات، جدول الطلاب، سجل المدفوعات، KPI |
| 11 | الصلاحية | `collection.register_payment` (+`money_view` للعرض) |
| 12 | آثار جانبية | قفل بداية الاشتراك بعد أول دفعة، إشعار طباعة الإيصال، بث `data:changed` |
| 13 | فشل محتمل | `ALREADY_PAID`, `NOT_DUE`, `AMOUNT_EXCEEDS_REMAINING`, `REQUEST_REPLAYED` (إعادة نفس الطلب)، `WRONG_GRADE`, `LICENSE_READ_ONLY` |

**اختبارات**: `FLOW-COLLECTION` (نقر مزدوج ⇒ إيصال واحد، إلغاء ⇒ عودة الحالة)، `payments.int.test.ts` (B-A…B-E)، `payment_requests` trigger.

---

## 4. إلغاء دفعة — `BTN-PAYMENTS-*` / «إلغاء العملية»

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | المدفوعات (لوحة التفاصيل) + تبويب مدفوعات الطالب |
| 2 | الوظيفة | إلغاء الإيصال كاملًا مع السبب، لا حذف |
| 3 | الحدث | `payments.cancel` |
| 4 | الدالة | `cancelPayment` (`services/payments.ts`) |
| 5 | الخدمات | `payments`, `paymentStatus` |
| 6 | يقرأ | `payments`, `payment_requests`, `students` |
| 7 | يعدّل | `payments.status='cancelled'` + `cancelled_by/at/reason`, `logs` |
| 8 | تعتمد عليه | حالة الشهر، المتأخرات، الإيرادات، التقارير، بطاقة الطالب |
| 9 | التقارير | الإيرادات (تُستبعد الملغاة)، عدد الملغاة، تقرير الشهر |
| 10 | الواجهة | صف السجل، بطاقة الحالة، KPI، «آخر عمليات التحصيل» |
| 11 | الصلاحية | `payments.cancel` (ADMIN فقط) |
| 12 | آثار جانبية | لا يتغير رقم الإيصال الأصلي؛ يُمنع تسجيل نفس الشهر مرتين بعد الإلغاء؟ لا — يُسمح بإعادة الدفع |
| 13 | فشل محتمل | `ALREADY_CANCELLED`, `NOT_FOUND`, `REASON_REQUIRED`, `FORBIDDEN` |

**عيب مُصلح (QA-002)**: الزر لم يكن يظهر أبدًا لأن `payments.detail` أعاد `recordType='subscription'` بدل `'payment'`. أُصلح في `electron/main/ipc/payments.ts`، والاختبار `FLOW-COLLECTION` + `ipc.int.test.ts`.

---

## 5. الإعفاءات — «إعفاء» في `StudentPanel` + `ExemptionDialog`

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الطلاب → بطاقة الطالب → المدفوعات |
| 2 | الوظيفة | إعفاء كامل/نسبة لمدة، وإلغاؤه |
| 3 | الحدث | `exemptions.create` / `exemptions.cancel` |
| 4 | الدوال | `registerExemption`, `cancelExemption` |
| 5 | الخدمات | `payments` (حساب المستحق), `settings` (`collection.exemptionEnabled`) |
| 6 | يقرأ | `exemptions`, `payments`, `students` |
| 7 | يعدّل | `exemptions`, `logs` |
| 8 | تعتمد عليه | حالة «معفي»، منع الدفع، المستحقات، واجهة السكرتير (يقرأ «مدفوع») |
| 9 | التقارير | المستحقات، الإيرادات المتوقعة |
| 10 | الواجهة | بطاقة الطالب، جدول الطلاب، التحصيل |
| 11 | الصلاحية | `exemptions.manage` (ADMIN فقط) — لا تظهر للسكرتير |
| 12 | آثار جانبية | بث `data:changed`، إخفاء الإعفاء عن السكرتير |
| 13 | فشل محتمل | `ALREADY_EXEMPT`, `REASON_REQUIRED`, `FORBIDDEN` |

---

## 6. المذكرات — حجز/دفع/تسليم/إلغاء (`HandoutDialog`, `HandoutsScreen`)

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | التحصيل (أزرار العمليات) + المذكرات |
| 2 | الوظيفة | حجز بعربون/كامل، دفع المتبقي، تسليم، إلغاء |
| 3 | الحدث | `handouts.reserve` / `pay` / `deliver` / `cancel` |
| 4 | الدوال | `reserveHandout`, `payHandout`, `deliverHandout`, `cancelHandout` |
| 5 | الخدمات | `handouts`, `payments` (صفوف دفع من نوع handout), `settings` (نسبة العربون) |
| 6 | يقرأ | `handouts`, `handout_operations`, `handout_categories`, `payments`, `students` |
| 7 | يعدّل | `handout_operations`, `payments` (عند الدفع), `logs` |
| 8 | تعتمد عليه | الإيرادات (دفعات المذكرات)، رصيد المذكرة، تقرير المذكرات، حالة التسليم |
| 9 | التقارير | إيرادات المذكرات، المذكرات غير المسلَّمة، إحصاءات المذكرات |
| 10 | الواجهة | بطاقة الطالب، آخر العمليات، سجل المدفوعات، شاشة المذكرات |
| 11 | الصلاحية | `handouts.reserve` / `handouts.pay` / `handouts.deliver`؛ الإلغاء `payments.cancel` |
| 12 | آثار جانبية | منع التسليم قبل الدفع، احتساب العربون، إلغاء الحجز يعيد الرصيد |
| 13 | فشل محتمل | `RESERVATION_REQUIRED`, `HANDOUT_NOT_PAID`, `INSUFFICIENT_BALANCE`, `INVALID_DEPOSIT`, `ALREADY_CANCELLED` |

---

## 7. الحضور — كود/كيباد/«تسجيل حضور»/«متأخر»/«غائب»/تعويض

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الحضور (`AttendanceScreen`) + `AttendanceEditDialogs` |
| 2 | الوظيفة | تسجيل حضور حصة اليوم بالكود/الباركود، متأخر، غائب، تعويض، إلغاء وإضافة |
| 3 | الحدث | `attendance.register` / `cancel` / `add` / `makeup` / `undo` |
| 4 | الدوال | `registerAttendance`, `cancelAttendance`, `addAttendance`, `makeup` (`services/attendance.ts`, `sessions.ts`) |
| 5 | الخدمات | `attendance`, `sessions`, `students`, `payments` (كشف متأخر السداد), `settings` |
| 6 | يقرأ | `sessions`, `session_roster`, `attendances`, `students`, `settings` |
| 7 | يعدّل | `attendances`, `session_roster`, `sessions.status`, `logs` |
| 8 | تعتمد عليه | عدّادات الحصة، الأرشيف، تقارير الحضور، الأداء/الخطر، لوحة التحكم، تنبيهات الغياب |
| 9 | التقارير | الحضور اليومي/الشهري، نسب الحضور، الطلاب المعرضون للخطر |
| 10 | الواجهة | كارت الطالب، عدادات الحاضر/الغائب، قائمة الحصة، الأرشيف، KPI |
| 11 | الصلاحية | `attendance.register`, `attendance.edit_after_end`, `attendance.makeup` |
| 12 | آثار جانبية | إغلاق الحصة يسجل الغياب تلقائيًا، منع الدفع عند غياب متكرر (إن مُفعّل)، بث `data:changed` |
| 13 | فشل محتمل | `SESSION_NOT_RUNNING`, `SESSION_FINISHED`, `OUTSIDE_GROUP`, `ALREADY_CANCELLED`, `WRONG_GRADE` |

---

## 8. الحصص — بدء/إنهاء/إلغاء/إعادة فتح

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | المجموعات (`SessionPanel`) + إعدادات «إلغاء يوم» |
| 2 | الوظيفة | دورة حياة الحصة |
| 3 | الحدث | `sessions.start` / `end` / `cancel` / `reopen`, `sessions.cancelDay` |
| 4 | الدوال | `startSession`, `endSession`, `cancelSession`, `reopenSession` |
| 5 | الخدمات | `sessions`, `attendance`, `analytics` (تحديث مؤجل) |
| 6 | يقرأ | `sessions`, `session_roster`, `attendances`, `groups`, `settings` |
| 7 | يعدّل | `sessions`, `attendances` (غياب تلقائي), `logs` |
| 8 | تعتمد عليه | الحضور، الأرشيف، التقارير، تحليلات المدرس، لوحة التحكم |
| 9 | التقارير | الحصص المنفذة/الملغاة، نسب الحضور، الأرشيف |
| 10 | الواجهة | كارت الحصة، شارة الحالة، الأرشيف، عدادات اليوم |
| 11 | الصلاحية | `settings.manage` (إنشاء/إلغاء/إعادة فتح)، `attendance.register` (بدء/إنهاء) |
| 12 | آثار جانبية | الإنهاء يسجل الغياب، الإلغاء يتطلب سببًا، إعادة الفتح تعيد «قادمة» |
| 13 | فشل محتمل | `SESSION_HAS_ATTENDANCE`, `NOT_CANCELLED`, `DAY_HAS_ACTIVE_SESSION`, `INVALID_SESSION_TRANSITION` |

---

## 9. المجموعات والنقل — `GroupsScreen`, `GroupManager`, `GroupForm`, «نقل إلى مجموعة»

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | المجموعات + الطلاب |
| 2 | الوظيفة | إنشاء/تعديل/أرشفة مجموعة، عرض الطلاب، نقل طلاب (فردي/جماعي) |
| 3 | الحدث | `groups.create` / `update` / `archive` / `roster`, `students.moveGroup` |
| 4 | الدوال | `createGroup`, `updateGroup`, `archiveGroup`, `moveStudents` |
| 5 | الخدمات | `groups`, `students`, `sessions` (روستر الحصص القادمة) |
| 6 | يقرأ | `groups`, `student_group_assignments`, `students`, `sessions`, `session_roster` |
| 7 | يعدّل | `groups`, `student_group_assignments` (إغلاق القديم وفتح جديد), `session_roster`, `logs` |
| 8 | تعتمد عليه | الحضور، الامتحانات (روستر)، التحصيل (طلاب الصف)، التقارير، الأداء |
| 9 | التقارير | توزيع المجموعات، السعة، حضور المجموعة |
| 10 | الواجهة | كروت الحصص، جدول الطلاب (عمود المجموعة)، روستر المجموعة |
| 11 | الصلاحية | `page.groups`, `groups.manage` (تعديل القالب)، `students.edit` (النقل) |
| 12 | آثار جانبية | تعيين واحد مفتوح فقط لكل طالب، تحذير السعة، سطر `logs` |
| 13 | فشل محتمل | `CAPACITY_FULL` (مع تجاوز للأدمن), `DUPLICATE`, `INVALID_INPUT` |

---

## 10. الامتحانات والدرجات

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الامتحانات |
| 2 | الوظيفة | إنشاء امتحان، إدخال/استبدال درجة، تحليل، تصدير |
| 3 | الحدث | `exams.create` / `enterScore` / `edit` |
| 4 | الدوال | `createExam`, `enterExamScore` |
| 5 | الخدمات | `exams`, `students`, `groups`, `analytics` |
| 6 | يقرأ | `exams`, `exam_scores`, `students`, `student_group_assignments` |
| 7 | يعدّل | `exams`, `exam_scores`, `logs` |
| 8 | تعتمد عليه | تقارير الدرجات، تحليل الطالب/المجموعة، الأداء، بطاقة الطالب |
| 9 | التقارير | متوسط الدرجات، نسبة النجاح، تقدم الطالب |
| 10 | الواجهة | عدّاد الإدخال، جدول الدرجات، الرسم، KPI |
| 11 | الصلاحية | `settings.manage` (إنشاء), `exams.enter`, `exams.edit` (استبدال) |
| 12 | آثار جانبية | الاستبدال يتطلب تأكيد Enter ثانٍ، بث `data:changed` |
| 13 | فشل محتمل | `DEGREE_OUT_OF_RANGE` / `INVALID_DEGREE`, `DEGREE_EXISTS`, `EXAM_NOT_FOUND`, `FORBIDDEN` |

---

## 11. المصروفات والتصنيفات

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | المصروفات |
| 2 | الوظيفة | إضافة/تعديل/إلغاء مصروف، إدارة التصنيفات (إضافة/تسمية/ترتيب/إيقاف) |
| 3 | الحدث | `expenses.create` / `update` / `cancel`, `expenses.createCategory` / `updateCategory` / `setCategoryActive` |
| 4 | الدوال | `createExpense`, `updateExpense`, `cancelExpense`, `...Category` |
| 5 | الخدمات | `expenses` |
| 6 | يقرأ | `expenses`, `expense_categories`, `users` |
| 7 | يعدّل | `expenses`, `expense_categories`, `logs` |
| 8 | تعتمد عليه | تقارير المصروفات والملخص الشهري — **ولا تدخل الإيرادات أبدًا** |
| 9 | التقارير | مصروفات الشهر/اليوم، تقرير التصنيفات |
| 10 | الواجهة | الجدول، بطاقات الملخص، لوحة التفاصيل، التقارير |
| 11 | الصلاحية | `expenses.add` (السكرتير)، `expenses.edit`/`expenses.cancel` (ADMIN) |
| 12 | آثار جانبية | الإلغاء يتطلب سببًا، التصنيف لا يُحذف بل يُوقف |
| 13 | فشل محتمل | `REASON_REQUIRED`, `ALREADY_CANCELLED`, `INVALID_INPUT`, `FORBIDDEN` |

**اختبار**: `FLOW-EXPENSES` يثبت أن الإضافة/التعديل/الإلغاء تغيّر إجمالي المصروفات ولا تغيّر الإيرادات إطلاقًا.

---

## 12. الإعدادات والنسخ الاحتياطي والترخيص

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الإعدادات + معلومات النظام |
| 2 | الوظيفة | حفظ إعداد، تصدير/استيراد إعدادات، نسخ احتياطي/استعادة/حذف، تفعيل ترخيص |
| 3 | الحدث | `settings.update` / `export` / `import`, `backup.create` / `restore` / `delete`, `license.activate` |
| 4 | الدوال | `SettingsService.setMany`, `exportSettings`, `applySettings`, `createBackup`, `restoreBackup` |
| 5 | الخدمات | `settings`, `system` (backup), `license` |
| 6 | يقرأ | `settings`, `backups`, `licenses` |
| 7 | يعدّل | `settings`, `settings_changelog`, `backups`, `logs` |
| 8 | تعتمد عليه | كل الشاشات (الوضع، الأسعار، الكيباد، الطباعة، التنبيهات) والترخيص يقيّد كل كتابة |
| 9 | التقارير | — (لكن الإعدادات تغيّر قواعد الاستحقاق والتقارير) |
| 10 | الواجهة | كل الشاشات بعد `settings:changed` |
| 11 | الصلاحية | `settings.manage`, `backup.manage`, `license.manage` |
| 12 | آثار جانبية | نسخة قبل الهجرة، قراءة فقط عند انتهاء الترخيص، سجل تغييرات الإعدادات |
| 13 | فشل محتمل | `INVALID_SETTING`, `UNKNOWN_SETTING`, `BACKUP_INVALID`, `MIGRATION_BACKUP_FAILED`, `LICENSE_READ_ONLY` |

---

## 13. البحث السريع والتنبيهات والتنقل

| # | البند | القيمة |
|---|---|---|
| 1 | الشاشة | الشريط الجانبي، `GlobalSearch`، جرس التنبيهات، أزرار التحديث |
| 2 | الوظيفة | تنقل F2/F3/F4 وCtrl+K، فتح بطاقة طالب، فتح شاشة التنبيهات، تحديث البيانات |
| 3 | الحدث | أحداث لوحة المفاتيح + `navigate` + `bumpData` |
| 4 | الدوال | `AppShell.onKey`, `GlobalSearch.go`, `AlertsBell` |
| 5 | الخدمات | `students.list` (بحث), `alerts.list` |
| 6 | يقرأ | `students`, `payments`, `attendances`, `handouts` |
| 7 | يعدّل | — (قراءة فقط) |
| 8 | تعتمد عليه | كل الشاشات (تحديث فوري) |
| 9 | التقارير | — |
| 10 | الواجهة | الشاشة الحالية، البطاقة الجانبية، شارة التنبيهات |
| 11 | الصلاحية | `page.*` لكل شاشة، `page.dashboard` للتنبيهات |
| 12 | آثار جانبية | لا كتابة؛ البحث لا يكشف الهاتف بلا `phone_view` |
| 13 | فشل محتمل | لا نتائج، صلاحية مفقودة (شاشة «لا توجد صلاحية») |

**اختبارات**: `FLOW-SETTINGS` (بحث Ctrl+K يفتح البطاقة)، `smoke.spec.ts` (F2/F3/F4)، `e2e/qa/audit` (كل أزرار التنقل).
