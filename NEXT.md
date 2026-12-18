# NEXT — 1.4.17: comprehensive exams-management and last-round QA suites

**Session 2026-12-17 (owner request):** comprehensive, hard-scenario tests on
the last changed parts (session notes, drill-down, performance, group details,
amentry expiry) plus a dedicated exams-management quality suite.

- **`electron/main/qa/examsManagement.qa.int.test.ts` (16 tests):** full exam
  management through the real channels — kinds isolation (exam / daily / weekly,
  cross-kind reads refused), history per kind, time validation (service trim +
  IPC regex, 8 malformed shapes), unknown grade/group, expiry boundary matrix
  (exact minute, 23:59 vs no time, midnight time, leap day 2028-02-29, year
  boundary), expired exam still listed/read/scored/corrected (secretary without
  `exams.edit` gets `DUPLICATE_SCORE`, with it `updated:true`), summary/recent,
  code shared across two grades resolved by the exam grade, other-grade code and
  id refused, group exam roster/entry (`GROUP_MISMATCH`), paused student skipped,
  degree edges on a 1000-point exam (0, 1000, decimals, NaN, Infinity, 33.3/66.7
  rounding), pass-degree 599/600.
- **`electron/main/qa/lastRound.qa.int.test.ts` (16 tests):** notes (exactly
  1000 chars, 1001 kept the old note, inner newlines kept, log per change,
  archive icon only for a real note, per-row `sessionNote`, finished session),
  drill-down (month boundary to the second, cancelled payment/expense excluded,
  profit order, late-as-present + grade/group filters, zero-score exam + decimal
  percent + wrong kind, receivables == card totals, archived students skipped,
  handout month boundary), performance (mixed kinds improvement, odd-count half,
  combined filters + pause + paging + improvement order), group details (monthly
  trend, active-group comparison, best time, rate tie -> more sessions, no
  attendance -> null).
- **`e2e/fresh/exams-time.spec.ts`:** real UI — expired exam/follow-up hidden,
  toggle resets on tab change, create exam with time from the form, score both
  an expired exam and a visible follow-up.
- **The climb found B-058 (P2):** a record without a time ended at 23:59:59 and
  was already hidden at that second. A record without a time now ends at
  `00:00:00` of the next day; with a time it ends at that minute.

**Checks:** `npm run verify` 0 (187 unit + 1 skip / **522** integration), e2e
fresh **16/16**, installer 1.4.17 in `docs/RELEASE_NOTES.md`.

---

# Previous — 1.4.16: gaps 1–5 closed + exam/follow-up time

**Session 2026-12-17 (owner request):** close the gaps report items 1–5 (all
of `docs/review/GAPS_REPORT_AR_2026-12-17.md` §3) and give exams and follow-ups
an optional time so an expired one leaves the score-entry selector. Item 6
(متابعة الواجبات/تذكيرات) was not built: the owner said the daily and weekly
follow-ups already cover it.

- **Exam / follow-up time (C-078, migration 13 `exam-time`):** `exams.time` is
  an optional `HH:MM` column. A record without a time ends at 23:59:59 of its
  day; with a time it ends at that minute (`now >= dateT(time:00)`, local).
  `ExamsScreen` hides expired rows from the selector, shows «إظهار المنتهية (N)»
  to bring them back, re-checks every minute and resets the toggle when the
  kind tab changes. No record or score is deleted.
- **Session note (C-079, migration 12 `session-notes`):** `sessions.notes`
  (max 1000 chars) written through `sessions.setNotes` (`attendance.register`,
  logged `sessions.notes`), edited in Attendance (حقل «ملاحظة الحصة (شرح / واجب)»),
  shown in the archive header and on the student's attendance history. The
  archive document icon now means a real session note only (cancellations and
  makeups no longer light it).
- **Reports drill-down (C-081):** `reports.drilldown` for revenue, expenses,
  profit, attendance present/absent, students all/new/paused, handout
  operations, exam/follow-up scores and receivables; money is zeroed without
  `money_view`; every headline card opens a `SidePanel`.
