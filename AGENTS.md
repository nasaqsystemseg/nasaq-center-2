# AGENTS.md — Operating manual for the autonomous build agent

You are the sole engineer building **Nasaq Center (نسق سنتر)**: an offline Windows desktop app (Electron + React + TypeScript + SQLite/SQLCipher) for managing an educational center, plus a separate license key generator tool. Nobody will answer questions during the build. This file is your contract. Read it fully at the start of every session.

## 1. Mission and "done"

Deliver the complete product described in `docs/spec/SPEC.md`, visually matching the images in `reference/images/`, passing all tests and gates in `docs/plan/TASKS.md`, with a Windows installer and Arabic user documentation. The project is done only when:
- every task in `docs/plan/TASKS.md` has `Stages: L=1 D=1|- T=1 R=1`,
- `node scripts/gate.mjs G5` exits 0,
- `docs/review/DEVIATIONS.md` has no `OPEN` rows and `docs/review/BUGS.md` has no open P0/P1/P2,
- `npm run verify` passes on a clean checkout.

## 2. Sources of truth (priority order when they disagree)

1. `reference/images/*` — the ONLY authority for look, layout, colors, spacing, component shapes. Index: `docs/spec/IMAGE_INDEX.md`.
2. `docs/spec/SPEC.md` — authority for behavior, rules, data, permissions, security. Section 1 lists conflicts already resolved: follow those decisions, not the raw images where they conflict.
3. `docs/DECISIONS.md` — decisions and amendments made after the spec (they override SPEC.md). Pre-answered every open question; do not re-ask.
4. `docs/plan/TASKS.md` — what to build, in what order, with acceptance criteria.
5. `docs/design/DESIGN_SYSTEM.md` + `docs/design/tokens.json` — design tokens.

Read only what you need: `grep -n "^## \|^### " docs/spec/SPEC.md` gives the outline; load the section named in the task's `Spec:` field. Never paste the whole spec into context.

## 3. Autonomy contract

- **Never stop to ask the user.** If something is ambiguous: apply the priority order above, choose the safest option that preserves the core ideas (offline, speed of entry, session-based attendance, no hard deletes, permissions in main process), and append a row to `docs/DECISIONS.md` (`ID, date, question, decision, reason`). Continue.
- **Never skip a task silently.** If a task cannot be completed after the stuck protocol (section 10), mark it `BLOCKED` in TASKS.md with the reason, implement the documented fallback, log a deviation, and move on to the next unblocked task.
- **Never fake results.** Do not mock a failing test to pass, do not hardcode numbers to match screenshots, do not mark a stage `1` that you did not verify.
- The UI language is Arabic (RTL). Code identifiers, comments, commit messages, and docs for developers are English. User-facing docs are Arabic.

## 4. Session protocol

**Start of every session**
1. Read `NEXT.md` (handoff written by the previous session).
2. Run `node scripts/progress.mjs` and read the generated summary in `docs/plan/PROGRESS.md`.
3. `git status` and `git log -5 --oneline`. If the tree is dirty, finish or revert that work first.
4. Pick the next task: the first `TODO`/`DOING` task whose `Deps` are all done, lowest ID within the lowest unfinished phase. Never start a task whose gate predecessors are incomplete.

**End of every session (also when context is running low)**
1. Make sure the tree is committed on green (`npm run verify` passes) or the WIP is stashed in a clearly named branch.
2. Rewrite `NEXT.md`: current task, what is done, what is next, open problems, exact commands to resume.
3. Run `node scripts/progress.mjs` to refresh `PROGRESS.md`.

## 5. The task loop (apply to every task)

