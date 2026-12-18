# TASKS — Master backlog (machine-parsed by scripts/progress.mjs and scripts/gate.mjs)

Format rules (do not change the shape of these lines):
- Heading: `### T-NNN — Title`
- Meta line: `- Pts: N | Gate: Gx | Deps: T-aaa, T-bbb | Spec: x.y | Image: sNN`
- `- Status: TODO|DOING|BLOCKED|DONE`
- `- Stages: L=0 D=0 T=0 R=0` (D=`-` for non-UI tasks). 1 only when verified (see AGENTS.md §6).
- Acceptance bullets are the contract. R4 trace: each bullet must map to a test or screenshot.

Image ids: s01 login, s02 dashboard, s03 students, s04 groups, s05 attendance, s06 archive, s07 collection+payments log, s08 expenses, s09 handouts, s10 exams, s11 performance, s12 reports, s13 settings, s14 system info, s15 barcode, s16 activation, keygen.

Gates: G0 foundation+design system · G1 core session flow · G2 daily operations · G3 analytics · G4 release candidate · G5 final.

---

## PHASE 0 — Foundation (Gate G0)

### T-001 — Repo scaffold, scripts contract, CI
- Pts: 3 | Gate: G0 | Deps: — | Spec: 4.1 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Electron + Vite + React + TypeScript (strict) + Tailwind + shadcn/ui + Zustand + Drizzle + vitest + Playwright; folder layout per SPEC 4.1.
- npm scripts exist and work: `dev, build, lint, typecheck, test, test:int, test:e2e, visual, seed:demo, verify, package`. `verify` = lint + typecheck + test + test:int.
- Lockfile committed with exact versions; Node LTS and Electron versions recorded in `docs/ENVIRONMENT.md`.
- `.github/workflows/ci.yml` runs verify (+ e2e where a display exists).

### T-002 — Spikes S-1..S-6
- Pts: 5 | Gate: G0 | Deps: T-001 | Spec: 4, 9.3 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Execute each spike in `docs/plan/SPIKES.md`; fill result, decision, and fallback used. Record decisions in DECISIONS.md.
- S-1 encrypted SQLite opens in the packaged app; S-2 printToPDF renders connected Arabic + a scannable Code 128; S-3 keyboard-wedge simulation; S-4 Device ID stability; S-5 Arabic font renders digits/letters like the images; S-6 logo SVG.
- Each spike keeps a runnable proof under `spikes/` (deleted or promoted to real code once adopted).

### T-003 — Database layer and schema
- Pts: 5 | Gate: G0 | Deps: T-001, T-002 | Spec: 7, 4.3 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Drizzle schema for every table in SPEC §7 incl. indexes and the unique active (session_id, student_id) index; money INTEGER; cancel fields on financial/attendance tables.
- SQLCipher key lifecycle (generated on first run, stored via safeStorage, recovery key shown once); WAL, foreign_keys=ON.
- Forward-only migrations run automatically; migration test builds from empty and from a fixture of the previous version.
- Test: write/read round trip, constraint violations rejected, wrong key fails to open.

### T-004 — IPC framework
- Pts: 5 | Gate: G0 | Deps: T-003 | Spec: 4.2 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Typed channel registry in main + generated typed client in preload; zod input/output; result envelope with Arabic error messages and codes.
- `withTx(handler)` wrapper: one transaction for the write + a `logs` row (action, entity, before/after, user).
- Permission guard decorator (`requires('key')`) reading the current session; unauthenticated calls rejected.
- Tests: invalid input rejected, permission denied, rollback on error also rolls back the log row.

### T-005 — Authentication core
- Pts: 5 | Gate: G0 | Deps: T-004 | Spec: 4.3, 8.1, 6 | Image: s01
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Users with admin/secretary roles; Argon2id for admin password and secretary PIN; PIN length configurable 4–6 and unique across users.
- Lockout: 5 failures → 1 min, doubling to 15 min, each failure logged; auto-lock after idle N minutes (default 15) preserving session state; no "remember me".
- First-run flow creates the first admin; the last admin cannot be disabled.
- Tests: lockout timing, PIN uniqueness, idle lock, disabled user cannot log in.

### T-006 — Permissions engine and redaction
- Pts: 5 | Gate: G0 | Deps: T-004, T-005 | Spec: 6 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Permission keys (money_view, phone_view, custom_amount, page access, per-page actions) with role templates in code and per-user overrides.
- Admin-only-never-grantable keys enforced: cancel, exemptions, settings, users, backup/license, system info.
- Response redaction in main: amounts/totals/prices removed without money_view; phone removed without phone_view.
- Tests: secretary default matrix from SPEC §6; redaction asserted on raw IPC output (not UI).

### T-007 — Settings service and defaults
- Pts: 3 | Gate: G0 | Deps: T-004, T-006 | Spec: 8.13, 5 | Image: s13
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Typed settings registry with defaults for every key mentioned in SPEC §5 and §8.13 (grace days 7, absence threshold 4, consecutive 3, pass 50%, weekly off Friday, reservation mode `none`, keypad order `calc`, idle lock 15, etc.).
- Every change logged with before/after; schema-validated; reset-to-defaults function.

### T-008 — Domain core (pure functions)
- Pts: 5 | Gate: G0 | Deps: T-001 | Spec: 5.0–5.9 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Money utils (piasters↔display), Arabic time formatting (ص/م, Latin digits), `normalizeArabic`, student code generator (starts 1001, never reused), score/risk calculators, payment-status function (monthly and per-session) with grace and "registered after day 15" rules.
- Boundary-case tests: days 1, 7, 8, 15, month change, year change, advance payment of multiple months, 100% and N% exemption, per-session negative balance.
- All pure, no DB access; DB-backed wrappers live in services.

## PHASE 1 — Design system (Gate G0)

### T-010 — Tokens, Tailwind preset, fonts, dark theme
- Pts: 3 | Gate: G0 | Deps: T-001, T-002 | Spec: 2.2–2.4 | Image: s01, s02
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- `docs/design/tokens.json` is the single source; generate CSS variables and a Tailwind preset from it; light and dark themes; user-configurable primary/secondary derived with contrast guard (≥4.5:1).
- Font bundled locally (woff2, no CDN) with fallbacks; tabular numbers; RTL root.

### T-011 — Logo and icon assets
- Pts: 3 | Gate: G0 | Deps: T-002 | Spec: 2.1 | Image: s01, s16, keygen
- Status: DONE
- Stages: L=1 D=1 T=- R=1
- SVG full lockup (نسق + سنتر + tagline), compact mark, NASAQ latin line; ICO 16–256 and PNG set; per spike S-6 (trace or rebuild; log deviation if approximated).
- Title bar, sidebar, login, activation, and printed card use the right variant.

### T-012 — Components A: inputs and primitives
- Pts: 5 | Gate: G0 | Deps: T-010 | Spec: 2.5 | Image: s01, s05, s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Button (primary gradient/secondary/danger/ghost, sizes), Input, **BigCodeInput** (barcode icon, always-focus behavior), **Keypad** (7-8-9 default, swappable, ⌫ 0 ✓), Chip/Badge variants, Select, DatePicker (Gregorian, Arabic names), Tabs (icon above label), Switch/Checkbox/Radio.
- All states: default, hover, focus ring, disabled, error. Unit tests for Keypad and BigCodeInput.

### T-013 — Components B: containers and feedback
- Pts: 5 | Gate: G0 | Deps: T-010 | Spec: 2.5 | Image: s02, s03, s06
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Card, **KpiCard** (icon circle, number, sparkline slot, footer link), **DataTable** (header style, 52px rows, hover, cancelled-row style, pagination bar with size selector, empty/skeleton), **SidePanel** (overlay from right, no dim, Esc to close, lazy tabs), Popup (reason-required variant), Toast bus with sound hook, Banner/Alert row, EmptyState, Skeleton.

### T-014 — Components C: visual blocks
- Pts: 5 | Gate: G0 | Deps: T-010, T-012 | Spec: 2.5 | Image: s02, s04, s11
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- SessionCard + ProgressRing, Sparkline, Donut, Line, Scatter, Bar wrappers (Recharts or equivalent, themed), Timeline, **Sidebar** (grouped, collapsible), **TitleBar** (custom, window controls), PageHeader (+ bell with badge), Stepper.

### T-015 — Gallery, visual-regression harness, demo seed skeleton
- Pts: 5 | Gate: G0 | Deps: T-012, T-013, T-014 | Spec: 6 (plan), 2 | Image: all
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- `/gallery` route showing every component and state in light/dark; accessible only in dev.
- `npm run visual -- <screen>` captures 1536×1024 screenshots and runs `scripts/visual-compare.mjs` against `reference/images`, writing diff images to `artifacts/visual/`.
- `seed:demo` skeleton: deterministic generator (seeded RNG) with correct weekdays; refuses to run on a non-demo DB.