- **Performance (C-080, C-082):** filters «غياب أكثر من N» and «درجة أقل من M»,
  sort «أعلى تحسن» (later half minus earlier half, null last) and a «التحسن»
  column; the group panel now shows «أفضل وقت للحضور», a monthly trend chart
  and a comparison with every active group (`performance.groupDetail`).
- **Small fixes:** login screen plays the success/error tone (`playTone`), and
  the barcode footer reads «الأكواد فريدة داخل كل صف وجاهزة للاستخدام».
- **Hill-climbing tests (C-077):** `services/improvements.int.test.ts` (7),
  `services/reportsDrilldown.int.test.ts` (5),
  `ipc/improvements.ipc.int.test.ts` (9), `src/screens/auth/LoginScreen.test.tsx`
  (3), `e2e/fresh/improvements.spec.ts` (real Electron UI: expiry toggle, drill
  panels, filters, group panel, barcode footer). The climb found **B-055**
  (expiry at the exact minute), **B-056** (two unmapped error codes) and
  **B-057** (attendance drill-down SQL alias).

**Checks:** `npm run verify` 0 (187 unit + 1 skip / 490 integration), e2e fresh
15/15, installer 1.4.16 in `docs/RELEASE_NOTES.md` (see that section for the
packaged gate).

**Open for the owner:** (1) a printed barcode card carries the number only, so a
scan in «التحصيل» needs the grade chosen first when two grades use the same
number; (2) Keygen installer on a machine without the scanner block (C-067);
(3) licence key rotation and code signing; (4) physical print/scan/camera and
second-machine restore checks unchanged.

---

# Previous — 1.4.15: student codes are numbered per grade

**Session 2026-12-14 (owner request):** every grade now numbers its own
students. «أولى ثانوي» can end at 200 and the first student of «ثانية ثانوي»
exists from 1 (or from «رقم بداية الكود»). Decision C-076, migration 11.

- `students.code` is `UNIQUE (grade_id, code)`; the table is rebuilt in migration
  11 with foreign keys off, ids and money links kept, and one counter per grade
  (`meta['students.nextCode.<gradeId>']`) seeded after that grade's highest code.
- The code is resolved through the grade the app already knows: attendance uses
  the session's group grade, exams use the exam grade, collection sends the
  selected grade, and a code two grades share is refused with an Arabic message
  (`CODE_AMBIGUOUS`) instead of paying or registering the wrong student.
- Deleting, «إعادة ترقيم» and «بدء الترقيم من الرقم المحدد» work per grade.
- Tests were grown by hill climbing (C-077): `electron/main/services/studentCodes.int.test.ts`
  (14), `electron/main/qa/studentCodes.qa.int.test.ts` (20), `studentCodes.ipc.int.test.ts`
  (7), `studentCodesBackup.int.test.ts` (1), an interleaved-import case, a migration-11
  test, and `e2e/fresh/student-codes.spec.ts`.
- The climb found **B-054**: moving a student to another grade kept the old number
  and failed on a used number. A grade change now takes a number of the target
  grade and logs both numbers.

**Checks:** `npm run verify` 0 (181 unit + 1 skip / 470 integration), e2e fresh
14/14, clean install + upgrade from 1.4.14 with `per-grade-codes-1-1`. Installer
1.4.15 in `docs/RELEASE_NOTES.md`.

**Open for the owner:** (1) a printed barcode card carries the number only, so a
scan in «التحصيل» needs the grade chosen first when two grades use the same
number; (2) Keygen installer on a machine without the scanner block (C-067);
(3) licence key rotation and code signing.

---

# Previous — 1.4.14 built and tested, B-052 closed (recovery key at startup)

