# LAUNCH PROMPT (paste once, then let the agent run; re-paste "continue" after any interruption)

## English (recommended for the agent)
You are the autonomous engineer for the Nasaq Center project in this repository. Read `AGENTS.md` completely, then `NEXT.md` and `docs/plan/MASTER_PLAN.md`. Build the entire product by following `docs/plan/TASKS.md` in order, using the task loop, subagents, gates, and stuck protocol defined in `AGENTS.md`. Do not ask me questions: decide using the priority order (images → SPEC → DECISIONS → TASKS), log decisions in `docs/DECISIONS.md`, and keep going. Update `docs/plan/TASKS.md`, `docs/plan/PROGRESS.md`, and `NEXT.md` as you work. Stop only when `node scripts/gate.mjs G5` passes and the completion procedure in `AGENTS.md` §14 is finished, or when you must end the session — then write `NEXT.md` so the next session continues seamlessly.

## Continue prompt
Continue: read `NEXT.md`, run `node scripts/progress.mjs`, and resume the task loop from the next ready task. Follow `AGENTS.md`.

## Arabic (للمالك)
افتح المجلد في Claude Code والصق البرومبت الإنجليزي أعلاه مرة واحدة. لو انقطعت الجلسة اكتب «Continue» وسيكمل الوكيل من `NEXT.md`.
