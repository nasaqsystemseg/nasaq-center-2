---
description: Pick and execute the next task following the mandatory order, with the full task loop
---
Run the session start protocol from AGENTS.md section 4 (NEXT.md, `node scripts/progress.mjs`, git status).
Task selection: if NEXT.md lists a "Mandatory order" (Phase 7 repair), take the FIRST task in that list that is not fully done (Stages not all 1/-) and whose Deps are done. This overrides the lowest-id rule. Otherwise use the lowest ready task. If the user passed a task id, use it: $ARGUMENTS
Execute the task loop of AGENTS.md section 5 end to end: tests first, implement, stages L/D/T/R with the design-checker and reviewer subagents, apply AGENTS.md section 15 (reachability: the capability must be operable from the UI on an empty profile, verified by your own run), update TASKS.md, run `node scripts/progress.mjs`, commit. Continue with the next task until context is nearly exhausted, then run the session end protocol (NEXT.md).
