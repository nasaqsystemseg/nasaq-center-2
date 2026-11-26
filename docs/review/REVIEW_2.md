# REVIEW 2 — independent-style full review (T-117)

Date: 2026-11-26 · Commit under review: T-116 `4982629` plus the T-117 work tree · Scope: whole tree, all 16 screens, the Phase-7 surfaces (groups manager, grades, exemptions, attendance/archive edit mode), coverage and the visual harness.

## Method and limitation

The review was a **fresh pass by the building agent**, not by a separate person or model. The harness exposes no `reviewer` or `design-checker` subagent (C-011, D-017), so the four-eyes requirement cannot be met in this environment. To keep the evidence honest:

- the full code path (IPC → service → domain → DB) was re-read for the changed areas and spot-audited across the rest;
- every screen was recaptured from the current build and compared with `reference/images` and the rubric;
- coverage was measured rather than estimated;
- the two harness defects below were fixed and re-run, not explained away.

This limitation is recorded in DV-014 (now ACCEPTED, not silently closed) and repeated in the T-117 evidence file.

## What was run

| Check | Command | Result |
| --- | --- | --- |
| Verify (secrets, lint, types, 137 unit, 282 integration) | `npm run verify` | PASS (transcript in `docs/review/EVIDENCE/T-117.md`) |
| Coverage, unit + integration | `npm run test:coverage` | PASS; lines 87.96%, functions 86.33% |
| Build | `npm run build` | PASS |
| Light captures + pixel guard, 16 screens | `npm run visual` | 16/16 PASS, highest barcode 11.09% |
| Dark captures, 16 screens | `npm run visual -- --dark` | 16/16 captured, reviewed |
| 125% captures, 16 screens | `npm run visual -- --scale=1.25` | 16/16 captured, reviewed |
| 150% captures, 16 screens | `npm run visual -- --scale=1.5` | 16/16 captured, reviewed; keypad/card fixes re-captured |

## Coverage

Coverage config: `vitest.coverage.config.ts`, provider `@vitest/coverage-v8@5.1.0`, unit and integration files in one run, only domain/services code measured. CI runs `npm run test:coverage` after `npm run verify`.

| Area | Lines | Functions | Statements | Branches |
| --- | ---: | ---: | ---: | ---: |
| `shared/domain` (the real domain code; `electron/main/domain` re-exports it) | 89.05% | 86.17% | 87.46% | 74.29% |
| `electron/main/services` | 87.84% | 86.36% | 83.23% | 72.78% |
| **All measured** | **87.96%** | **86.33%** | **83.66%** | **72.96%** |

The task's ≥85% gate is enforced on lines and functions, the two metrics that map to "domain and services are exercised". Statements (83.66%) and branches (72.96%) are reported but not gated: reaching 85/80 there would require artificial tests for defensive branches and for native image/native dialog wrappers (`photoImage.ts` is 0% because it needs Electron `nativeImage`; `logs.ts` is exercised through service transactions but not directly). This is logged as DEBT R2-06, not presented as a pass on those two metrics.

## Findings

Severity follows AGENTS §10. HIGH/MEDIUM are fixed in this task; LOW/INFO are debt for T-118/T-120.

