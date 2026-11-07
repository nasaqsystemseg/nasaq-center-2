# MASTER PLAN (for the autonomous agent)

## 1. Scope and size
55 tasks, **281 points** (a point ≈ one focused work block of ~1–2 hours for an agent including tests and review). Gates G0–G5 in `TASKS.md`. A human-oriented schedule exists in `HUMAN_PLAN.md` (reference only).

## 2. Phases
| Phase | Tasks | Gate | Goal |
| --- | --- | --- | --- |
| 0 Foundation | T-001..T-008 | G0 | Scaffold, spikes, DB, IPC, auth, permissions, settings, domain core |
| 1 Design system | T-010..T-016 | G0 | Tokens, logo, 25+ components, gallery, visual harness, shell |
| 2 Core session flow | T-020..T-031, T-040 | G1 | Login, license check, students, groups/sessions, attendance, payment-status function |
| 3 Daily operations | T-029, T-032, T-041..T-046 | G2 | Collection, payments log, expenses, handouts, exams, archive, dashboard, barcode |
| 4 Analytics | T-050..T-053 | G3 | Analytics engine, performance, reports, system info |
| 5 System | T-060..T-066 | G4 | Settings, backup/restore, activation, keygen, import |
| 6 Hardening | T-070..T-077 | G4/G5 | Visual pass, load, disaster, security, installer, docs, soak, final audit |

Order inside a phase follows `Deps`. Never start a later phase's UI before G0 (design system) is closed.

## 3. Gate exit conditions
- **G0:** gallery matches tokens in both themes; IPC permission-denied test; migrations from empty and fixture; `seed:demo` deterministic; spikes recorded.
- **G1:** e2e: login → start session → attendance → makeup → undo → end → auto absences; register < 150 ms; kill -9 loses nothing; no hard deletes anywhere; payment-status function unit-tested at all boundaries.
- **G2:** secretary sees no amounts anywhere (asserted on IPC output); revenue reconciliation test; cancel flows need reason; dashboard counts equal linked screens.
- **G3:** shared-number consistency tests pass; analytics budgets met; reports reconcile with raw data.
- **G4:** backup/restore round trip; license failure modes; packaged app smoke test; security review closed; visual scores met on all screens.
- **G5:** docs, soak simulation, TRACE complete, deviations closed, tag v1.0.0.

## 4. Quality loop per task
Plan → tests first → implement → L → D (visual score) → T → R (reviewer subagent + trace) → close. Details in `AGENTS.md` §5 and `review/CHECKLISTS.md`.

## 5. Progress analysis and signals
After each task run `node scripts/progress.mjs`. Log a progress entry in `PROGRESS.md` at least every 5 tasks: date, done points, points since last entry, open bugs by severity, average visual score, signal.

| Indicator | GREEN | YELLOW | RED |
| --- | --- | --- | --- |
| Done points vs gate plan (cumulative points targeted by gate: G0 67, G1 127, G2 176, G3 210, G4 270, G5 281) | on or ahead | behind ≤10% | behind >10% |
| Open P0/P1 | 0 | 1–2 | ≥3 or any P0 older than one task |
| Average visual score | ≥4.3 | 3.8–4.2 | <3.8 |
| Tasks stuck (3 review cycles or BLOCKED) | 0 | 1 | ≥2 |
| Deviations OPEN older than 2 gates | 0 | 1–2 | ≥3 |

RED in two consecutive entries → apply §6 and record in DECISIONS.md.

## 6. De-scope order (only when RED; never touch the core list)
1. T-066 Excel import.
2. T-051c Indicators and Comparisons tabs (keep Overview, Groups, Students).
3. Student panel "الشارتات" advanced charts (keep simple bars).
4. Dark theme polish (tokens stay; verify only light visually).
5. PDF export of reports (keep Excel).

**Core list, never dropped:** no-hard-delete/cancel flows, permissions in main, encryption, backup/restore, shared payment-status function, license verification, visual fidelity of login/attendance/collection/students, secretary money redaction.

## 7. Working with limited context
- One task at a time; commit often; load only the spec sections named by the task.
- Keep `NEXT.md` current so a fresh session can resume in minutes.
- Prefer small files and pure functions; tests document behavior.
- Use subagents (`reviewer`, `design-checker`, `debugger`) to keep the main context clean.

## 8. Definition of done (global)
See `review/CHECKLISTS.md` §1. A task is done only with L, D (if UI), T, R all verified.
