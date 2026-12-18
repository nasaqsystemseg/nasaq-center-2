# Complete UI inventory (1.4.7)

18 screen files in `src/screens` plus the auth screens and the shared panels.
"Coverage" says how the element was exercised in this round: **E2E** = driven in the running app by `e2e/fresh/*`, **INT** = exercised through its channel in `advanced.ipc.int.test.ts`, **—** = not exercised here (see `FINAL_QA_REPORT.md` §10).

## Shell

| Element | Where | Action | Coverage |
| --- | --- | --- | --- |
| Logo + centre name | TitleBar | none (brand) | E2E (rendered) |
| Sidebar links (15 pages) | `components/layout/Sidebar.tsx` | `navigate(route)` | E2E (students, collection, settings, dashboard) |
| Collapse sidebar | Sidebar footer | local state | — |
| «تسجيل خروج» | Sidebar footer | `auth.logout` | E2E cross-role |
| Global search | Sidebar/TopBar | opens overlay, `students.list` | — |
| Theme toggle | TopBar | `settings.update` (`theme.mode`) | — |
| Lock screen | TopBar / idle timer | `auth.lock`, `auth.unlockPin`/`unlockAdmin` | — |
| Toasts | `components/ui/toast` | auto-dismiss 3 s | E2E (no errors emitted) |

## Auth screens (`src/screens/auth`)

| Screen | Controls | Coverage |
| --- | --- | --- |
| FirstRunScreen | centre name, admin name, username, password, confirm | E2E (`completeFirstRun`) |
| RecoveryKeyScreen | check box, continue | E2E |
| ActivationScreen | licence textarea, activate | E2E |
| LoginScreen | admin/secretary tabs, keypad, PIN dots, error banner | E2E (admin implicit, secretary PIN) |
| LockScreen | PIN / admin password, logout | — |

## Screens

| Screen | Main controls | Coverage |
| --- | --- | --- |
| Dashboard | 4 KPI cards, 2 action cards, best group, attendance compare, alerts list | E2E, INT (`dashboard.get` redaction) |
| Students | filters (status, payment, high absence), search, table, add/edit panel, archive, delete, import, photo, exemption panel, payment dialog | E2E (list + paid chip + no exempt filter), INT (list, get, create, update, archive, restore, delete, move, capacity) |
| Groups | group cards, create/edit, roster, generate sessions, archive | INT (create, archive, move) |
| Attendance | date, session list, code input, keypad, counters, undo, weekly grid, end session | INT (register, duplicate, outside group, archived student, makeup) |
| Collection | grade select, code input, student card, months, payment dialog, receipt, exemption banner | E2E (exempt → «مسدد»), INT (register, already paid, exempt) |
| Payments log | filters, table, detail, cancel with reason | INT (list, cancel, revenue) |
| Expenses | summary, filters, add/edit, cancel | INT (create validation, categories) |
| Handouts | catalogue, reserve/pay/deliver, operations table | INT (reserve, pay twice) |
| Exams | exam list, create, roster, score entry, follow-ups tabs | INT (create, score range) |
| Archive | month summary, day list, day detail, restore | INT (`archive.day` redaction) |
| Barcode | card grid, print panel | — (print needs hardware) |
| Performance | KPIs, charts, comparison | INT (refused without `page.performance`) |
| Reports | month report, comparison, export | INT (refused without `reports.view`) |
| Settings | 10 tabs: general, centre, attendance, collection, handouts, grades, groups, accounts, backup, data | E2E (accounts → add secretary) |
| System | info, device, licence, logs, backup list, restart | — |
| Alerts | alert rows → student panel, edit/pay/archive | — (covered by 1.4.6 audit) |
| Gallery | component showcase | — |

## Shared panels/dialogs exercised

`StudentPanel` (open from list and from alerts), `PaymentDialog` (via collection), `ReasonPopup` (archive/cancel), `Sidebar`, `Toast`, `ConfirmDialog`.