### T-016 — App shell
- Pts: 5 | Gate: G0 | Deps: T-013, T-014, T-006 | Spec: 3, 2.5 | Image: s02
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Router, layout (TitleBar, Sidebar filtered by permission, PageHeader), alerts popover from bell, lock screen, global shortcuts (F2, F3, F4, Ctrl+K, Esc), theme switching, toast bus.
- Sidebar order and labels exactly as SPEC §3. Page titles update the title bar subtitle.

## PHASE 2 — Core session flow (Gate G1)

### T-020 — Login screen
- Pts: 3 | Gate: G1 | Deps: T-005, T-012, T-016 | Spec: 8.1 | Image: s01
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Two toggle buttons (سكرتير default / أدمن) switching one form in the same card; PIN dots + Keypad with auto-submit at full length; admin username/password with eye toggle; lockout message with countdown.
- No "تذكرني" and no "أو". Sounds on success/failure when enabled. Wave background.
- e2e: wrong PIN, lockout, correct PIN, admin password flow.

### T-021 — License verification module and gate
- Pts: 5 | Gate: G1 | Deps: T-003, T-002 | Spec: 9.3, 4.3 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Device ID derivation per spike S-4 (no hostname), 96-bit shown as 6×4 hex.
- Ed25519 verification with embedded public key; payload (version, device, issued, expiry, key id) + signature; Base32 key format `NSQ1-…`; also `.nsqlic` file import.
- Checks at startup and at multiple points (login, backup, session start): device match, signature, expiry, backwards clock detection. Grace 7 days then read-only mode flag consumed by services.
- Dev mode may use a test keypair (never shipped). Tests for every failure mode.

### T-022 — Grades service
- Pts: 3 | Gate: G1 | Deps: T-003, T-006 | Spec: 7, 5.4 | Image: s13
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- CRUD for grades with subscription and per-session price (money_view required), active flag, sort; seeded defaults (الأول/الثاني/الثالث الثانوي and إعدادي).
- Price snapshot helper used by payments.

### T-023 — Students service
- Pts: 5 | Gate: G1 | Deps: T-008, T-022, T-006 | Spec: 5.1, 5.9, 8.3 | Image: s03
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Create/edit/archive; unique sequential code from 1001 (never reused); `name_normalized` maintained; phone redacted without permission and not searchable without it.
- Search: code, name (normalized), grade shortcut (`3ث`), group shortcut (`مج 1`), phone (permitted users). Filters: grade, group, status, payment status; saved filters; pagination.
- Group transfer keeps history; one active group per student.
- Tests for duplicates, search normalization, redaction, archive instead of delete.

### T-024 — Students screen
- Pts: 5 | Gate: G1 | Deps: T-023, T-013, T-016 | Spec: 8.3 | Image: s03
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Layout and columns exactly per image; payment chips (مدفوع/مستحق/متأخر/معفي→مدفوع for secretary); "غياب عالٍ" badge; add-student dropdown; filter row with save/reset; pagination 50.
- Phone column hidden without permission. Row click opens the panel.

### T-025 — Student side panel, forms, archive action
- Pts: 5 | Gate: G1 | Deps: T-024 | Spec: 8.3 | Image: s03, s05
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Six tabs (البيانات، الحضور، المدفوعات، المذكرات، الدرجات، الشارتات) lazy-loaded; basic data card, notes card (editable), quick actions (edit, pay, archive with confirm).
- Add/Edit form with optional photo (file/camera); capacity warning on group choice.
- Panel reusable from attendance and collection screens (same component).

### T-027 — Groups service and session engine
- Pts: 8 | Gate: G1 | Deps: T-023, T-007 | Spec: 5.6, 7 | Image: s04
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Groups CRUD (name free text, grade, days, time, capacity); session auto-generation for a date range excluding weekly-off days; manual sessions on any day; kinds regular / extra_linked / extra_open.
- State machine: upcoming → running (start button or first attendance) → finished | cancelled (admin, reason). Roster snapshot at start. Multiple running sessions allowed.
- End session: auto-generate absences for roster members without a record (auto_generated=true), logged. Orphan running sessions from earlier days auto-closed on first start after 04:00.
- Tests: state transitions, absence generation, off-day rule, roster snapshot, orphan closing, extra_open has no absences.

### T-028 — Groups screen and session panel
- Pts: 5 | Gate: G1 | Deps: T-027, T-013, T-014 | Spec: 8.4 | Image: s04
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Sections (الشغالة الآن / القادمة / المنتهية / الملغية) with SessionCards, ring percent, day navigator; add-session menu (linked / open).
- Session panel with five tabs; action buttons per state; cancel session requires reason and admin.
- Times shown as Arabic 12h; weekday names computed.

### T-030 — Attendance service
- Pts: 5 | Gate: G1 | Deps: T-027, T-040 | Spec: 5.6, 5.7, 8.5 | Image: s05
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Register by code with duplicate rejection; makeup attendance (type=makeup, optional link to a missed session); open-session accepts any code; undo last registration while running; void (admin, reason) after end.
- Returns student card payload including payment status (via the single domain function) and warnings (late payment, outside group, reserved handout).
- Counters: present, makeup, not-yet-attended (running) / absent (finished).
- Operations menu hooks: pay subscription, reserve/pay/deliver handout (delegating to services).

### T-031 — Attendance screen
- Pts: 8 | Gate: G1 | Deps: T-030, T-012, T-025 | Spec: 8.5 | Image: s05
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Three-zone layout per image; session switcher; student card preview on exact code match; big code input; "تسجيل حضور — Enter"; operations menu; keypad; outside-group warning card with "تسجيل تعويض"/"إلغاء"; late-payment banner (does not block).
- Right list with two tabs; smart alerts; student side panel; end-session flow; edit mode banner for finished sessions.
- e2e: full flow incl. duplicate, makeup, undo, end → absences, sound toggles, focus returns to input after each action, 50 consecutive scans via simulated wedge with no loss.

## PHASE 3 — Money and daily operations (Gate G2)

### T-040 — Payments service
- Pts: 8 | Gate: G1 | Deps: T-008, T-022, T-006 | Spec: 5.2–5.5 | Image: s07
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Register subscription payment (monthly: months count → rows sharing a receipt number; per-session: sessions count), price snapshot, sequential receipt numbers, custom amount only with permission, duplicate-month protection.
- Cancel (admin, reason) → status cancelled and excluded everywhere; re-register allowed. Exemptions (full/percent, from–to month, reason) with the secretary seeing "مدفوع".
- Payment-status function is the only source for Students, Dashboard, Collection, Attendance, Alerts; consistency test across all callers.
- Revenue = subscription + handout payments (non-cancelled); expenses excluded; reconciliation test.

### T-041 — Collection screen
- Pts: 5 | Gate: G2 | Deps: T-040, T-012, T-025 | Spec: 8.7 | Image: s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Grade selector gate with the yellow notice; student card with status bar colors; big code input, keypad, big pay button (enabled for late/due, disabled for paid/exempt), months/sessions stepper, more-operations menu; right list and recent operations; left quick guide.
- Validations: not found, wrong grade, already paid. Amount computed automatically; secretary never sees numbers.

### T-042 — Payments log screen and cancel flow
- Pts: 5 | Gate: G2 | Deps: T-040, T-013 | Spec: 8.7 | Image: s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Filters, count cards (hidden without money_view), table with amount column only for permitted users, cancelled row style, detail panel with trace and cancellation block, admin cancel popup with mandatory reason.
- Export to Excel (ExcelJS) respecting permissions.

### T-043 — Expenses (service + screen)
- Pts: 5 | Gate: G2 | Deps: T-013, T-006 | Spec: 8.8 | Image: s08
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Categories (admin-managed), add form panel, table, detail panel, admin edit with before/after log, admin cancel with reason; secretary add-only with amounts hidden.
- Cards (today/month/cancelled/total) only for permitted users; footer notice per image.

### T-044 — Handouts (services + screens)
- Pts: 8 | Gate: G2 | Deps: T-040, T-013 | Spec: 8.9, 5.4 | Image: s09
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Categories and handouts (admin tab), operations archive (secretary tab) with chips, filters, detail panel with timeline, amber highlight for reserved >7 days.
- Reservation modes `none|deposit|full` from settings; money recorded only when actually collected, as handout payments; delivery rule "no delivery without payment" configurable.
- Category toggle cascades; cancel operations (admin, reason). Prices hidden without money_view.

### T-045 — Exams (service + screen)
- Pts: 5 | Gate: G2 | Deps: T-023, T-012 | Spec: 8.10 | Image: s10
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- New-exam dialog; scoring flow code → score with Enter chain; validations (unknown code, duplicate with edit option, out of range, wrong grade); side lists; bottom stats; score colors by thresholds.
- Unique (exam, student); edits logged.

### T-046 — Dashboard and alerts
- Pts: 8 | Gate: G2 | Deps: T-031, T-041, T-040, T-044 | Spec: 8.2, 5.7 | Image: s02
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Alerts service per SPEC 5.7 with priorities and ordering; bell popover and full alerts page.
- KPI cards (order and colors per image) with 7-day sparklines; attendance comparison; best-group card; alerts list (max 5).
- Counts come from the shared domain functions; consistency test with the screens they link to.

