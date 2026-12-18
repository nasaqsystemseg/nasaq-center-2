# Cross-role confidentiality test cases

Roles: admin (creates the hidden record) → secretary (tries to learn it).
Automated in `electron/main/qa/advanced.ipc.int.test.ts` (INT) and `e2e/fresh/cross-role.spec.ts` (E2E, real app, empty profile, real login).

| ID | Precondition | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| SEC-01 | Admin creates a full exemption 2026-01..12 for student 1001 | Secretary calls `students.get` | `payment.state='paid'`, `exemptionPercent=0`, `amountDueCents=0`, no hidden state in the payload | **FAIL → fixed** (UI contract held, filter/error still leaked) → PASS |
| SEC-02 | Same | Secretary calls `students.list {payment:'exempt'}` | total 0 — the filter cannot enumerate exemptions | **FAIL** (returned the exempt student) → PASS |
| SEC-03 | Same | Secretary calls `students.list {payment:'paid'}` | contains the exempt student (they see «مدفوع») | **FAIL** → PASS |
| SEC-04 | Same | Secretary calls `exemptions.create`, `exemptions.list` | `FORBIDDEN` | PASS |
| SEC-05 | Same | Secretary calls `payments.register` for the student | neutral refusal — never `ALREADY_EXEMPT` | **FAIL** (`ALREADY_EXEMPT`) → PASS (`ALREADY_PAID`) |
| SEC-06 | Same | Secretary calls `payments.months` | `unpaid` empty; the exempt months are not offered for collection | **FAIL** (six unpaid months) → PASS |
| SEC-07 | Same | Secretary `sessions.detail`, `archive.day` | roster never `exempt`; archive payload clean | PASS |
| SEC-08 | Admin paid another student | Secretary `reports.data`, `performance.data`, `payments.list`, `payments.counts`, `dashboard.get` | admin pages `FORBIDDEN`; amounts 0; counts hidden | PASS (after the test used the real permission set) |
| SEC-09 | Student has a phone | Secretary `students.get`, `students.list`, phone search with `canSearchPhone:true` | phone null everywhere; phone search finds nothing | **FAIL** (renderer flag switched search on) → PASS |
| SEC-10 | A payment exists | Secretary calls every admin-only write/read | `FORBIDDEN` from the registry | PASS |
| SEC-E2E | Empty profile: admin creates an exempt student, a paying student and a secretary via Settings | Log out, sign in as secretary with the PIN, then check channels and screens | Paid chip, no «معفي» option or text, collection says «مسدد», exemptions `FORBIDDEN`, payment log amounts 0 | PASS (after QA-06) |

## Indirect leak probes (all negative after the fixes)

- Toast and dialog text on collection for an exempt student («مسدد», no exemption sentence).
- Printed receipt: amount 0 without `money_view` (`receipt.int.test.ts`).
- Logs: `logs.list` needs `settings.manage`, so a secretary cannot read details.
- `students.get` for a deleted student: anonymised, no name/phone.
- Dashboard alerts: the secretary variant carries no exemption wording.
