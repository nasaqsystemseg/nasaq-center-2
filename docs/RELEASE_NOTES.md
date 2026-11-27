# Release Notes — Nasaq Center 1.1.3 (unreleased)

**Source state:** 2026-11-27 · fixes only, schema version 4 unchanged
**Installers:** not rebuilt — `release/` still holds the 1.1.2 binaries

## 1.1.3 — search, licence state and error copy

A review of 1.1.2 found ten defects that no test covered. All are fixed with regression
tests (`docs/review/EVIDENCE/T-123.md`):

- Arabic name search no longer lists every student who has a phone number (B-024).
- The documented grade shortcut (`3ث`) works again, and `مج 1` no longer matches `مج 11`
  (B-025, B-026).
- Activating an expired key is refused instead of replacing a working licence (B-023).
- The activation screen speaks Arabic: no raw `INVALID_SIGNATURE` in the panel (B-027).
- «الأيام المتبقية» counts to expiry; the grace window has its own count (B-028).
- The licence gate no longer writes to the database on every IPC call (B-029).
- Every committed write broadcasts `data:changed`, so auto-refresh no longer depends on a
  channel-name regex that missed 14 channels (B-030).
- Missing error codes gained Arabic messages, and a contract test fails on the next
  unmapped code (B-031).
- Packaged builds only navigate to `file://` (B-032).

Before publishing, rebuild the app and keygen, then re-run `node scripts/simulate-full.mjs`
and `node scripts/smoke-packaged.mjs` against the new binaries.

---

# Release Notes — Nasaq Center 1.1.2

**Release date:** 2026-11-27
**Tag:** `v1.1.2`
**Platform:** Windows 10/11 x64
**Data format:** SQLCipher database, schema version 4 (forward migration from 1.0.0)

---

## 1.1.2 — the keygen can no longer issue dead keys

1.1.1 made activation possible in principle but the keygen still accepted any key pair.
On the reporting machine the tool held a pair unrelated to the one embedded in the app, so
every 172-character key it produced was refused with `INVALID_SIGNATURE`; the owner was
also asked for a key-file passphrase that had never been handed over (B-022).

- The build's public key and fingerprint (`F927 B2B9 BA96 8C77`) are now one shared
  constant. The keygen refuses to unlock, import, generate or renew with any other pair
  (`KEY_PAIR_NOT_FOR_BUILD`) and refuses to create a new pair (`NEW_PAIR_DISABLED`);
  only `scripts/keygen-smoke.mjs` may bypass with an explicit environment flag.
- The tool shows whether the loaded key matches the installed build, with a red banner
  and the passphrase-file name on the lock screen.
- Activation errors now appear in Arabic (`INVALID_SIGNATURE`, `DEVICE_MISMATCH`,
  `MALFORMED_KEY`, `UNSUPPORTED_VERSION`, `CLOCK_ROLLBACK`, `EXPIRED`) instead of raw
  codes, and a UTF-8 BOM in a Notepad-saved `.nsqlic` is accepted.
- The operator bundle `release-keygen/تشغيل التفعيل/` contains the encrypted development
  pair, its passphrase file, a ready 365-day licence for the reported device and an
  Arabic `اقرأني.txt`.

`node scripts/simulate-full.mjs` re-ran the whole packaged journey on 1.1.2: **29/29**, a
foreign-signed key is refused, the keygen key activates the app (373 days left) and the
licence survives the restart.

**Artifacts (local/dev builds, unsigned):**

- `release/Nasaq-Center-1.1.2-Setup.exe` — 145,797,938 bytes — sha256 `6c83659686954ab97af17f5e96aad02b04e3653dc9a3d8847977f6a271f302d8`
- `release-keygen/Nasaq-Keygen-1.1.2-Setup.exe` — 145,037,574 bytes — sha256 `8766220021652f43a94843873dfcc436cc79478c7d458d069b2ca937cf656005`

---

## 1.1.1 — activation repair

This patch fixes the blocker the packaged end-to-end simulation exposed: a fresh install
could not be activated with the keygen tool at all. The app embedded a development public
key whose private half had been removed from the tree, and the tool had no supported way
to load the pair a build trusts.