### T-029 — Barcode screen and printing
- Pts: 5 | Gate: G2 | Deps: T-023, T-002 | Spec: 8.15 | Image: s15
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Grade-gated list, group filter, grid/list, sort, print options, card preview, A4 print and PDF via printToPDF; Code 128 default and QR option; barcode scannable at the chosen size (verified by decoding the rendered image in a test).
- Unique code assertion banner.

### T-032 — Archive service and screen
- Pts: 8 | Gate: G2 | Deps: T-031 | Spec: 8.6 | Image: s06
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Two-pane layout; month/year selector bounding the day list; day dots semantics (sessions / none / post-end edits) and notes icon; day summary; session cards strip; session table with filters and counts.
- Edit attendance, add registration, **cancel registration** (reason), edit log; export Excel/PDF for the day.
- Every edit logged with user and time; banner text per spec.

## PHASE 4 — Analytics (Gate G3)

### T-050 — Analytics engine
- Pts: 8 | Gate: G3 | Deps: T-040, T-045, T-031 | Spec: 5.8, 9.1 | Image: s11
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Event-driven background recompute into analytics tables seconds after each change, plus full recompute on demand; student Score, risk reasons, commitment rate; group aggregates (avg, attendance, std-dev, risk, trend).
- Performance budget: full recompute for 5000 students and 100k attendances < 20 s; incremental update < 300 ms.
- Consistency test: same numbers as the shared domain functions.

### T-051a — Performance: Overview
- Pts: 5 | Gate: G3 | Deps: T-050, T-014 | Spec: 8.11 | Image: s11
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Filters bar, five KPI cards with deltas, three charts, groups table, exams analysis, side snapshot, formula boxes; money card gated by money_view.

### T-051b — Performance: Groups and Students tabs
- Pts: 5 | Gate: G3 | Deps: T-051a | Spec: 8.11 | Image: s11
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Group detail view; student ranking with smart filters; student panel with timeline and comparisons.

### T-051c — Performance: Indicators and Comparisons tabs
- Pts: 3 | Gate: G3 | Deps: T-051b | Spec: 8.11 | Image: s11
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- At-risk, improving, quick-win lists with reasons and suggested actions; A-vs-B group comparison.

### T-052a — Reports: Financial tab and summary column
- Pts: 5 | Gate: G3 | Deps: T-050, T-043 | Spec: 8.12 | Image: s12
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Header filters and month-compare toggle, four KPI cards with deltas (expense colors inverted), financial log, quick analysis, revenue donut (subscriptions/handouts only), summary column, Excel/PDF export.
- Reconciliation test against raw payments and expenses.

### T-052b — Reports: Attendance, Students, Handouts, Exams tabs
- Pts: 3 | Gate: G3 | Deps: T-052a | Spec: 8.12 | Image: s12
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Cards + comparison + table per tab with drill-down links.

### T-053 — System information screen
- Pts: 5 | Gate: G3 | Deps: T-003, T-021 | Spec: 8.14 | Image: s14
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Four top cards, device/DB/performance/errors row, ops log/backup/license/health row, quick tools; SQLite (encrypted), device 1/1, no sync or connection metrics; updates card shows manual/deferred.
- Real data only (no hard-coded values); health index computed from errors, performance, backup.

## PHASE 5 — System (Gate G4)

### T-060 — Settings screen: shell and tabs 1–6
- Pts: 8 | Gate: G4 | Deps: T-007, T-013 | Spec: 8.13 | Image: s13
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Shell with 13-tab list; General (center info, logo upload, school year, 7 weekday chips, work hours, language/timezone/formats, work options, system options, visual identity incl. keypad order, danger zone with guarded reset); Accounts and permissions; Students and code; Attendance; Collection and exemption (incl. reservation mode); Groups.
- Danger zone: "تصفير بيانات التشغيل" requires admin password + typed confirmation phrase + forced backup first; "قفل البرنامج الآن".
- Change log card with last change; save/cancel/import/reset buttons.

### T-061 — Settings screen: tabs 7–13
- Pts: 5 | Gate: G4 | Deps: T-060 | Spec: 8.13 | Image: s13
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Handouts, Exams, Performance and alerts, Archive, Backup, Security and license, Interface tabs wired to real settings and services.

### T-062 — Backup and restore
- Pts: 8 | Gate: G4 | Deps: T-003, T-060 | Spec: 9.2 | Image: s13, s14
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- SQLite backup API snapshots, integrity check after each, daily schedule, manual backup, retention (≥7), default location on a different drive when available with same-disk warning, backups_log.
- Restore flow: choose → preview → admin password → pre-restore safety backup → replace → restart; new-device restore requires the recovery key.
- Tests: corrupt backup rejected, restore round trip equals original, kill during backup leaves previous backup valid.

### T-063 — Activation screen and states
- Pts: 5 | Gate: G4 | Deps: T-021, T-011 | Spec: 8.16, 9.3 | Image: s16
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- One screen, three states (not activated / activated / expired with 7-day countdown then read-only); Device ID with copy; multi-line key field (strips spaces/dashes), `.nsqlic` import; precise error messages.
- Appears before login on first run/expiry and from Security & license settings.

### T-064 — License key generator tool
- Pts: 5 | Gate: G4 | Deps: T-021 | Spec: 8.17, 9.3 | Image: keygen
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Separate Electron app/package in `tools/keygen`; passphrase-protected Ed25519 private key file created on first run with backup prompt; Device ID format validation; durations 30/90/180/365 or manual date; Base32 key + `.nsqlic` output; generated-keys table with search/filter/status colors per spec thresholds, renew, copy, export log, record delete.
- Test: key produced by the tool is accepted by T-021 for the right device and rejected for another.

## PHASE 6 — Hardening and release (Gates G4/G5)

### T-070 — Demo data and full visual pass
- Pts: 8 | Gate: G4 | Deps: T-046, T-051c, T-052b, T-053, T-061 | Spec: 6 (plan) | Image: all
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- `seed:demo` generates the dataset behind the images (358 students, 8 groups, sessions, payments, exams) with correct weekdays and consistent totals.
- Run `npm run visual -- all`; every screen scores ≥4 per axis and ≥4.3 average in light mode and passes dark-mode and 125/150% scaling checks; deviations recorded.

### T-071 — Performance and load tests
- Pts: 5 | Gate: G4 | Deps: T-050 | Spec: plan §7 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Dataset: 5000 students, 100k attendances, 30k payments. Budgets: students list < 500 ms, search < 100 ms, archive month < 400 ms, attendance register < 150 ms, full analytics < 20 s. Add indexes/queries as needed.

### T-072 — Disaster and integrity tests
- Pts: 3 | Gate: G4 | Deps: T-062 | Spec: 4.2, 9.2 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- kill -9 during writes and sessions; corrupt DB handling; power-loss simulation; invariants suite (sum of active payments = revenue shown, no duplicate attendance, every cancellation has reason, no revenue from expenses).

### T-073 — Security review and hardening
- Pts: 5 | Gate: G4 | Deps: T-062, T-064 | Spec: 4.2, 4.3, 9.3 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Audit every IPC channel for zod + permission; CSP; ASAR integrity; no remote content; secret scanning; tamper tests (edit DB file, move install to another device, move clock back).
- Findings logged in BUGS.md and fixed.

### T-074 — Packaging and installer
- Pts: 5 | Gate: G4 | Deps: T-073 | Spec: DECISIONS D-004, D-005 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- electron-builder NSIS x64 installer, icons, versioning, auto-update disabled; keygen packaged separately; per-user data directory; install/uninstall keeps user data unless asked.
- Smoke test of the packaged app (launch, login, DB encrypted, print PDF).

### T-075 — Documentation
- Pts: 3 | Gate: G5 | Deps: T-074 | Spec: plan §9.2 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Arabic user guide with screenshots (login, session, attendance, payment, cancel, backup, renewal), admin guide, installation guide with Defender/SmartScreen note, README, RELEASE_NOTES.

### T-076 — Soak simulation (replaces field pilot)
- Pts: 5 | Gate: G5 | Deps: T-074 | Spec: DECISIONS D-006 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Scripted simulation of 4 weeks of operations (hundreds of sessions, payments, cancellations, backups, restart mid-session) through the real IPC layer; invariants hold; memory stable; no errors in logs.

### T-077 — Final audit and release gate
- Pts: 3 | Gate: G5 | Deps: T-075, T-076 | Spec: all | Image: all
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- `docs/review/TRACE.md` maps every numbered rule in SPEC §5, §6, §8 to a test or screenshot; all gaps closed or accepted as deviations.
- DEVIATIONS has no OPEN rows; BUGS has no open P0–P2; `node scripts/gate.mjs G5` exits 0; tag `v1.0.0`.

## PHASE 7 — Repair (reopens Gate G5)