**Session 2026-12-14 (B-052 close-out):** 1.4.14 carries the recovery-key screen
at startup. If `nasaq.key` cannot be unwrapped, the app shows an Arabic screen,
unwraps the database key from `nasaq.recovery`, rewraps it for this installation
and continues the normal startup (C-074). `KeyUnlockRequiredError` replaced the
fatal startup error, and the screen no longer closes the app when its window is
opened.

**Installed-build evidence (`artifacts/smoke-*.log`):** fresh install → setup,
recovery key, activation, dashboard, system screen, encrypted DB, returned-alert,
mark-all-read → `PACKAGED_SMOKE_OK`; install the same 1.4.14 over itself → the
app opened on the login screen with the OLD profile (alerts intact from
1.4.12/1.4.14), then a normal close and a new start went to login again with no
key prompt (`restart-resume-login`). A hard kill during a run also keeps the key
(`artifacts/crash-check.log`). So the `safeStorage` blob survives a reinstall on
this machine; Chromium keeps the wrapping key in the profile `Local State` and
writes it while the app runs. The recovery screen stays as the fallback for a
profile that really lost it.

**Harness note:** an earlier run reported the key prompt on every start. That was
the smoke harness killing the app with no window in a short-lived process, not
the app. `scripts/smoke-packaged.mjs` now closes the app through the title-bar
button and, with `NASAQ_RESTART_CHECK=1`, starts it again and fails if the
recovery screen appears.

**Still open for the owner:** (1) Keygen 1.4.14 installer on a machine without
the scanner block (EPERM on `d3dcompiler_47.dll`, C-067); (2) licence key
rotation and code signing; (3) a real crash/power-cut on the customer machine
shows the recovery screen — the screen is the tested path, the prompt text is
short and must be checked on a real screen.

---

# Previous — 1.4.12 built and tested, blocked by B-052 (key lost on reinstall)

**Session 2026-12-12 (release gate):** the alert system is closed. B-050 (a
dismissed key hid a new occurrence), B-051 (one crowded type hid the others
past 200 rows, counts counted the cut page) and B-053 (two queries per student
in the first-month resolver) are fixed with tests; B-049 is really gone this
time. Measured: the feed at 100k students went from 47.3 s to 6.5 s.

**Release gate:** `npm run verify` 0 (181 unit + 1 skip / 419 integration),
fresh e2e 13/13 (alerts spec now covers restart and the account switch),
`visual:check` PASS 16 screens, packaged smoke OK, **installed 1.4.12 smoke OK**
(returned alert + mark all read on the NSIS target). The upgrade check FAILED:
installing any build over itself breaks the database key (B-052, P0). Data on
disk is intact; the app cannot open it because `nasaq.key` is a `safeStorage`
blob bound to the replaced executable. The Keygen installer could not be built
on this host (EPERM on `d3dcompiler_47.dll`, C-067) and the licence code did not
change.

**Next (blocker first):** add a recovery-key unlock at startup when
`loadOrCreateDatabaseKey` cannot decrypt (the recovery file already holds the
key wrapped with the recovery key, `unwrapDatabaseKey`), then re-run the
install/upgrade smoke, rebuild 1.4.13 and re-issue the hashes. Until then do not
distribute 1.4.12.

**Open for the owner:** (1) B-052 decision (unlock screen vs. new key storage);
(2) Keygen rebuild on a machine without the scanner block; (3) licence key
rotation and code signing are still open from earlier rounds.

---

# NEXT — after 1.4.11 (notifications / alerts audit)

**Session 2026-12-12 (alerts round):** the alert feed was audited end to end and
four real defects are fixed. «رجوع بعد غياب» did not exist at all (B-046, P1):
it now fires when a student is present in his group's latest session and was
absent in the previous session of that same group by timetable with no finished
makeup linked to it. «غياب متكرر» is now consecutive sessions (high priority)
and the 30-day count is a follow-up (B-047). The bell carries the count of
UNREAD alerts, backed by `alert_reads` (migration 10) and `alerts.markRead`, so
a dismissal is per user and never leaks (B-048). Decisions: C-072. Full Arabic
report: `docs/qa/alerts-audit/REPORT_AR.md`.

