# TRACE — spec rule → evidence

Created and maintained during T-077 (and per-task R4). One row per numbered rule in SPEC §5, §6, §8 and each acceptance bullet in TASKS.md.

Evidence kinds: `unit` = `npm run test`; `int` = `npm run test:int`; `e2e` = `npm run test:e2e`; `perf`/`disaster`/`soak` = their scripts; `visual` = `npm run visual -- <screen>` captures under `artifacts/visual/`; `manual` = reviewed by the agent against the reference image (D-014).

## SPEC §5 — business rules

| Rule / bullet | Task | Evidence (test file::name or screenshot path) | Status |
| --- | --- | --- | --- |
| 5.0 Unified terms (اشتراك، مصروفات، مذكرات، حصة، مجموعة، تعويض، معفي) | T-008, T-070 | UI copy uses the terms in all 16 screens (`artifacts/visual/*.png`); `src/lib/nav.tsx`; manual copy review | DONE |
| 5.0 Latin digits 0-9, 12h display with ص/م, 24h storage, NASAQ wordmark | T-008, T-010 | `electron/main/domain/domain.test.ts` — "formats Arabic 12h with Latin digits", "formats integer piasters with Latin digits and currency"; `Logo` in every capture | DONE |
| 5.1 Student code is unique **inside its grade** and sequential from «رقم بداية الكود» (1001 by default), never reused; C-076 amends the spec's single sequence | T-023 | `studentCodes.int.test.ts` (14 cases: per-grade start, isolation, delete, reset, renumber, attendance/exam/collection resolution, ambiguity), migration 11 test, `e2e/fresh/student-codes.spec.ts`; `students.int.test.ts` — "assigns the next code and normalizes the name"; `domain.test.ts` — "never reuses student codes"; `migrations.int.test.ts` — "enforces foreign keys, unique codes and the single active attendance index" | DONE |
| 5.1 Grade is a separate column/badge; validation compares student grade, not code shape | T-023, T-024 | `students.int.test.ts` — "filters by grade and group and paginates the result"; `attendance.int.test.ts` — outside-group warning; `students.png` badge column | DONE |
| 5.1 Search while typing, card on full match, execution only on Enter | T-012, T-031 | `big-code-input.test.tsx` — "submits on Enter and keeps focus for the next scan"; e2e smoke shortcuts; `attendance.png`, `collection.png` | DONE |
| 5.2 Monthly: one period per payment, multi-month = several rows with one receipt | T-040 | `payments.int.test.ts` — "advances to the next month when the current one is already paid", "starts from next month when the student registered after the start day" | DONE |
| 5.2 Due/late definition with grace days and year rollover | T-008, T-040 | `domain.test.ts` — "is due inside grace days 1..7 and late from day 8", "handles year rollover", "defers the first due month when registered after day 15"; `payments.int.test.ts` — "is late when attendance exceeds the paid sessions plus the allowed debt" | DONE |
| 5.2 Per-session system: paid sessions + allowed debt | T-040 | `payments.int.test.ts` — "charges the session price for the requested number of sessions", "is late when attendance exceeds the paid sessions plus the allowed debt" | DONE |
| 5.3 Exemption is admin-only, full/percent, month range, reason | T-040 | `domain.test.ts` — "shows full exemptions as exempt (paid for secretary)", "reduces the amount for percent exemptions but keeps normal state", "expires exemptions outside their month range"; `payments.int.test.ts` — admin checks | DONE |
| 5.4 Money is integer piasters; revenue = active subscriptions + handout payments; expenses excluded | T-008, T-040, T-050 | `domain.test.ts` money tests; `reports.int.test.ts` — "matches the raw active payments and expenses", "excludes cancelled payments from revenue"; `crash.disaster.test.ts` — revenue invariant; `expenses.int.test.ts` — "excludes cancelled expenses from the summary" | DONE |
| 5.4 Handout reservation modes and money counted only when collected | T-044 | `handouts.int.test.ts` — reserved → paid → delivered, duplicate reservation, delivery-without-payment setting; `settings.int.test.ts` defaults | DONE |
| 5.5 Cancel instead of delete for payments, expenses, handouts, attendance | T-030, T-040, T-043, T-044 | `payments.int.test.ts` — "requires an admin and a reason", "keeps the row, logs the reason and removes the amount from revenue"; `expenses.int.test.ts` — "cancels instead of deleting and requires a reason"; `attendance.int.test.ts` — "requires an admin and a reason to cancel a registration"; `handouts.int.test.ts` — cancelled handout payment | DONE |
| 5.6 Session lifecycle, roster snapshot, automatic absences, no overlap | T-027 | `sessions.int.test.ts` — start/end/transition/generate absences/orphan close/extra sessions; `migrations.int.test.ts` single-active-attendance index | DONE |
| 5.6 Attendance registration, makeup linking, duplicate rejection | T-030, T-115 | `attendance.int.test.ts` — duplicate, makeup, link to absence, open extra session, late status, undo last, makeup candidates (unlinked absences only); `attendanceMakeup.ipc.int.test.ts` — options channel and linked registration; `journey.spec.ts` step 6b | DONE |
| 5.7 Alert definitions and counts (late payments, high absence, today's absence) | T-046 | `dashboard.int.test.ts` — "reports the seeded day…", "raises an absence alert when the threshold is crossed", "lists payment alerts with priorities and caps the dashboard list at five"; `archive.int.test.ts` — day alerts | DONE |
| 5.8 Score 70/30, risk conditions, decline detection, grade colors | T-008, T-050 | `domain.test.ts` — "combines 70/30 and flags each risk condition", "returns insufficient data without exams", "detects a decline of 10 points…", "maps grade bands…", "uses green/amber/red score colors"; `analytics.int.test.ts` | DONE |
| 5.9 Arabic search uses name_normalized; digits normalized | T-023 | `students.int.test.ts` — "finds names written with different hamza/alef forms", "normalizes digits so a Latin code search matches"; `domain.test.ts` — "removes tashkeel and unifies letters and digits" | DONE |
| 5.9 Time stored 24h local ISO, weekday names computed | T-008 | `domain.test.ts` — "computes weekday names from the date", "adds days and months across boundaries", "formats Arabic 12h with Latin digits" | DONE |

## SPEC §6 — roles and permissions

| Rule / bullet | Task | Evidence | Status |
| --- | --- | --- | --- |
| Two roles only; admin cannot delete/disable the last admin | T-005, T-006 | `auth.int.test.ts` — "keeps the last active admin from being disabled"; `users.int.test.ts` — "refuses to disable the last active admin"; `permissions.int.test.ts` | DONE |
| Permission keys, not role names; enforced in main | T-006 | `ipc.int.test.ts` — "rejects unauthenticated calls, locked screens and missing permissions", "keeps admin-only operations denied even for a fully granted secretary"; `permissions.int.test.ts` | DONE |
| Admin-only: cancel, exemption, settings, users, backup/license, system info | T-006 | `permissions.int.test.ts` — "applies the secretary defaults and never the admin-only keys", "refuses to grant an admin-only key…"; `ipc.int.test.ts`; e2e `secretary.spec.ts` | DONE |
| Secretary defaults (dashboard, groups, attendance, students without phone, collection, payments without amounts, expenses add-only, handouts without prices, exams, barcode, archive; no performance/reports) | T-006, T-060 | `permissions.int.test.ts`; e2e `secretary.spec.ts` — "has no money or phone exposure and no admin pages"; `artifacts/e2e/secretary-dashboard.png`, `secretary-collection.png` | DONE |
| Missing permission: disabled button, blurred sensitive part, «لا توجد صلاحية» | T-006, T-012 | `ipc.int.test.ts` redaction tests; `secretary.spec.ts`; manual review of secretary captures | DONE |
| Money/phone removed at the IPC boundary, never only hidden in UI | T-006 | `ipc.int.test.ts` — "redacts phones and money at the IPC boundary, not in the UI"; `dashboard.int.test.ts` — "hides them without money_view"; `analytics.int.test.ts` — "hides money from users without money_view" | DONE |

## SPEC §8 — screens

| Rule / bullet | Task | Evidence | Status |
| --- | --- | --- | --- |
| 8.1 Login: secretary PIN pad, auto-submit on correct length, clear after attempt, lockout; admin user/password; license gate before login | T-020, T-021 | `auth.int.test.ts` — PIN login, lockout, auto-lock; `license.int.test.ts`; e2e `smoke.spec.ts` login; `first-run.spec.ts`; `login.png`, `login-dark.png`, `login-125.png`, `login-150.png` | DONE |
| 8.2 Dashboard: quick actions, four KPI cards in order, attendance comparison, best group, alerts, money hidden from secretary | T-046 | `dashboard.int.test.ts` (all cases); e2e smoke + `dashboard.png`, dark/125/150; `secretary-dashboard.png` | DONE |
| 8.3 Students: table + side panel, add menu, live search, filters, payment badges, 50/page, six tabs, archive, group transfer history, capacity warning | T-024, T-025 | `students.int.test.ts` (all cases); `students.png`, `students-dark.png`, `students-125.png`, `students-150.png`; e2e smoke | DONE |
| 8.3 Excel import with preview and duplicate prevention | T-066 | `studentImport.int.test.ts` (13 cases), `studentImport.ipc.int.test.ts` (5 cases), `journey.spec.ts` step 21; DV-006 FIXED | DONE |
| 8.3 Optional student photo (file or camera) | T-113 | `studentPhotos.test.ts` (8 cases: magic bytes, 2 MB, 512 px, traversal/absolute/symlink, removal), `studentPhotos.ipc.int.test.ts` (5 cases: stage, attach, replace/remove, path refusal, orphan cleanup), `journey.spec.ts` step 4b uploads a 600×400 PNG and verifies ≤512 px on list/panel/attendance card; DV-007 FIXED | DONE |
| 8.4 Groups: sessions of the day, date picker, running/upcoming/finished/cancelled sections, cards with ring, five-tab panel, start/end/edit/cancel, extra sessions | T-028 | `sessions.int.test.ts` (all cases); `groups.png`, dark/125/150; e2e smoke | DONE |
| 8.5 Attendance: three-column layout, student card, big code input, keyboard/pad, Enter, payment warning, outside-group makeup, sounds, undo, right tabs, smart alerts, student panel without blocking entry | T-031, T-115 | `attendance.int.test.ts` (all cases); `AttendanceScreen.test.tsx` (keypad/pay settings + makeup link chooser); `big-code-input.test.tsx` (focus, Enter, 50 scans); `keypad.test.tsx`; `journey.spec.ts` step 6b asserts the «حالة الطالب في هذه الحصة» chip in the panel; `attendance.png`, dark/125/150; e2e smoke + F2 shortcut | DONE |
| 8.6 Archive: month/day list with dots, day details, session cards, table filters, cancel registration with reason, edit log, Excel/PDF report | T-032, T-115 | `archive.int.test.ts` (all cases + full day list, grey/edited days, notes flag); `exports.spec.ts`; `journey.spec.ts` grey day, orange edited day and notes icon; `archive.png`, dark/125/150; e2e smoke | DONE |
| 8.7 Collection: grade required first, student card/status, months or sessions counter, disabled for paid/exempt, special states, recent operations; Payments log: filters, counters, amount column by permission, cancelled rows, details panel and cancel | T-040, T-041, T-042 | `payments.int.test.ts` (all cases); `collection.png`, `payments.png` + dark/125/150; e2e smoke; `secretary-collection.png` | DONE |
| 8.8 Expenses: filters, admin counters, colored types, add panel, details, cancel with reason, secretary add-only, money hidden | T-043 | `expenses.int.test.ts` (all cases); `expenses.png`, dark/125/150; e2e smoke | DONE |
| 8.9 Handouts: operations archive, filters/chips, reserved >7 days highlight, details timeline, admin handout management and categories, delivery rules | T-044 | `handouts.int.test.ts` (all cases); `handouts.png`, dark/125/150; e2e smoke | DONE |
| 8.10 Exams: exam picker, new exam, code → degree → Enter flow, three alert types, grade validation, side lists, bottom stats, score colors | T-045 | `exams.int.test.ts` (all cases); `exams.png`, dark/125/150; e2e smoke | DONE |
| 8.11 Performance: five tabs, KPIs with period comparison, three charts, group/student tables, indicators, comparisons, snapshot sidebar, score/risk explainers, auto refresh | T-050, T-051a..c | `analytics.int.test.ts` (all cases); `performance.png`, dark/125/150; e2e smoke | DONE |
| 8.12 Reports: header filters, month comparison switch, five tabs, financial cards and table, summary column, Excel/PDF export, drill-down | T-052a, T-052b | `reports.int.test.ts` (all cases); `exports.spec.ts` — Arabic PDF and XLSX; `reports.png`, dark/125/150; e2e smoke | DONE |
| 8.13 Settings: 13 tabs, instant save + save/cancel/reset/import, sensitive confirmations, change log, danger zone (reset operational data, reset settings, lock now) | T-060, T-061, T-062, T-114 | `settings.int.test.ts` (all cases); `settingsTransfer.int.test.ts` (6) and `settingsTransfer.ipc.int.test.ts` (5) — export excludes secrets/locked/profile-bound keys, diff preview writes nothing, import needs the admin password and writes one row; `users.int.test.ts`; `system.int.test.ts` — reset keeps configuration and forces a backup; `journey.spec.ts` step 22 — export/import from the Settings screen; `settings.png`, dark/125/150; e2e smoke | DONE |
| 8.14 System: four top cards, device/database/performance/errors, operations/backup/license/health, quick tools, no student data | T-053 | `system.int.test.ts`; packaged smoke (`scripts/smoke-packaged.mjs`); `system.png`, dark/125/150; e2e smoke | DONE |
| 8.15 Barcode: grade required, search/sort/grid/list, 24/page, print options panel, sizes/columns/fields/card size/type, A4 print, PDF | T-029 | `barcode.test.ts` — Code 128 and QR decode; `exports.spec.ts`; `barcode.png`, dark/125/150; e2e smoke | DONE |
| 8.16 Activation: three states, device id 6×4, multi-line key + `.nsqlic`, clear errors, entry from setup/system, 7-day grace then read-only | T-021, T-063 | `license.int.test.ts` (all cases); `ipc.int.test.ts` — read-only when expired; `first-run.spec.ts`; packaged smoke; `artifacts/visual/system.png` license card | DONE |
| 8.17 Keygen: new-key card, device validation, duration/manual date, generated card, history/search/filter/export, colors, encrypted private key, separate window title | T-064 | `tools/keygen/core.test.ts` (all cases); packaged keygen smoke (172-char key, `NSQ1-`, 366 days); keygen installer built | DONE |

## SPEC §9 — backend logic (supporting evidence)

| Rule / bullet | Task | Evidence | Status |
| --- | --- | --- | --- |
| 9.1 Every event + log in one transaction; analytics refreshed in background; recalculation from raw data; one source for every count | T-004, T-050 | `ipc.int.test.ts` — "wraps writes and their log row in one transaction"; `analytics.int.test.ts` — "persists per-student and per-group rows and is idempotent"; shared domain functions in `shared/domain/*` | DONE |
| 9.2 Backup integrity check, daily schedule, 7+ retention, other-drive default, restore preview/password/safety copy/restart, recovery key on a new device | T-062 | `system.int.test.ts` (all cases incl. cross-device restore); `perf`/`soak` scripts create encrypted snapshots; DV-008/DV-009 | DONE |
| 9.3 Device ID stability, Ed25519 payload/signature, NSQ1 Base32 format, checks at startup, clock rollback, expiry grace/read-only, renewal | T-021, T-064 | `license.int.test.ts` (all cases); `tools/keygen/core.test.ts`; S-4 probe (three identical ids); DV-011 | DONE |

## TASKS.md acceptance — phase summary

Each task's acceptance bullets are covered by the rows above plus the listed suite. `D=-` tasks have no design stage by definition.

| Phase | Tasks | Evidence |
| --- | --- | --- |
| 0 Foundation | T-001..T-008 | CI workflow + lockfile; S-1..S-6 in `docs/plan/SPIKES.md`; `migrations.int.test.ts`; `ipc.int.test.ts`; `auth.int.test.ts`; `permissions.int.test.ts`; `settings.int.test.ts`; `domain.test.ts` |
| 1 Design system | T-010..T-016 | Tokens in `docs/design/tokens.json` + `tailwind.config`; component gallery (dev-only, blocked in production e2e); `visual` harness green for 16 screens; shell captures |
| 2 Core session flow | T-020..T-031, T-040 | Login/activation e2e; `students`, `sessions`, `attendance`, `payments` integration suites; `big-code-input`/`keypad` unit tests; screenshots |
| 3 Daily operations | T-029, T-032, T-041..T-046 | `archive`, `expenses`, `handouts`, `exams`, `dashboard` suites; barcode decode tests; exports e2e; screenshots |
| 4 Analytics | T-050..T-053 | `analytics`, `reports`, `system` suites; `perf/load.perf.test.ts`; screenshots |
| 5 System | T-060..T-064, T-066 | `settings`, `users`, `system`, `license` suites; keygen tests + packaged smoke; student import (T-066) restored with `studentImport.int.test.ts` + `StudentImportDialog` e2e step (DV-006 now FIXED) |
| 6 Hardening | T-070..T-077 | Full visual pass + dark/125/150; perf budgets; disaster suite; security tests (`ipc`, license, CSP); NSIS installer + packaged smoke; this trace; soak runner; final gate |

## Phase 7 — repair tasks (T-100..T-120)

Every row was re-run on the final commit during T-120; raw transcripts are in `docs/review/EVIDENCE/T-120/`.

| Task | Defect | Evidence | Status |
| --- | --- | --- | --- |
| T-100 | F-20 fresh install journey + reachability | `e2e/fresh/journey.spec.ts` (7 fresh specs green on an empty profile); `electron/main/ipc/reachability.contract.test.ts` (0 unreachable channels) | DONE |
| T-101 | F-01/F-02 groups management | `groups.int.test.ts` (reconciliation, archive, past dates, off days, conflicts); `e2e/fresh/groups.spec.ts`; `groups.png` | DONE |
| T-102 | F-03 grades and prices | `grades.int.test.ts`; Settings → التحصيل والإعفاء table; `journey.spec.ts` sets prices before the first payment | DONE |
| T-103 | F-04 attendance edit mode | `attendance.int.test.ts` edit cases; `EditModeBanner` in Attendance and Archive; `journey.spec.ts` edits a finished session | DONE |
| T-104 | F-05 exemptions | `payments.int.test.ts` exemption cases; `ExemptionDialog`; secretary redaction test | DONE |
| T-105 | F-06 admin lists and actions | `expenses.int.test.ts`, `handouts.int.test.ts`, `students.int.test.ts` (pause/resume), `system.int.test.ts` (backup delete) | DONE |
| T-106 | F-07 reservation modes | `handouts.int.test.ts` 3 modes × reserve/pay/deliver/cancel; `journey.spec.ts` step 19 | DONE |
| T-107 | F-08 behaviour switches | `attendance.int.test.ts`, `settings.int.test.ts`, `api.test.ts` — one ON/OFF case per section-A switch | DONE |
| T-108 | F-08/F-13 formats, logo and locked settings | `settings.contract.test.ts`; `timezone.test.ts`; `logo.test.ts`; `time.formats.test.ts` | DONE |
| T-109 | F-09 integrity protection | `integrity.test.ts` (7 cases); `scripts/integrity-tamper.mjs`; packaged smoke | DONE |
| T-110 | F-10 key rotation and secret hygiene | `scan-secrets.mjs` in `verify`; `package:release` refuses the dev key; `rotate-license-key.mjs`; DV-011 | DONE |
| T-111 | F-11 analytics background refresh | `analyticsRefresh.int.test.ts` (8 cases, 40-write consistency); perf 103 ms incremental / 343 ms full | DONE |
| T-066 | F-12 Excel import | `studentImport.int.test.ts` (18 cases); `StudentImportDialog`; `journey.spec.ts` import step; DV-006 | DONE |
| T-113 | F-14 student photo | `studentPhotos.int.test.ts` (8 service + 5 IPC); `journey.spec.ts` photo step; DV-007 | DONE |
| T-114 | F-15 settings transfer | `settingsTransfer.int.test.ts` (6) + IPC (5); `journey.spec.ts` step 22 | DONE |
| T-115 | F-16..F-18 attendance/archive details | `attendance.int.test.ts` makeup candidates; `archive.int.test.ts` dot semantics; `journey.spec.ts` chip/grey/orange/notes | DONE |
| T-116 | seeded-data blind spot | `e2e/fresh/matrix.spec.ts` (5 tests); `FVM.md` 84 PASS / 3 ACCEPTED | DONE |
| T-117 | F-19 review and coverage | `REVIEW_2.md`; `VISUAL_LOG.md` per-axis table; `test:coverage` 87.96% lines / 86.33% functions | DONE |
| T-118 | visual guard tightening | `visual-thresholds.json` 8% (barcode 12% documented); 0 overflow issues at 125/150%; 16 approved captures | DONE |
| T-119 | hygiene and documentation | `licenseFormat.test.ts` (4); C-039; `DEPENDENCIES.md`; `DV-001..DV-020` naming | DONE |
| T-120 | fresh re-verification and handoff v2 | `docs/review/EVIDENCE/T-120/` (verify, coverage, perf, disaster, soak, e2e, visual, package, packaged smoke, keygen smoke); `HANDOFF_V2.md` | DONE |

## Phase 8 defects (N-01..N-15)

Recorded 2026-12-01 (T-143). Phase 8 delivered these fixes; this table keeps each defect, its fix and the evidence in one place.

| Defect | Fix | Evidence | Status |
| --- | --- | --- | --- |
| N-01 | A cancelled session occupies its slot; no automatic regeneration | `groups.int.test.ts`, `sessions.int.test.ts`; `phase20-persona.log` §P20.1 | DONE |
| N-02 | Makeup stores the missed session id + migration 3 | `attendance.int.test.ts`, `migrations.int.test.ts` | DONE |
| N-03 | Percent exemption applies to per-session payments | `payments.int.test.ts` (K-06 case) | DONE |
| N-04 | Explicit `advance` only; no silent next month | `payments.int.test.ts`; `phase20-persona.log` §P20.5 | DONE |
| N-05 | Receipt-level cancel; the custom total is distributed | `payments.int.test.ts`; `phase20-persona.log` §P20.6 | DONE |
| N-06 | Arrears payment (`collection.allowArrears`) | `payments.int.test.ts`; FVM J5-02 | DONE |
| N-07 | Admin restore with a reason | `students.int.test.ts`; `phase20-persona.log` §P20.9 | DONE |
| N-08 | Local-time bucketing everywhere | `repairs.int.test.ts`; `scripts/run-tz.mjs` 4/4 | DONE |
| N-09 | Non-active students are excluded from generated absences | `sessions.int.test.ts` | DONE |
| N-10 | Receipt number inside the transaction; a zero custom total is refused | `payments.int.test.ts` | DONE |
| N-11 | «غير مستحق بعد» instead of a green «مدفوع» | `firstMonth.test.ts`; FVM J5-07 | DONE |
| N-12 | The first subscription can be paid in advance | `payments.int.test.ts` «charges a late joiner…» | DONE |
| N-13 | Due from the later of month start and registration date | `payments.int.test.ts` (N-13 cases) | DONE |
| N-14 | Per-session balance thresholds | `paymentStatus` tests; FVM J5-08 | DONE |
| N-15 | First-month proration, admin controlled | `firstMonth.test.ts`; FVM J5-09 | DONE |

## Phase 9 defects (B-A..B-H)

| Defect | Fix | Evidence | Status |
| --- | --- | --- | --- |
| B-A | Multi-month payment: one receipt via `payment_requests` | `payments.int.test.ts`, `migrations.int.test.ts`, e2e step 21b; FVM K-15 | DONE |
| B-B | The delete log carries no name; earlier rows are scrubbed | `students.int.test.ts`, `phase20-persona.log` §P20.10 | DONE |
| B-C | Month-total guard inside the transaction + trigger + invariant | `payments.int.test.ts`, `migrations.int.test.ts` | DONE |
| B-D | A month is covered by its rows' largest recorded price | `payments.int.test.ts` (B-D) | DONE |
| B-E | A full first month is not rounded | `firstMonth.test.ts` | DONE |
| B-F | Migration 6 keeps the admin choice; UTC converted with the stored zone; backup first | `migrations.int.test.ts` | DONE |
| B-G | «إعادة فتح الحصة» with a reason | `sessions.int.test.ts`; `phase20-persona.log` §P20.4 | DONE |
| B-H | The suite runs under TZ=Africa/Cairo and TZ=UTC | `scripts/run-tz.mjs`, `artifacts/tz-phase9.log`, CI `tz` job | DONE |

## Phase 9 tasks

| Task | Scope | Evidence | Status |
| --- | --- | --- | --- |
| T-140 | Multi-month payment, replay, month-total guard, price snapshot | `docs/review/EVIDENCE/T-140.md`; `artifacts/e2e-fresh-phase9.log`; FVM K-15 | DONE |
| T-141 | Delete privacy + reopen a cancelled session | `docs/review/EVIDENCE/T-141.md`; `phase20-persona.log` | DONE |
| T-142 | Migration safety + TZ matrix | `docs/review/EVIDENCE/T-142.md`; `artifacts/tz-phase9-final.log` | DONE |
| T-143 | Phase 8 process gaps, FVM K rows, decisions/TRACE | `docs/review/EVIDENCE/T-143.md`; `FVM.md` section K | DONE |
| T-144 | Final verify, e2e, installers, packaged smoke, handoff v4 | `docs/review/EVIDENCE/T-144.md`; `HANDOFF_V4.md` | DONE |

## Gaps

- No open functional gaps. Accepted differences are listed in `docs/review/DEVIATIONS.md` (DV-001..DV-021), with no OPEN rows.
- Physical printer/scanner output and code-signing remain human release steps (DV-010, DV-012).