Source: independent review of handoff `nasaq-handoff-20261109-2030` (v1.0.0). Defects F-01..F-20 are listed in `docs/review/REPAIR_REPORT.md` with evidence. Root cause of the worst ones: capabilities exist in the main process but have no way to be operated from the UI, and every e2e/visual run used the seeded demo profile, which hid it. Rule for this phase (also appended to AGENTS.md): **a capability counts as implemented only if a user can perform it from the UI starting from an empty profile.** Order below is mandatory. Stages are 1 only when verified by tests you ran yourself.

### T-100 — Safety net: fresh-install journey and reachability contract
- Pts: 5 | Gate: G5 | Deps: T-077 | Spec: 8.x, docs/TESTING.md | Image: all
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Delivered 2026-11-11: `e2e/fresh/{profile.ts,journey.spec.ts}` + `playwright.fresh.config.ts` + `npm run test:e2e:fresh`, `electron/main/ipc/reachability.contract.test.ts`, `shared/fresh-isolation.test.ts`. Red state captured before any fix: journey failed at the missing Settings → Collection grades UI; contract listed 22 unreachable channels. These turn green in T-101..T-105 by design.
- Defect F-20. Add an e2e project `e2e/fresh/` that launches the packaged-like build against an EMPTY profile (no seed:demo) and runs the full setup journey: first-run admin → set grades/prices → create a group → create secretary → add students to the group → start the day's session → attendance → payment → end session → archive. It must be written first and is expected to FAIL on the current code (red-first), then go green as T-101..T-105 land.
- Add `reachability.contract.test.ts`: every registered IPC channel is either called by UI code, or listed in `INTERNAL_CHANNELS` with a reason (tests/dev, internal). Currently 29 production channels fail this test (groups.*, grades.create/update, exemptions.*, attendance.add/update/cancel, expenses.createCategory/setCategoryActive, handouts.setCategoryActive, students.setStatus, backup.delete...). The list is the work queue; the test goes green only when each is wired or justified.
- `seed:demo` may be used only for visual runs and demos; add a lint/CI guard so functional e2e under `e2e/fresh/` cannot import seed code.

### T-101 — Groups management (create, edit, archive, regenerate sessions)
- Pts: 8 | Gate: G5 | Deps: T-100 | Spec: 8.4, 5.6, 8.13 | Image: s04
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Delivered 2026-11-16: `GroupForm.tsx` + `GroupManager.tsx` + `GroupsScreen.tsx` (create/edit/archive, weekday chips, Arabic 12h time fields, capacity, conflict naming), Session panel «الإعدادات» template card with admin edit, Settings → Groups special day / cancel day / generate, bulk move in StudentsScreen, migration 3 (`groups.created_at`), rewritten `groups.ts` (one session per group per day, future reconciliation, archive hiding, past-date guard, 28-day generator), `sessions.cancelDay`, `students.moveGroup`. Evidence: `docs/review/EVIDENCE/T-101.md`; design review in `docs/review/VISUAL_LOG.md` (self-review, C-011).
- Defects F-01, F-02. Build the missing UI (admin only, permission `settings.manage`): on the Groups screen header add «مجموعة جديدة» and «إدارة المجموعات»; the manager is a side panel/dialog listing groups (name, grade chip, days, time in ص/م, capacity, students count) with edit and archive actions. Form fields: name, grade, 7 weekday chips (Saturday–Friday labels in Arabic), start/end time (12h ص/م pickers), capacity; Arabic error messages for GROUP_TIME_CONFLICT (name the conflicting group), invalid time range, capacity below current students.
- Wire the Session panel «الإعدادات» tab: admin can edit the group template from it (opens the same form), others see read-only data. Wire `groups.get` where needed. Settings → Groups tab links to the manager and adds «إضافة يوم خاص» (extra session) and «إلغاء يوم» (cancel all sessions of a date with reason) as the spec lists.
- Backend fixes in `groups.ts`: (a) on update of days/start/end, reconcile FUTURE `upcoming` sessions of that group that have no attendance: cancel or remove those that no longer match and generate the new ones, inside the same transaction with a log row; sessions with attendance or already started are never touched; never create a second session for the same group and date because the unique key includes start_time. (b) archiving a group hides its upcoming sessions from every list (and cancels empty upcoming ones), keeps history, and keeps students assigned until transferred; prevent assigning new students to an archived group. (c) `ensureSessionsForDate` must not generate sessions for dates before the group's creation date or before today (past dates only show what really happened). (d) a daily/startup generator keeps 28 days ahead filled (not only on create/update).
- Student assignment: StudentForm and a bulk «نقل طلاب إلى مجموعة» action in the Students screen (select rows → choose group) with capacity warning (admin override) and history preserved.
- Tests: integration for each backend rule above (time change, day removal, archive, past dates, off-days, conflict detection with overlap and edge touching times); component tests for the form; e2e in `e2e/fresh/` creating, editing and archiving groups and seeing the Groups screen update; visual check against s04 for the new controls.

### T-102 — Grades and prices management
- Pts: 5 | Gate: G5 | Deps: T-100 | Spec: 5.4, 7, 8.13 | Image: s13
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Delivered 2026-11-16: Settings → التحصيل والإعفاء → «الصفوف والأسعار» table + inline add/edit form (name, short name, both prices, sort, activate/deactivate), `grades.list` returns students/groups counts, `grades.create|update` receive the active billing mode from settings, `INVALID_PRICE` for the active mode, `GRADE_IN_USE` guard, dynamic billing-mode explanation, Arabic errors. Evidence: `docs/review/EVIDENCE/T-102.md`.
- Defect F-03. Admin UI (Settings → التحصيل والإعفاء, section «الصفوف والأسعار»; amounts only for money_view): list, add, rename, short name, subscription price, per-session price, sort order, activate/deactivate. Prices apply to future payments only (existing payments keep their snapshot) with a clear notice.
- Rules: cannot deactivate a grade that still has active students or groups (message lists counts); price validation (integer EGP/piasters, >0 for the active billing mode); every change logged with before/after; changing the billing system explains the effect.
- Tests: service and component tests; e2e on the empty profile: add a grade, set prices, create student, pay and see the new amount.

### T-103 — Attendance edit mode and archive actions
- Pts: 8 | Gate: G5 | Deps: T-101 | Spec: 5.5, 5.6, 8.5, 8.6 | Image: s05, s06
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Delivered 2026-11-17: edit mode on finished sessions in both the Attendance screen (automatic, gated by `attendance.edit_after_end`) and the Archive (toggle), with the «وضع التعديل — جميع التعديلات مسجلة» banner; shared dialogs for add registration (present/makeup, search by code or name), change status (present/absent/late) and cancel registration (admin, mandatory reason); per-row ⋮ menu; cancelled rows struck through with who/when/why and the student returns to «لم يسجل»; auto-generated absences converted in place; every edit logged and surfaced in «سجل التعديلات» plus the orange day dot. Evidence: `docs/review/EVIDENCE/T-103.md`.
- Defect F-04. Today the Archive buttons «تعديل الحضور» and «إضافة تسجيل» only show a toast telling the user to use the Attendance screen, while the Attendance screen disables finished sessions: there is no way to edit a finished session, add a missing registration, change a status, or cancel a registration (`attendance.update/add/cancel` have no caller).
- Implement per spec: finished sessions open in Edit Mode (banner «وضع التعديل — جميع التعديلات مسجلة») from both the Archive session table and the Attendance screen. Actions: add registration (present or makeup, with student search by code/name), change status present↔absent (↔late when enabled), **cancel registration** (admin only, mandatory reason; row shown struck-through with who/when/why) replacing any «حذف» wording, per-row ⋮ menu, bulk none. Permission `attendance.editAfterEnd` for secretaries (default on, revocable) and cancel for admin only; every edit logged with before/after and shown in «سجل التعديلات» and the orange day dot.
- Counters and summaries recompute after each edit; absences auto-generated at end are editable; cancelled registrations return the student to «لم يسجل».
- Tests: services for each edit, permission denial for secretary cancel, reason required, counters; e2e on a finished session from the empty-profile journey; visual check s06.

### T-104 — Exemptions (admin)
- Pts: 5 | Gate: G5 | Deps: T-102 | Spec: 5.3, 8.3, 8.13 | Image: s03, s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Delivered 2026-11-17: `ExemptionDialog` (type limited by `collection.exemptionType`, percent, Arabic month selects, optional end month, mandatory reason), «إعفاء» button and «الإعفاءات» card with reason-required cancel in the student panel, purple exempt banner and disabled pay button, `subscriptionCharges()` as the single source of truth for discounted months used by the service and both pay UIs, typed `Exemption[]` list, `exemptions.list` moved to `exemptions.manage` so secretaries can never see exemptions. Evidence: `docs/review/EVIDENCE/T-104.md`.
- Defect F-05. Build the UI for `exemptions.create/list/cancel`: in the student panel (Payments tab, admin only) «إعفاء» with type full/percent, from month, optional to month, mandatory reason; list of exemptions with end/cancel action (reason). Respect settings `collection.exemptionEnabled` and `exemptionType` (T-107).
- Secretary: never sees exemptions anywhere; an exempt student shows as «مدفوع». Admin sees «معفي» chip in the students table, collection card (purple) and filters; percent exemptions reduce the amount shown in the pay dialog.
- Tests: payment-status function with exemptions (already unit-tested) plus service/IPC redaction test, component test, e2e as admin and as secretary.

