# NEXT — PROJECT COMPLETE (v1.1.0)

**State:** All 75 tasks in `docs/plan/TASKS.md` are DONE with `Stages: L=1 D=1|- T=1 R=1`; `node scripts/progress.mjs` reports **100.0% (377/377)**; `node scripts/gate.mjs G5` exits 0 on the tagged tree; `docs/review/DEVIATIONS.md` has no OPEN rows and `docs/review/BUGS.md` has no open P0–P2.

**Tag:** `v1.1.0` (2026-11-26) — the Phase 7 repair release on schema version 4.
**Handoff:** `docs/review/HANDOFF_V2.md` — what was re-run, the artifact hashes and the owner steps that remain.

**Last session:** T-120 closed. Every suite was re-run on the final tree and logged in `docs/review/EVIDENCE/T-120/`: `npm run verify` (141 unit / 282 integration), `npm run test:coverage` (87.96% lines / 86.33% functions), fresh e2e 7/7, `test:perf` 7/7, `test:disaster` 3/3, `npm run soak` (28 days, 192 sessions, 1 restart, integrity ok), `npm run visual` (3.74–7.99%, barcode 11.09% under its 12% exception), 0 clipping issues at 125%/150%, approved baseline 16/16, both installers rebuilt at 1.1.0, packaged smoke OK, keygen smoke OK. The re-run exposed and fixed two defects first: B-018 (soak restart was pinned to a day that could be the weekly off day) and B-019 (hardcoded schema assertion; the restart left the analytics scheduler on the closed connection). Deviations closed: DV-006 FIXED, DV-007 FIXED, DV-014 ACCEPTED, DV-017 ACCEPTED. TRACE gained the Phase 7 table, `RELEASE_NOTES.md` was rewritten for 1.1.0, and decision C-040 records the release scope.

**Artifacts:**
- `release/Nasaq-Center-1.1.0-Setup.exe` — 145,797,058 bytes — sha256 `b59e254745edb51ede1571039e98c6b9899a3d158969f50202672c8d32f3d424`
- `release-keygen/Nasaq-Keygen-1.1.0-Setup.exe` — 145,035,789 bytes — sha256 `49a022852cfbabe55c26b88bde73419433f67852b1e15bae38053201c1bd5a98`

**Outstanding owner actions (not code):**
1. Rotate the licence key offline before a production release — `npm run package:release` refuses the development public key by design (C-028/C-029, DV-011, `docs/RELEASE_KEY_ROTATION.md`); never commit the private key.
2. Code signing (DV-010) — installers are unsigned.
3. Hardware checks: real A4 print + scanner (DV-012), camera on the target machine, keygen window under the production key (J17-01).
4. Restore a 1.1.0 backup with its `.recovery` sidecar on a second physical device.

**Resume commands (if work reopens):** `node scripts/progress.mjs` · `npm run verify` · `npm run test:coverage` · `npm run build && npx playwright test -c playwright.fresh.config.ts` · `npm run test:perf` · `npm run test:disaster` · `npm run soak` · `npm run visual` · `npm run visual:check` · `node scripts/gate.mjs G5`