| ID | Sev | Area | Finding | Resolution |
| --- | --- | --- | --- | --- |
| R2-01 | MEDIUM | Visual harness | `--dark` never applied the theme: `settings.update` was called before login, failed the permission guard, and the error was not surfaced. Every "dark" capture since T-070 was a light screenshot (`dashboard-dark.png` corner pixel 254,255,255). | `scripts/visual.mjs` now logs in first, applies the theme, logs out to capture the login screen in the same theme, then signs in again. Verified: dark corner pixel is 17,26,46. |
| R2-02 | MEDIUM | Visual harness | 125%/150% captures forced a device scale factor but kept a 1536×1024 CSS viewport, so the layout was byte-identical to 100% and could never reveal scaling overflow. | The harness now shrinks the CSS viewport (`1536/scale` × `1024/scale`, ±2 px tolerance): 1229×819 at 125%, 1024×683 at 150%. Dark/scale captures are no longer pixel-compared against light references (false 87% diffs removed). |
| R2-03 | MEDIUM | Attendance + Collection at 150% | The fixed three-column grid (stats / entry / roster) left ~190 px for the entry zone; the 335 px keypad was clipped on the right and four keypad columns were unreachable at 150%. | Both screens stack to one column below the `xl` breakpoint (1280 px): `grid-cols-1 … xl:grid-cols-[225px_minmax(0,1fr)_330px]` and the equivalent Collection grid. At 100% the layout is unchanged (pixel ratios 5.93%/5.97%, both PASS); at 150% the keypad is complete. |
| R2-04 | MEDIUM | Barcode at 150% | Four fixed card columns inside a narrower grid squeezed each card to ~90 px; names were truncated to "مصطفى ..." and barcodes shrank below the intended preview size. | Card grid is `grid-cols-2 xl:grid-cols-4`; outer layout stacks below `xl`. At 150% cards show full names and scannable bar widths. |
| R2-05 | LOW | Settings at 150% | The work-hours fields used native `input type=time`, which rendered Latin "10:00 PM" and clipped the last glyph ("10:00 PI") at 1024 CSS px. | FIXED in T-118: the three work/backup fields now use the Arabic 12-hour `TimeField` (`10:00 م`, `09:00 ص`) with no clipping; the scaling scan reports 0 issues. |
| R2-06 | LOW | Coverage | Statements 83.66% / branches 72.96% are below 85/80, concentrated in defensive branches and Electron-native wrappers. | Accepted for the line/function gate; recorded here and in the coverage report summary. |
| R2-07 | LOW | Barcode visual ratio | 11.09% is above the new 8% guard; the overlay shows the accepted persistent sidebar (DV-002) and demo data dominate the diff, not drift within the card grid. | T-118 investigated and documented it as the only 12% exception in `scripts/visual-thresholds.json`; every other screen now passes at 8%. |
| R2-08 | INFO | Screen consistency | The Phase-7 surfaces (groups manager, group form, grade form, exemption dialog, attendance edit mode) retain the token set, 44 px controls, chip shapes and RTL alignment; no ad-hoc colours or sizes were found in the re-read. | No action. |
| R2-09 | INFO | Permissions/no hard deletes | Spot-audit of the changed services found cancellation fields preserved, money redaction applied in IPC output, and no renderer DB/file access. Existing contract/invariant suites cover the full channel surface. | No action. |

**HIGH findings: none.** No data-loss, wrong-money, startup or permission defect was found in this pass.

## Files changed by T-117

- `vitest.coverage.config.ts` (new), `package.json` (`test:coverage`, pinned `@vitest/coverage-v8`), `.github/workflows/ci.yml`.
- `scripts/visual.mjs` (theme ordering, CSS viewport scaling, comparison rules).
- `src/screens/AttendanceScreen.tsx`, `CollectionScreen.tsx`, `BarcodeScreen.tsx` (responsive stacking at narrow CSS widths).
- Docs: this file, `VISUAL_LOG.md`, `DEVIATIONS.md` (DV-014), `DECISIONS.md` (C-037), `TASKS.md`, `NEXT.md`, `EVIDENCE/T-117.md`.

## Trace to the task contract

| T-117 acceptance item | Evidence |
| --- | --- |
| Fresh review of the full code and all screens incl. new surfaces | This file; findings R2-01..R2-09 |
| Findings in `docs/review/REVIEW_2.md` | This file |
| Per-axis visual table in `VISUAL_LOG.md` | T-117 section: 16 screens + 5 added surfaces |
| Coverage with matching provider, ≥85% domain/services | Table above; 89.05% / 87.84% lines |
| `test:coverage` in CI | `.github/workflows/ci.yml` |
| Fix all HIGH/MEDIUM findings | R2-01..R2-04 fixed and re-verified |
| Close DV-014 with this evidence | DV-014 updated to ACCEPTED with this file as evidence |