### T-105 — Remaining admin lists and actions
- Pts: 3 | Gate: G5 | Deps: T-100 | Spec: 8.8, 8.9, 8.3, 8.13 | Image: s08, s09, s03
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Delivered 2026-11-18: «إدارة الأنواع» SidePanel in Expenses (add, inline rename, reorder, activate/deactivate, `expense_categories.sort` via migration 4, before/after log), handout category toggle with cascade, student pause/resume from the ⋮ menu and the student panel with a mandatory reason (`REASON_REQUIRED`, `ALREADY_ACTIVE`/`ALREADY_PAUSED`), «النسخ المحفوظة» panel with destructive confirmation and a `LAST_BACKUP` guard, `exams.get` header refresh and `exams.studentHistory` in the panel. `createBackup` now de-duplicates same-second file names (B-015). Reachability contract green with 0 unreachable channels. Evidence: `docs/review/EVIDENCE/T-105.md`.
- Defect F-06. Wire: expense categories management (add, rename, activate/deactivate, sort) in the Expenses screen for admin; handout categories activation toggle with cascade to their handouts (`handouts.setCategoryActive`); student pause/resume (`students.setStatus`) in the student panel and the ⋮ menu with reason; backup delete (admin, confirmation, never the last valid backup).
- Each has permission checks, logs and a test. After this task `reachability.contract.test.ts` must list only justified internal channels.

### T-106 — Handout reservation modes
- Pts: 5 | Gate: G5 | Deps: T-105 | Spec: 5.4, 8.9 | Image: s09
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Delivered 2026-11-19: `collection.reservationMode` (none | deposit | full) enforced in the service: none records an intention with no money, deposit collects a percent or fixed deposit (`handouts.depositType|depositPercent|depositFixedCents`, `INVALID_DEPOSIT` when not strictly partial) as a real handout payment, full reserves only by collecting the whole price. `payHandout` settles the remaining balance and rejects overpayment; delivery requires a zero balance when `handouts.blockDeliveryWithoutPayment` is on; delivery is terminal while a debt can still be collected. New `handouts.cancel` (admin, mandatory reason) cancels the deposit payment through `cancelPayment`, so it leaves revenue. New `handouts.mode` / `handouts.state` redact every money field without `money_view`. Settings → المذكرات gained the deposit controls and the dialog shows the deposit, the remaining balance and the cancel action. Evidence: `docs/review/EVIDENCE/T-106.md`; 18 service cases + 1 IPC redaction case; `journey.spec.ts` step 19.
- Defect F-07 (previous G-01). Implement `collection.reservationMode` none | deposit | full in the handouts service and dialogs: none = reserve with no money; deposit = deposit amount required (setting: percentage or fixed; 0 < deposit < price) recorded as a handout payment and counted as revenue only when collected, remaining balance payable later; full = reservation only with full-price payment. Delivery rule respects partial payments. Cancelling a reserved handout with a deposit cancels its payment with a mandatory reason. Secretary never sees amounts.
- Tests for 3 modes × reserve/pay/deliver/cancel, revenue reconciliation, redaction.

### T-107 — Settings enforcement A: behavior switches
- Pts: 8 | Gate: G5 | Deps: T-104, T-106 | Spec: 5.2, 5.6, 8.5, 8.13 | Image: s13, s05
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Defect F-08. Implement every behavior setting listed in `docs/review/SETTINGS_MATRIX.md` section A with the exact behavior described, enforced in main where it is a rule (not only hidden in the UI), and one ON/OFF test per setting. Sounds: a single `playTone(kind)` gated by system.sounds and attendance.soundsEnabled; remove direct beep calls.
- Delivered 2026-11-23: all 18 section-A switches implemented and each has an automated ON/OFF case (`docs/review/EVIDENCE/T-107.md`). Main-enforced: late/makeup/outside-group/block-late-payment, exemption enable/type, after-hours write gate with a 15-minute admin unlock, receipt gate. UI-enforced: keypad/barcode/quick-pay/sounds/hints/reduce-motion/live-alerts/instant-refresh/confirm-sensitive. `src/lib/sound.ts` deleted in favour of one `playTone`. `system.instantRefresh` drives a global `dataVersion`; `system.confirmSensitive` skips only plain confirmations (session-end popup is the confirmation). Tests: 6 attendance cases, 3 exemption cases, 1 receipt case, 2 IPC cases, 1 auth unlock case, plus `settings.test.ts`, `api.test.ts`, `PageHeader.test.tsx`, `AppShell.test.tsx`, `AttendanceScreen.test.tsx`, `big-code-input.test.tsx`. Fresh e2e 2/2, attendance visual 5.93 %.

### T-108 — Settings enforcement B and locked settings
- Pts: 8 | Gate: G5 | Deps: T-107 | Spec: 5.9, 8.13, 8.15, 8.12 | Image: s13, s15, s12
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Defect F-08, F-13. Implement section B of the matrix (timezone, date/time formats, code digits display, green score threshold, school year in headers, real logo upload used on printed cards and report headers) and lock/remove section C items. Add `settings.contract.test.ts`: every registry key is read by non-settings code or listed in `LOCKED_SETTINGS` with a reason. Fake-clock tests for timezone and month rollover.
- Delivered 2026-11-24: `general.timezone` is the single “now/today” source (`zonedNow` → `SettingsService`, `deps.now`, startup session/backup paths); `dateFormat`/`timeFormat` reach lists, receipts and exports; `formatCode` applies `codeDigits` across 15 screens/dialogs while barcode and search keep the real number; `scoreChipColor` reads `greenAtLeastPct` and `passPercent`; `center.schoolYear` and the uploaded logo appear in receipt and export headers and on printed barcode cards. Five section-C keys are locked in `LOCKED_SETTINGS` with reasons and refused by `update()`. New tests: `settings.contract.test.ts` (3), `logo.test.ts` (5), `timezone.test.ts` (6), `time.formats.test.ts` (4), 2 locked-key integration cases. `npm run verify` PASS (119 unit / 231 int), fresh e2e 2/2, settings visual 5.08 %. Evidence: `docs/review/EVIDENCE/T-108.md`.

