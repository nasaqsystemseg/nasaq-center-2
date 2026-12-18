# Button-level (action-level) test cases

Scope rule: an action counts as tested when its **channel** was exercised and the database was read back. UI-only clicks that call the same channel are marked as such; clicks whose only effect is local state are listed at the end as not exercised.

| Action (UI) | Channel | Cases executed | DB checked | Result |
| --- | --- | --- | --- | --- |
| «إضافة طالب» | `students.create` | valid, 1-char name, 2001-char note, capacity full, capacity override | `students`, `student_group_assignments` | PASS |
| «تعديل طالب» | `students.update` | valid note, after-hours as secretary, invalid payload | `students` | PASS |
| «أرشفة طالب» | `students.archive` | valid, 2-char reason | `students.status`, `logs` | PASS |
| «استعادة طالب» | `students.restore` | restore then scan | `students.status` | PASS |
| «حذف نهائي» | `students.delete` | as admin, as secretary | `students` anonymised, `logs` | PASS |
| «نقل لمجموعة» | `students.moveGroup` | valid, archived group | assignments, attendance eligibility | PASS |
| «تسجيل حضور» | `attendance.register` | first scan, duplicate, outsider, makeup, archived student, moved student | `attendances`, `sessions`, `logs` | PASS |
| «تسجيل دفع» | `payments.register` | valid, repeat month, same `requestId` twice, 13 months, exempt student (admin + secretary) | `payments`, `payment_requests` | PASS |
| «إلغاء دفعة» | `payments.cancel` | admin cancel, second cancel, secretary attempt | `payments.status`, revenue | PASS |
| «إعفاء» | `exemptions.create` | admin create, secretary create | `exemptions` | PASS (refused for secretary) |
| «حجز مذكرة / دفع / تسليم» | `handouts.reserve/pay/deliver` | reserve + pay, double pay | `handout_operations`, `payments` | PASS |
| «إضافة مصروف» | `expenses.create` | 0, negative, fractional, valid category | `expenses` | PASS (invalid refused) |
| «إلغاء مصروف» | `expenses.cancel` | secretary attempt | — | PASS (refused) |
| «إنشاء مجموعة» | `groups.create` | valid, capacity 1 | `groups` | PASS |
| «أرشفة مجموعة» | `groups.archive` | then move into it | `groups.status` | PASS |
| «إنشاء امتحان» | `exams.create` | maxDegree 0, 1500, valid | `exams` | PASS |
| «إدخال درجة» | `exams.enterScore` | 21/20, −1, 20/20 | `exam_scores` | PASS |
| «إضافة سكرتير» | `users.create` (via Settings UI in E2E) | create with PIN, appear in table, sign in | `users`, real login | PASS |
| «حفظ إعدادات» | `settings.update` | work window + prevention flag applied | `settings`, behaviour | PASS |
| Lists/filters on Students | `students.list` | payment filter as admin/secretary, phone search as secretary, page size 201 | none (read) | PASS |
| Reports/Performance open as secretary | `reports.data`, `performance.data` | refused | none (read) | PASS |

## Local-state-only controls (not exercised here)

Sidebar collapse, theme toggle, «تركيز» toggle, keypad order setting, saved filters, gallery tab switches, table horizontal scroll. These change only renderer state; a regression shows up in the visual suite (`npm run visual`) and in the existing e2e matrix, not in data.

## Cancel/undo paths

`attendance.undo` and `sessions.cancel`/`reopen` are covered by `attendance*.int.test.ts` and `sessions.int.test.ts`; this round re-ran them through `npm run verify` (all green) but did not add new cases for them.
