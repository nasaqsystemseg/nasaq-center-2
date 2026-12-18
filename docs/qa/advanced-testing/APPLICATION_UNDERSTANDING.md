# Advanced application understanding — Nasaq Center 1.4.7

Written before testing, from the source (no assumptions).

## Architecture

| Layer | Where | What it owns |
| --- | --- | --- |
| Main process | `electron/main` | SQLite (SQLCipher) database, services, licence, printing, backups, IPC registry |
| IPC boundary | `electron/main/ipc/registry.ts` | Auth gate, permission gate, zod input/output, one transaction per write, `data:changed` broadcast, error-code mapping |
| Preload | `electron/preload` | Typed `window.api.invoke` only; renderer never touches Node |
| Renderer | `src/` | React 19 screens, components from `src/components/ui`, tokens only |

- **157 IPC channels** (`grep "registry.add('" electron/main/ipc/*.ts`), 46 permission keys.
- Every channel declares `input`, `output`, a `permission` (or `public`), and `write`. The registry adds `write` inside a transaction; a handler that needs its own transaction says `manualTransaction`.
- Errors are thrown as `CODE:detail`; the registry returns `error.code` from the prefix and the Arabic message comes from `errorText` in the renderer.
- Global gates before the handler: licence (`NOT_ACTIVATED`, `LICENSE_READ_ONLY`), screen lock (`LOCKED`), work window for non-admins (`AFTER_HOURS`).

## Roles

Two roles only: `admin` and `secretary` (`users.role`). There is no separate "teacher" account — the owner uses the admin account.

- An admin passes every permission key (`hasPermission` returns true immediately).
- A secretary gets `SECRETARY_DEFAULTS` (28 keys), minus anything in `ADMIN_ONLY_KEYS` (12 keys: settings, system, cancels, exemptions, users, backup, licence, data reset, permanent delete), plus per-user rows in `user_permissions`.
- `ADMIN_ONLY_KEYS` cannot be granted to a secretary, even through the users screen.

## Data model (business critical)

`students` (anonymised, never hard-deleted) → `student_group_assignments` (history via `to_date`) → `groups` → `grades` (prices).
Attendance hangs on `sessions`: `sessions` → `session_roster` (snapshot at start) and `attendances` (unique live row per session+student, cancel keeps the row).
Money: `payments` (one row per month, `receipt_no` shared), `payment_requests` (idempotency), `exemptions` (full/percent with a month window), `handout_operations` + `payments(kind='handout')`, `expenses`.
Scores: `exams` (`kind` = exam | daily | weekly) → `exam_scores` (one per student), `followups.*` reuse the same tables with `kind` narrowed.
Audit: `logs` (every write, one row in the same transaction; student identity scrubbed on delete).

## Invariants that tests must protect

1. Money is integer piasters; revenue = active subscription + handout payments; expenses never enter revenue; a cancelled payment leaves revenue.
2. No hard delete: payment/exemption/expense/attendance cancel = status + reason; students are archived or anonymised; users are disabled.
3. One path per rule: payment state, lateness, absences, risk and "today" counts come from `electron/main/domain` and `services`, never recomputed in the renderer.
4. Confidentiality is enforced by removing fields at the IPC boundary, not by hiding a button.
5. A receipt is idempotent through `requestId`; a month never exceeds its recorded price.
6. A session roster is a snapshot: a student who leaves the group stays eligible in a session that already started.

## Failure points found while reading (the basis of the test cases)

| Area | Risk |
| --- | --- |
| `students.list` payment filter | The filter ran on the real state in JavaScript while the response is masked — a filter can reveal the hidden state |
| Error codes | `ALREADY_EXEMPT` and friends describe hidden money state to a secretary |
| Renderer-supplied flags (`canSearchPhone`, `canCustomAmount`) | A payload must never be the permission |
| `payments.months` | Unpaid months were computed from payments only, ignoring exemptions |
| Nightly work window | Applies to writes of non-admins only; reads must stay open |
| Delete | The row stays (anonymised) — `students.get` must not show identity |
| Session roster snapshot | Moving a student does not invalidate a started session |

## How the evidence is produced

- `electron/main/qa/advanced.ipc.int.test.ts` — 25 integration cases on a real schema through the real registry (no mocks).
- `e2e/fresh/cross-role.spec.ts` — the real app on an empty profile: admin creates a secretary and a hidden exemption, the secretary signs in through the login screen, then the channels and screens are checked.
- Full regression: `npm run verify`, `npm run test:e2e:fresh`.
