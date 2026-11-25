# FVM — Feature Verification Matrix (execute on an EMPTY profile, built app)

Fill `Result` (PASS/FAIL/ACCEPTED), `Evidence` (test name or screenshot path) and date. Start every block from the state described in its first row. Automate with Playwright where possible. A FAIL is a bug (BUGS.md) until fixed and re-run. Admin = أدمن, Sec = سكرتير.

| ID | Area | Steps (from empty profile) | Expected | Result | Evidence |
| --- | --- | --- | --- | --- | --- |
| J0-01 | First run | Launch app with no profile | Activation/first-run flow appears before login; license state explained | | |
| J0-02 | First run | Create the first admin (name, password) | Admin created, logged in, no demo data anywhere | | |
| J0-03 | First run | Restart app | Login screen, admin tab works, wrong password counted | | |
| J1-01 | Grades | Settings → Collection → Grades and prices | Default grades listed; add «الأول الثانوي», set prices | | |
| J1-02 | Grades | Edit price, then pay a student | New amount used; old payments unchanged | | |
| J1-03 | Grades | Deactivate a grade with students | Refused with counts message | | |
| J1-04 | Users | Settings → Accounts: add secretary with PIN | PIN unique; secretary can log in with PIN only | | |
| J1-05 | Users | Disable the last admin | Refused | | |
| J1-06 | Permissions | Secretary opens Settings, Reports, Performance | Blocked with «لا توجد صلاحية» | | |
| J2-01 | Groups | Groups screen on empty profile | Empty state with a visible «مجموعة جديدة» button (admin) | | |
| J2-02 | Groups | Create group: name, grade, Sat+Mon, 09:00–11:00 ص, capacity 20 | Saved; sessions generated for the next 28 days on those days only, not on Friday | | |
| J2-03 | Groups | Create a second group overlapping the first | Refused naming the conflicting group | | |
| J2-04 | Groups | Edit group time to 10:00 ص | Future empty upcoming sessions move; no duplicate session for any date | | |
| J2-05 | Groups | Remove Monday from the group | Future Monday sessions without attendance disappear; past ones remain | | |
| J2-06 | Groups | Edit group that has a started session with attendance | That session untouched | | |
| J2-07 | Groups | Archive group | Its upcoming sessions vanish from Groups; history kept; cannot assign new students | | |
| J2-08 | Groups | View yesterday (before group creation) | No phantom sessions created | | |
| J2-09 | Groups | Session panel «الإعدادات» tab as admin / as secretary | Admin edits template; secretary read-only | | |
| J2-10 | Groups | Add special day and cancel a day with reason | Extra session appears; cancelled day shows «ملغية» | | |
| J3-01 | Students | Add student (name, phone, grade, group) | Code 1001 assigned; appears in list; phone hidden for Sec | | |
| J3-02 | Students | Add second student | Code 1002; names normalized search finds «احمد» for «أحمد» | | |
| J3-03 | Students | Bulk-move students to another group | Capacity warning; history kept | | |
| J3-04 | Students | Filters, save filter, reset, pagination 50 | Behave as image s03 | | |
| J3-05 | Students | Pause and resume a student with reason | Status chip changes; excluded from absences while paused | PASS | `docs/review/EVIDENCE/T-105.md`; `students.int.test.ts` «students.setStatus — pause and resume with a reason» (3 cases); `journey.spec.ts` step 17 (⋮ → إيقاف → سبب → تفعيل) |
| J3-06 | Students | Archive a student | Disappears from default list; code never reused | | |
| J3-07 | Students | Import Excel with 20 rows incl. duplicates/errors | Preview shows row errors; atomic import; template downloads | PASS | `docs/review/EVIDENCE/T-066.md`; `studentImport.int.test.ts` (13 cases: duplicates, atomic failure, limit, redaction, template round-trip); `studentImport.ipc.int.test.ts` (permissions/redaction/template); `journey.spec.ts` step 21 imports a CSV and registers the imported student |
| J3-08 | Students | Add photo (file) | Stored in profile folder; shown on cards | PASS | `docs/review/EVIDENCE/T-113.md`; `studentPhotos.test.ts` (8 cases: type, 2 MB, 512 px, traversal, symlink, removal); `studentPhotos.ipc.int.test.ts` (5 cases: stage, attach, replace/remove, path refusal, orphan cleanup); `journey.spec.ts` step 4b uploads a 600×400 PNG and sees a ≤512 px image on the row, the panel and the attendance card |
| J4-01 | Session | Groups → start today's session | State «شغالة دلوقت»; roster snapshot taken | | |
| J4-02 | Attendance | Enter member code, Enter | Registered; sound if enabled; focus back to input | | |
| J4-03 | Attendance | Enter same code again | «مسجل بالفعل» | | |
| J4-04 | Attendance | Enter outsider code | Warning card; «تسجيل تعويض» registers makeup (optionally linked to missed session) | PASS | `docs/review/EVIDENCE/T-115.md`; `attendance.int.test.ts` «makeup candidates» (newest first, linked/cancelled absences leave the list); `attendanceMakeup.ipc.int.test.ts` (options channel, link persisted as `type=makeup` + `makes_up_session_id`, another student's absence → `NOT_FOUND`, secretary `FORBIDDEN`); `AttendanceScreen.test.tsx` (chooser sends the selected absence; optional when none exist) |
| J4-05 | Attendance | Undo last registration | Removed; counters update | | |
| J4-06 | Attendance | Late-paying student | Warning banner; attendance allowed (or blocked when setting ON) | | |
| J4-07 | Attendance | 50 rapid wedge scans with side panel open | 50 registrations, none lost or doubled | | |
| J4-08 | Attendance | End session | Absences created for roster members without records; input locked | | |
| J4-09 | Attendance | Open finished session | Edit-mode banner; add registration, change status work | | |
| J4-10 | Attendance | Admin cancels a registration with reason | Row struck; reason/who/when stored; student back to «لم يسجل» | | |
| J4-11 | Attendance | Sec tries to cancel registration | Not offered / denied | | |
| J4-12 | Sessions | Kill app mid-session and restart | Session still running with all records | | |
| J5-01 | Collection | Select grade, enter late student code | Status bar red; pay button enabled | | |
| J5-02 | Collection | Pay 1 month; pay again same month | Second blocked «مدفوع بالفعل» | | |
| J5-03 | Collection | Pay 3 months | 3 rows, one receipt number | | |
| J5-04 | Collection | Wrong-grade code | «الطالب مش من الصف المختار» | | |
| J5-05 | Collection | Sec sees amounts anywhere | Never (UI and raw IPC) | | |
| J5-06 | Payments log | Admin cancels a payment with reason | Row red; excluded from revenue; student late again | | |
| J5-07 | Exemption | Admin grants full exemption from month X | Student «معفي» for admin, «مدفوع» for Sec; pay disabled | | |
| J5-08 | Exemption | Percent exemption 50% | Pay dialog amount halves; end exemption restores | | |
| J5-09 | Receipt | Setting ON, pay | Arabic receipt printable; amount only for money_view | | |
| J6-01 | Handouts | Admin: category + handout with price | Listed; Sec sees no price | | |
| J6-02 | Handouts | Mode none: reserve, pay, deliver | States محجوز → مدفوع → تم التسليم | PASS | `docs/review/EVIDENCE/T-106.md`; `handouts.int.test.ts` «moves the student through reserved → paid → delivered» (reserve has no payment, then 15,000 collected, then delivered); `journey.spec.ts` step 19 runs the deposit variant |
| J6-03 | Handouts | Mode deposit: reserve with deposit | Deposit recorded as payment; balance due; delivery blocked until full | PASS | `handouts.int.test.ts` «collects a percent deposit, then pays the remaining balance» (3,750 collected, 11,250 due, revenue 3,750 → 15,000), «blocks delivery until the deposit is topped up…» (`PAYMENT_REQUIRED`), «rejects a payment larger than the remaining balance…»; `handout-deposit-reserve.png`, `handout-deposit-pay.png`; `journey.spec.ts` step 19 reserves 20 % and sees «80 ج.م» due |
| J6-04 | Handouts | Mode full: reserve without payment | Refused | PASS | `handouts.int.test.ts` «reserves and pays the whole price in one step»: the reserve action itself collects 15,000 (`amountCents = 15000`, state `paid`), so no reservation can exist without payment; the dialog labels the action «حجز ودفع كامل» |
| J6-05 | Handouts | Reserved > 7 days | Row highlighted amber | PASS | `handouts.int.test.ts` «flags a reservation older than handouts.reserveLateDays» (6 days → `lateReserve=false`, 8 days → `true`); `HandoutsScreen.tsx` applies `bg-warning-bg/50` to those rows |
| J6-06 | Handouts | Deactivate a category | Its handouts stop; reactivate restores | PASS | `docs/review/EVIDENCE/T-105.md`; `handout-categories.png`; `handouts.int.test.ts` cascade case; `journey.spec.ts` step 18 (off → «تم إيقاف التصنيف ومذكراته», on → «تم تفعيل التصنيف») |
| J6-07 | Handouts | Cancel a reservation with deposit | Reason required; payment cancelled | PASS | `handouts.int.test.ts` «cancels the reservation and its deposit, leaving no revenue» (revenue 3,750 → 0, state «none»), «requires an admin and a reason» (`FORBIDDEN` / `REASON_REQUIRED`); `ipc.int.test.ts` secretary `handouts.cancel` → `FORBIDDEN`; `handout-cancel-reason.png`; `journey.spec.ts` step 19 |
| J7-01 | Exams | New exam (name, grade, max, pass, date) | Appears in picker | | |
| J7-02 | Exams | Enter code → Enter → score → Enter | Saved; fields cleared; focus on code | | |
| J7-03 | Exams | Duplicate score / out of range / unknown code / wrong grade | Each shows its alert; edit offered for duplicate | | |
| J8-01 | Expenses | Admin adds category; Sec adds expense | Sec cannot see amounts afterwards | PASS | `docs/review/EVIDENCE/T-105.md`; `expense-categories.png`; `expenses.int.test.ts` (3 category cases); `ipc.int.test.ts` «guards the remaining admin actions» (secretary FORBIDDEN on create/update); `journey.spec.ts` step 16 |
| J8-02 | Expenses | Admin edits and cancels an expense | Before/after logged; cancel needs reason | | |
| J9-01 | Archive | Pick month and day | Day list bounded by month; dots semantics (green/grey/orange, notes icon) | PASS | `docs/review/EVIDENCE/T-115.md`; `archive.int.test.ts` (every day up to today, grey/future handling, registration is not an edit, post-end edit turns the day orange, cancellation/makeup sets `hasNotes`); `journey.spec.ts` asserts a `data-empty` grey day, a `data-status="edited"` orange day after an edit, and the notes icon after a cancellation on an empty profile |
| J9-02 | Archive | Open a session; filters الكل/حضر/غاب/تعويض | Counts match table | | |
| J9-03 | Archive | Export Excel and PDF for the day | Files open; Arabic text connected in PDF | | |
| J10-01 | Dashboard | Compare counts with Attendance/Collection/Students screens | Identical numbers | | |
| J10-02 | Dashboard | Alerts: high absence, repeated absence, reserved handout, late payment | Correct priority and navigation | | |
| J10-03 | Barcode | Pick grade, print and PDF | Cards decode at small/medium/large | | |
| J11-01 | Performance | Overview with data | Cards, charts, tables render; money card only with permission | | |
| J11-02 | Performance | Groups, Students, Indicators, Comparisons tabs | All render; filters work | | |
| J11-03 | Analytics | Register attendance then open Performance | Numbers update without manual recompute | PASS | `docs/review/EVIDENCE/T-111.md`; `analyticsRefresh.int.test.ts` (debounce, incremental, 40-write consistency); `journey.spec.ts` step 21 asserts «تحديث تلقائي للتحليلات» on an empty profile without pressing «إعادة حساب» |
| J12-01 | Reports | Financial tab month vs month | Revenue = subscriptions + handouts only; expenses separate | | |
| J12-02 | Reports | Other tabs and exports | Work; reconcile with raw data | | |
| J13-01 | Settings | Change each setting in Matrix section A | Behavior changes without restart (see SETTINGS_MATRIX) | PASS | `docs/review/EVIDENCE/T-107.md` — 18/18 keys with an automated ON/OFF case (service, IPC or component); `SETTINGS_MATRIX.md` section A marked implemented; no restart required (settings are read per call / via `useSettingBool`) |
| J13-02 | Settings | Timezone/date/time formats | Applied in all screens and exports | | |
| J13-03 | Settings | Export then import settings | Preview diff; applied; logged | PASS | `docs/review/EVIDENCE/T-114.md` — `settingsTransfer.int.test.ts` (6: export contents, round trip, preview no-write, invalid/locked/profile-bound/version rejection, all-or-nothing, no-op) and `settingsTransfer.ipc.int.test.ts` (5: file written to the exports folder, diff preview, wrong-password refusal, secretary FORBIDDEN, cross-install file); `journey.spec.ts` step 22 on an empty profile exports a file, imports a file with 2 differences, sees the diff, applies with the admin password and reads one «استيراد إعدادات» row with its user and time |
| J13-04 | Settings | Upload logo | Used on cards and report headers | | |
| J13-05 | Settings | Danger zone reset | Needs password + phrase + forced backup | | |
| J14-01 | Backup | Manual backup, then change data, restore | Data equals backup; safety backup created | | |
| J14-02 | Backup | Restore with wrong key on new profile | Rejected | | |
| J14-03 | Backup | Delete old backup (not last valid) | Works; last valid refused | PASS | `docs/review/EVIDENCE/T-105.md`; `backups-list.png`, `backup-delete-confirm.png`; `system.int.test.ts` «backup deletion» (5 cases incl. LAST_BACKUP and same-second paths); `ipc.int.test.ts` secretary FORBIDDEN; `journey.spec.ts` step 19 |
| J15-01 | License | Activate with valid key | State «مفعلة» with expiry | | |
| J15-02 | License | Expired within grace, then after grace | Banner; then read-only (writes refused) | | |
| J15-03 | License | Key for another device / tampered / clock moved back | Rejected / detected | | |
| J15-04 | Integrity | Modify app.asar or public key | App refuses to start with Arabic message | | |
| J16-01 | System info | Open page | Real data only; no sync/connection metrics | | |
| J17-01 | Keygen | Generate, copy, export log, renew | Key accepted by app for right device only | | |
| J18-01 | UI | Light/dark, 125%/150%, 1280×720, reduced motion | No clipping; matches scores | | |
| J18-02 | UI | Sidebar permission filtering, shortcuts F2/F3/F4/Ctrl+K/Esc | Work as spec | | |
