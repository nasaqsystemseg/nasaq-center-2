# Exploratory, negative, boundary and state-transition cases

All in `electron/main/qa/advanced.ipc.int.test.ts`, run against the real schema.

## A. Repeats and races (double click, double scan, replay)

| ID | Steps | Expected | Result |
| --- | --- | --- | --- |
| RACE-01 | `payments.register` twice with the same `requestId` | same receipt, one payment row | PASS |
| RACE-02 | `attendance.register` twice for the same student in one session | second `DUPLICATE`, one attendance row | PASS |
| RACE-03 | `payments.register` for the current month twice without `requestId` | second `ALREADY_PAID`, one active payment | PASS |
| RACE-04 | `handouts.pay` twice after reserve | second refused, one handout payment | PASS |

Note: the second payment of a **different** month is not a race but a normal operation; the invariant is "a month never exceeds its price", enforced inside the transaction (`payments.int.test.ts`).

## B. State transitions

| ID | Scenario | Expected | Result |
| --- | --- | --- | --- |
| STATE-01 | Archive a student with a payment, then scan them, then restore | scan `NOT_FOUND`; detail keeps the payment; restore allows scanning again | PASS |
| STATE-02 | Permanent delete | absent from every list; row anonymised (`طالب محذوف #code`), phone null, `deleted_at` set; delete log exists | PASS (design: no hard delete) |
| STATE-03 | Cancel a receipt | revenue drops to 0; row `cancelled`; second cancel `ALREADY_CANCELLED` | PASS |
| STATE-04 | Move a student to another group, then scan in a session created after the move | `OUTSIDE_GROUP`; with `makeup:true` a makeup row is written | PASS |
| STATE-04b | (observed) Scan in a session that started before the move | allowed — the roster is a snapshot | expected behaviour, no defect |

## C. Boundary values

| ID | Input | Expected | Result |
| --- | --- | --- | --- |
| BOUND-01 | student name 1 char; archive reason 2 chars; note 2001 chars | `INVALID_INPUT` | PASS |
| BOUND-02 | expense 0, −500, 12.5 piasters | `INVALID_INPUT` (integers ≥ 1) | PASS |
| BOUND-03 | 13 payment months; page size 201; exam max degree 0 and 1500 | `INVALID_INPUT` | PASS |
| BOUND-04 | exam degree 21 of 20, and −1 | `DEGREE_OUT_OF_RANGE`, `INVALID_INPUT`; 20 accepted | PASS |
| BOUND-05 | group capacity 1 with a second student, with and without `overrideCapacity` | `CAPACITY_FULL`, then accepted with `capacityWarning:true` | PASS |

## D. Time and settings

| ID | Scenario | Expected | Result |
| --- | --- | --- | --- |
| TIME-01 | `general.preventWorkAfterClose` on, window 14:00–18:00, clock 10:00 | secretary write `AFTER_HOURS`; secretary read fine; admin write fine | PASS |
| STALE-01 | Archive a group, then move students into it | refused | PASS |

## E. Probes that found nothing (recorded so they are not repeated blindly)

- Duplicate student names: allowed (two distinct codes) — intended.
- Same phone for two students: allowed — the phone is not a key.
- Searching with Arabic-Indic digits, tashkeel, or a partial name: normalised (covered by the unit suite).
- `students.get` with `code` instead of `id`: same redaction path.
- Session cancelled → register/end refused (`SESSION_CANCELLED`, covered by `sessions.int.test.ts`).
- Read-only licence mode → writes refused, reads allowed (`LICENSE_READ_ONLY`, covered by `registry`/`license` tests).
