# ENVIRONMENT

Recorded at release build time (2026-11-09). All versions are pinned in `package-lock.json`.

| Tool | Version |
| --- | --- |
| Node.js | 26.13.0 (LTS line) |
| npm | 11.20.0 |
| Electron | 45.2.3 |
| Vite | 8.3.6 |
| electron-vite | 6.0.0 |
| React / React DOM | 19.3.1 |
| TypeScript | 5.9.3 |
| Tailwind CSS | 3.4.19 |
| Zustand | 5.1.0 |
| better-sqlite3-multiple-ciphers (SQLCipher) | 13.0.3 |
| @node-rs/argon2 | 2.2.2 |
| zod | 4.6.7 |
| vitest | 5.1.0 |
| Playwright | 1.65.0 |
| electron-builder | 26.18.0 |
| ExcelJS | 4.4.0 |
| bwip-js | 4.11.4 |
| Recharts | 3.10.1 |
| lucide-react | 0.544.0 |
| IBM Plex Sans Arabic (bundled) | 5.3.0 |

Drizzle ORM is **not** used: the data layer is raw SQL over `better-sqlite3-multiple-ciphers` (DV-005). The packages were removed from `package.json`/`package-lock.json` at release.

## Repository layout
```
electron/main      services, domain/ (re-exports), db/, ipc/ (handlers), license/, backup/, analytics/
electron/preload   typed bridge only
shared/            domain rules and renderer types shared by main and renderer
src/               app, screens, components/ui (gallery), layout, services, hooks, lib
tools/keygen       separate Electron app for license keys
e2e/ perf/ scripts/ docs/ reference/ build/
```

## npm scripts contract
`dev` `build` `lint` `typecheck` `test` `test:int` `test:e2e` `test:perf` `test:disaster` `soak` `visual` `seed:demo` `verify` `package` `package:keygen`.

`verify` = lint + typecheck + unit tests + integration tests. It does not need a display.

## Commands
- Install: `npm ci` (Node 26 LTS, npm 11).
- Native module: the shipped prebuilt `better-sqlite3-multiple-ciphers` matches Electron 45. Packaging uses `npmRebuild: false` (D-020); rebuilding requires Visual Studio Build Tools and a space-free path.
- Unit tests: `npm run test` (53 tests, jsdom + node).
- Integration tests: `npm run test:int` (160 tests, in-memory SQLCipher-capable DB and temp files).
- E2E (Windows desktop, Playwright Electron): `npm run test:e2e` — builds the app, seeds `artifacts/e2e-profile`, then runs the specs.
- Visual QA: `npm run visual -- <screen>` (all screens if omitted), `--dark`, `--scale=1.25|1.5`, `--no-compare`. Captures land in `artifacts/visual/`; reference images are 1536×1024.
- Performance: `npm run test:perf` (5,000 students / 1,000 sessions / 100,000 attendances / 30,000 payments).
- Disaster: `npm run test:disaster` (abrupt exit, WAL recovery, corrupt DB, revenue invariants).
- Soak: `npm run soak` (4 simulated weeks through the real services; 1,920 attendances, 28 payments, backups, restart).
- Seed demo data: set `NASAQ_DATA_DIR` and `NASAQ_DEVICE_ID=0123456789abcdef01234567`, then `npm run seed:demo` (refuses a non-empty profile).
- Installer: `npm run package` → `release/Nasaq-Center-1.0.0-Setup.exe` and `release/win-unpacked/`.
- Keygen installer: `npm run package:keygen` → `release-keygen/Nasaq-Keygen-1.0.0-Setup.exe`.
- Packaged smoke: `node scripts/smoke-packaged.mjs` (CDP, no `--inspect`; the fuse blocks it).

## Build host notes
- Windows 10/11 x64, PowerShell 7. npm must be invoked as `cmd /c "npm ..."` when the PowerShell execution policy blocks `npm.ps1`.
- Arabic paths are supported; test configs use `fileURLToPath` for the `@shared` alias because `new URL().pathname` percent-encodes non-ASCII paths.
- No network access is required at runtime. Build-time `npm ci` is the only network step.
- Code signing is not configured (DV-010); the installer is unsigned.
