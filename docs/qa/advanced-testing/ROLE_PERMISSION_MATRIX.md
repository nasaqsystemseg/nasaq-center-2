# Role and permission matrix — verified against `shared/permissions.ts`

Roles: `admin` (the teacher/owner), `secretary`. Teacher is **not** a separate account.

## Admin-only keys (`ADMIN_ONLY_KEYS`, cannot be granted to a secretary)

| Key | Meaning | Enforced by |
| --- | --- | --- |
| `page.settings` | settings screen | channel permission |
| `page.system` / `system.view` | system information | channel permission |
| `payments.cancel` | cancel a payment receipt | `payments.cancel`, `handouts.cancel` |
| `expenses.cancel` | cancel an expense | `expenses.cancel` |
| `exemptions.manage` | create/list/cancel exemptions | `exemptions.*` |
| `users.manage` | users and their matrix | `users.*` |
| `settings.manage` | change settings, grades, groups, exams, categories | `settings.update`, `grades.*`, `groups.*`, `exams.create` |
| `backup.manage` | backup, restore, delete backup | `backup.*` |
| `license.manage` | activation and licence | `license.get`, `license.activate` (when already active) |
| `data.reset` | reset operational data | `data.reset` |
| `students.delete` | permanent (anonymising) delete | `students.delete` |

## Secretary defaults (28 keys)

Pages: dashboard, groups, attendance, collection, payments log, handouts, exams, students, expenses, archive, barcode.
Actions: students.create/edit/archive, attendance.register/edit_after_end/makeup, collection.register_payment, handouts.reserve/pay/deliver, exams.enter/edit, followups.view/enter/edit, expenses.add.

Not granted by default (and not grantable): reports.view, reports.export, expenses.edit/cancel, followups.create, money_view, phone_view, custom_amount, page.performance, page.settings, page.system.

## Data redaction (main process, not UI)

| Channel | Without `money_view` | Without `phone_view` |
| --- | --- | --- |
| `students.list` / `students.get` | `state` → `stateForSecretary` (exempt becomes paid), `amountDueCents=0`, `exemptionPercent=0`, payment amounts 0 | `phone=null` |
| `students.list` search | — | phone search disabled in main (the renderer flag is ignored) |
| `students.list` payment filter | `exempt` returns nothing; `paid` includes exempt students | — |
| `payments.status` / `payments.months` | amounts 0, ratio 0, paid-by-month `{}`, exempt months are not "unpaid" | — |
| `payments.register` | amount echo 0; `ALREADY_EXEMPT` becomes `ALREADY_PAID` | — |
| `payments.list` / `.detail` / `.counts` / `.recent` / `.revenue` | amounts 0, counts `hidden:true` | — |
| `sessions.detail`, `attendance.card` | roster `paymentState` exempt→paid, amounts 0 | — |
| `handouts.*` | price/paid/remaining/deposit 0, deposit config null | — |
| `exemptions.list` | percent null (and the channel is admin-only anyway) | — |
| `reports.data`, `performance.data`, `dashboard.get` | zeros / `hidden` | — |
| `expenses.*`, `grades.*` | amounts/prices 0 | — |

## Verified enforcement

`electron/main/qa/advanced.ipc.int.test.ts` → **SEC-04, SEC-10**: a secretary session calling `payments.cancel`, `expenses.cancel`, `users.list`, `settings.get`, `logs.list`, `students.delete`, `backup.create`, `exemptions.create`, `exemptions.list` gets `FORBIDDEN` from the registry, before any handler runs.
`e2e/fresh/cross-role.spec.ts` → the same refusal on a running app.
