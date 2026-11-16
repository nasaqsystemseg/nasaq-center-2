# TEST RESULTS — handoff snapshot

**Snapshot:** 2026-11-09 20:30 +02:00
**Commit:** `4b03839b104ed6016a83438b9495adf89125a870` (tag `v1.0.0`)

Two kinds of evidence are recorded here:

- **Re-run for this handoff** (2026-11-09 20:27): `node scripts/gate.mjs G5`
  (which runs `npm run verify`) and `node scripts/progress.mjs`.
- **Last release run** (2026-11-09, before the tag): e2e, performance, disaster,
  soak, visual QA, packaged smoke and keygen smoke. These were **not re-run**
  while building the handoff archive; the results below are transcribed from
  `docs/RELEASE_NOTES.md` and `NEXT.md`, with their original evidence paths.

## Re-run for this handoff

| Check | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` (inside verify) | Pass, 0 warnings |
| Types | `npm run typecheck` (inside verify) | Pass, node + web projects |
| Unit | `npm run test` (inside verify) | **53/53** tests, 6 files, 18.70 s |
| Integration | `npm run test:int` (inside verify) | **160/160** tests, 20 files, 13.74 s |
| Gate | `node scripts/gate.mjs G5` | **Gate G5 satisfied**, exit 0 |
| Board | `node scripts/progress.mjs` | **100%**, 281/281 points, 55/55 tasks |

Transcript: `docs/review/VERIFY_2026-11-09.txt`.

## Last release run (not re-run for the archive)

| Suite | Result | Evidence / notes |
| --- | --- | --- |
| E2E (Playwright Electron) | **6/6** tests | 16 screens, secretary redaction, exports, first run, shortcuts; `e2e/*.spec.ts` |
| Performance | **6/6** budget tests | 5,000 students / 1,000 sessions / 100,000 attendances / 30,000 payments; `perf/load.perf.test.ts` |
| Disaster | **3/3** tests | Abrupt exit rollback, WAL recovery, corrupt DB, revenue invariants |
| Soak | **PASS** | 28 simulated days, 1,920 attendances, 28 payments, 4 backups, 1 restart, `integrity=ok`, zero invariant violations |
| Visual | **16/16** screens | 100% pixel guard (limit 12%), dark + 125% + 150% reviewed; details in `docs/review/VISUAL_LOG.md` |
| Packaged smoke | **PASS** | `PACKAGED_SMOKE_OK`: setup → recovery key → activation → dashboard → system → encrypted DB |
| Keygen smoke | **PASS** | 172-char `NSQ1-` key, 366 days, public key matches |

## Coverage — evidence gap

No coverage report was produced or retained. `@vitest/coverage-v8` (or another
provider) is **not** in `devDependencies`, and there is no coverage output under
`artifacts/` or `test-results/`. The ≥85% domain-logic coverage requirement was
tracked as a task-stage gate during development, but this handoff package does
not contain machine-verifiable coverage numbers.

All functional suites listed above are green. If coverage evidence is required,
install the provider matching Vitest 5.1.0 and run:

```powershell
npm i -D --no-save @vitest/coverage-v8@5.1.0
npx vitest run --coverage --config vitest.unit.config.ts
npx vitest run --coverage --config vitest.int.config.ts
```

This gap is stated plainly rather than papered over with an unverified number.
