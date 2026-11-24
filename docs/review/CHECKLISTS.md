# CHECKLISTS

## 1. Definition of Done (every task)
- [ ] Every acceptance bullet implemented; each maps to a test or a screenshot (R4 trace table in the commit/PR notes or `review/TRACE.md`).
- [ ] UI tasks: visual score ≥4 on every axis and ≥4.3 average (light), plus dark theme, 125%/150% scaling and 1280×720 spot-checked.
- [ ] All non-visible states built: loading, empty, error, no-permission, cancelled/late where relevant.
- [ ] Permissions enforced in main; money/phone redaction verified on raw IPC output.
- [ ] Sensitive operations: confirmation + reason (cancels) + `logs` row inside the same transaction.
- [ ] No hard delete, no payment edit, no duplicated formula (single source of truth used).
- [ ] Unit + integration + e2e for the task pass; domain-logic coverage ≥85%.
- [ ] Keyboard-only operation works; focus returns to the code input; Esc closes panels/popups.
- [ ] `npm run verify` green; `node scripts/progress.mjs` run; TASKS.md stages and status updated; commit made.

## 2. Reviewer checklist (R2) — run via the `reviewer` subagent
1. Any amount, price, total, or phone number that can leave main without the permission? (check handlers and exports, Excel/PDF too)
2. Any write without a transaction or without a `logs` row?
3. Any hard delete or payment edit? Any cancel without mandatory reason or without admin check?
4. Is lateness/absence/risk/score computed anywhere except its single domain function?
5. Are all inputs zod-validated at the IPC boundary; are errors Arabic and user-safe?
6. Race conditions: double submit, double registration, concurrent sessions, stale panel data.
7. Time/date: weekdays, timezone, 12h Arabic format, month boundaries.
8. Arabic: normalization used for search, RTL-safe CSS, Latin digits, no hard-coded weekday names.
9. Performance: unbounded queries, N+1, missing indexes, large renders without virtualization.
10. Tests: boundary cases present, no weakened assertions, regression test for each fixed bug.
Output: findings ranked HIGH / MEDIUM / LOW with file:line and a concrete fix. HIGH and MEDIUM must be fixed before R=1.

## 3. Design review rubric (R3) — scored 1–5 per axis
| Axis | 5 means | 3 means | 1 means |
| --- | --- | --- | --- |
| Layout | Same zones, order, proportions as the image | Same zones, noticeable proportion drift | Different structure |
| Spacing | Paddings/gaps match within ±4px | Several ±8px drifts | Cramped or loose throughout |
| Color | Tokens match image colors, statuses identical | Slight tint differences | Wrong palette or status colors |
| Typography | Sizes/weights/numbers match | Slight size/weight drift | Wrong font behavior, broken digits |
| Details/states | Icons, chips, shadows, radii, rings, sparklines match; all states present | Some details missing | Details/states missing |
Pass: each axis ≥4 and average ≥4.3. Record score and differences in `docs/review/VISUAL_LOG.md` (create on first use). Intentional differences go to DEVIATIONS.md.

## 4. Security checklist (R5 at G2 and G4; T-073)
- [ ] contextIsolation on, nodeIntegration off, sandbox where possible, strict CSP, no remote URLs, navigation blocked, `webSecurity` on.
- [ ] Every IPC channel: zod in/out + permission guard + tests for denial.
- [ ] Encryption at rest verified (wrong key fails, plain viewer shows ciphertext); recovery key flow tested.
- [ ] Argon2id parameters set; lockout works; no secrets in logs; no keys in screenshots/exports.
- [ ] License: wrong device, tampered signature, expired, backward clock, grace period, read-only mode behaviors tested.
- [x] Private license key only in `tools/keygen`, passphrase protected, never bundled. — T-110: no key material or passphrase in the tree (`scripts/scan-secrets.mjs` runs in `npm run verify`); the keygen creates/imports an encrypted key per machine and `tools/keygen/electron-builder.yml` no longer copies a key into the package; `package:release` refuses the development public key. See `docs/RELEASE_KEY_ROTATION.md`.
- [x] Tamper tests: edit DB file, replace app files (ASAR integrity), copy install to another device. — T-109: `enableEmbeddedAsarIntegrityValidation` + `onlyLoadAppFromAsar`; `node scripts/integrity-tamper.mjs` flips a byte inside `app.asar` (refused by Electron: «ASAR Integrity Violation», no database created) and installs an unpacked `resources/app` (never runs). Startup also verifies a SHA-256 manifest of the main bundle, preload, renderer entry and the license public key fingerprint (`docs/review/EVIDENCE/T-109.md`).
- [ ] Dependency audit (`npm audit --omit=dev`) reviewed; no unlicensed/abandoned packages.

## 5. Data-integrity invariants (suite must pass at every gate)
- Sum of non-cancelled payments (subscription+handout) equals the revenue shown in Reports, Dashboard and Performance.
- Expenses never change revenue; net = revenue − non-cancelled expenses.
- At most one active attendance per (session, student); absences exist only for finished sessions with roster members lacking a record.
- Every cancelled record has `cancelled_by`, `cancelled_at`, non-empty `cancel_reason`.
- Student codes are unique and never reused; archived students keep their codes.
- Payment status equals the domain function output on every screen.

## 6. Owner checklist with real hardware (cannot be automated; include in final handoff)
- [ ] Real USB barcode scanner: 50 scans in a row, with and without Enter suffix configured; panel open; popup open.
- [ ] Print A4 cards on the real printer; scan the printed barcodes at small/medium/large sizes.
- [ ] Windows 10 and 11 clean machine install; SmartScreen guidance verified.
- [ ] Backup to an external drive; restore on a second machine with the recovery key.
- [ ] One full working day with a real secretary; collect P0–P2 issues.