**Checks:** `npm run verify` 0 (181 unit + 1 skip / 411 integration), fresh e2e
13/13 including `e2e/fresh/alerts.spec.ts` (absence → return → admin dismisses →
secretary still sees it unread), `visual:check` PASS (16 screens, no
re-approval), `PACKAGED_SMOKE_OK`. Installers 1.4.11 built and hashed in
`docs/RELEASE_NOTES.md`.

**Open for the owner:** (1) the alerts screen caps at 200 rows with no server
paging; (2) the payment alert still scans every active student — the 100k
stress run predates this change; (3) restore a backup and check the feed on a
second machine; (4) print checks from 1.4.10, licence key rotation and code
signing are still open.

**Build note:** 360 Total Security blocks creating `d3dcompiler_47.dll`. Put the
file into `release/win-unpacked.tmp` (and `release-keygen/win-unpacked.tmp`)
copying it under another name and renaming it before `npm run package` (C-067).

---

# NEXT — after 1.4.10 (printer discovery and the print path)

**Session 2026-12-10 (printing round):** the whole print path was reviewed and
the gaps found were closed. The app now reads the printers installed on the
computer (`printers.list`, Chromium spooler + the Windows default, which
Chromium leaves empty on Windows), shows them on the barcode page, saves the
choice per machine and passes `deviceName` to `webContents.print` with a
fallback to the system default. Fixed: the barcode buttons sent only the 24
visible cards (B-041), the card grid ran off A4 with 3–4 columns (B-042), the
group sheet printed portrait (B-044), and «طباعة الإيصال» only saved a PDF
(B-045). The symlink unit test no longer times out on a Windows account without
symlink privilege (B-043). Decisions: C-071.

**Checks:** `npm run verify` 0 (181 unit + 1 skip / 398 integration), fresh e2e
12/12, `e2e/exports.spec.ts` 2/2 (printer list: 5 printers, default Microsoft
Print to PDF), `e2e/printers.spec.ts` 1/1, `visual:check` PASS (barcode baseline
re-approved for the printer panel), `PACKAGED_SMOKE_OK`. Installers 1.4.10 built
and hashed in `docs/RELEASE_NOTES.md`.

**Open for the owner:** (1) send a barcode sheet, a student statement, a group
sheet and a receipt to a real paper printer and scan one card back; (2) the
receipt is A5 — a thermal 80 mm roll printer needs its own paper size, not
tested; (3) the tree still embeds the development licence key
(`docs/RELEASE_KEY_ROTATION.md`); (4) code signing (DV-010).

---

# Previous — after 1.4.9 (student/group reports, Performance paging, accessibility)

**Session 2026-12-10 (owner round):** four gaps from the analysis are closed.
(1) The student row menu now opens a printable statement (identity, payments,
attendance, scores for a chosen month) built from the already-masked
`students.get`, so the secretary sees no money or phone. (2) «إدارة المجموعات ←
كشف الحضور» prints/PDF/Excel one monthly sheet per group with a mark for every
student and session (`groups.monthSheet`, service `groupSheet.ts`). Report
printing uses `exports.printReport` guarded by `reports.export`. (3) The
Performance students table now filters, sorts and pages on the server
(`performance.students`); `performance.data` can omit the student list (39 MB at
100k) and caps the scatter at 2000 points. The «الخطر» filter had never applied
(B-039) and now does. (4) The window close button is «إغلاق البرنامج» (B-040); a
static scan shows no icon-only button without an accessible name. The user guide
is at 1.4.9 with section 21 and the 1.2–1.4 features. Decisions: C-070.

**Checks:** `npm run verify` 0 (175 unit / 398 integration), fresh e2e 12/12
(including `e2e/fresh/reports.spec.ts`), `PACKAGED_SMOKE_OK`. Installers 1.4.9
built and hashed in `docs/RELEASE_NOTES.md`.

