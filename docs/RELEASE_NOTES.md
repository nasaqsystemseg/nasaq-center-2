# Release Notes — Nasaq Center 1.0.0

**Release date:** 2026-11-09
**Tag:** `v1.0.0`
**Platform:** Windows 10/11 x64
**Data format:** SQLCipher database, schema version 2

---

## Highlights

Nasaq Center 1.0.0 is the first complete offline release: daily center operations from student registration to attendance, subscriptions, handouts, exams, archive, analytics, reports, encrypted backup/restore, and device-bound activation.

### Operations
- Students: unique sequential codes from 1001, Arabic-normalized search, grade/group/payment filters, six-tab student panel, group transfer history, archive with reason.
- Groups and sessions: day picker, running/upcoming/finished/cancelled states, roster snapshot at start, automatic absences at end, linked and open extra sessions, time-conflict prevention, cancellation with reason.
- Attendance: barcode/keyboard/PIN-pad entry, auto-focus and focus return after every action, payment-late warning without blocking, outside-group makeup with optional absence link, undo last registration, smart alerts.
- Collection: grade-first pricing, monthly or per-session plans, multi-month payments on one receipt, exemption states, paid/already-paid guards.
- Payments log, expenses, handouts, exams, archive, and barcode cards with A4 print and PDF export.
- Dashboard with KPIs, attendance comparison, best group, and capped alerts; full alerts screen.

### Analytics and reporting
- Shared domain functions for lateness, absence counts, risk, score, and “today” counts.
- Performance screen with five tabs, period comparison, charts, indicators, group/student tables, and recalculate-from-raw action.
- Reports with financial/attendance/students/handouts/exams tabs, month comparison, summary column, Excel and Arabic PDF export.

### System
- Permissions enforced in the main process; money and phone redacted from IPC responses for users without the keys.
- Settings with 13 tabs, instant save, confirmations, change log, users and per-user permission matrix.
- Encrypted SQLCipher database, encrypted integrity-checked backups, daily schedule, retention, other-drive default, preview + admin password + safety copy + restart on restore.
- **Cross-device restore:** backups carry a `.recovery` sidecar; the one-time recovery key restores a backup on a new device and adopts the source database key.
- Device-bound Ed25519 licensing with 7-day grace, read-only after expiry, renewal without data loss.
- Separate keygen app with encrypted private key, history, filters, and `.nsqlic` export.
- System screen with device/database/performance/errors/backup/license/health cards and quick tools.
- Full Arabic RTL UI, light/dark themes, 125%/150% scaling review, keyboard-first entry.

---

## Verification

| Suite | Result |
| --- | --- |
| `npm run verify` (lint + typecheck + unit + integration) | **53 unit + 160 integration**, all pass |
| `npm run test:e2e` | **6 Playwright Electron tests**, all pass (16 screens, secretary redaction, exports, first run, shortcuts) |
| `npm run test:perf` | 6 budget tests pass (5,000 students / 100,000 attendances / 30,000 payments) |
| `npm run test:disaster` | 3 tests pass (abrupt exit rollback, WAL recovery, corrupt DB, revenue invariants) |
| `npm run soak` | 28 simulated days, 1,920 attendances, 28 payments, 4 backups, 1 restart, integrity `ok`, all invariants zero |
| `npm run visual` | 16 screens at 1536×1024, light + dark, 125% and 150% captures reviewed |
| Packaged smoke | setup → recovery key → activation → dashboard → system → encrypted DB |
| Keygen smoke | 172-char `NSQ1-` key, 366 days left, public key matches |

All fixes B-001..B-014 are closed. No open P0/P1/P2 defects. Accepted differences are recorded in `docs/review/DEVIATIONS.md` (no OPEN rows).

---

## Fixes in this release

- Encrypted backups now use a checkpoint + file copy because the SQLite online backup API rejects SQLCipher sources (B-001).
- Backup preview accepts encrypted snapshots and rejects corrupt files without touching the live database (B-002).
- Corrupt/wrong-key database files no longer leak an open handle (B-003).
- Exam pass rate uses each exam's maximum degree (B-004).
- Reports revenue/expense ranges use one typed parameter object (B-005).
- QR rendering no longer passes `height: undefined` (B-006).
- First-run recovery key is shown once and cannot be lost to a re-render (B-007); the center name is saved atomically (B-008).
- Device ID formatting matches the keygen checksum (B-009).
- Student side panel respects the persistent sidebar at all reviewed scales (B-010).
- Production CSP no longer allows localhost connections (B-011).
- Table header size uses an explicit token (B-012).
- Packaged app smoke runs over CDP because the `--inspect` fuse is correctly disabled (B-013).
- Recovery keys containing `8` or `9` now decode correctly, so cross-device restore works for every generated key (B-014).

---

## Known limitations (accepted)

- **Excel import** is deferred and the menu item is disabled (DV-006 / DECISIONS D-016).
- **Optional student photo upload** is not exposed in the UI; avatars use initials and `photo_path` remains ready for a later UI (DV-007).
- **Installer is unsigned** — SmartScreen may warn; see the installation guide (DV-010).
- **Backups created before 1.0.0** have no `.recovery` sidecar and cannot be restored on a different device (DV-009).
- **Physical printer/scanner output** is verified through PDF/HTML and simulated wedge input, not hardware (DV-012).
- **The committed keygen private key is a development key.** A commercial release must generate a new keypair, keep the private key offline, and rebuild the app with the new public key (DV-011).
- Auto-update and kiosk mode are deferred per SPEC §10.1; the update card is informational (DV-015).

---

## Upgrade and installation

1. Back up the current installation (Settings → Backup → Create now) and copy the backup plus its `.recovery` file to another drive.
2. Run `Nasaq-Center-1.0.0-Setup.exe`. It installs per user and keeps `%APPDATA%\Nasaq Center`.
3. Activate with a key for this device if the license expired.
4. Verify students, last backup, and license state after the upgrade.

See `docs/user-guide/INSTALL_GUIDE_AR.md` (Arabic) for SmartScreen/Defender steps and troubleshooting.

---

## Artifacts

| File | Size | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.0.0-Setup.exe` | 147,737,972 bytes | `D307FE820B25FFD34FC290288A99FEC590126ED76D792B6AD191869D27A1720B` |
| `release-keygen/Nasaq-Keygen-1.0.0-Setup.exe` | 147,018,081 bytes | `B94192BF033E45E3BAE6765452026438D940F75C87AC447ADAD902B828545324` |

Both are unsigned development builds (DV-010). Rebuild them from the tagged commit with `npm run package` and `npm run package:keygen`.

---

## Documentation

- `docs/user-guide/USER_GUIDE_AR.md` — Arabic user guide with screenshots.
- `docs/user-guide/ADMIN_GUIDE_AR.md` — Arabic admin/owner guide.
- `docs/user-guide/INSTALL_GUIDE_AR.md` — Arabic installation guide.
- `docs/review/TRACE.md` — spec rule → evidence.
- `docs/review/BUGS.md`, `docs/review/DEVIATIONS.md` — defects and accepted differences.
- `docs/ENVIRONMENT.md` — toolchain and commands.
