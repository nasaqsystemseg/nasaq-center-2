# HANDOFF v4 — Phase 9 (repair 3 of the 1.3.0 independent review)

Date: 2026-12-01 (Windows, Git Bash). Version shipped: **1.3.1**.

This handoff replaces v3: **no `HANDOFF_V3.md` was ever written for T-136**. The Phase 8 work was re-read, re-tested and is recorded in `TRACE.md` (tables «Phase 8 defects» and «Phase 9 defects») and `FVM.md` section K.

## What was repaired

Source: `docs/review/REPAIR_PHASE9.md` (B-A..B-H). Tasks T-140..T-144, decisions C-046..C-052, deviation DV-021.

1. **B-A (P1) multi-month payment** — `payment_requests(request_id PK, receipt_no, created_at)` is claimed once per receipt inside the payment transaction (migration 8 drops `ux_payments_request` and the `payments.request_id` column); replaying the same id returns the same receipt and logs `REQUEST_REPLAYED`. The dialog pays the overdue month + the next one in one receipt.
2. **B-C** — the month total is re-read inside the transaction (`AMOUNT_EXCEEDS_REMAINING`) and `trg_payments_month_total` rejects a row set above the recorded list×ratio price unless `is_custom`; plus an invariant test over the whole database.
3. **B-D** — a month is covered by the SUM of its rows against the largest recorded snapshot.
4. **B-E** — a full first month is not rounded; only prorated amounts are.
5. **B-B** — the permanent delete writes no name in the audit row and scrubs the name/phone from every earlier log row of the student.
6. **B-G** — «إعادة فتح الحصة» (admin + reason) returns a cancelled session to «لم تبدأ»; clashes with an active session on the same date give `DAY_HAS_ACTIVE_SESSION`.
7. **B-F** — migration 6 keeps an explicit `attendance.allowLate` choice; migration 5 converts legacy UTC times with the stored centre zone; a `.pre-migration-v<n>-<stamp>.bak` copy is taken before pending migrations (`MIGRATION_BACKUP_FAILED`).
8. **B-H** — the suites run under TZ=Africa/Cairo and TZ=UTC (`scripts/run-tz.mjs`, npm scripts, CI `tz` job).

## What was re-run, and when (all on 2026-12-01)

| Check | Command | Result | Transcript |
| --- | --- | --- | --- |
| Verify (lint + typecheck + unit + integration) | `npm run verify` | **exit 0** — 29 unit files / 162 tests, 30 integration files / 336 tests (06:46–06:56) | `artifacts/verify-phase9-final.log` |
| Two time zones | `node scripts/run-tz.mjs` | 4/4 PASS (TZ=Africa/Cairo, TZ=UTC) | `artifacts/tz-phase9-final.log` |
| Fresh e2e (empty profile, built app) | `npm run test:e2e:fresh` | **7/7 PASS**, includes step 21b (two months from the real payment dialog) | `artifacts/e2e-fresh-phase9.log` |
| Running app, admin, K rows | seed `--seed-demo` + `node artifacts/persona/phase20.mjs` | **24/24 PASS** (K-01, K-02, K-04, K-05, K-06, K-10, K-13, K-16, K-18, K-19; restart in the middle) | `docs/review/EVIDENCE/phase20-persona.log`, `artifacts/persona/phase20-{seed,run}.log`, `artifacts/persona/phase20-summary.json` |
| Windows installer 1.3.1 | `npm run package` | exit 0 — `release/Nasaq-Center-1.3.1-Setup.exe` | `artifacts/package-phase9.log` |
| Keygen installer 1.3.1 | `npm run package:keygen` | exit 0 — `release-keygen/Nasaq-Keygen-1.3.1-Setup.exe` | `artifacts/package-keygen-phase9.log` |
| Packaged smoke | `node scripts/smoke-packaged.mjs` | `PACKAGED_SMOKE_OK` (setup, recovery key, activation, dashboard, system screen, encrypted db) | `artifacts/smoke-phase9.log` |

## FVM

`FVM.md` section K (K-01..K-20): 20 PASS, 0 FAIL. Rows driven on the running app: K-01, K-02, K-04, K-05, K-06, K-10, K-13, K-16, K-18, K-19. K-15 through the payment dialog e2e. K-03, K-07..K-09, K-11, K-12, K-14, K-17, K-20 are clock-dependent or secretary-scoped and are pinned to named automated tests (the app clock is the real one, so day-20 and 00:30 cannot be staged by hand).

## Not verified / open (unchanged)

- The tree still embeds the development licence public key; a commercial release needs `docs/RELEASE_KEY_ROTATION.md` (DV-008).
- Print barcode cards and the logo header on real hardware (DV-010, DV-012) — the PDF/Excel files themselves are verified.
- `FULL_UI_ELEMENT_INVENTORY.md` keeps its NOT TESTED rows for screens that were not clicked through in this round (expenses, handouts, exams, archive, backup screens were exercised by tests, not by a human click-through).
- The fresh journey's archive month check now switches to the newest earlier month when today is the 1st, so the grey-dot assertion no longer depends on the run date.
- The journey uses the direct operation buttons beside the keypad (default `collection.operationButtons` ON) instead of the removed «عمليات أخرى» dropdown.

## Resume commands

```
npm run verify
node scripts/run-tz.mjs
npm run test:e2e:fresh
NASAQ_DATA_DIR="$PWD/artifacts/persona/phase20-profile" NASAQ_DEVICE_ID=0123456789abcdef01234567 npx electron . --seed-demo
node artifacts/persona/phase20.mjs
npm run package && npm run package:keygen
node scripts/smoke-packaged.mjs
```

Working tree was not committed by this session (`scripts/autosync.mjs` may commit automatically).
