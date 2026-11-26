# Nasaq Center (نسق سنتر)

Offline Windows desktop application for running an educational center: students, groups and sessions, barcode attendance, subscriptions and collections, expenses, handouts, exams, archive, analytics, reports, encrypted backups, and device-bound licensing.

- **Stack:** Electron 45 + React 19 + TypeScript 5.9 (strict) + Tailwind 3.4 + Zustand + SQLCipher (`better-sqlite3-multiple-ciphers`).
- **Offline by design:** no runtime network calls, no telemetry, no remote content.
- **Arabic RTL UI** at a 1536×1024 reference, light and dark themes, Latin digits, Arabic ص/م times.
- **Permissions and redaction in the main process**, never only in the UI.
- **No hard deletes** of business records; cancellations require an admin and a reason.
- **Money in integer piasters**, formatted only at the UI edge.

## Build and run

```bash
npm ci
npm run dev          # development
npm run verify       # lint + typecheck + 53 unit + 160 integration tests
npm run test:e2e     # Playwright Electron against a seeded profile
npm run visual       # captures all 16 screens at 1536×1024
npm run package      # NSIS installer in release/
```

Native module note: packaging uses `npmRebuild: false` because the shipped prebuilt SQLite binary matches Electron 45 (see `docs/ENVIRONMENT.md` and D-020). Rebuilding requires Visual Studio Build Tools and a path without spaces.

## Release artifacts

- `release/Nasaq-Center-1.1.1-Setup.exe` — unsigned NSIS installer (see `docs/review/DEVIATIONS.md` DV-010).
- `release/win-unpacked/Nasaq Center.exe` — portable unpacked build.
- `release-keygen/Nasaq-Keygen-1.1.1-Setup.exe` — license key generator for the owner.

## Documentation

| Document | Audience |
| --- | --- |
| `docs/user-guide/USER_GUIDE_AR.md` | Center staff (Arabic) |
| `docs/user-guide/ADMIN_GUIDE_AR.md` | Admin / owner (Arabic) |
| `docs/user-guide/INSTALL_GUIDE_AR.md` | Installation (Arabic) |
| `docs/RELEASE_NOTES.md` | Release scope, fixes, known limitations |
| `docs/ENVIRONMENT.md` | Toolchain and build commands |
| `docs/TESTING.md` | Test strategy |
| `docs/spec/SPEC.md`, `docs/DECISIONS.md` | Behaviour and amendments |
| `docs/review/TRACE.md` | Spec rule → test/screenshot evidence |
| `docs/review/BUGS.md`, `DEVIATIONS.md` | Defects and accepted differences |
| `docs/plan/TASKS.md`, `PROGRESS.md` | Task board and generated progress |

## Repository layout

```
electron/main      services, db (SQLCipher), ipc (zod-validated), license, seed
electron/preload   typed bridge only
shared/            domain rules + shared types
src/               React screens, gallery components, layout, hooks
tools/keygen       separate Electron app for Ed25519 license keys
e2e/ perf/ scripts/ docs/ reference/ build/
```

## License and secrets

No licence private key or passphrase is stored in this repository. The keygen creates an encrypted key in its own profile on first run (or imports one via `NASAQ_KEY_FILE`), and `scripts/scan-secrets.mjs` fails `npm run verify` if key material ever appears in the tree. A commercial release rotates the pair offline with `scripts/rotate-license-key.mjs` and builds through `npm run package:release`, which refuses the development public key. See `docs/RELEASE_KEY_ROTATION.md`.