### T-109 — Integrity protection
- Pts: 5 | Gate: G5 | Deps: T-077 | Spec: 4.2, 4.3 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Defect F-09. Enable embedded ASAR integrity validation (fuse + builder digest), keep only-load-app-from-asar; add a build-time SHA-256 manifest of critical files (main bundle, preload, license verifier, public key) verified at startup with a clear Arabic failure screen; tamper tests against `release/win-unpacked` (modified app.asar, public key, preload). Record in CHECKLISTS §4.
- Delivered 2026-11-24: `enableEmbeddedAsarIntegrityValidation` + `onlyLoadAppFromAsar` fuses; `scripts/make-integrity.mjs` writes `out/main/integrity.json` (SHA-256 of main bundle, preload, renderer entry and the license public key fingerprint) as part of `npm run package`; packaged startup verifies it before the profile/database opens and shows a self-contained Arabic failure screen. Tamper script flips a byte in `app.asar` (refused by Electron's asar integrity, no database) and installs an unpacked `resources/app` (never runs). `integrity.test.ts` covers hash/key/missing/corrupt paths (7 cases), packaged smoke `PACKAGED_SMOKE_OK`, fresh e2e 2/2. Evidence: `docs/review/EVIDENCE/T-109.md`. Limitation recorded: the manifest is a build-consistency check, not a signature (DECISIONS C-027).

### T-110 — License key rotation and secret hygiene
- Pts: 3 | Gate: G5 | Deps: T-109 | Spec: 9.3 | Image: keygen
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Defect F-10 (release blocker). Provide `scripts/rotate-license-key.mjs` and `docs/RELEASE_KEY_ROTATION.md`: generate the production Ed25519 pair offline OUTSIDE the repo, write only the new public key into `electron/main/license/publicKey.ts`, rebuild both installers, fail release builds that embed the development public key fingerprint. Remove the development private key file and every occurrence of its passphrase from the tree (docs, scripts, tests generate a throw-away key at test time), add `scripts/scan-secrets.mjs` to `verify`, document that already-distributed builds require rotation. The agent never creates or stores the production private key.
- Delivered 2026-11-24: the development private key was removed from git and disk (`tools/keygen/keys/` gitignored) and the old passphrase no longer appears in any tracked file. The keygen creates/imports an encrypted key per machine and no longer bundles a key (`extraResources` dropped); `scripts/lib/key-file.ts` is shared by the offline scripts and compatibility-tested against the keygen crypto. `rotate-license-key.mjs` (operator-only, refuses repo paths/overwrites, `--dry-run`) and `docs/RELEASE_KEY_ROTATION.md` are in place, and `package:release` refuses the development public key (`check-release-key.mjs` exits 1 today). `scan-secrets.mjs` runs first in `npm run verify` and reports 330 tracked files clean. No production key was created or stored. Verification: `npm run verify` PASS (127 unit / 231 int), keygen smoke PASS with a throwaway key, keygen installer built without a `keys/` folder. Evidence: `docs/review/EVIDENCE/T-110.md`.

### T-111 — Analytics background refresh
- Pts: 3 | Gate: G5 | Deps: T-103 | Spec: 5.8, 9.1 | Image: s11
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Defect F-11. Debounced incremental refresh of analytics tables a few seconds after attendance/payment/exam/session-end/edit changes (including T-103 edits), full recompute still available; consistency test against the live domain functions after random write sequences; budgets incremental < 300 ms, full < 20 s.
- Delivered 2026-11-24: `AnalyticsRefreshScheduler` merges writes into one run after 3 s, and `resolveAnalyticsScope` maps successful write channels to the affected students (code lookup, attendance row, session roster, explicit ids) or falls back to a full recompute when the scope is unknown. `refreshAnalytics` recomputes those students plus their groups in one transaction and shares `groupRows` with the live screen; the registry notifies through `afterWrite` only on successful writes and the quit path flushes. `performance.data.analytics` + the Performance header now show «تحديث تلقائي للتحليلات» so the refresh is visible. 8-case `analyticsRefresh.int.test.ts` (scope, debounce, flush, failure isolation, 40-write consistency against `performanceData`); perf budgets incremental 103 ms (<300) and full 343 ms (<20 s) on 5k/100k/30k; fresh e2e 2/2 with the new Performance step. Evidence: `docs/review/EVIDENCE/T-111.md`; FVM J11-03 PASS.

### T-066 — Excel import of students (REOPENED)
- Pts: 3 | Gate: G5 | Deps: T-025, T-111 | Spec: 8.3, DECISIONS D-003 | Image: s03
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Defect F-12. xlsx/csv upload, column mapping, preview with per-row errors, duplicate name+phone detection, group/grade matching by name, atomic import with one log row, template download, row limit 5,000, phone redaction respected. Enable the menu item; close deviation DV-006.
- Delivered 2026-11-25: `studentImport.ts` parses xlsx (ExcelJS) and CSV in the main process, suggests an Arabic column mapping, validates every row (name/phone/grade/group/date/duplicates/capacity) with a 5,000-row and 10 MB limit, and commits all-or-nothing with one `students.import` log row while continuing the code sequence. The students menu item now opens `StudentImportDialog` (mapping, row-level Arabic errors, counts, template download); phones are hidden in the preview without `phone_view`. 18 new integration tests (13 service, 5 IPC) and a fresh-profile e2e step that imports a CSV, sees both students and registers the imported code in the finished session. Evidence: `docs/review/EVIDENCE/T-066.md`; FVM J3-07 PASS; DEVIATIONS DV-006 FIXED.

### T-113 — Student photo (file and camera)
- Pts: 3 | Gate: G5 | Deps: T-101 | Spec: 8.3 | Image: s03, s05
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Defect F-14. Upload from file and camera capture in the student form; validate type/size (≤2 MB), downscale to 512 px, store in the profile folder (not the DB), show in cards/panels/attendance card with initials fallback, include in backups or document exclusion; path-safety tests; clear Arabic camera-permission messages.
- Delivered 2026-11-25: `studentPhotos.ts` rejects anything that is not PNG/JPEG/WebP under 2 MB, stores only generated names under `<userData>/student-photos` and refuses traversal, absolute paths and symlinks; `photoImage.ts` decodes and downscales with Electron's bundled `nativeImage` (long edge 512 px) in main. `students.photoStage` returns the stored name plus a preview data URL, `students.photo` returns a data URL by id, and create/update take `photoFileName`/`removePhoto` (never a path) while deleting the replaced file. `StudentAvatar` renders the photo with the initials fallback on the students table, the side panel and the attendance card; `StudentForm` offers file upload and camera capture with Arabic permission messages and keeps the initials avatar when the camera is denied. Photos are documented as outside the database snapshot. 8 service tests (magic bytes, 2 MB, 512 px, traversal/absolute/`photo-..`, symlink, removal), 5 IPC tests (stage, attach, replace/remove, path refusal, orphan cleanup, attendance card) and a fresh-profile e2e step that uploads a 600×400 PNG and asserts the stored image is ≤512 px on the list, panel and attendance card. Evidence: `docs/review/EVIDENCE/T-113.md`; FVM J3-08 PASS; DEVIATIONS DV-007 FIXED; decision C-033.

### T-114 — Settings import/export and change-log card
- Pts: 3 | Gate: G5 | Deps: T-108 | Spec: 8.13 | Image: s13
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Defect F-15. «تصدير الإعدادات»/«استيراد الإعدادات» (JSON, schema-validated, preview diff, admin password, secrets excluded, logged) and the «تطبيق التغييرات» card with last change and «عرض سجل التغييرات».
- Delivered 2026-11-25: `settingsTransfer.ts` exports every transferable setting in registry order and excludes locked decisions and profile-bound keys (logo file, backup folder/last run); the settings table holds no licence, recovery key or password/PIN material, so the file carries none. Import reads the picked file's bytes in the renderer, validates base64 → main (format, version 1, registered keys, every value against its schema, no locked/excluded keys, all-or-nothing), returns a before/after diff without writing, and applies the whole file in one transaction after the admin password, writing a single `settings.import` row (per-key `settings.update` rows are suppressed for this path). Export writes `nasaq-settings-<stamp>.json` into the profile exports folder. The Settings screen gains a «تطبيق التغييرات» card with the last change, its user and time, «تصدير الإعدادات»/«استيراد الإعدادات» and «عرض سجل التغييرات» (a readable settings log popup), plus an import dialog with the diff table and password field. 6 service tests (export contents, round trip, preview no-write, invalid/unknown/locked/profile-bound/version rejection, all-or-nothing, no-op) and 5 IPC tests (file write, preview, password gate, forbidden secretary, cross-install file) and a fresh-profile e2e step that exports a file, imports another installation's settings, sees the diff, applies with the password and finds one import row in the change log. Evidence: `docs/review/EVIDENCE/T-114.md`; FVM J13-03 PASS; decision C-034.

### T-115 — Attendance and archive UI details
- Pts: 3 | Gate: G5 | Deps: T-103 | Spec: 5.6, 8.5, 8.6 | Image: s05, s06
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Defects F-16..F-18. (a) Makeup registration offers an optional «ربط بحصة غياب» chooser (service already supports makesUpSessionId). (b) Attendance student panel shows the «حالة الطالب في هذه الحصة» chip. (c) Archive day dots: green with sessions, faded grey none, orange edits after end, document icon notes — verify each and fix.
- Delivered 2026-11-25: `listMakeupCandidates` returns a student's active, unlinked absences newest first and the new `attendance.makeupOptions` channel exposes it under `page.attendance`; the outside-group warning card now offers «ربط بحصة غياب سابقة (اختياري)» and sends `makesUpSessionId` with the makeup registration, while the link stays optional when no absence exists. `StudentPanel` accepts a `contextChip` and the attendance screen passes «حالة الطالب في هذه الحصة» (حضر / غائب / متأخر / تعويض / لم يسجل), updated after each registration. Archive: `archiveDays` now returns every day of the month up to today (grey «0 حصص» days), counts only post-end edits (`attendance.update/add/cancel`, `sessions.edit*`) so ordinary registration stays green, drops the old red absence dot in favour of the spec's green/grey/orange, and exposes `hasNotes` (cancelled registration or linked makeup) with a document icon. 2 new attendance service tests (candidates ordering/link/cancel), 2 IPC tests (options, cross-student link refusal, permission), 2 archive tests (green vs edited, notes, grey/future days), 2 component tests (chooser sends the link; optional without candidates) and journey assertions for the panel chip, grey day, orange edited day and notes icon. Evidence: `docs/review/EVIDENCE/T-115.md`; FVM J4-04 and J9-01 PASS; decision C-035.

### T-116 — Feature verification matrix on an empty profile
- Pts: 8 | Gate: G5 | Deps: T-101, T-102, T-103, T-104, T-105, T-106, T-107, T-108, T-111, T-066, T-113, T-114, T-115 | Spec: all | Image: all
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Result: `docs/review/FVM.md` filled for all 87 rows on 2026-11-25 — 84 PASS, 3 ACCEPTED (J10-03 printed-card decoding on owner hardware; J17-01 offline keygen window under the release key; J18-01 visual scoring owned by T-117/T-118). New `e2e/fresh/matrix.spec.ts` (5 tests) covers exams create/entry/validation, special day + cancelled day, collection wrong-grade/paid-month, restart/login guard and F2/F3/F4/Ctrl+K/Esc; the fresh journey, groups and first-run specs were re-run. One flaky attendance-add race in the journey was made deterministic; no product bug found (BUGS.md unchanged). `npm run verify` green (24/137 unit, 29/282 integration); fresh e2e 7/7. Evidence: `docs/review/EVIDENCE/T-116.md`; decision C-036.
- This task existed because earlier verification used seeded data and service-level tests only.

### T-117 — Independent review, coverage, per-axis visual scores
- Pts: 5 | Gate: G5 | Deps: T-116 | Spec: docs/review/CHECKLISTS.md | Image: all
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Defect F-19. Fresh independent reviewer/design-checker pass over the full code and all screens (new Groups manager, grades, exemptions, edit mode included): findings in `docs/review/REVIEW_2.md`, per-axis visual table in VISUAL_LOG.md, coverage reports with the matching coverage provider (≥85% on domain and services), `test:coverage` in CI. Fix all HIGH/MEDIUM findings; close DV-014 with this evidence.
- Result 2026-11-26: coverage is measured with `@vitest/coverage-v8@5.1.0` (`npm run test:coverage`, also in CI): domain 89.05% lines / 86.17% functions, services 87.84% / 86.36%, all measured 87.96% / 86.33%; statements 83.66% and branches 72.96% are reported as debt. `REVIEW_2.md` records 9 findings — no HIGH; four MEDIUM fixed: dark captures were light (theme applied before login and failed), 125/150% captures never changed the CSS viewport, and Attendance/Collection keypads plus the Barcode card grid clipped at 150% (now stack below 1280 px). All 16 screens and 6 Phase-7 surfaces were re-captured in light/dark/125%/150% and scored ≥4 per axis, average ≥4.3; light ratios 3.93–11.09% all PASS. DV-014 closed as ACCEPTED (no independent subagent exists, C-011); decision C-037.

### T-118 — Visual guard tightening
- Pts: 3 | Gate: G5 | Deps: T-117 | Spec: docs/design/VISUAL_QA.md | Image: all
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Lower the pixel-mismatch guard from 12% to 8% (per-screen documented exceptions only; investigate barcode at 11.03%); automated overflow/clipping detection at 125% and 150% scaling; approved screenshots baseline.
- Result 2026-11-26: default guard is 8% (`scripts/visual-thresholds.json`) and `npm run visual` exits 1 above it; only barcode keeps a documented 12% exception after investigation showed the diff is the accepted persistent sidebar (DV-002) plus demo data. All other screens are 3.74–7.99%. `--scale=1.25|1.5` now scans for document/viewport/ancestor clipping and writes `overflow-125/150.json` — 0 issues on this tree; the Settings native time input that clipped "10:00 PM" was replaced with the Arabic `TimeField`. 16 approved captures (2% tolerance) are committed under `e2e/visual/__approved__/`; `visual:approve`/`visual:check` are wired into CI. Guard-failure test: forcing the limit to 0 made `visual -- login` exit 1. Decision C-038; evidence `docs/review/EVIDENCE/T-118.md`.

### T-119 — Hygiene and documentation corrections
- Pts: 2 | Gate: G5 | Deps: T-077 | Spec: DECISIONS | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Move `@zxing/library` to devDependencies; document the real license key length (172 characters) and payload layout in SPEC §9.3/DECISIONS; separate id prefixes (`DV-xxx` for deviations vs `D-xxx` for decisions) with all cross-references updated; refresh DEPENDENCIES.md.
- Result 2026-11-26: `@zxing/library` (only imported by `electron/main/domain/barcode.test.ts`) moved to devDependencies; the lockfile entry is now `dev: true`. C-039 and the layout comment in `shared/licenseFormat.ts` record the measured wire format: 23-byte payload + 64-byte Ed25519 signature = 87 bytes → 140 Base32 chars in 28 groups → **172 characters** with `NSQ1-`; 4 new unit tests assert length, round trip, messy input and wrong-length rejection (SPEC §9.3's 130–150 range is superseded by the decision; the spec file itself is not edited per AGENTS §13). All 20 deviations renamed `DV-001..DV-020`; `D-xxx` now means decision only, and refs in docs/evidence/CI scripts were updated. DEPENDENCIES.md lists 11 runtime + 24 dev dependencies with installed versions and licenses. `npm run verify` green (25 files / 141 unit, 29 / 282 integration). Evidence `docs/review/EVIDENCE/T-119.md`.

### T-120 — Fresh re-verification and handoff v2
- Pts: 3 | Gate: G5 | Deps: T-116, T-117, T-118, T-119, T-109, T-110 | Spec: all | Image: all
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- Re-run everything on the final commit and keep raw transcripts in `docs/review/EVIDENCE/` (verify, coverage, e2e incl. fresh journey, FVM, perf, disaster, soak, visual, packaged smoke, keygen smoke). Rebuild both installers (release build must pass the dev-key check), refresh hashes, regenerate TRACE rows for Phase 7, close DV-006, DV-007, DV-014, DV-017 with evidence, run `node scripts/gate.mjs G5`, tag `v1.1.0`, produce handoff v2 stating exactly what was re-run and when.
- Result 2026-11-26: all suites re-run on the tagged tree and stored in `docs/review/EVIDENCE/T-120/` — verify exit 0 (141 unit / 282 integration), coverage 87.96% lines / 86.33% functions, fresh e2e 7/7, perf 7/7, disaster 3/3, soak 28 days with 192 sessions and 1 restart, visual 3.74–7.99% (barcode 11.09% under its 12% exception), 0 clipping issues at 125/150%, approved baseline 16/16, packaged smoke OK on `Nasaq-Center-1.1.0-Setup.exe`, keygen smoke 172-char key, and `package:release` still refusing the development key. Two defects the re-run exposed were fixed first: B-018 (soak restart pinned to a day that was the weekly off day) and B-019 (hardcoded schema assertion plus a restart that left the analytics scheduler on the closed connection). `TRACE.md` gained the Phase 7 table, DV-006/DV-007/DV-014/DV-017 are closed (no OPEN rows), `RELEASE_NOTES.md` rewritten for 1.1.0 with hashes, decision C-040, handoff `docs/review/HANDOFF_V2.md`, version 1.1.0, gate G5 exit 0, tag `v1.1.0`.

## PHASE 8 — Repair 2

Added by T-143 (Phase 9) from `docs/review/REPAIR_PHASE8.md` §6: these tasks were implemented and verified in the 1.3.0 session but had never been written here (REPAIR_PHASE9 §4 process gap).

### T-130 — Sessions and makeup integrity (N-01, N-02)
- Pts: 8 | Gate: G5 | Deps: T-120 | Spec: 5.6, 8.4, 8.6 | Image: s04, s05, s06
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- N-01: a cancelled auto-generated session (and a cancelled whole day) keeps its (group, date) slot, so generation never recreates it; manual extra sessions remain possible. N-02: `makes_up_session_id` stores the SESSION the student missed (migration converts old attendance ids), and the absence is found by (session_id, student_id).
- Delivered 2026-11-29 with the 1.3.0 repair set; evidence `docs/review/EVIDENCE/T-130.md` (`groups.int.test.ts`, `attendance.int.test.ts` and the migration conversion), re-run by T-144.

### T-131 — Payment integrity (N-03, N-04, N-05, N-10)
- Pts: 8 | Gate: G5 | Deps: T-130 | Spec: 5.2-5.5, 8.7 | Image: s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- N-03: per-session payments apply percent and full exemptions, so the recorded amount equals the shown one. N-04: paying an already-paid month returns `ALREADY_PAID` unless the explicit `advance` flag is sent; a `requestId` makes a double Enter/click idempotent; the button is disabled while a request is in flight. N-05: cancellation is receipt-level with one mandatory reason, a custom total is distributed across the months, a zero custom amount needs a note, receipt numbering happens inside the transaction.
- Delivered 2026-11-29; evidence `docs/review/EVIDENCE/T-131.md`; the multi-month + idempotency holes found by the Phase 9 review are T-140.

### T-132 — New-student status and first payment (N-11, N-12, N-13, N-14)
- Pts: 5 | Gate: G5 | Deps: T-131 | Spec: 5.2, 8.3, 8.7 | Image: s03, s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Decisions 1-4 of REPAIR_PHASE8 §4 applied in `getPaymentStatus` (`stateForSecretary` includes `not_due`), `registerSubscriptionPayment` (a `not_due` student can pay the start month) and every screen/report that shows the state. Boundary tests with a fixed clock, a contract test that no screen shows «مدفوع» without an active payment, and empty-profile e2e for days 10/20.
- Delivered 2026-11-29; evidence `docs/review/EVIDENCE/T-132.md`.

### T-133 — First-month proration, admin controlled (N-15)
- Pts: 8 | Gate: G5 | Deps: T-132 | Spec: 5.2, 5.4, 8.3, 8.7, 8.13 | Image: s03, s07, s13
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- Settings `collection.lateJoinMode`, `prorateMethod`, `fullMonthUntilDay`, `nextMonthAfterDay`, `prorateRounding`; one pure function `firstMonthCharge(...)` used by status, the pay dialog, the student form preview and the receipt; student fields frozen at registration; payment fields `list_price_cents`, `ratio_bp`, `is_prorated`; the receipt line «اشتراك جزئي — من d1 إلى d2 (50%)»; the exemption applies after proration; admin only.
- Delivered 2026-11-29; evidence `docs/review/EVIDENCE/T-133.md`. Rounding of a FULL month was still wrong — fixed by T-140 (B-E).

### T-134 — Arrears and restore student (N-06, N-07)
- Pts: 5 | Gate: G5 | Deps: T-131 | Spec: 5.2, 8.3, 8.7 | Image: s03, s07
- Status: DONE
- Stages: L=1 D=1 T=1 R=1
- N-06: the count of unpaid past months is shown in collection and the student panel and can be collected (`collection.allowArrears`, default ON); the status function stays current-month based. N-07: «استعادة الطالب» (admin, reason) returns an archived student to active with the same code and no group, and logs it.
- Delivered 2026-11-29; evidence `docs/review/EVIDENCE/T-134.md`.

### T-135 — Time bucketing and roster at session end (N-08, N-09)
- Pts: 5 | Gate: G5 | Deps: T-130 | Spec: 5.9, 9.1 | Image: —
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- N-08: one local timestamp format for all tables and one local-date bucketing function for dashboard, reports, analytics, the payments log and the archive; old rows migrated. N-09: archived/paused students are excluded from the absences generated at session end.
- Delivered 2026-11-29; evidence `docs/review/EVIDENCE/T-135.md`. The migration used the OS `localtime` and forced `attendance.allowLate`, and the suites were never run under a second TZ — fixed by T-142 (B-F, B-H).

### T-136 — Verification and handoff v3
- Pts: 5 | Gate: G5 | Deps: T-130, T-131, T-132, T-133, T-134, T-135 | Spec: all | Image: all
- Status: DONE
- Stages: L=1 D=- T=1 R=1
- FVM rows of REPAIR_PHASE8 §7 were added and run; verify, coverage, fresh e2e, soak, disaster and the affected FVM rows were re-run on the final commit; raw transcripts in `docs/review/EVIDENCE/`; installers rebuilt.
- Delivered 2026-11-29: `npm run verify` green (161 unit / 318 integration), persona runs `artifacts/persona/phase19*.log` (24/24, 8/8, 12/12), installers `release/Nasaq-Center-1.3.0-Setup.exe` and `release-keygen/Nasaq-Keygen-1.3.0-Setup.exe`, packaged smoke `PACKAGED_SMOKE_OK`, `docs/releases/1.3.0.md`, snapshot `snapshots/Nasaq-Center-1.3.0-2026-11-29-0737.zip`. **Gap:** a separate handoff v3 file was never written; T-144's handoff v4 records the 1.3.0 runs, so R=1 here rests on that record and on the evidence listed (see REPAIR_PHASE9 §4).

## PHASE 9 — Repair 3

Copied from `docs/review/REPAIR_PHASE9.md` §5 (independent review of 1.3.0). Defects B-A..B-H. Order is fixed by `NEXT.md` «Mandatory order» (AGENTS.md §15).

### T-140 — Multi-month payments, idempotency and price snapshot (B-A, B-C, B-D, B-E)
- Pts: 8 | Gate: G5 | Deps: T-136 | Spec: 5.2-5.5, 8.7 | Image: s07
- Status: DONE (2026-12-01)
- Stages: L=2 D=2 T=5 R=5
- B-A (P1, test first, show it failing): a migration drops `ux_payments_request` and creates `payment_requests(request_id TEXT PRIMARY KEY, receipt_no INTEGER NOT NULL, created_at TEXT NOT NULL)`, written ONCE per receipt inside the payment transaction; `replayRequest` reads it and returns the same receipt for the same id. Tests go through the real path (every call carries a requestId): months=3; arrears + the current month in one payment; 3 months with a custom total; replay of the same id returns the same receipt without new rows; per-session payment with a requestId; an e2e on an empty profile that pays 2 months from the payment dialog.
- Fix the `pay()` test helper to send a unique requestId by default so no future multi-row path can hide.
- B-C: re-read the month's recorded total inside the transaction and refuse a total above the month price; add a DB-level safety net (trigger) rejecting an active subscription row set whose sum exceeds the recorded list×ratio price unless `is_custom`; add an invariant test over the whole database.
- B-D: a month is covered when the SUM of its active rows reaches the largest recorded `list_price_cents × ratio_bp` among its rows; test two partial payments and then a price rise.
- B-E: a full first month is charged at the list price without rounding; rounding applies to prorated amounts only; test with a price of 12,550 piasters.
- Re-run FVM rows J5-02, J5-03, J5-06, K-04, K-05, K-09 and add K-15..K-17.
- Evidence: `docs/review/EVIDENCE/T-140.md`; `payments.int.test.ts`, `migrations.int.test.ts`, `firstMonth.test.ts`; e2e step 21b (`artifacts/e2e-fresh-phase9.log`); K rows in `FVM.md` section K.

### T-141 — Permanent delete privacy and cancelled-session reopen (B-B, B-G)
- Pts: 5 | Gate: G5 | Deps: T-140 | Spec: 5.5, 8.4, 8.3 | Image: s03, s04
- Status: DONE (2026-12-01)
- Stages: L=2 D=2 T=4 R=4
- B-B: stop writing the student's name in the delete log (code, grade id and counts only); scrub name and phone from every earlier log row of that student (`entity='students'` and entity_id, and any `details_json` carrying them) in the same transaction; add a test that searches the whole database file text (logs, notes, exports) for the deleted name and phone and finds none. Record the decision and the deviation from «no hard deletes» in `DECISIONS.md` and `DEVIATIONS.md`.
- B-G: «إعادة فتح الحصة» (admin, mandatory reason, logged) for a cancelled session: returns to «لم تبدأ» when no other active session of the group exists on that date, otherwise refuses with a clear Arabic message; button in the session panel; test with N-01's regeneration scenario (cancel → reopen → list three times → exactly one session).
- Evidence: `docs/review/EVIDENCE/T-141.md`; `students.int.test.ts`, `sessions.int.test.ts`; `phase20-persona.log` sections P20.4/P20.10; FVM K-18/K-19.

### T-142 — Migration safety and time-zone tests (B-F, B-H)
- Pts: 5 | Gate: G5 | Deps: T-140 | Spec: 5.9, 9.1 | Image: —
- Status: DONE (2026-12-01)
- Stages: L=2 D=- T=3 R=3
- B-F: migration 6 must not override an explicit admin choice (insert only when the key is absent); migration 5 must convert old UTC timestamps using the center time zone stored in settings (or skip rows whose format cannot be proven), never the OS `localtime`; take an automatic backup before applying pending migrations on an existing database; migration tests on legacy fixtures built under TZ=UTC and TZ=Africa/Cairo.
- B-H: run the whole unit and integration suites under both `TZ=Africa/Cairo` and `TZ=UTC` (npm scripts and CI); add tests where a payment at 00:30 local lands on the local day and, on the 1st, in the local month, in dashboard, reports, the payments log and the archive.
- Evidence: `docs/review/EVIDENCE/T-142.md`; `migrations.int.test.ts`, `repairs.int.test.ts`; `node scripts/run-tz.mjs` 4/4 (`artifacts/tz-phase9.log`); `.github/workflows/ci.yml` `tz` job.

### T-143 — Close the process gaps from Phase 8
- Pts: 3 | Gate: G5 | Deps: T-136 | Spec: docs | Image: —
- Status: DONE (2026-12-01)
- Stages: L=1 D=- T=2 R=2
- Add the Phase 8 tasks (T-130..T-136) to `docs/plan/TASKS.md` with their real status and evidence links; add FVM rows K-01..K-14 (from REPAIR_PHASE8 §7) plus K-15..K-17 and run each on the running app, storing raw transcripts under `docs/review/EVIDENCE/`.
- Record in DECISIONS.md / DEVIATIONS.md every undocumented decision of REPAIR_PHASE9 §4 (permanent delete, daily proration after day 25, removal of the unique month index, forced allowLate migration), and update TRACE.md for N-01..N-15.
- Evidence: `docs/review/EVIDENCE/T-143.md`; `FVM.md` section K (K-01..K-20, 2026-12-01); `TRACE.md` Phase 9 tables; `phase20-persona.log`. Handoff v3 (T-136) was never written — no `HANDOFF_V3.md` exists in the tree; `docs/review/HANDOFF_V4.md` supersedes it and says so.

### T-144 — Verification and handoff v4
- Pts: 3 | Gate: G5 | Deps: T-140, T-141, T-142, T-143 | Spec: all | Image: all
- Status: DONE (2026-12-01)
- Stages: L=0 D=- T=2 R=2
- Re-run verify (both TZ values), the fresh e2e, the packaged smoke, the persona/simulation runs and the affected FVM rows on the final commit; store raw transcripts; rebuild installers; produce handoff v4 stating exactly what was re-run and when.
- Evidence: `docs/review/EVIDENCE/T-144.md`; `docs/review/HANDOFF_V4.md`; `artifacts/verify-phase9-final.log`, `artifacts/tz-phase9-final.log`, `artifacts/e2e-fresh-phase9.log`, `artifacts/package-phase9.log`, `artifacts/smoke-phase9.log`.

