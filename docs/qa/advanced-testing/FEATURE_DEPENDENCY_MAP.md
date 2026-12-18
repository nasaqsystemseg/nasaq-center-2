# Feature dependency map

Forward = what a write touches. Reverse = what breaks or shows wrong data when the record changes.

## Forward

| Action | Writes | Readers that must change |
| --- | --- | --- |
| `students.create` | `students`, `student_group_assignments`, `student_code_sequence`, `logs` | students list, groups roster, capacity, dashboard counts |
| `students.update` (group change) | `student_group_assignments` (`to_date`), `logs` | groups roster, future attendance, group KPI |
| `students.archive` / `restore` | `students.status`, `logs` | every list, collection, alerts, archive |
| `students.delete` | anonymised row, `attendances`/`exam_scores` deleted, `payments` kept, logs scrubbed | students list (gone), payments log (kept), alerts (gone) |
| `attendance.register` | `attendances`, maybe `sessions.status`, `session_roster`, `logs` | session counters, student detail, dashboard «حضور اليوم», archive day, performance |
| `sessions.end` | `sessions`, auto `absent` rows | absences, risk, alerts, archive |
| `payments.register` | `payments` (1..12 rows), `payment_requests`, `students.first_month_locked_at`, `logs` | collection card, payments log, revenue, reports, receivables, dashboard, student card |
| `payments.cancel` | `payments.status` on the whole receipt, `logs` | revenue, reports, collection state |
| `exemptions.create` | `exemptions`, `logs` | payment state, collection, dashboard late count, reports, receivables, rosters (masked) |
| `handouts.*` | `handout_operations`, `payments(kind=handout)`, `logs` | handout state, revenue, student card, payments log |
| `exams.enterScore` | `exam_scores`, `logs` | exam summary, student exams, performance, risk |
| `expenses.*` | `expenses`, `logs` | expenses summary, reports (profit), never revenue |
| `settings.update` | `settings`, `logs` | work window, late rules, printing, everything that reads a setting |

## Reverse (change here → check there)

| Changed record | Must re-check |
| --- | --- |
| Student group membership | attendance (roster snapshot!), groups roster, capacity, collection (grade price unchanged) |
| Student status (archived/deleted) | attendance scan, exams entry, collection, dashboards, archive |
| Payment cancelled | revenue, reports, receivables, payments log counters, student card |
| Exemption created/cancelled | collection card, secretary view, unpaid months, dashboard late count, reports |
| Grade price | new payments only (old rows keep their snapshot), collection display |
| Session cancelled/reopened | absences, archive day, attendance counters |
| User permissions | every channel of that user (main-side, immediate) |
| Work window settings | non-admin writes only |

## Cross-feature traps confirmed by tests

1. **Exemption × every money surface.** Masking `students.get` alone is not enough: the filter, the error code and the unpaid-month list each leaked it (QA-01, QA-03, QA-04).
2. **Roster snapshot × group move.** A moved student stays eligible in a session that already started; only a new session treats them as an outsider (`STATE-04`).
3. **Delete × money history.** The row is anonymised, so `students.get` still answers for an old id — by design, but it must carry no identity (`STATE-02`).
4. **Cancel × revenue.** Revenue is computed from active rows only, so a cancel immediately drops the total and cannot be repeated (`STATE-03`).
5. **Capacity × bulk move and create.** Both paths enforce capacity and both need an explicit override (`BOUND-05`).
