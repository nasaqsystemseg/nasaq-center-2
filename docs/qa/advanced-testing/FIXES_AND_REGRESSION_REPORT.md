# Fixes and regression report

## Code changed for QA-01..QA-06

| File | Change |
| --- | --- |
| `electron/main/services/students.ts` | `listStudents` takes `options.maskExempt` and filters on the visible payment state for callers without `money_view` |
| `electron/main/ipc/students.ts` | passes `maskExempt: !money`; forces `canSearchPhone` from `phone_view` |
| `electron/main/ipc/payments.ts` | maps `ALREADY_EXEMPT` → `ALREADY_PAID` for callers without `money_view`; removes fully exempt months from `unpaid` |
| `src/screens/auth/LoginScreen.tsx` | navigates to `dashboard` after a successful sign-in |
| `src/screens/StudentsScreen.tsx` | «معفي» filter option only with `money_view` |

No schema change, no migration, no change to a permission key, no weakening of a check.

## New tests (repeatable)

| File | Cases |
| --- | --- |
| `electron/main/qa/advanced.ipc.int.test.ts` | 25 (SEC-01…10, RACE-01…04, STATE-01…04, BOUND-01…05, TIME-01, STALE-01) |
| `e2e/fresh/cross-role.spec.ts` | 1 scenario with 7 checks on the running app |
| `e2e/fresh/followups.spec.ts` | hardened wait (no new assertion) |

## Regression runs after the fixes

| Command | Result |
| --- | --- |
| `npm run verify` | 0 — 173 unit / **392** integration (was 367, +25) |
| `npm run test:e2e:fresh` | **11/11** |
| existing suites touched by the change | `students.int.test.ts`, `ipc.int.test.ts`, `payments.int.test.ts`, `analytics.int.test.ts`, `dashboard.int.test.ts` — all green inside `verify` |

## Behaviour before and after (the part the owner will notice)

| Situation | Before | After |
| --- | --- | --- |
| Secretary filters students by «معفي» | sees the exempt students | no such option, and the channel returns nothing |
| Secretary filters by «مدفوع» | exempt students missing | exempt students included (as the chip says) |
| Secretary collects for an exempt student | «الطالب معفي» | «الاشتراك مسدد» |
| Secretary opens the collection months | six unpaid months | no unpaid months |
| Secretary searches a phone | found the student | nothing found, no phone shown |
| Secretary signs in from an admin page | «لا توجد صلاحية» | lands on the dashboard |

## Not re-run in this round

Visual baseline (`npm run visual`) — the two renderer edits change one dropdown option (hidden for a secretary) and the post-login route; neither appears in the 16 approved admin screens. The next packaging round re-captures if the owner wants fresh screenshots.
