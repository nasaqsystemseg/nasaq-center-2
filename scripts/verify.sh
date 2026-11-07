#!/usr/bin/env bash
# Full local verification. Same as `npm run verify` plus progress refresh and guard checks.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run lint
npm run typecheck
npm run test
npm run test:int
# guard: no hard deletes of business tables in main process
if grep -RIn --include='*.ts' -E "DELETE FROM (attendances|payments|handout_operations|expenses|exam_scores|users)|\.delete\((attendances|payments|handoutOperations|expenses|examScores|users)\)" electron 2>/dev/null; then
  echo "FORBIDDEN: hard delete of business records" >&2; exit 1
fi
# guard: no pdf-lib usage
if grep -RIn --include='*.ts' --include='*.tsx' "pdf-lib" electron src 2>/dev/null; then
  echo "FORBIDDEN: pdf-lib (use printToPDF, decision A-1)" >&2; exit 1
fi
node scripts/progress.mjs >/dev/null
echo "verify OK"
