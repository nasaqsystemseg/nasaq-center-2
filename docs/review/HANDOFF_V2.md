# HANDOFF v2 — Nasaq Center 1.1.0

**Date:** 2026-11-26
**Tag:** `v1.1.0` (on the commit that carries this file)
**Previous handoff:** `nasaq-handoff-20261109-2030` (v1.0.0)

This document states exactly what was re-run for 1.1.0 and what the next person must
do. Every number below was produced on the tagged tree; raw transcripts are in
`docs/review/EVIDENCE/T-120/`.

> **1.1.1 addendum (2026-11-26):** a packaged end-to-end simulation (T-121) found that
a fresh install could not be activated with the keygen (B-021) and that closed panels
logged zero-id IPC errors (B-020). 1.1.1 re-keys the development pair (C-041), adds a
validated key-import flow to the keygen, fixes the panel gating, and re-runs `verify`,
the packaged smoke, the keygen smoke and the 29-step simulation. Artifact hashes and the
new development fingerprint are in `docs/RELEASE_NOTES.md` and `NEXT.md`; the evidence is
`docs/review/EVIDENCE/T-121.md`.

---

## 1. What changed since v1.0.0

The independent review of v1.0.0 found that several capabilities existed only in the
main process with no way to operate them from the UI, hidden because every test ran on
the seeded demo profile. Phase 7 (T-100..T-120) fixed that and added the guards that
would have caught it:

- fresh-profile e2e (`e2e/fresh/`, 7 specs) + reachability contract (every IPC channel
  has a UI caller or a written internal reason) + settings contract;
- groups, grades/prices, exemptions, attendance edit mode, admin lists, reservation
  modes, Excel import, student photos, settings transfer, makeup linking;
- behaviour settings enforced in main, formats/timezone/logo reaching outputs,
  background analytics refresh, ASAR integrity manifest, secret scanning and a release
  key guard;
- coverage gate, 8% visual guard with clipping checks at 125%/150%, approved baseline.

Full task list and evidence: `docs/plan/TASKS.md`, `docs/review/TRACE.md` (Phase 7 table).

## 2. Verification re-run on the tagged commit

| Suite | Command | Result |
| --- | --- | --- |
| Verify | `npm run verify` | exit 0 — secret scan 381 files, lint, typecheck, **141 unit + 282 integration** |
| Coverage | `npm run test:coverage` | exit 0 — 87.96% lines, 86.33% functions |
| Fresh e2e | `npm run build && npx playwright test -c playwright.fresh.config.ts` | exit 0 — **7/7** |
| Performance | `npm run test:perf` | exit 0 — 7/7 budgets |
| Disaster | `npm run test:disaster` | exit 0 — 3/3 |
| Soak | `npm run soak` | exit 0 — 28 days, 192 sessions, 1,920 attendances, 4 backups, **1 restart**, integrity ok |
| Visual | `npm run visual` | exit 0 — 16 screens 3.74–7.99%, barcode 11.09% under its 12% exception |
| Scaling | `npm run visual -- --scale=1.25` / `=1.5` | exit 0 — 0 clipping issues |
| Baseline | `npm run visual:check` | exit 0 — 16/16 approved, 0.00–0.04% |
| Package | `npm run package` | exit 0 — `release/Nasaq-Center-1.1.0-Setup.exe` |
| Packaged smoke | `node scripts/smoke-packaged.mjs` | `PACKAGED_SMOKE_OK` (setup → recovery key → activation → dashboard → system → encrypted DB) |
| Keygen package | `npm run package:keygen` | exit 0 — `release-keygen/Nasaq-Keygen-1.1.0-Setup.exe` |
| Keygen smoke | `node scripts/keygen-smoke.mjs` | 172-char key, 366 days, public key matches |
| Release guard | `npm run package:release` | **exit 1 by design** — development public key |

Artifacts:

```
145,797,058  release/Nasaq-Center-1.1.0-Setup.exe
             sha256 b59e254745edb51ede1571039e98c6b9899a3d158969f50202672c8d32f3d424
145,035,789  release-keygen/Nasaq-Keygen-1.1.0-Setup.exe
             sha256 49a022852cfbabe55c26b88bde73419433f67852b1e15bae38053201c1bd5a98
```

## 3. Fixed during the final re-verification

- **B-018** — soak restart was pinned to day 14; on a run starting Friday that day is
  the weekly off day, so no restart happened. Now the first active session at/after the
  midpoint.
- **B-019** — disaster test asserted a hardcoded schema version (2 vs 4), and once the
  restart ran it failed because the T-111 analytics scheduler kept the closed
  connection and `deps.now` read the previous settings service. Fixed with
  `AppDeps.onRestart` + rebinding; soak now reports 1 restart and no runtime errors.

## 4. Deviations

`docs/review/DEVIATIONS.md` has **no OPEN rows**. Closed in this release:
DV-006 (Excel import) FIXED, DV-007 (student photo) FIXED, DV-014 (no independent
reviewer subagent) ACCEPTED, DV-017 (locked receipt-printing option) ACCEPTED.

## 5. What is still outstanding (owner actions, not code)

1. **Rotate the licence key offline before any production release.** The builds here
   embed the development public key and `npm run package:release` refuses them. Follow
   `docs/RELEASE_KEY_ROTATION.md` with `scripts/rotate-license-key.mjs` outside the
   repository, then rebuild both installers. Never commit the private key.
2. **Code signing** — the installers are unsigned (DV-010); SmartScreen will warn.
3. **Hardware checks** — physical print of the A4 barcode sheet and scanning with a real
   scanner (DV-012), camera capture on the target machine, and the keygen window under
   the production key (J17-01).
4. **Confirm restore on a second device** with a backup taken by 1.1.0 and its
   `.recovery` sidecar (the automated test covers it; a real second machine is still
   the owner's acceptance step).

## 6. Where to look

- `NEXT.md` — session state (PROJECT COMPLETE).
- `docs/plan/TASKS.md` — all tasks DONE; T-120 carries the result.
- `docs/plan/PROGRESS.md` — regenerated with `node scripts/progress.mjs`.
- `docs/review/EVIDENCE/T-120.md` and `docs/review/EVIDENCE/T-120/` — this verification.
- `docs/RELEASE_NOTES.md` — 1.1.0 notes, schema 4, hashes.
- `docs/review/FVM.md` — 84 PASS / 3 ACCEPTED of 87 rows on an empty profile.