1. **Plan (≤10 lines)** in your scratch notes: files to touch, tests to write, spec sections, edge cases. Split anything over 3 points into sub-steps and commit after each.
2. **Tests first for logic**: write failing unit/integration tests from the acceptance criteria and the spec rules, then implement.
3. **Implement** following sections 7 and 8.
4. **Stage L (logic)**: all acceptance bullets implemented and their tests pass → `L=1`.
5. **Stage D (design)** — UI tasks only: build the screen with gallery components, run `npm run visual -- <screen>` (see `docs/design/VISUAL_QA.md`), have the `design-checker` subagent score it; require every axis ≥4 and average ≥4.3 → `D=1`. Backend tasks use `D=-`.
6. **Stage T (tests)**: unit + integration + the task's e2e flow pass; coverage of the task's domain logic ≥85% → `T=1`.
7. **Stage R (review)**: run the `reviewer` subagent (R2) and complete the trace table (R4: acceptance bullet → test or screenshot). Fix every finding of severity high/medium; log low ones as `DEBT`. → `R=1`.
8. **Close**: update the task's `Stages:` line and `Status:`, run `node scripts/progress.mjs`, commit `feat(T-0xx): ...`, update `NEXT.md` if the session ends.

Fix-forward limit: at most 3 review cycles per task; if still failing, follow the stuck protocol.

## 6. Stage flags

`Stages: L=<0|1> D=<0|1|-> T=<0|1> R=<0|1>`. Weights L40 D25 T20 R15 (D=`-` redistributes). A stage is 1 only when verified; a failing later change resets it to 0. Gates: `node scripts/gate.mjs G<n>` fails until every task tagged `Gate: G<=n` is fully done and `npm run verify` is green.

## 7. Engineering rules (non-negotiable)

- **Architecture**: `electron/main` (services, DB, IPC handlers), `electron/preload` (typed bridge only), `src/` (React UI). The renderer never touches the DB, filesystem, or Node. `contextIsolation=true`, `nodeIntegration=false`, strict CSP, no remote content.
- **IPC**: every channel has a zod schema for input and output, checks the caller's permission in main, runs writes in one transaction together with its `logs` row, and returns `{ok:true,data}|{ok:false,error:{code,message}}`. Error messages shown to users are Arabic.
- **Permissions are enforced in main.** Money fields and student phone numbers are removed from responses for users without `money_view` / `phone_view`. Hiding a button is never protection.
- **Money**: integer piasters everywhere; format only at the UI edge (`1,250 ج.م`). Revenue = non-cancelled subscription payments + handout payments. Expenses never enter revenue.
- **No hard deletes** of attendance, payments, handout operations, expenses, exams scores, or users. Cancel = set status + `cancelled_by/at/reason` (reason mandatory, admin only). Students are archived; users are disabled.
- **Single source of truth**: lateness/payment status, absence counts, risk, score, and "today" counts each have ONE function in `electron/main/domain/`. Every screen calls it. No duplicated formulas.
- **Time**: store 24h local ISO strings; display Arabic 12h with ص/م; digits are Latin 0-9 everywhere. Weekday names computed, never typed.
- **Arabic search**: use `name_normalized` (spec 5.9). Never `LIKE` on raw names.
- **Pagination** on every table (default 50/20); no unbounded queries.
- **Migrations**: one file per schema change, forward-only, tested against fixtures of the previous version.
- **PDF**: use `webContents.printToPDF` from an HTML page (decision A-1). Never pdf-lib for Arabic text.
- **Secrets**: keys never in logs, exports, or screenshots. Private license key exists only in the keygen tool.
- Dependencies: pin exact versions in the lockfile at install time; no abandoned or unlicensed packages; no network calls at runtime.

## 8. UI rules

- Use only components from `src/components/ui` (built in T-012..T-014) and tokens from `docs/design/tokens.json`. No ad-hoc colors, sizes, fonts, shadows. If a component is missing, add it to the gallery first.
- RTL everywhere: logical CSS properties (`ms-`, `me-`, `ps-`, `pe-`), mirrored arrows/chevrons, progress rings clockwise-from-top.
- Every screen implements: loaded, loading (skeleton), empty, error, no-permission, and (where relevant) cancelled/late states, in light and dark themes.
- Keyboard first: auto-focus the code input, Enter submits, Esc closes panels/popups, focus returns to the code input after each action. Panels never block entry.
- Copy: use the exact Arabic strings from the spec/images; keep terminology from spec 5.0 (اشتراك، مصروفات، مذكرات، تعويض، معفي).
- Visual fidelity target is the reference image at 1536×1024; allowed differences are only those recorded in SPEC section 1 and `docs/review/DEVIATIONS.md`.

