# NEXT — session handoff

**State:** Phase 7 (repair) is in progress. v1.0.0 was released but an independent review found core capabilities unreachable from the UI; the repair order is T-100 → T-120. T-100..T-105 are DONE (312/377 points, 82.8 %, G5 41 %).
**Read first:** docs/review/REPAIR_REPORT.md, docs/review/FVM.md, docs/review/SETTINGS_MATRIX.md, AGENTS.md section 15.
**Current task:** T-106 — Handout reservation modes (none | deposit | full) in the service and dialogs, deposit recorded as a handout payment counted only when collected, delivery respects partial payments, cancellation of a deposit cancels its payment with a mandatory reason, secretary never sees amounts. Spec 5.4, 8.9; image s09.
**Mandatory order (overrides lowest-id):** T-100, T-101, T-102, T-103, T-104, T-105, **T-106**, T-107, T-108, T-109, T-110, T-111, T-066, T-113, T-114, T-115, T-116, T-117, T-118, T-119, T-120.
**Rules:** a capability is implemented only if operable from the UI on an empty profile; no UI-only settings; fresh evidence only (docs/review/EVIDENCE/); never create or store a production license private key.
**Last session:** T-105 closed — expense category manager (sort column migration 4), handout category toggle, student pause/resume with reason, backup list + LAST_BACKUP guard, same-second backup filenames (B-015), `exams.get`/`exams.studentHistory` wired; reachability contract green with 0 unreachable channels. `npm run verify` PASS (70 unit / 202 int), fresh e2e 2/2 PASS, visuals 4.73–5.81 %.
**Resume commands:** `node scripts/progress.mjs` · `node scripts/gate.mjs G5` · `npm run verify` · `npm run build && npx playwright test -c playwright.fresh.config.ts`
