# Realistic workday scenarios

Scenarios were run as chains of production channels on a fresh schema, and — for scenario C — on the real app from an empty profile.

## Scenario A — new student (admin)

1. Create student «طالب إعفاء سري», grade 1 → code 1001-class row, code sequence advanced.
2. Assign group → assignment row with `from_date`.
3. Read the student → detail has the group, no payments.
4. Register attendance in today's session → attendance row, session started.
5. Register a payment → one receipt, state paid.
6. Read the payments log → one row, then read the students list → state paid.
**Result:** consistent (covered by `journey.spec.ts` and INT-03).

## Scenario B — existing student

1. Move the student to another group.
2. Scan in a session created after the move → `OUTSIDE_GROUP`, then makeup → `makeup` row.
3. Pay the next month (advance) → a second receipt.
4. Student detail shows both payments and the makeup.
**Result:** PASS (INT-04, RACE-03, `payments.int.test.ts`).

## Scenario C — confidential admin operation (the core of this round)

1. Admin creates the exempt student and a paying student on an empty profile (E2E).
2. Admin creates a full exemption for 2026.
3. Admin creates a secretary through Settings → الحسابات (username, PIN 4 digits, default permissions).
4. Log out; secretary signs in with the PIN on the login screen.
5. Secretary opens the students screen: the exempt student shows a paid chip; the «معفي» filter does not exist.
6. Secretary opens collection and enters the code: «الاشتراك مسدد — لا يمكن تسجيل دفع جديد لنفس الشهر.»
7. Secretary calls `exemptions.list` and `payments.register` for that student: `FORBIDDEN`, `ALREADY_PAID`.
8. Secretary reads the payments log: amounts 0.
**Result:** PASS after QA-01..QA-05; the first run showed the exemption leaking through three channels (see `BUGS_AND_ROOT_CAUSES.md`).

## Scenario D — complex financial workflow

1. Part payment for the first month (prorated ratio, `payments.int.test.ts`).
2. Second payment covering the remainder → the month total never exceeds the price.
3. Cancel the receipt with a reason → revenue 0, rows cancelled (not deleted).
4. Re-enter the payment → new receipt number, new rows.
**Result:** PASS (`payments.int.test.ts`, STATE-03).

## Scenario E — unexpected sequence (stale screen)

1. Open the student in the list.
2. Move the student to another group from the group screen.
3. Return to the old session screen and scan the code.
4. The session keeps its started roster, so the scan is accepted; a session started later refuses with `OUTSIDE_GROUP`.
**Result:** PASS — the snapshot is intentional (SPEC 5.6) and documented in `DECISIONS.md`.

## Scenario F — double click on save (added)

1. Click «تسجيل دفع» twice with the UI's `requestId`.
2. The second call replays the same receipt; one payment row.
**Result:** PASS (RACE-01).