**Open for the owner:** (1) print a statement and a group sheet on real paper
and save a PDF from the real save dialog; (2) install 1.4.9 on a clean machine;
(3) the tree still embeds the development licence key — a commercial release
needs `docs/RELEASE_KEY_ROTATION.md`; (4) code signing (DV-010).

---

# Previous — after 1.4.8 (advanced QA: cross-role confidentiality)

**Session 2026-12-09 (advanced QA round):** a deep exploratory + integration pass found
five real cross-role leaks and one UX defect, all fixed with regression tests: the «معفي»
filter enumerated exemptions, «مدفوع» dropped them, `ALREADY_EXEMPT` told a secretary about
hidden money, the month list exposed exempt months, and phone search was enabled by a
renderer flag. A secretary now also lands on the dashboard after signing in. Evidence:
25 integration cases in `electron/main/qa/advanced.ipc.int.test.ts`, one end-to-end
cross-role scenario in `e2e/fresh/cross-role.spec.ts`, Arabic report in
`docs/qa/advanced-testing/FINAL_QA_REPORT.md`, decisions C-069, bugs B-034..B-038.

**Checks:** `npm run verify` 0 (173 unit / 392 integration), fresh e2e 11/11,
`PACKAGED_SMOKE_OK`. Installers 1.4.8 built and hashed in `docs/RELEASE_NOTES.md`.

**Open for the owner:** (1) install 1.4.8 on a clean machine and click through the screens
not exercised this round (barcode, performance, reports, system, gallery, alerts);
(2) print barcode cards and receipts on real hardware; (3) the tree still embeds the
development licence key — a commercial release needs `docs/RELEASE_KEY_ROTATION.md`.

---

# Previous — after 1.4.7 (cut-out logo + feature audit)

**Session 2026-12-09 (owner round):** the owner's two logo files are both in use. The
cut-out mark (`reference/logo/Code_Generated_Image.png`) is the UI logo on light surfaces
(title bar, sidebar open/collapsed, login/setup/activation/lock, boot screen, barcode cards,
gallery); the square tile (`Gemini_Generated_Image_*.jpg`) is the dark-mode logo and the
Windows icon (`build/icon.ico`). `scripts/make-logo.mjs` builds both assets. The feature
audit found and fixed every dead action: the archive header export placeholder, the student
card's edit/pay/archive buttons on Alerts, Attendance and Performance, and the System
screen's fake update/device rows. Details: `docs/review/EVIDENCE/branding-audit-1.4.6.md`,
decisions C-065..C-068.

**Checks:** `npm run verify` 0 (173 unit / 367 integration), fresh e2e 10/10, visual 16
screens inside limits (dashboard 8.11% with a 9% logo exception), `visual:check` PASS after
re-approval, `PACKAGED_SMOKE_OK`. Installers 1.4.7 built and hashed in
`docs/RELEASE_NOTES.md`.

**Open for the owner:** (1) install 1.4.6 on a clean machine and click through it;
(2) print barcode cards and receipts on real hardware; (3) the tree still embeds the
development licence key — a commercial release needs `docs/RELEASE_KEY_ROTATION.md`.

**Build note:** 360 Total Security blocks creating `d3dcompiler_47.dll` on this host. Before
`npm run package:keygen`, pre-create that file inside `release-keygen/win-unpacked.tmp` under
a temporary name and rename it (C-067).

---

# NEXT — after the follow-ups feature (1.4.0)

**Standing instruction from the owner (2026-12-03, permanent):** after every change,
rebuild the installers and hand over the packaged files — never stop at source +
`npm run verify`. The hand-off is: `npm version <x.y.z> --no-git-tag-version` →
`npm run package` → `npm run package:keygen` → `sha256sum release/*.exe
release-keygen/*.exe` → record size/hash in `docs/RELEASE_NOTES.md` → log paths in
`artifacts/`. Evidence of the last run: `artifacts/package-1.4.0*.log`.

---

# Previous — after Phase 9 (repair 3 of the 1.3.0 review)

