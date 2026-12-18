# Data integrity report

Two sources were used together: the channel response (what the UI gets) and raw SQL on the same database (`f.db.prepare(...)`) in the integration suite. A case passes only when both agree.

## Checked after every write

| Rule | How it was checked | Result |
| --- | --- | --- |
| Money is stored as integers | expense 12.5 refused; all amounts come from `amountCents` columns | PASS |
| Revenue counts active rows only | `payments.revenue` before/after a cancel | PASS |
| Cancel keeps the row | `SELECT status FROM payments WHERE id=?` → `cancelled` | PASS |
| No duplicate live attendance | `COUNT(*)` after a double scan = 1 | PASS |
| No duplicate payment for one `requestId` | `COUNT(*)` = 1 after two calls | PASS |
| No duplicate handout payment | `COUNT(*)` of handout payments = 1 | PASS |
| A full exemption is a real row | `exemptions` row active, `to_month` set | PASS |
| Deleted student leaves no identity | row `deleted_at` set, `name` = «طالب محذوف #code», `phone` null | PASS |
| Group assignment has history | `student_group_assignments.to_date` set on move | PASS (INT-04) |
| Logs are written in the same transaction | `students.delete` log exists; delete counts recorded | PASS |
| Attendance belongs to a session | every attendance row written through `attendance.register` carries `session_id` (NOT NULL) | PASS |
| Mockup-free evidence | no mocks, no seed data in the integration suite (fixture uses the real migrations) | PASS |

## Orphans and foreign keys

- `PRAGMA foreign_key_list` is enforced by SQLite; deleting a student is deliberately **not** a delete: referencing rows (payments) stay valid.
- Attendance and exam scores **are** deleted with a permanently deleted student (by design), and the log records the counts.
- No orphan check found an inconsistency after the scenario runs.

## Timestamps

Every row written by a channel uses the injected clock (`ctx.now()` → `toLocalISO`) — the integration suite froze it at 2026-01-20 10:00 and all rows carried that local time. The timezone suite (`npm run test:tz`) re-runs the same assertions under `Africa/Cairo` and `UTC` and is part of `npm run verify`.

## What was not checked

- A real power loss in the middle of a write (covered by the disaster suite, not re-run here).
- Concurrent processes (the app is single-instance and serialises IPC; two windows are not possible by design).
- Restore of a backup created by 1.4.7 on a second physical device (hardware, owner action).
