# Nasaq Center — Agent Build Kit (نسق سنتر)

Everything an autonomous coding agent needs to build the full product without human input.

| Path | Purpose |
| --- | --- |
| `AGENTS.md` / `CLAUDE.md` | Operating manual (read first) |
| `docs/spec/SPEC.md` | Final specification v3 (Arabic) |
| `docs/spec/IMAGE_INDEX.md`, `reference/images/` | Visual reference for every screen |
| `docs/DECISIONS.md` | Amendments and pre-answered questions |
| `docs/plan/TASKS.md` | 55 tasks / 281 points with acceptance criteria, stages and gates |
| `docs/plan/MASTER_PLAN.md`, `PROGRESS.md`, `RISKS.md`, `SPIKES.md`, `BACKLOG.md` | Plan, progress, risks, experiments |
| `docs/design/` | Design system, tokens.json, visual QA procedure |
| `docs/review/` | Checklists, deviations, bugs, trace |
| `docs/TESTING.md`, `docs/ENVIRONMENT.md` | Test strategy and environment contract |
| `scripts/` | `progress.mjs`, `gate.mjs`, `visual-compare.mjs`, `verify.sh` |
| `.claude/` | Subagents (reviewer, design-checker, debugger), slash commands, settings |
| `NEXT.md` | Session handoff (agent rewrites it) |
| `docs/LAUNCH_PROMPT.md` | The single prompt that starts the build |

Start: open this folder in Claude Code (or any agent that reads AGENTS.md), paste the prompt from `docs/LAUNCH_PROMPT.md`.
