# Stress run — 100k students / 500 groups

Generated: 2026-11-27T19:24:11.118Z
Scenarios: 138 — passed 137, failed 1

## Groups
| Group | Scenarios | Failed | Max ms | Mean ms |
|---|---|---|---|---|
| licence | 10 | 0 | 20 | 9 |
| students.read | 10 | 0 | 943 | 641 |
| students.search | 10 | 1 | 817 | 669 |
| students.filter | 8 | 0 | 924 | 690 |
| groups.read | 2 | 0 | 229 | 116 |
| sessions.read | 5 | 0 | 69 | 16 |
| reads | 20 | 0 | 28648 | 2003 |
| students.write | 7 | 0 | 2580 | 497 |
| groups.write | 1 | 0 | 202 | 202 |
| grades.write | 1 | 0 | 8 | 8 |
| exams.write | 4 | 0 | 721 | 363 |
| exams.read | 1 | 0 | 81 | 81 |
| payments.write | 6 | 0 | 62 | 39 |
| payments.read | 4 | 0 | 27 | 9 |
| expenses.write | 1 | 0 | 11 | 11 |
| settings.write | 2 | 0 | 9 | 7 |
| settings.read | 1 | 0 | 4 | 4 |
| handouts.write | 4 | 0 | 15 | 7 |
| handouts.read | 2 | 0 | 12 | 8 |
| backup | 3 | 0 | 4456 | 1834 |
| attendance.write | 12 | 0 | 3818 | 414 |
| concurrency | 4 | 0 | 34065 | 11968 |
| integrity | 1 | 0 | 5480 | 5480 |
| sessions.write | 3 | 0 | 812 | 739 |
| performance | 1 | 0 | 31 | 31 |
| ui | 14 | 0 | 4619 | 1533 |
| stability | 1 | 0 | 12 | 12 |

## Slowest
| Scenario | ms | Result |
|---|---|---|
| concurrency: 50 parallel list reads | 34065 | OK |
| reads: performance | 28648 | OK |
| concurrency: 20 parallel searches | 13631 | OK |
| reads: system info | 8603 | OK |
| integrity: pages 1-5 contain no duplicate students | 5480 | OK |
| ui: navigate to performance | 4619 | OK |
| backup: create a verified snapshot | 4456 | OK |
| attendance.write: register a makeup for a missed session | 3818 | OK |
| students.write: bulk move 500 students | 2580 | OK |
| ui: type an Arabic search on the 100k list | 2568 | OK |
| ui: navigate to dashboard | 2319 | OK |
| ui: navigate to system | 1814 | OK |
| ui: navigate to students | 1469 | OK |
| ui: navigate to groups | 1450 | OK |
| ui: navigate to attendance | 1424 | OK |

## Failures
- **students.search: search "0100000"** — no rows

## Console errors
None.