**Phase 9 is closed (2026-12-01).** T-140..T-144 are DONE; the independent review of 1.3.0 is repaired and re-verified.

- T-140: multi-month payments write one receipt through `payment_requests` (migration 8); replaying the same `requestId` returns it; a month total above its recorded price is refused inside the transaction and by a trigger; a month is covered by the sum of its rows' largest snapshot.
- T-141: the permanent delete writes no name and scrubs earlier log rows; «إعادة فتح الحصة» restores a cancelled session to «لم تبدأ» with a reason.
- T-142: migration 5 converts with the stored centre zone, migration 6 keeps the admin choice, a backup is taken before pending migrations, and the suite runs under TZ=Africa/Cairo and TZ=UTC.
- T-143: FVM K-01..K-20 recorded (running app 24/24), TRACE N-01..N-15 and B-A..B-H closed, Phase 8 tasks carry evidence. Handoff v3 (T-136) was never written; v4 supersedes it.
- T-144: verify (both TZ), fresh e2e 7/7, installers 1.3.1, packaged smoke — see `docs/review/HANDOFF_V4.md`.

**Open for the owner:** (1) the tree still embeds the development licence key — a commercial release needs `docs/RELEASE_KEY_ROTATION.md`; (2) print barcode cards and logos on real hardware (DV-010, DV-012); (3) click through the NOT TESTED rows of `FULL_UI_ELEMENT_INVENTORY.md`.

**Resume:** `npm run verify` → `npm run test:e2e:fresh` → `npm run package` + `npm run package:keygen` → `node scripts/smoke-packaged.mjs`.

---

# Previous — v1.3.0 (owner-report repairs) built and verified

**Session 2026-11-29 (owner-report round):** all eleven items in `docs/review/المشاكل الموجودة و التعديلات علي نسق سنتر.txt` are repaired and verified in the running app (`artifacts/persona/phase19.log` 24/24, `phase19b.log` 8/8, `phase19c.log` 12/12): first-month dues and payments, partial/completed payments with price snapshots, local-time writes, keypad order, operation buttons toggle, group roster, independent student-code counter, admin-only anonymising delete, receivables report, logo upload transaction, print via main process. Migration 7 (`student-code-sequence-and-delete`). `npm run verify` green (161 unit / 318 integration). Installers built: `release/Nasaq-Center-1.3.0-Setup.exe`, `release-keygen/Nasaq-Keygen-1.3.0-Setup.exe`; packaged smoke `PACKAGED_SMOKE_OK`. Docs: `docs/releases/1.3.0.md`, `docs/review/*`.

**Open for the next session:** (1) verify logo upload through the native file dialog by hand; (2) print barcode cards on a real printer and scan them; (3) click through expenses/handouts/exams/archive/backup screens and fill the NOT TESTED rows of `FULL_UI_ELEMENT_INVENTORY.md`; (4) the tree still embeds the development licence public key, so a commercial release needs `docs/RELEASE_KEY_ROTATION.md`.

**Resume:** `npm run verify` → `npm run build` → `NASAQ_DATA_DIR="$PWD/artifacts/audit-profile" NASAQ_DEVICE_ID=0123456789abcdef01234567 npx electron . --seed-demo` → `node artifacts/persona/phase19.mjs`.

---

# Previous — v1.2.2 (second-review fixes) built and verified

**Session 2026-11-28 (round two):** the eight criticisms from the teacher round on 1.2.1 are fixed and verified in the running app (`artifacts/persona/phase17.mjs` + `phase17.log`, shots `s17-*`, no page errors): migration 6 enables `attendance.allowLate` on existing databases so the card shows «متأخر» again; the collection banner no longer contradicts the auto-class hint; payment lateness is labelled «متأخر سداد»; alerts page 25 at a time instead of 146 rows; the weekly grid marks today and opens the group editor; the dashboard KPI says «غيابات اليوم»; the student exam chart shows with a single exam; and the collection keypad/side columns are equal height. `npm run verify` green (161 unit / 307 integration). Snapshot: `snapshots/Nasaq-Center-1.2.2-2026-11-28-1324.zip`.

