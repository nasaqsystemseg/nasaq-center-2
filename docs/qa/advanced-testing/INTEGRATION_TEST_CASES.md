# Cross-feature integration test cases

Each case links two or more features and checks the second feature's data, not only the first response.

| ID | Chain | Steps | Verified in the second feature | Result |
| --- | --- | --- | --- | --- |
| INT-01 | Exemption → students list → collection → payments log | Create a full exemption, then read the student from each surface as admin and as secretary | list state, paid filter, unpaid months, payment attempt | PASS (after QA-01..QA-04) |
| INT-02 | Payment → revenue → cancel → revenue | Pay, read `payments.revenue`, cancel, read again | `revenueBetween` uses active rows only | PASS |
| INT-03 | Attendance → session counters → archive day → student detail | Register present, read `sessions.detail`, `archive.day`, `students.get` | the same student appears once in each | PASS |
| INT-04 | Group move → attendance eligibility → makeup | Move a student, then scan in an old-snapshot session and in a fresh session | `OUTSIDE_GROUP` only in the fresh session; makeup row typed `makeup` | PASS |
| INT-05 | Archive → attendance → restore → attendance | Archive, scan (refused), restore, scan (accepted) | `students.status` gates the scan | PASS |
| INT-06 | Delete → students list → money history → logs | Delete a student with history | gone from lists, anonymised row, delete log without a name | PASS |
| INT-07 | Handout reserve → pay → second pay | Reserve, pay, pay again | one active handout payment | PASS |
| INT-08 | Exam create → score → range guard | Create 20-mark exam, try 21, −1, 20 | `exam_scores` holds only the valid value | PASS |
| INT-09 | Settings work window → secretary write → admin write | Turn on `preventWorkAfterClose`, window 14:00–18:00 | secretary `AFTER_HOURS`, admin allowed, reads open | PASS |
| INT-10 | Capacity → create → bulk move | Capacity-1 group: create second student, then bulk move two students in | `CAPACITY_FULL` both ways; override writes `capacityWarning` | PASS |
| INT-11 | Login role → route | Secretary signs in while the hash is `#/settings` | lands on the dashboard, settings shows no-permission only if opened | PASS (after QA-06) |
| INT-12 | Permissions → channel refusal | Secretary calls admin channels directly | `FORBIDDEN` before the handler | PASS |

## Inverse checks (repeat the operation backwards)

- Pay → cancel → pay again: allowed (a new receipt), the old one stays cancelled (`payments.int.test.ts`).
- Restore → archive → restore: state follows the last action, both logged.
- Exemption create → cancel: state returns to late/due (`payments.int.test.ts`).

## Not covered by new cases (existing coverage)

Receipt printing, PDF export, backups/restore, licence expiry and read-only mode, barcode decoding — they have their own suites (`receipt.int.test.ts`, `system.int.test.ts`, `license.int.test.ts`, e2e barcode) and were re-run through `npm run verify`.
