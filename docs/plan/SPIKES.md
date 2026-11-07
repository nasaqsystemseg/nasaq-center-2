# SPIKES — timeboxed experiments with pre-approved fallbacks

Fill `Result`, `Decision`, `Date`. A spike may not exceed 1 hour of work (S-1 up to 2 hours). Promote working proofs to real code; delete the rest.

## S-1 Encrypted SQLite in a packaged Electron app
- Question: does `better-sqlite3-multiple-ciphers` (SQLCipher mode) build with the pinned Electron, open/write an encrypted DB, and survive electron-builder packaging (asar unpack for the native module)?
- Success: packaged app creates an encrypted DB; opening with a wrong key fails; opening a plain SQLite viewer shows ciphertext.
- Fallback ladder: (1) `@journeyapps/sqlcipher` or another maintained SQLCipher binding; (2) plain `better-sqlite3` with application-level AES-256-GCM encryption of backups and of sensitive columns (phone) and a deviation logged. Never ship without at least backup encryption.
- Result: _pending_  Decision: _pending_

## S-2 Arabic PDF with Code 128
- Question: does `printToPDF` from a hidden BrowserWindow produce connected Arabic text and a barcode that decodes?
- Success: a generated sheet with 24 student cards decodes with a barcode reader library at the chosen sizes (small/medium/large); text is connected and RTL.
- Fallback: render the page to PNG at 300 dpi and embed images in the PDF (text not selectable; log deviation).
- Result: _pending_  Decision: _pending_

## S-3 Barcode scanner behavior (simulation)
- Question: does BigCodeInput stay focused and capture fast key bursts ending with Enter without loss or double registration?
- Success: 50 consecutive scans simulated at 5 ms/key with Enter suffix register exactly 50 times; focus returns after every action, including after closing panels/popups.
- Fallback: add a capture buffer with a debounce window and ignore repeated identical codes within 500 ms in the same session.
- Result: _pending_  Decision: _pending_

## S-4 Device ID stability
- Question: is the fingerprint stable across restarts and hostname changes?
- Method: derive from Windows MachineGuid (registry) + CPU/board identifier (via `node-machine-id` style or WMI/`reg query` calls), hash with a fixed salt, truncate to 96 bits, render 6×4 hex. Hostname must not be included.
- Success: identical across three runs and after changing the hostname; on non-Windows dev machines use a stable fallback clearly marked as dev.
- Fallback: MachineGuid only.
- Result: _pending_  Decision: _pending_

## S-5 Arabic font fidelity
- Question: does IBM Plex Sans Arabic (bundled woff2) render letters/digits like the reference images?
- Success: login screen and a table screenshot score ≥4 on the typography axis.
- Fallback: choose another OFL Arabic font (Tajawal/Cairo/Noto Sans Arabic) that scores higher; log decision D-007 update.
- Result: _pending_  Decision: _pending_

## S-6 Logo as SVG
- Question: can the logo be reproduced as SVG close enough to `s01.png`?
- Method: crop and vectorize (potrace/vtracer if installable) then clean paths; build the compact mark and the full lockup; verify at 24 px, 96 px, 320 px.
- Success: visual score ≥4 on the login screen's logo area.
- Fallback: wordmark with Arabic calligraphic-style font plus a hand-built swoosh path; log deviation.
- Result: _pending_  Decision: _pending_