## 9. Testing rules

See `docs/TESTING.md`. Summary: pure domain logic is unit-tested with boundary cases; services via integration tests on an in-memory/encrypted temp DB; screens via Playwright (Electron) e2e on seeded demo data; invariants suite runs in CI; every fixed bug gets a regression test the same day.

## 10. Problems, errors, and the stuck protocol

Severity: **P0** data loss / wrong money / app won't start / security hole → stop everything, fix now, root-cause note in BUGS.md, regression test. **P1** core function broken, no workaround → fix before closing the current task. **P2** workaround exists or clear visual defect → fix within the phase. **P3** polish → backlog for P6.

When something fails:
1. Reproduce minimally and identify the layer (UI / IPC / domain / DB / packaging).
2. Read the actual error; do not guess. Add a failing test.
3. Attempt 1–3: distinct hypotheses, each verified by a test or log. Do not repeat the same fix.
4. After 3 failed attempts or 60 minutes on one obstacle: write a **Spike** entry in `docs/plan/SPIKES.md` (question, timebox ≤ 1 hour of work, success criterion), run it, then decide: fix, use the pre-approved fallback in SPIKES.md, or de-scope per `MASTER_PLAN.md` §6. Record in DECISIONS.md.
5. Close with a regression test and a BUGS.md row (`ID, severity, symptom, cause, fix, test`).

Never "fix" by disabling a check, loosening a validator, catching and ignoring an error, or weakening an assertion.

## 11. Git and commits

Trunk-based: work on `main` through small commits, or short branches `task/T-0xx` merged when green. Conventional commits: `feat|fix|test|docs|refactor|chore(T-0xx): summary`. Commit only when `npm run verify` is green (except WIP branches). Tag gates: `git tag gate-G1`. Never rewrite published history. Add a DB migration with every schema change.

## 12. Progress analysis and reporting

After each task run `node scripts/progress.mjs`. It prints done points, % complete, tasks per gate, and flags. Maintain `docs/plan/PROGRESS.md` weekly-style log entries (date, points done, velocity, risks, signal). Signals and de-scope rules are in `MASTER_PLAN.md` §5–6. If the signal is RED for two consecutive reports, de-scope in the listed order and log it; never silently drop a core requirement.

## 13. Hard prohibitions

- No hard deletes of business records; no editing of payment rows (cancel + re-enter).
- No logic in the renderer that bypasses IPC permissions.
- No network access at runtime; no telemetry; no auto-update in v1.
- No weakening of: encryption, permission checks, input validation, license verification, backup integrity checks.
- No new features outside the spec. New ideas go to `docs/plan/BACKLOG.md` only.
- No modification of `reference/images/` or `docs/spec/SPEC.md` (amendments go to DECISIONS.md).

## 14. Completion procedure

1. All tasks done; run `node scripts/gate.mjs G5`.
2. Run the full-spec trace (T-077): every numbered rule in SPEC §5, §6, §8 maps to a test or screenshot in `docs/review/TRACE.md`.
3. Close or formally accept every deviation with reasons.
4. Build the installer, install on a clean profile if possible, run the soak simulation (T-076).
5. Write the final `docs/RELEASE_NOTES.md` and set `NEXT.md` to "PROJECT COMPLETE".

## 15. Reachability rule (added after review of v1.0.0)

A capability counts as implemented only if a user can perform it **from the UI, starting from an empty profile**. Service code, IPC channels and tests are not enough.
- Every IPC channel must have a UI caller or be listed in `INTERNAL_CHANNELS` with a reason (`reachability.contract.test.ts`).
- Every setting must change behavior or be locked with a reason (`settings.contract.test.ts`).
- Functional e2e runs on an empty profile (`e2e/fresh/`); `seed:demo` is for visuals and demos only.
- "Done" for a task also requires its row(s) in `docs/review/FVM.md` to be PASS with evidence you produced yourself.
- Never claim a result you did not run on the final commit; store raw transcripts in `docs/review/EVIDENCE/`.
- While Phase 7 is open, the task order is the "Mandatory order" in `NEXT.md`; it overrides step 4 of section 4 (lowest id) and the `/next` command follows it.
