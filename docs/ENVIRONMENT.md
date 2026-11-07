# ENVIRONMENT

Record actual versions here at T-001 (fill the blanks): Node ___, npm ___, Electron ___, Vite ___, React ___, TypeScript ___, Tailwind ___, Drizzle ___, vitest ___, Playwright ___, electron-builder ___.

## Repository layout (target)
```
electron/main      services, domain/, db/, ipc/ (handlers), license/, backup/, analytics/
electron/preload   typed bridge only
src/               app/, pages/, features/, components/ui/, layouts/, services/, hooks/, store/, types/, utils/
tools/keygen       separate Electron app for license keys
e2e/ perf/ spikes/ scripts/ docs/ reference/
```

## npm scripts contract
`dev` `build` `lint` `typecheck` `test` `test:int` `test:e2e` `test:perf` `test:disaster` `soak` `visual` `seed:demo` `verify` `package` `package:keygen`.
`verify` = lint + typecheck + test + test:int + guards in `scripts/verify.sh`.

## Commands the agent will typically need
- Install: `npm ci` (after the first `npm install` creates the lockfile).
- Rebuild native modules for Electron: `npx electron-rebuild` (or the builder's `install-app-deps`).
- E2E on Linux CI: `xvfb-run -a npm run test:e2e`.
- Progress: `node scripts/progress.mjs`; gates: `node scripts/gate.mjs G1`.
- Visual: `npm run visual -- attendance` then read `artifacts/visual/*.json` and view the overlay/diff PNGs.

## Environment limits
- Network may be unavailable: if a package or font cannot be fetched, use the documented fallback and log it in DECISIONS.md. Never vendor unlicensed assets.
- The agent cannot use real scanners/printers: use simulations (D-013).
- Windows-only behaviors (registry MachineGuid, installer) must be isolated behind interfaces with a stable dev fallback on other OSes.

## Dependencies policy
Pin exact versions; prefer well-maintained MIT/Apache/ISC packages; list every runtime dependency in `docs/DEPENDENCIES.md` with license.
