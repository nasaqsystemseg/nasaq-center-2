# NEXT — v1.2.2 (second-review fixes) built and verified

**Session 2026-11-28 (round two):** the eight criticisms from the teacher round on 1.2.1 are fixed and verified in the running app (`artifacts/persona/phase17.mjs` + `phase17.log`, shots `s17-*`, no page errors): migration 6 enables `attendance.allowLate` on existing databases so the card shows «متأخر» again; the collection banner no longer contradicts the auto-class hint; payment lateness is labelled «متأخر سداد»; alerts page 25 at a time instead of 146 rows; the weekly grid marks today and opens the group editor; the dashboard KPI says «غيابات اليوم»; the student exam chart shows with a single exam; and the collection keypad/side columns are equal height. `npm run verify` green (161 unit / 307 integration). Snapshot: `snapshots/Nasaq-Center-1.2.2-2026-11-28-1324.zip`.

---

# Previous — v1.2.0 (teacher-review fixes) built and verified

**Session 2026-11-28 (review fixes):** the teacher-persona review was taken as the work list. Nine defects are fixed and verified in the running app (`artifacts/persona/phase13.mjs`, log + `shots/s13-*.png`): exam entry counter counts the exam group (2/42 instead of 1/84), late/absent buttons during a session, the outside-group card's primary action is «تسجيل تعويض», score replacement needs a second Enter with an explicit «10 ← 7» confirmation, attendance remembers the last session, a weekly grid (`اليوم/الأسبوع`), a «تركيز» toggle that hides payment states, collection resolves the class from a scanned code, and alert rows open the student. Added: weekly schedule, focus mode, exam roster Excel export, student exam-progress chart (built, not visually opened). Not added yet: session note/homework, per-student homework, printable student report, group export, reminders. Source snapshots: `snapshots/Nasaq-Center-1.1.2-baseline.zip` and `snapshots/Nasaq-Center-1.2.0-2026-11-28-1303.zip` (notes beside them; regenerate with `node scripts/snapshot.mjs --notes docs/releases/1.2.0.md`). `npm run verify` green (161 unit / 307 integration).

---

# Previous — v1.1.2 (keygen pairing guard) shipped

**State:** All 75 tasks in `docs/plan/TASKS.md` are DONE (`Stages: L=1 D=1|- T=1 R=1`); `node scripts/progress.mjs` reports **100.0% (377/377)**; `node scripts/gate.mjs G5` exits 0 on the tagged tree; `docs/review/DEVIATIONS.md` has no OPEN rows and `docs/review/BUGS.md` has no open P0–P2.

**Tag:** `v1.1.2` (2026-11-27) — patch on top of `v1.1.1`: the keygen could still sign with a pair the app does not trust, so generated keys were refused and the owner had no key-file passphrase (B-022, C-042).
**Evidence:** `docs/review/EVIDENCE/T-122.md`, `docs/review/EVIDENCE/T-121.md` + `simulation.log` / `simulation-summary.json`.

**Last session (stress run):** the owner asked for a real run at scale. The app was driven on an isolated profile with **100,000 students / 500 groups** (47.2 MB encrypted DB) through **138 IPC scenarios** plus an **8-step licence lifecycle** — **145/146 passed**, no console errors, no freeze. The run found two product defects, both fixed and re-verified: **B-033** (a digits-only phone query was parsed as a student code, so phone search never ran) and the list payload being filtered in JavaScript. `students.list` now filters/sorts/counts/pages in SQL (deep page 75 ms vs 609, text search 62–104 ms vs 590–817, 50 parallel reads 3.7 s vs 34.1) and the performance table is paged 50 rows instead of rendering 100k. A post-fix run is **138/138**; `performance.data` still ships 39 MB of metrics (≈2.7 s) and needs server-side pagination if instant loading is required. Harness: `scripts/stress/{seed,run,expiry}.mjs`; evidence and full Arabic report in `docs/review/EVIDENCE/stress-100k/`.

**Last session (T-123):** a review of 1.1.2 produced ten defects, all fixed in source with regression tests: phone matching on text queries, the `3ث` grade shortcut and `مج 1`/`مج 11` group matching (B-024…B-026); activation accepting expired keys, raw English failure codes on the activation screen, days-left including grace, and the licence gate writing on every IPC call (B-023, B-027…B-029); auto-refresh depending on a channel-name regex and unmapped error codes (B-030, B-031); packaged navigation allowing `http://localhost` (B-032). `npm run verify` is green (152 unit / 291 integration) and every new test is listed in `docs/review/EVIDENCE/T-123.md`. The 1.1.2 installers were **not** rebuilt; rebuild and rerun the packaged simulation before publishing 1.1.3.