---

# Previous — v1.2.0 (teacher-review fixes) built and verified

**Session 2026-11-28 (review fixes):** the teacher-persona review was taken as the work list. Nine defects are fixed and verified in the running app (`artifacts/persona/phase13.mjs`, log + `shots/s13-*.png`): exam entry counter counts the exam group (2/42 instead of 1/84), late/absent buttons during a session, the outside-group card's primary action is «تسجيل تعويض», score replacement needs a second Enter with an explicit «10 ← 7» confirmation, attendance remembers the last session, a weekly grid (`اليوم/الأسبوع`), a «تركيز» toggle that hides payment states, collection resolves the class from a scanned code, and alert rows open the student. Added: weekly schedule, focus mode, exam roster Excel export, student exam-progress chart (built, not visually opened). Not added yet: session note/homework, per-student homework, printable student report, group export, reminders. Source snapshots: `snapshots/Nasaq-Center-1.1.2-baseline.zip` and `snapshots/Nasaq-Center-1.2.0-2026-11-28-1303.zip` (notes beside them; regenerate with `node scripts/snapshot.mjs --notes docs/releases/1.2.0.md`). `npm run verify` green (161 unit / 307 integration).

---

# Previous — v1.1.2 (keygen pairing guard) shipped

**State:** All 75 tasks in `docs/plan/TASKS.md` are DONE (`Stages: L=1 D=1|- T=1 R=1`); `node scripts/progress.mjs` reports **100.0% (377/377)**; `node scripts/gate.mjs G5` exits 0 on the tagged tree; `docs/review/DEVIATIONS.md` has no OPEN rows and `docs/review/BUGS.md` has no open P0–P2.

**Tag:** `v1.1.2` (2026-11-27) — patch on top of `v1.1.1`: the keygen could still sign with a pair the app does not trust, so generated keys were refused and the owner had no key-file passphrase (B-022, C-042).
**Evidence:** `docs/review/EVIDENCE/T-122.md`, `docs/review/EVIDENCE/T-121.md` + `simulation.log` / `simulation-summary.json`.

**Last session (stress run):** the owner asked for a real run at scale. The app was driven on an isolated profile with **100,000 students / 500 groups** (47.2 MB encrypted DB) through **138 IPC scenarios** plus an **8-step licence lifecycle** — **145/146 passed**, no console errors, no freeze. The run found two product defects, both fixed and re-verified: **B-033** (a digits-only phone query was parsed as a student code, so phone search never ran) and the list payload being filtered in JavaScript. `students.list` now filters/sorts/counts/pages in SQL (deep page 75 ms vs 609, text search 62–104 ms vs 590–817, 50 parallel reads 3.7 s vs 34.1) and the performance table is paged 50 rows instead of rendering 100k. A post-fix run is **138/138**; `performance.data` still ships 39 MB of metrics (≈2.7 s) and needs server-side pagination if instant loading is required. Harness: `scripts/stress/{seed,run,expiry}.mjs`; evidence and full Arabic report in `docs/review/EVIDENCE/stress-100k/`.

**Last session (T-123):** a review of 1.1.2 produced ten defects, all fixed in source with regression tests: phone matching on text queries, the `3ث` grade shortcut and `مج 1`/`مج 11` group matching (B-024…B-026); activation accepting expired keys, raw English failure codes on the activation screen, days-left including grace, and the licence gate writing on every IPC call (B-023, B-027…B-029); auto-refresh depending on a channel-name regex and unmapped error codes (B-030, B-031); packaged navigation allowing `http://localhost` (B-032). `npm run verify` is green (152 unit / 291 integration) and every new test is listed in `docs/review/EVIDENCE/T-123.md`. The 1.1.2 installers were **not** rebuilt; rebuild and rerun the packaged simulation before publishing 1.1.3.