- The app and the keygen now share a **development** signing pair (C-041). Its private
  half lives only in the gitignored `artifacts/dev-keys/`; `docs/dev/test-license.txt` was
  regenerated from it and the release guard pins its fingerprint, so
  `npm run package:release` still refuses the tree. Production rotation remains the
  owner's offline step.
- The keygen gains «استيراد مفتاح خاص موجود» with format validation (`keygen:import-key`,
  `parseImportedKeyFile`), so an operator can load an existing encrypted key instead of
  being forced to create a mismatched one.
- Closed panels and dialogs no longer call `sessions.detail`, `sessions.edits`,
  `students.get`, `grades.price`, `exemptions.list` or `exams.studentHistory` with
  `id: 0` (B-020), removing the validation-error log on nearly every navigation.

`node scripts/simulate-full.mjs` now covers the real operator path on the packaged build:
keygen key → activation → every module → restart, with 29/29 steps and zero IPC errors.

---

## Highlights

1.1.0 is the repair release after the independent review of 1.0.0. Its theme is
**reachability**: every capability that existed only in the main process now has a
way to be operated from the UI starting from an empty profile. Every earlier
functional test ran on seeded demo data, which hid the gap; 1.1.0 adds a fresh-install
journey, a reachability contract and a settings contract, and re-verifies the whole
product on the tagged commit.

### Restored and new in the UI

- **Groups management**: create, edit and archive groups, weekday/time editing,
  capacity, conflict messages, bulk move of students, special and cancelled days,
  automatic 28-day session generation with future reconciliation.
- **Grades and prices**: add, rename, reorder and activate grades; set subscription
  and per-session prices; safe deactivation rules.
- **Attendance edit mode**: finished sessions can be edited from the Attendance
  screen and the Archive — add a registration, change a status, cancel with a
  mandatory reason, with a full edit log and the orange archive day dot.
- **Exemptions**: full or percentage, from/to month, reason and cancellation, with
  the secretary seeing only «مدفوع».
- **Admin lists**: expense categories, handout category cascade, student
  pause/resume with reason, backup delete.
- **Handout reservation modes**: none / deposit / full, with real payments,
  remaining balances, delivery rules and cancellation.
- **Excel/CSV student import**: column mapping, per-row Arabic errors, duplicate
  detection, atomic commit, template download (DV-006 now fixed).
- **Student photos**: upload or camera capture, validated and downscaled to 512 px,
  shown on the list, panel and attendance card with an initials fallback (DV-007).
- **Settings transfer**: JSON export/import with a preview diff and admin password.
- **Makeup linking** to a previous absence, the «حالة الطالب في هذه الحصة» chip, and
  corrected archive day dots (green/grey/orange + notes).

### Behaviour and hardening

- 18 behaviour settings now change real behaviour in the main process (payment
  gates, exemptions, after-hours writes, receipt gate, sounds, automation), and five
  spec-locked settings are refused by the service with a reason.
- Timezone, date/time formats, code digits display, score colour thresholds and the
  uploaded logo now reach every list, receipt, export and printed card.
- Debounced background analytics refresh after writes (incremental ≈100 ms).
- ASAR integrity fuses, a build-time SHA-256 manifest verified at startup, and a
  clear Arabic failure screen.
- The development licence private key is gone from the tree; `verify` runs a secret
  scan and `package:release` refuses the development public key.
- Visual guard tightened from 12% to 8% with automated clipping detection at 125%
  and 150%, plus a committed approved-screenshot baseline at 2%.
- Coverage gate (≥85% lines/functions on domain and services) in CI.

---

## Verification (all re-run on the tagged commit)

| Suite | Result |
| --- | --- |
| `npm run verify` | secret scan (381 files), lint, typecheck, **141 unit + 282 integration**, exit 0 |
| `npm run test:coverage` | 87.96% lines, 86.33% functions (domain 89.05/86.17, services 87.84/86.36) |
| `npx playwright test -c playwright.fresh.config.ts` | **7/7 fresh-profile tests** (journey, groups, matrix) |
| `npm run test:perf` | 7/7 budget tests (5,000 students / 100,000 attendances / 30,000 payments) |
| `npm run test:disaster` | 3/3 (abrupt exit rollback, corrupt DB refusal, revenue invariants) |
| `npm run soak` | 28 days, 192 sessions, 1,920 attendances, 28 payments, 4 backups, **1 restart**, integrity `ok`, all invariants zero |
| `npm run visual` | 16 screens, 3.74–7.99% (barcode 11.09% documented exception at 12%), all pass |
| `npm run visual -- --scale=1.25/1.5` | 0 clipping issues at both scales |
| `npm run visual:check` | 16/16 approved captures, 0.00–0.04% (2% tolerance) |
| Packaged smoke | setup → recovery key → activation → dashboard → system → encrypted DB |
| Keygen smoke | 172-character `NSQ1-` key, 366 days left, public key matches |