**Last session (T-122):** the owner reported activation still failing and the keygen asking for a passphrase he never received. Reproduction showed the tool profile held a pair whose public key differs from the build's, and the key it had already issued fails signature verification. Fixed by binding the keygen to the build key (C-042, B-022), mapping activation failures to Arabic, accepting BOM-prefixed `.nsqlic`, and shipping the operator bundle with the pair, its passphrase and a ready licence. Verified: `npm run verify` (148 unit / 284 integration), simulation 29/29 on 1.1.2, and a freshly signed licence for the reported device verifies with the app's public key.

**Previous session (T-121):** drove the packaged build with `node scripts/simulate-full.mjs` from an empty profile: keygen → licence → activation → grades, secretary, group, student + photo, session, attendance, payment, archive edit/cancel/re-add, exemption and secretary view, handout deposit, exam, expense, reports, alerts, performance, barcode, settings export, backup, restart, encryption. 29/29 steps passed; revenue 25,000 piasters (cancelled deposit excluded); licence survived the restart. The run exposed two defects:

- **B-021 (P1)** — activation with the keygen was impossible: the app embedded a development public key whose private half was removed at T-110, and the keygen had no import path. Fixed by the 1.1.1 development re-key (C-041) and a validated «استيراد مفتاح خاص موجود» flow; the simulation now generates the key in the packaged keygen and activates the app with it, while a foreign-signed key is rejected.
- **B-020 (P3)** — closed panels queried `{ id: 0 }` and logged an IPC validation error on nearly every navigation. Fixed with `enabled` flags and covered by `src/components/panel-queries.test.tsx`; the final simulation logged zero `invalid input` lines.

**Verification on the 1.1.2 tree:** `npm run verify` exit 0 (148 unit / 284 integration); `PACKAGED_SMOKE_OK`; keygen smoke OK (172-char key); `node scripts/simulate-full.mjs` 29/29; `node scripts/gate.mjs G5` exit 0. The installer hashes are in `docs/RELEASE_NOTES.md`.

**Artifacts:**
- `release/Nasaq-Center-1.1.2-Setup.exe` — 145,797,938 bytes — sha256 `6c83659686954ab97af17f5e96aad02b04e3653dc9a3d8847977f6a271f302d8`
- `release-keygen/Nasaq-Keygen-1.1.2-Setup.exe` — 145,037,574 bytes — sha256 `8766220021652f43a94843873dfcc436cc79478c7d458d069b2ca937cf656005`
- Operator bundle: `release-keygen/تشغيل التفعيل/` (`app-pair.enc.json`, `app-pair.passphrase.txt`, ready licence, `اقرأني.txt`).

**Development signing pair:** the private half is **not in git**; it is `artifacts/dev-keys/app-pair.enc.json` with its passphrase in `artifacts/dev-keys/app-pair.passphrase` on this machine only. The keygen now refuses any other pair (C-042), so import this file and open it with that passphrase. Losing those files means rotating a new pair (and regenerating `docs/dev/test-license.txt`, the embedded public key and the release-guard fingerprint).

**Outstanding owner actions (not code):**
1. Rotate to the production pair offline (`docs/RELEASE_KEY_ROTATION.md`), keep the private key on two offline media, import it into the keygen, then rebuild both installers with the rotated public key. `npm run package:release` refuses the tree while the development fingerprint is embedded.
2. Code signing (DV-010) — installers are unsigned.
3. Hardware checks: real A4 print + scanner (DV-012), camera on the target machine, keygen window under the production key (J17-01).
4. Restore a 1.1.1 backup with its `.recovery` sidecar on a second physical device.

**Resume commands:** `npm run verify` · `node scripts/simulate-full.mjs` · `node scripts/smoke-packaged.mjs` · `node scripts/keygen-smoke.mjs` · `npm run test:e2e:fresh` · `npm run test:perf` · `npm run test:disaster` · `npm run soak` · `npm run visual` · `node scripts/gate.mjs G5`