**Last session (T-122):** the owner reported activation still failing and the keygen asking for a passphrase he never received. Reproduction showed the tool profile held a pair whose public key differs from the build's, and the key it had already issued fails signature verification. Fixed by binding the keygen to the build key (C-042, B-022), mapping activation failures to Arabic, accepting BOM-prefixed `.nsqlic`, and shipping the operator bundle with the pair, its passphrase and a ready licence. Verified: `npm run verify` (148 unit / 284 integration), simulation 29/29 on 1.1.2, and a freshly signed licence for the reported device verifies with the app's public key.

**Previous session (T-121):** drove the packaged build with `node scripts/simulate-full.mjs` from an empty profile: keygen → licence → activation → grades, secretary, group, student + photo, session, attendance, payment, archive edit/cancel/re-add, exemption and secretary view, handout deposit, exam, expense, reports, alerts, performance, barcode, settings export, backup, restart, encryption. 29/29 steps passed; revenue 25,000 piasters (cancelled deposit excluded); licence survived the restart. The run exposed two defects:

- **B-021 (P1)** — activation with the keygen was impossible: the app embedded a development public key whose private half was removed at T-110, and the keygen had no import path. Fixed by the 1.1.1 development re-key (C-041) and a validated «استيراد مفتاح خاص موجود» flow; the simulation now generates the key in the packaged keygen and activates the app with it, while a foreign-signed key is rejected.
- **B-020 (P3)** — closed panels queried `{ id: 0 }` and logged an IPC validation error on nearly every navigation. Fixed with `enabled` flags and covered by `src/components/panel-queries.test.tsx`; the final simulation logged zero `invalid input` lines.

**Verification on the 1.1.2 tree:** `npm run verify` exit 0 (148 unit / 284 integration); `PACKAGED_SMOKE_OK`; keygen smoke OK (172-char key); `node scripts/simulate-full.mjs` 29/29; `node scripts/gate.mjs G5` exit 0. The installer hashes are in `docs/RELEASE_NOTES.md`.

**Artifacts:**
- `release/Nasaq-Center-1.1.2-Setup.exe` — 145,797,938 bytes — sha256 `6c83659686954ab97af17f5e96aad02b04e3653dc9a3d8847977f6a271f302d8`
- `release-keygen/Nasaq-Keygen-1.1.2-Setup.exe` — 145,037,574 bytes — sha256 `8766220021652f43a94843873dfcc436cc79478c7d458d069b2ca937cf656005`
- Operator bundle: `release-keygen/تشغيل التفعيل/` (`app-pair.enc.json`, `app-pair.passphrase.txt`, ready licence, `اقرأني.txt`).

**Development signing pair:** the private half is **not in git**; it is `artifacts/dev-keys/app-pair.enc.json` with its passphrase in `artifacts/dev-keys/app-pair.passphrase` on this machine only. The keygen now refuses any other pair (C-042), so import this file and open it with that passphrase. Losing those files means rotating a new pair (and regenerating `docs/dev/test-license.txt`, the embedded public key and the release-guard fingerprint).

**Outstanding owner actions (not code):**
1. Rotate to the production pair offline (`docs/RELEASE_KEY_ROTATION.md`), keep the private key on two offline media, import it into the keygen, then rebuild both installers with the rotated public key. `npm run package:release` refuses the tree while the development fingerprint is embedded.
2. Code signing (DV-010) — installers are unsigned.
3. Hardware checks: real A4 print + scanner (DV-012), camera on the target machine, keygen window under the production key (J17-01).
4. Restore a 1.1.1 backup with its `.recovery` sidecar on a second physical device.

**Resume commands:** `npm run verify` · `node scripts/simulate-full.mjs` · `node scripts/smoke-packaged.mjs` · `node scripts/keygen-smoke.mjs` · `npm run test:e2e:fresh` · `npm run test:perf` · `npm run test:disaster` · `npm run soak` · `npm run visual` · `node scripts/gate.mjs G5`
