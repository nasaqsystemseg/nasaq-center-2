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

### T-066 — Excel import of students
- Pts: 3 | Gate: G4 | Deps: T-025 | Spec: 8.3, DECISIONS D-003 | Image: s03
- Status: DROPPED
- Stages: L=0 D=0 T=0 R=0
- Upload xlsx/csv, column mapping, preview with row errors, duplicate name+phone detection, atomic import; template download.
- Droppable per MASTER_PLAN §6 (item 1) if the schedule is RED.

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
