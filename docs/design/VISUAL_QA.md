# VISUAL QA — how to verify a screen against its reference image

1. Seed: `npm run seed:demo` (deterministic dataset resembling the images).
2. Capture: `npm run visual -- <screen>` launches the app (Playwright Electron), navigates to the screen in the state shown by the image, sets viewport 1536×1024 (s01 and s02 references are 1448×1086: the compare script rescales), and saves `artifacts/visual/<screen>.png`.
3. Compare: `node scripts/visual-compare.mjs artifacts/visual/<screen>.png reference/images/<id>.png` → `<screen>.diff.png`, `<screen>.overlay.png` (50% blend), `<screen>.json` (mismatch ratio; pass ≤ **8%** by default). Per-screen exceptions live in `scripts/visual-thresholds.json` with a written reason; today only `barcode` is above 8% (12%) because the reference omits the persistent sidebar required by SPEC §1 item 15 (DV-002). `npm run visual` now exits non-zero when any screen exceeds its limit.
4. Look: open overlay and diff PNGs with the image viewer tool. Check zones, spacing, colors, typography, details (see rubric in `docs/review/CHECKLISTS.md` §3). The numeric ratio never replaces the rubric.
5. Score with the `design-checker` subagent (give it: screenshot path, reference path, image id, spec section). Require every axis ≥4 and average ≥4.3.
6. Fix differences by changing tokens/components (not by per-screen hacks). Repeat until pass (max 3 cycles; then record a deviation or follow the stuck protocol).
7. Also verify: dark theme, 125% and 150% scaling, 1280×720 window, longest Arabic names, empty/loading/error states. `npm run visual -- --scale=1.25` and `--scale=1.5` shrink the CSS viewport to 1229×819 and 1024×683 and run an automated overflow/clipping scan of key controls and headings; findings are written to `artifacts/visual/overflow-<scale>.json` and the command exits non-zero.
8. Log in `docs/review/VISUAL_LOG.md`: date, screen, scores, remaining differences, deviation ids.
9. Regression: capture the light screens, run `npm run visual:approve` to write `e2e/visual/__approved__/`, then `npm run visual:check` after any later change. CI runs `npm run visual` followed by `npm run visual:check`; the approved comparison tolerance is **2%** and produces `<screen>.approved-diff.png`.

Notes
- Reference images contain placeholder data and some mock inconsistencies (SPEC §1-ج). Match style and layout, not the nonsense numbers.
- Record every new baseline intentionally: `visual:approve` overwrites all 16 approved files. Never approve to make a red run green; fix the regression or document the exception first.
- Where SPEC §1 changes an element (e.g., login shows one form), the reference differs by design: judge the remaining elements and log the deviation.
