# Defects found, with root causes (advanced QA round, 1.4.7)

All six were reproduced with an executed test before the fix. Severity uses the project scale (P0 data/money/security, P1 core broken, P2 workaround exists, P3 polish).

## QA-01 (P1, confidentiality) — the payment filter enumerated exemptions

**Symptom.** A secretary chose «معفي» in the Students filter and got exactly the students an admin had exempted. The chip said «مدفوع», but the list itself was the hidden information.
**Where.** `electron/main/services/students.ts` `listStudents`, filter branch; the response was masked but the filter ran on the real state (`p.state === query.payment`).
**Root cause.** Redaction was applied to the *response* only. A query parameter that depends on a hidden field must be evaluated on the visible value.
**Fix.** `listStudents(..., { maskExempt })` compares `stateForSecretary` when the caller lacks `money_view`; `students.list` passes `maskExempt: !money`. «معفي» now returns 0 rows, «مدفوع» includes exempt students.
**Test.** SEC-02, SEC-03.

## QA-02 (P2, consistency) — the same filter hid exempt students from «مدفوع»

Part of QA-01: the secretary's «paid» filter skipped them even though the screen showed them paid. Same fix.

## QA-03 (P1, confidentiality) — error code told the secretary the student was exempt

**Symptom.** Collecting for a fully exempt student answered `ALREADY_EXEMPT` to the secretary («الطالب معفي»).
**Where.** `payments.register` handler propagated the service error unchanged.
**Root cause.** Error codes are an output surface and were not treated as one.
**Fix.** Without `money_view`, `ALREADY_EXEMPT` becomes `ALREADY_PAID` — the state the secretary is already shown.
**Test.** SEC-05, SEC-E2E step 4.

## QA-04 (P1, confidentiality) — unpaid months exposed the exemption

**Symptom.** The collection screen listed six "unpaid" months for an exempt student; the admin would see no dues.
**Where.** `payments.months` built the list from payments only (`unpaidMonthsFor`).
**Root cause.** Two different definitions of "due": one respects exemptions, the other does not.
**Fix.** Without `money_view`, months covered by a full exemption are removed from `unpaid`.
**Test.** SEC-06.

## QA-05 (P1, permission bypass) — the renderer could enable phone search

**Symptom.** A secretary calling `students.list` with `canSearchPhone: true` (and a phone in `q`) found the student. The UI never sends that flag without `phone_view`, but a payload is not a permission.
**Where.** `students.list` forwarded `input.canSearchPhone` to the query builder.
**Root cause.** A permission decision was taken from IPC input.
**Fix.** The handler passes `canSearchPhone: hasPermission(phone_view)`; the flag is a hint, never the gate.
**Test.** SEC-09.

## QA-06 (P3, UX) — a secretary who signed in landed on a forbidden page

**Symptom.** Sign in as secretary while the app was on `#/settings` → «لا توجد صلاحية» instead of the dashboard.
**Where.** `src/screens/auth/LoginScreen.tsx` — `onBootstrap` switched the shell without touching the route.
**Root cause.** The route survived a role change.
**Fix.** Both login paths navigate to `dashboard` after a successful sign-in. The «معفي» filter option is also hidden without `money_view` (`StudentsScreen`).
**Test.** SEC-E2E, INT-11.

## Not defects (recorded so they are not "fixed" later)

| Observation | Why it stays |
| --- | --- |
| `students.get` answers for a deleted student with «طالب محذوف #code» | No hard delete (SPEC). The row keeps the money history; identity is scrubbed. |
| A moved student is still accepted in a session that already started | The roster is a snapshot at session start (SPEC 5.6). A later session refuses with `OUTSIDE_GROUP`. |
| Two students may share a name or a phone | The student code is the key; the owner asked for this. |
| `reports.data` and `performance.data` are `FORBIDDEN` for a secretary | Those pages are not in the secretary defaults; the channel, not the menu, is the gate. |

## Test flake fixed (not a product defect)

`e2e/fresh/followups.spec.ts` asserted a toast that could be the previous one under full-suite load and then left the screen before the weekly score was saved. The spec now polls `followups.recent` for the student's code (real data), which removes the flake without weakening an assertion.
