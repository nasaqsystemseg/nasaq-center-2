# DEPENDENCIES

Inventory of every direct dependency, matching `package.json` and the lockfile.
Versions are the installed exact versions; all are pinned in `package-lock.json`.
`@zxing/library` is development-only (barcode decoding in tests) and is not
shipped in the application bundle.

## Runtime dependencies (shipped)

| Name | Version | License | Purpose | Task |
| --- | --- | --- | --- | --- |
| `@fontsource/ibm-plex-sans-arabic` | 5.3.0 | OFL-1.1 | Bundled Arabic UI font (no CDN) | T-010 |
| `@node-rs/argon2` | 2.2.2 | MIT | Argon2id hashing for admin password and secretary PIN | T-005 |
| `better-sqlite3-multiple-ciphers` | 13.0.3 | MIT | SQLCipher-encrypted SQLite database | T-003 |
| `bwip-js` | 4.11.4 | MIT | Code 128 / QR barcode rendering | T-029 |
| `exceljs` | 4.4.0 | MIT | Excel import/export (students, logs, reports) | T-042, T-066 |
| `lucide-react` | 0.544.0 | ISC | Icon set used by the design system | T-012 |
| `react` | 19.3.1 | MIT | Renderer UI | T-001 |
| `react-dom` | 19.3.1 | MIT | Renderer DOM | T-001 |
| `recharts` | 3.10.1 | MIT | Charts wrapped by the design system | T-014 |
| `zod` | 4.6.7 | MIT | IPC input/output schemas and settings validation | T-004 |
| `zustand` | 5.1.0 | MIT | Renderer state (session, theme, toasts) | T-001 |

## Development dependencies (not shipped)

| Name | Version | License | Purpose | Task |
| --- | --- | --- | --- | --- |
| `@playwright/test` | 1.65.0 | Apache-2.0 | Electron e2e, fresh-profile journey, visual capture | T-001 |
| `@testing-library/react` | 16.3.3 | MIT | Component tests | T-012 |
| `@types/node` | 26.6.6 | MIT | Node type definitions | T-001 |
| `@types/pngjs` | 6.0.5 | MIT | PNGJS type definitions | T-015 |
| `@types/react` | 19.3.0 | MIT | React type definitions | T-001 |
| `@types/react-dom` | 19.3.0 | MIT | React DOM type definitions | T-001 |
| `@vitejs/plugin-react` | 6.2.1 | MIT | React transform for Vite/Electron | T-001 |
| `@vitest/coverage-v8` | 5.1.0 | MIT | Coverage provider and 85% domain/services gate | T-117 |
| `@zxing/library` | 0.21.3 | MIT | Decodes rendered barcodes in tests only (moved from runtime in T-119) | T-029 |
| `autoprefixer` | 10.6.2 | MIT | PostCSS vendor prefixes | T-010 |
| `electron` | 45.2.3 | MIT | Desktop runtime | T-001 |
| `electron-builder` | 26.18.0 | MIT | NSIS installer and packaging | T-074 |
| `electron-vite` | 6.0.0 | MIT | Main/preload/renderer build | T-001 |
| `eslint` | 9.39.5 | MIT | Lint gate | T-001 |
| `jsdom` | 27.4.0 | MIT | DOM environment for component tests | T-012 |
| `pixelmatch` | 7.2.0 | ISC | Visual regression comparison | T-015 |
| `pngjs` | 7.0.0 | MIT | PNG encode/decode for visual comparison | T-015 |
| `postcss` | 8.5.32 | MIT | CSS pipeline | T-010 |
| `sharp` | 0.34.5 | Apache-2.0 | Screenshot resize/composite and approved-baseline comparison | T-015, T-118 |
| `tailwindcss` | 3.4.19 | MIT | Styling tokens and utilities | T-010 |
| `typescript` | 5.9.3 | Apache-2.0 | Strict type checking | T-001 |
| `typescript-eslint` | 8.72.1 | MIT | TypeScript lint rules | T-001 |
| `vite` | 8.3.6 | MIT | Bundler for renderer and tests | T-001 |
| `vitest` | 5.1.0 | MIT | Unit, integration and coverage runner | T-001 |

## Notes

- No runtime dependency performs network access; there is no telemetry, auto-update or remote font/content package.
- Licenses are read from each installed package's `package.json`. `OFL-1.1` is the font license; the font is bundled locally under its OFL terms.
- Adding or moving a dependency requires updating this file and the lockfile in the same commit.
