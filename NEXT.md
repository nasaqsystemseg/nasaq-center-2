# NEXT — session handoff

**State:** PROJECT COMPLETE — Nasaq Center 1.0.0 released.
**Board:** 55/55 tasks (54 DONE, T-066 DROPPED per D-016), 281/281 points, gate G5 satisfied.
**Tag:** `v1.0.0`.
**Artifacts:** `release/Nasaq-Center-1.0.0-Setup.exe`, `release/win-unpacked/`, `release-keygen/Nasaq-Keygen-1.0.0-Setup.exe`.

## Verification (all green)

- `npm run verify` — 53 unit + 160 integration tests.
- `npm run test:e2e` — 6 Playwright Electron tests (16 screens, redaction, exports, first run).
- `npm run test:perf` — 6 budget tests (5,000 students / 100,000 attendances).
- `npm run test:disaster` — 3 tests (crash rollback, WAL recovery, corrupt DB, revenue invariants).
- `npm run soak` — 28 days, 1,920 attendances, 4 backups, 1 restart, integrity `ok`, zero invariant violations.
- `npm run visual` — all 16 screens pass pixel comparison at 1536×1024; dark and 125%/150% reviewed.
- `node scripts/smoke-packaged.mjs` — `PACKAGED_SMOKE_OK` (setup → recovery key → activation → dashboard → system → encrypted DB).
- `node scripts/keygen-smoke.mjs` — 172-char `NSQ1-` key, 366 days, public key matches.
- `node scripts/gate.mjs G5` — **satisfied**.

## Remaining human release steps

1. Code-sign `Nasaq-Center-1.0.0-Setup.exe` and the keygen installer when a certificate is available (D-010).
2. For commercial licensing, regenerate the Ed25519 keypair, keep the private key offline, replace `electron/main/license/publicKey.ts`, rebuild both installers (D-011, admin guide §6).
3. Physical printer/barcode-scanner validation on the target hardware (D-012).
4. Install on a clean Windows profile and confirm SmartScreen wording for the unsigned build.

## Docs

`docs/RELEASE_NOTES.md` · `docs/user-guide/*` (Arabic) · `docs/review/TRACE.md` · `docs/review/DEVIATIONS.md` · `docs/review/BUGS.md` · `docs/ENVIRONMENT.md`.

## Resume commands

`node scripts/progress.mjs` · `node scripts/gate.mjs G5` · `npm run verify` · `npm run test:e2e`.
