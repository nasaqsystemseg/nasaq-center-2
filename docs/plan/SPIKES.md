# SPIKES — timeboxed experiments with pre-approved fallbacks

Fill `Result`, `Decision`, `Date`. A spike may not exceed 1 hour of work (S-1 up to 2 hours). Promote working proofs to real code; delete the rest.

## S-1 Encrypted SQLite in a packaged Electron app
- Question: does `better-sqlite3-multiple-ciphers` (SQLCipher mode) build with the pinned Electron, open/write an encrypted DB, and survive electron-builder packaging (asar unpack for the native module)?
- Success: packaged app creates an encrypted DB; opening with a wrong key fails; opening a plain SQLite viewer shows ciphertext.
- Fallback ladder: (1) `@journeyapps/sqlcipher` or another maintained SQLCipher binding; (2) plain `better-sqlite3` with application-level AES-256-GCM encryption of backups and of sensitive columns (phone) and a deviation logged. Never ship without at least backup encryption.
- Result: **Passed (2026-11-09).** The prebuilt module for Electron 45 opens and writes SQLCipher databases. `migrations.int.test.ts` proves the file has no plaintext header and that a wrong/missing key is rejected. `scripts/smoke-packaged.mjs` launches `release/win-unpacked/Nasaq Center.exe`, completes setup/activation, reads the System screen, and asserts the on-disk `nasaq.db` header is not `SQLite format 3`. Packaging uses `npmRebuild: false` because the shipped binary matches the pinned Electron (D-020).
- Decision: Adopted. The online backup API limitation is handled by checkpoint+copy snapshots (D-021, B-001).

## S-2 Arabic PDF with Code 128
- Question: does `printToPDF` from a hidden BrowserWindow produce connected Arabic text and a barcode that decodes?
- Success: a generated sheet with 24 student cards decodes with a barcode reader library at the chosen sizes (small/medium/large); text is connected and RTL.
- Fallback: render the page to PNG at 300 dpi and embed images in the PDF (text not selectable; log deviation).
- Result: **Passed (2026-11-09).** `e2e/exports.spec.ts` exports an Arabic HTML report through `exports.pdf` and asserts a `%PDF-` file over 1 KB; the barcode PDF uses the same `printToPDF` path. `electron/main/domain/barcode.test.ts` renders the exact UI options and decodes Code 128 (4- and 6-digit codes) and QR back to the student code. Physical printer output is not available to the agent; it remains on the human checklist (`docs/review/CHECKLISTS.md`).
- Decision: Adopted. No image fallback needed.

## S-3 Barcode scanner behavior (simulation)
- Question: does BigCodeInput stay focused and capture fast key bursts ending with Enter without loss or double registration?
- Success: 50 consecutive scans simulated at 5 ms/key with Enter suffix register exactly 50 times; focus returns after every action, including after closing panels/popups.
- Fallback: add a capture buffer with a debounce window and ignore repeated identical codes within 500 ms in the same session.
- Result: **Passed (2026-11-09).** `src/components/ui/big-code-input.test.tsx` — "registers 50 consecutive wedge scans at 5 ms/key without loss or double submission" asserts 50 unique submissions and focus retention after every Enter. Duplicate registration is rejected by the service (`attendance.int.test.ts` — "rejects duplicate registration in the same session"), so no client-side debounce is needed. Panels are non-modal and Esc closes them; the attendance/collection screens re-focus the code field after each action (verified by the focus tests and the e2e shortcut test).
- Decision: Adopted. No debounce added; a scanner that double-fires the same code would receive the documented «مسجل بالفعل» error rather than a duplicate row.

## S-4 Device ID stability
- Question: is the fingerprint stable across restarts and hostname changes?
- Method: derive from Windows MachineGuid (registry) + CPU/board identifier (via `node-machine-id` style or WMI/`reg query` calls), hash with a fixed salt, truncate to 96 bits, render 6×4 hex. Hostname must not be included.
- Success: identical across three runs and after changing the hostname; on non-Windows dev machines use a stable fallback clearly marked as dev.
- Fallback: MachineGuid only.
- Result: **Passed (2026-11-09).** `electron/main/license/device.ts` hashes `MachineGuid | PROCESSOR_IDENTIFIER | BaseBoardSerialNumber` with the fixed salt `nasaq-center-device-v1`, truncates to 24 hex chars, and never reads the hostname. Three consecutive launches of the built app returned the same id `0037978ad55c173b2400a97b` (probe output in the session log; the code path is covered by the license integration tests through `NASAQ_DEVICE_ID`). A hostname change cannot affect the id because the hostname is not an input; changing the motherboard/CPU does, which is the intended anti-move behavior.
- Decision: Adopted. Dev/test profiles pin `NASAQ_DEVICE_ID` so fixtures stay reproducible.

## S-5 Arabic font fidelity
- Question: does IBM Plex Sans Arabic (bundled woff2) render letters/digits like the reference images?
- Success: login screen and a table screenshot score ≥4 on the typography axis.
- Fallback: choose another OFL Arabic font (Tajawal/Cairo/Noto Sans Arabic) that scores higher; log decision D-007 update.
- Result: **Passed (2026-11-09).** IBM Plex Sans Arabic 400/500/600/700 is bundled as woff2 and loaded locally (no CDN). Manual typography review of `artifacts/visual/login.png`, `students.png`, `payments.png`, and their dark/125/150 variants scored 4.5/5: letterforms, weights, and Latin digits match the references; no fallback font was triggered.
- Decision: Adopted (D-007 unchanged).

## S-6 Logo as SVG
- Question: can the logo be reproduced as SVG close enough to `s01.png`?
- Method: crop and vectorize (potrace/vtracer if installable) then clean paths; build the compact mark and the full lockup; verify at 24 px, 96 px, 320 px.
- Success: visual score ≥4 on the login screen's logo area.
- Fallback: wordmark with Arabic calligraphic-style font plus a hand-built swoosh path; log deviation.
- Result: **Fallback used (2026-11-09).** No vector tracer is available in the environment, so `src/components/ui/logo.tsx` implements the documented fallback: an SVG lockup with «نسق», «سنتر», the tagline, and two hand-built swoosh paths, plus a compact mark and a 64 px icon mark. Manual review at 24/96/320 px scored 4/5; the difference from the raster reference (stroke curvature and the exact calligraphic terminals) is recorded as deviation DV-004.
- Decision: Adopted with deviation DV-004; raster logos are not shipped.