Raw transcripts: `docs/review/EVIDENCE/T-120/`.

---

## Fixes in this release

Everything from 1.0.0 (B-001..B-017) plus:

- **B-018** — `npm run soak` silently skipped its mid-run restart when day 14 was a
  weekly off day; it now restarts at the first active session after the midpoint.
- **B-019** — the disaster test asserted a hardcoded schema version, and the soak
  restart broke once the T-111 analytics scheduler existed: the scheduler held the
  closed connection and `now` read the previous settings service. Both are fixed and
  re-verified.
- **B-020** — closed panels queried IPC channels with `id: 0` and logged a validation
  error on every navigation; every panel query is now gated by `open && id`.
- **B-021** — a fresh install could not be activated with the keygen tool (the two sides
  held different signing pairs and the tool had no import path). Fixed by the 1.1.1
  development re-key and the keygen import flow, verified end-to-end in the packaged
  simulation.

---

## Known limitations (accepted)

- **Installer is unsigned** — SmartScreen may warn; see the installation guide (DV-010).
- **Release key rotation is still required**: the build shipped here embeds the
  development licence public key, and `npm run package:release` refuses it by design.
  The release owner must generate the production pair offline
  (`scripts/rotate-license-key.mjs`, `docs/RELEASE_KEY_ROTATION.md`) and rebuild both
  installers (DV-011, C-028).
- **Backups created before 1.1.0** have no `.recovery` sidecar and cannot be restored
  on a different device (DV-009).
- **Physical printer/scanner output** is verified through PDF/HTML and simulated wedge
  input, not hardware (DV-012); camera capture and the keygen window remain owner checks.
- **Auto-update** is deferred per SPEC §10.1 (DV-015).
- **Integrity manifest** is a build-consistency check, not a cryptographic signature (C-027).
- No independent reviewer/design-checker subagent exists in the build environment, so
  review and visual scoring were done by the building agent (C-011/D-017).

---

## Upgrade and installation

1. Back up the 1.0.0 installation (Settings → Backup → Create now); copy the backup and
   its `.recovery` file to another drive.
2. Run `Nasaq-Center-1.1.1-Setup.exe`. It installs per user and keeps
   `%APPDATA%\Nasaq Center`; migrations 3 and 4 run automatically on first start.
3. Activate with a key for this device if the licence expired.
4. Check students, the last backup and the licence state after the upgrade.

See `docs/user-guide/INSTALL_GUIDE_AR.md` (Arabic) for SmartScreen/Defender steps.

---

## Artifacts

| File | Size | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.1.1-Setup.exe` | 145,797,150 bytes | `fd18fbb62fa0da829a371ce5a2dbc1af661245275d2fff5688675ba958345626` |
| `release-keygen/Nasaq-Keygen-1.1.1-Setup.exe` | 145,036,134 bytes | `92b73fa618081d71815b5c0a5e1eee22ccf68f77de7e55f5410941c6cfe3b5df` |

Both are unsigned development builds (DV-010). Rebuild from the tagged commit with
`npm run package` and `npm run package:keygen`.

---

## Documentation

- `docs/user-guide/USER_GUIDE_AR.md` — Arabic user guide with screenshots.
- `docs/user-guide/ADMIN_GUIDE_AR.md` — Arabic admin/owner guide.
- `docs/user-guide/INSTALL_GUIDE_AR.md` — Arabic installation guide.
- `docs/review/TRACE.md` — spec rule → evidence (including the Phase 7 table).
- `docs/review/FVM.md` — feature verification matrix on an empty profile.
- `docs/review/HANDOFF_V2.md` — what was re-run for this release and what remains.
- `docs/review/BUGS.md`, `docs/review/DEVIATIONS.md` — defects and accepted differences.
