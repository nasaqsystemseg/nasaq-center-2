# DECISIONS — amendments and pre-answered questions

These override `spec/SPEC.md` where they differ. Append new rows; never edit old ones (supersede with a new row).

| ID | Date | Question | Decision | Reason |
| --- | --- | --- | --- | --- |
| A-1 | 2026-11-06 | PDF generation | All PDFs (barcode cards, reports, receipts) are produced with `webContents.printToPDF` from an Arabic HTML page. pdf-lib is forbidden for Arabic text. Excel stays ExcelJS. | pdf-lib does not shape Arabic letters. |
| A-2 | 2026-11-06 | Cross-screen number consistency | A test must prove that each number shown on more than one screen comes from one shared function (gate G3 condition). | Prevents drift between screens. |
| A-3 | 2026-11-06 | Demo data | `seed:demo` (deterministic, correct weekdays) and a DB fixture per released version are mandatory. | Visual regression and upgrade tests. |
| D-001 | 2026-11-06 | Default handout reservation mode | `none` (reservation with no money). Modes `deposit` and `full` exist in settings. Money counts as revenue only when collected. | Matches SPEC 5.4. |
| D-002 | 2026-11-06 | Keypad order | Calculator layout 7-8-9 / 4-5-6 / 1-2-3 / ⌫ 0 ✓ by default; setting to switch to 1-2-3 first. | Matches the physical numpad. |
| D-003 | 2026-11-06 | Excel import of students | Included, built last in the product phase (T-066); first item to drop if the schedule is RED. | Useful, not core. |
| D-004 | 2026-11-06 | Target OS | Windows 10/11 x64 only. Develop cross-platform where possible; installer built on Windows (CI runner) or via electron-builder. | Modern Electron does not support Windows 7/8. |
| D-005 | 2026-11-06 | Code signing | Not available. Ship an unsigned NSIS installer plus an Arabic guide for SmartScreen/Defender. Build config must accept a certificate through environment variables so signing can be added later without code changes. | No certificate provided. |
| D-006 | 2026-11-06 | Field pilot | Cannot be done by an agent. Replaced by the 4-week soak simulation (T-076) and the invariants suite. A human acceptance pass remains recommended after delivery. | Autonomy. |
| D-007 | 2026-11-06 | Font | IBM Plex Sans Arabic (OFL) bundled as woff2. If it cannot be downloaded, use the closest bundled open font that passes spike S-5 and log a deviation; never load fonts from a CDN. | Offline requirement. |
| D-008 | 2026-11-06 | Logo | Rebuild as SVG from `reference/images/s01.png` (trace with potrace/vtracer if available, otherwise hand-built paths + text fallback). Log a deviation describing the approximation. Raster logos are not shipped. | Source is a raster image. |
| D-009 | 2026-11-06 | Versions | Use the latest stable Electron and Node LTS available at T-001 time; pin exact versions in lockfile and record them in ENVIRONMENT.md. No upgrades after gate G1 except security fixes. | Reproducibility. |
| D-010 | 2026-11-06 | Currency | Egyptian pound (ج.م), integer piasters. | Spec. |
| D-011 | 2026-11-06 | Update channel | None in v1 (kiosk mode and auto-update deferred). The system info screen shows version/build and "manual". | Spec. |
| D-012 | 2026-11-06 | Charts library | Recharts (or an equivalent MIT library) wrapped in `src/components/ui/charts`, themed by tokens. | Speed, RTL support via wrapper. |
| D-013 | 2026-11-06 | Hardware not available to the agent | Barcode scanner behavior is verified by keyboard-wedge simulation (fast key events + Enter) in tests; a real-scanner checklist is included in `docs/review/CHECKLISTS.md` for the owner. | Autonomy. |
| D-014 | 2026-11-06 | Test dataset for images | The numbers in the images are placeholders; generated demo data should resemble them (358 students, 8 groups, ~20 students per group) but must be internally consistent. | SPEC §1-ج. |
