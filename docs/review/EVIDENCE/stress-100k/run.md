# Stress run — 100k students / 500 groups

Generated: 2026-11-27T19:44:45.398Z
Scenarios: 138 — passed 138, failed 0

## Groups
| Group | Scenarios | Failed | Max ms | Mean ms |
|---|---|---|---|---|
| licence | 10 | 0 | 21 | 8 |
| students.read | 10 | 0 | 146 | 79 |
| students.search | 10 | 0 | 104 | 84 |
| students.filter | 8 | 0 | 854 | 507 |
| groups.read | 2 | 0 | 213 | 109 |
| sessions.read | 5 | 0 | 69 | 16 |
| reads | 20 | 0 | 25751 | 1466 |
| students.write | 7 | 0 | 2764 | 771 |
| groups.write | 1 | 0 | 219 | 219 |
| grades.write | 1 | 0 | 8 | 8 |
| exams.write | 4 | 0 | 5072 | 1932 |
| exams.read | 1 | 0 | 82 | 82 |
| payments.write | 6 | 0 | 128 | 57 |
| payments.read | 4 | 0 | 42 | 14 |
| expenses.write | 1 | 0 | 2368 | 2368 |
| settings.write | 2 | 0 | 11 | 9 |
| settings.read | 1 | 0 | 4 | 4 |
| handouts.write | 4 | 0 | 16 | 8 |
| handouts.read | 2 | 0 | 14 | 9 |
| backup | 3 | 0 | 1446 | 830 |
| attendance.write | 12 | 0 | 3033 | 364 |
| concurrency | 4 | 0 | 3738 | 1688 |
| integrity | 1 | 0 | 550 | 550 |
| sessions.write | 3 | 0 | 5313 | 4153 |
| performance | 1 | 0 | 111 | 111 |
| ui | 14 | 0 | 4165 | 1558 |
| stability | 1 | 0 | 14 | 14 |

## Slowest
| Scenario | ms | Result |
|---|---|---|
| reads: performance | 25751 | OK |
| sessions.write: generate a week of sessions | 5313 | OK |
| exams.write: re-entering the score updates it | 5072 | OK |
| sessions.write: cancel the next day with a reason | 4745 | OK |
| ui: navigate to performance | 4165 | OK |
| concurrency: 20 parallel searches | 3738 | OK |
| ui: navigate to dashboard | 3101 | OK |
| attendance.write: late payment blocks attendance when enabled | 3033 | OK |
| concurrency: 50 parallel list reads | 2842 | OK |
| students.write: bulk move 500 students | 2764 | OK |
| sessions.write: create an extra open session | 2400 | OK |
| expenses.write: create and cancel an expense | 2368 | OK |
| ui: type an Arabic search on the 100k list | 2212 | OK |
| exams.write: enter a score by code | 2163 | OK |
| students.write: move the student to another group | 2068 | OK |

## Failures
None.

## Console errors
None.
