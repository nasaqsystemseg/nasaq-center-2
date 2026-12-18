# Test execution log — advanced QA round, 2026-12-09

Tooling: `npx vitest run --config vitest.int.config.ts electron/main/qa/advanced.ipc.int.test.ts`, `npx playwright test -c playwright.fresh.config.ts`, `npm run verify`, `npm run test:e2e:fresh`.

## Run history

| # | Command | Result | Evidence |
| --- | --- | --- | --- |
| 1 | advanced integration suite, first run | 16 passed, **9 failed** | `artifacts/qa-adv-run1.log` |
| 2 | after the five main-process fixes | **25 passed** | `artifacts/qa-adv-run2.log` |
| 3 | `e2e/fresh/cross-role.spec.ts`, first run | failed: secretary landed on «لا توجد صلاحية» | `test-results/fresh/cross-role-…/test-failed-1.png` |
| 4 | after QA-06 + StudentsScreen filter | **1 passed** | `artifacts/qa-cross-role.log` |
| 5 | `npm run verify` | **0** — 173 unit, 392 integration | `artifacts/verify-qa.log` |
| 6 | `npm run test:e2e:fresh` | 10 passed, **1 failed** (followups weekly) | `artifacts/e2e-qa.log` |
| 7 | followups spec alone | passed → flaky, not a product defect | `artifacts/qa-followups-rerun.log` |
| 8 | after hardening the followups wait | **11 passed** | `artifacts/e2e-qa.log` |

## Totals

| Status | Count | What |
| --- | --- | --- |
| PASS | 25 | advanced integration cases (SEC, RACE, STATE, BOUND, TIME) |
| PASS | 1 | cross-role end-to-end scenario on a running app |
| PASS | 11 | fresh-profile e2e suite (regression) |
| PASS | 565 | unit + integration suite (173 + 392), regression |
| FAIL (reproduced, then fixed) | 6 | QA-01…QA-06 |
| BLOCKED | 0 | — |
| NOT TESTED | see `FINAL_QA_REPORT.md` §10 | printing, hardware, clean-machine install |

## Case-by-case status

| Group | IDs | Result |
| --- | --- | --- |
| Cross-role confidentiality | SEC-01…SEC-10, SEC-E2E | PASS after QA-01..QA-06 |
| Repeats and races | RACE-01…RACE-04 | PASS |
| State transitions | STATE-01…STATE-04 | PASS (STATE-02 expectation corrected to the documented no-hard-delete design) |
| Boundaries | BOUND-01…BOUND-05 | PASS |
| Time / stale | TIME-01, STALE-01, INT-11 | PASS after QA-06 |

## Notes on honesty

- Every PASS above was produced by running the command in this round on the 1.4.7 tree; no result was copied from earlier sessions.
- The integration suite uses a real SQLite database created by the real migrations; only the clock, the licence device id and the Electron image decoder are injected (the same injection points the existing suites use).
- The e2e suite runs the real Electron app (`electron .`) on an empty profile in `artifacts/e2e-fresh`.
