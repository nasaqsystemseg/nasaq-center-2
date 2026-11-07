# TESTING

## Tooling
vitest (unit, integration), Playwright for Electron (e2e + screenshots), `scripts/visual-compare.mjs` (pixelmatch), fast-check (property tests, optional), a barcode decoder library (e.g. zxing-wasm) for printed-code tests.

## Layers
| Layer | Scope | Location | Run |
| --- | --- | --- | --- |
| Unit | Pure domain functions | `electron/main/domain/**/*.test.ts` | `npm run test` |
| Integration | Services + IPC handlers on a temp encrypted DB; permission and redaction asserted on raw output | `electron/main/**/*.int.test.ts` | `npm run test:int` |
| E2E | User flows through the UI on seeded demo data | `e2e/*.spec.ts` | `npm run test:e2e` |
| Visual | Screenshot vs reference image | `e2e/visual/*.spec.ts` | `npm run visual -- <screen|all>` |
| Invariants | Data integrity rules (CHECKLISTS §5) | `electron/main/invariants.int.test.ts` | part of `test:int` |
| Load | 5000 students, 100k attendances, 30k payments budgets | `perf/*.ts` | `npm run test:perf` |
| Disaster | kill -9 during writes, corrupt DB, restore | `e2e/disaster/*.spec.ts` | `npm run test:disaster` |
| Soak | 4-week scripted simulation through IPC | `perf/soak.ts` | `npm run soak` |

## Mandatory unit cases
- Payment status: days 1, 7, 8, 15; month rollover; year rollover; advance multi-month payment; full and percent exemption; per-session balance at −N and −N−1; registered after day 15.
- Session engine: transitions, absences only at end, off-day generation, orphan closing, roster snapshot, extra_open without absences, makeup linking.
- Score/risk: no exams → "insufficient data"; each risk condition alone and combined; group risk with attendance <70%.
- Normalization: tashkeel, hamza forms, ya/alif maqsura, ta marbuta, Arabic-Indic digits.
- Code generator: starts 1001, never reused after archive, concurrent creation.
- License: right device, wrong device, tampered signature/payload, expired, within grace, after grace, clock moved back, malformed key (spaces/dashes/case).
- Money: rounding, formatting, no floats anywhere.

## Mandatory e2e flows
1. Login (wrong PIN ×5 → lockout, correct PIN) → groups → start session → attendance of members, outsider (makeup), duplicate, undo → end → absences → archive shows them.
2. Collection: late student pays, paid student blocked, exempt hidden from secretary, admin cancels with reason, student late again.
3. Handout: reserve → pay → deliver in each reservation mode; reserved >7 days highlighted.
4. Exams: create exam, enter scores with Enter chain, duplicate and out-of-range handling.
5. Secretary vs admin: every screen compared; no amounts/phones for secretary.
6. Backup → modify data → restore → data equals backup; wrong recovery key on new device rejected.
7. License: activate, expire, grace banner, read-only mode, renew.
8. Keypad and BigCodeInput: 50 wedge-simulated scans, focus return, panel open during entry.

## Rules
- Tests use a temp DB and a fake clock; never real time.
- Every bug fix adds a regression test the same day.
- Do not weaken assertions or add `skip`/`only` to pass; CI forbids `.only`.
- Flaky test = bug: fix root cause, do not retry blindly.
