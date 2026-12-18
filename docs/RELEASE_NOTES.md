# Release Notes — Nasaq Center 1.3.0

**Source state:** 2026-11-29 · schema version 7 (`student-code-sequence-and-delete`)
**Installers:** built — `release/Nasaq-Center-1.3.0-Setup.exe`, `release-keygen/Nasaq-Keygen-1.3.0-Setup.exe`

## Artifacts (1.3.0, unsigned development builds)

| File | Size | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.3.0-Setup.exe` | 145,810,381 bytes | `7a1261d9f5c4b85b1d7a1826408c8c91cb1caaccd35507293bbf94dc0462d8f7` |
| `release-keygen/Nasaq-Keygen-1.3.0-Setup.exe` | 145,037,687 bytes | `2cfc75fadf08228f92cd630bd98121d448eef6d27028cf14513c89dd2da96ff3` |

Verified: `npm run verify` green (161 unit / 318 integration); packaged smoke
`node scripts/smoke-packaged.mjs` → `PACKAGED_SMOKE_OK` (setup, recovery key, activation,
dashboard, system screen, encrypted DB). Both installers carry the development licence key,
so `npm run package:release` still refuses to sign a commercial release (`docs/RELEASE_KEY_ROTATION.md`).
Arabic summary: `docs/releases/1.3.0.md`.

## دورة إصلاح تقرير المالك (11 بندًا)

مراجعة كاملة للملف `docs/review/المشاكل الموجودة و التعديلات علي نسق سنتر.txt`، مع تشغيل
البرنامج فعليًا على بروفايل منفصل (`artifacts/audit-profile`). التفاصيل في
`docs/review/FINAL_ENGINEERING_REPORT.md` و`docs/review/FULL_TEST_EXECUTION_REPORT.md`.

- الطالب الجديد «مستحق» من يوم تسجيله، والدفع يعمل بدل `ALREADY_PAID` (بند 1).
- الدفعة الجزئية لا تُعلِّم الشهر مدفوعًا، وتُكمَّل لاحقًا؛ ولا يمكن تجاوز سعر الشهر.
- الشهر المسدَّد يبقى مسدَّدًا بعد تغيير سعر الصف (لقطة السعر).
- وقت التسجيل والتقارير يُكتب بالتوقيت المحلي بدل UTC في كل الخدمات والبذور (بند 10).
- أزرار العمليات بجانب الكيباد مع مفتاح تشغيل/إيقاف، والقائمة المنسدلة تعود عند الإيقاف (بند 2).
- عدّاد أكواد مستقل عن التعديل اليدوي (بند 4)، ومجموعة الأعضاء تعرض المنضمين الجدد (بند 3).
- حذف نهائي للمدير بإخفاء هوية: يُحذف الحضور والدرجات والعضوية، وتبقى المدفوعات (بند 5).
- تقرير المستحقات والمتبقي + فلاتر الصف/المجموعة (بند 6)، وإصلاح فشل رفع الشعار (بند 9).
- الطباعة عبر العملية الرئيسية بدل `iframe.print()` (بند 8) — الطباعة الورقية غير مُختبرة.

قبل النشر: أعد بناء المثبّتات (`npm run package`, `npm run package:keygen`) وشغّل
`npm run verify` ثم سكربتات `artifacts/persona/phase19*.mjs` على البروفايل الجديد.

---

# Release Notes — Nasaq Center 1.1.3 (unreleased)

**Source state:** 2026-11-27 · fixes only, schema version 4 unchanged
**Installers:** not rebuilt — `release/` still holds the 1.1.2 binaries

## 1.1.3 — search, licence state and error copy

A review of 1.1.2 found ten defects that no test covered. All are fixed with regression
tests (`docs/review/EVIDENCE/T-123.md`):

- Arabic name search no longer lists every student who has a phone number (B-024).
- The documented grade shortcut (`3ث`) works again, and `مج 1` no longer matches `مج 11`
  (B-025, B-026).
- Activating an expired key is refused instead of replacing a working licence (B-023).
- The activation screen speaks Arabic: no raw `INVALID_SIGNATURE` in the panel (B-027).
- «الأيام المتبقية» counts to expiry; the grace window has its own count (B-028).
- The licence gate no longer writes to the database on every IPC call (B-029).
- Every committed write broadcasts `data:changed`, so auto-refresh no longer depends on a
  channel-name regex that missed 14 channels (B-030).
- Missing error codes gained Arabic messages, and a contract test fails on the next
  unmapped code (B-031).
- Packaged builds only navigate to `file://` (B-032).

Before publishing, rebuild the app and keygen, then re-run `node scripts/simulate-full.mjs`
and `node scripts/smoke-packaged.mjs` against the new binaries.

---

# Release Notes — Nasaq Center 1.1.2

**Release date:** 2026-11-27
**Tag:** `v1.1.2`
**Platform:** Windows 10/11 x64
**Data format:** SQLCipher database, schema version 4 (forward migration from 1.0.0)

---

## 1.1.2 — the keygen can no longer issue dead keys

1.1.1 made activation possible in principle but the keygen still accepted any key pair.
On the reporting machine the tool held a pair unrelated to the one embedded in the app, so
every 172-character key it produced was refused with `INVALID_SIGNATURE`; the owner was
also asked for a key-file passphrase that had never been handed over (B-022).

- The build's public key and fingerprint (`F927 B2B9 BA96 8C77`) are now one shared
  constant. The keygen refuses to unlock, import, generate or renew with any other pair
  (`KEY_PAIR_NOT_FOR_BUILD`) and refuses to create a new pair (`NEW_PAIR_DISABLED`);
  only `scripts/keygen-smoke.mjs` may bypass with an explicit environment flag.
- The tool shows whether the loaded key matches the installed build, with a red banner
  and the passphrase-file name on the lock screen.
- Activation errors now appear in Arabic (`INVALID_SIGNATURE`, `DEVICE_MISMATCH`,
  `MALFORMED_KEY`, `UNSUPPORTED_VERSION`, `CLOCK_ROLLBACK`, `EXPIRED`) instead of raw
  codes, and a UTF-8 BOM in a Notepad-saved `.nsqlic` is accepted.
- The operator bundle `release-keygen/تشغيل التفعيل/` contains the encrypted development
  pair, its passphrase file, a ready 365-day licence for the reported device and an
  Arabic `اقرأني.txt`.

`node scripts/simulate-full.mjs` re-ran the whole packaged journey on 1.1.2: **29/29**, a
foreign-signed key is refused, the keygen key activates the app (373 days left) and the
licence survives the restart.

**Artifacts (local/dev builds, unsigned):**

- `release/Nasaq-Center-1.1.2-Setup.exe` — 145,797,938 bytes — sha256 `6c83659686954ab97af17f5e96aad02b04e3653dc9a3d8847977f6a271f302d8`
- `release-keygen/Nasaq-Keygen-1.1.2-Setup.exe` — 145,037,574 bytes — sha256 `8766220021652f43a94843873dfcc436cc79478c7d458d069b2ca937cf656005`

---

## 1.1.1 — activation repair

This patch fixes the blocker the packaged end-to-end simulation exposed: a fresh install
could not be activated with the keygen tool at all. The app embedded a development public
key whose private half had been removed from the tree, and the tool had no supported way
to load the pair a build trusts.

- The app and the keygen now share a **development** signing pair (C-041). Its private
  half lives only in the gitignored `artifacts/dev-keys/`; `docs/dev/test-license.txt` was
  regenerated from it and the release guard pins its fingerprint, so
  `npm run package:release` still refuses the tree. Production rotation remains the
  owner's offline step.
- The keygen gains «استيراد مفتاح خاص موجود» with format validation (`keygen:import-key`,
  `parseImportedKeyFile`), so an operator can load an existing encrypted key instead of
  being forced to create a mismatched one.
- Closed panels and dialogs no longer call `sessions.detail`, `sessions.edits`,
  `students.get`, `grades.price`, `exemptions.list` or `exams.studentHistory` with
  `id: 0` (B-020), removing the validation-error log on nearly every navigation.

`node scripts/simulate-full.mjs` now covers the real operator path on the packaged build:
keygen key → activation → every module → restart, with 29/29 steps and zero IPC errors.

---

## Highlights

1.1.0 is the repair release after the independent review of 1.0.0. Its theme is
**reachability**: every capability that existed only in the main process now has a
way to be operated from the UI starting from an empty profile. Every earlier
functional test ran on seeded demo data, which hid the gap; 1.1.0 adds a fresh-install
journey, a reachability contract and a settings contract, and re-verifies the whole
product on the tagged commit.

### Restored and new in the UI

- **Groups management**: create, edit and archive groups, weekday/time editing,
  capacity, conflict messages, bulk move of students, special and cancelled days,
  automatic 28-day session generation with future reconciliation.
- **Grades and prices**: add, rename, reorder and activate grades; set subscription
  and per-session prices; safe deactivation rules.
- **Attendance edit mode**: finished sessions can be edited from the Attendance
  screen and the Archive — add a registration, change a status, cancel with a
  mandatory reason, with a full edit log and the orange archive day dot.
- **Exemptions**: full or percentage, from/to month, reason and cancellation, with
  the secretary seeing only «مدفوع».
- **Admin lists**: expense categories, handout category cascade, student
  pause/resume with reason, backup delete.
- **Handout reservation modes**: none / deposit / full, with real payments,
  remaining balances, delivery rules and cancellation.
- **Excel/CSV student import**: column mapping, per-row Arabic errors, duplicate
  detection, atomic commit, template download (DV-006 now fixed).
- **Student photos**: upload or camera capture, validated and downscaled to 512 px,
  shown on the list, panel and attendance card with an initials fallback (DV-007).
- **Settings transfer**: JSON export/import with a preview diff and admin password.
- **Makeup linking** to a previous absence, the «حالة الطالب في هذه الحصة» chip, and
  corrected archive day dots (green/grey/orange + notes).

### Behaviour and hardening

- 18 behaviour settings now change real behaviour in the main process (payment
  gates, exemptions, after-hours writes, receipt gate, sounds, automation), and five
  spec-locked settings are refused by the service with a reason.
- Timezone, date/time formats, code digits display, score colour thresholds and the
  uploaded logo now reach every list, receipt, export and printed card.
- Debounced background analytics refresh after writes (incremental ≈100 ms).
- ASAR integrity fuses, a build-time SHA-256 manifest verified at startup, and a
  clear Arabic failure screen.
- The development licence private key is gone from the tree; `verify` runs a secret
  scan and `package:release` refuses the development public key.
- Visual guard tightened from 12% to 8% with automated clipping detection at 125%
  and 150%, plus a committed approved-screenshot baseline at 2%.
- Coverage gate (≥85% lines/functions on domain and services) in CI.

---

## Verification (all re-run on the tagged commit)

| Suite | Result |
| --- | --- |
| `npm run verify` | secret scan (381 files), lint, typecheck, **141 unit + 282 integration**, exit 0 |
| `npm run test:coverage` | 87.96% lines, 86.33% functions (domain 89.05/86.17, services 87.84/86.36) |
| `npx playwright test -c playwright.fresh.config.ts` | **7/7 fresh-profile tests** (journey, groups, matrix) |
| `npm run test:perf` | 7/7 budget tests (5,000 students / 100,000 attendances / 30,000 payments) |
| `npm run test:disaster` | 3/3 (abrupt exit rollback, corrupt DB refusal, revenue invariants) |
| `npm run soak` | 28 days, 192 sessions, 1,920 attendances, 28 payments, 4 backups, **1 restart**, integrity `ok`, all invariants zero |
| `npm run visual` | 16 screens, 3.74–7.99% (barcode 11.09% documented exception at 12%), all pass |
| `npm run visual -- --scale=1.25/1.5` | 0 clipping issues at both scales |
| `npm run visual:check` | 16/16 approved captures, 0.00–0.04% (2% tolerance) |
| Packaged smoke | setup → recovery key → activation → dashboard → system → encrypted DB |
| Keygen smoke | 172-character `NSQ1-` key, 366 days left, public key matches |

Raw transcripts: `docs/review/EVIDENCE/T-120/`.

---

## Fixes in this release

Everything from 1.0.0 (B-001..B-017) plus:

- **B-018** — `npm run soak` silently skipped its mid-run restart when day 14 was a
  weekly off day; it now restarts at the first active session after the midpoint.
- **B-019** — the disaster test asserted a hardcoded schema version, and the soak
  restart broke once the T-111 analytics scheduler existed: the scheduler held the
  closed connection and `now` read the previous settings service. Both are fixed and
  re-verified.
- **B-020** — closed panels queried IPC channels with `id: 0` and logged a validation
  error on every navigation; every panel query is now gated by `open && id`.
- **B-021** — a fresh install could not be activated with the keygen tool (the two sides
  held different signing pairs and the tool had no import path). Fixed by the 1.1.1
  development re-key and the keygen import flow, verified end-to-end in the packaged
  simulation.

---

## Known limitations (accepted)

- **Installer is unsigned** — SmartScreen may warn; see the installation guide (DV-010).
- **Release key rotation is still required**: the build shipped here embeds the
  development licence public key, and `npm run package:release` refuses it by design.
  The release owner must generate the production pair offline
  (`scripts/rotate-license-key.mjs`, `docs/RELEASE_KEY_ROTATION.md`) and rebuild both
  installers (DV-011, C-028).
- **Backups created before 1.1.0** have no `.recovery` sidecar and cannot be restored
  on a different device (DV-009).
- **Physical printer/scanner output** is verified through PDF/HTML and simulated wedge
  input, not hardware (DV-012); camera capture and the keygen window remain owner checks.
- **Auto-update** is deferred per SPEC §10.1 (DV-015).
- **Integrity manifest** is a build-consistency check, not a cryptographic signature (C-027).
- No independent reviewer/design-checker subagent exists in the build environment, so
  review and visual scoring were done by the building agent (C-011/D-017).

---

## Upgrade and installation

1. Back up the 1.0.0 installation (Settings → Backup → Create now); copy the backup and
   its `.recovery` file to another drive.
2. Run `Nasaq-Center-1.1.1-Setup.exe`. It installs per user and keeps
   `%APPDATA%\Nasaq Center`; migrations 3 and 4 run automatically on first start.
3. Activate with a key for this device if the licence expired.
4. Check students, the last backup and the licence state after the upgrade.

See `docs/user-guide/INSTALL_GUIDE_AR.md` (Arabic) for SmartScreen/Defender steps.

---

## Artifacts

| File | Size | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.1.1-Setup.exe` | 145,797,150 bytes | `fd18fbb62fa0da829a371ce5a2dbc1af661245275d2fff5688675ba958345626` |
| `release-keygen/Nasaq-Keygen-1.1.1-Setup.exe` | 145,036,134 bytes | `92b73fa618081d71815b5c0a5e1eee22ccf68f77de7e55f5410941c6cfe3b5df` |

Both are unsigned development builds (DV-010). Rebuild from the tagged commit with
`npm run package` and `npm run package:keygen`.

---

## Documentation

- `docs/user-guide/USER_GUIDE_AR.md` — Arabic user guide with screenshots.
- `docs/user-guide/ADMIN_GUIDE_AR.md` — Arabic admin/owner guide.
- `docs/user-guide/INSTALL_GUIDE_AR.md` — Arabic installation guide.
- `docs/review/TRACE.md` — spec rule → evidence (including the Phase 7 table).
- `docs/review/FVM.md` — feature verification matrix on an empty profile.
- `docs/review/HANDOFF_V2.md` — what was re-run for this release and what remains.
- `docs/review/BUGS.md`, `docs/review/DEVIATIONS.md` — defects and accepted differences.

## 1.4.2 — إعادة تخطيط شاشة الامتحانات

**تاريخ البناء:** 2026-12-03 · **الإصدار:** 1.4.2 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`)

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.2-Setup.exe` | 145,818,832 | `a7eb0d8491536368ffd21cabb6e5f5b74cdc0ff684365203a285f545b898f3aa` |
| `release-keygen/Nasaq-Keygen-1.4.2-Setup.exe` | 145,037,663 | `122cadb5ebee46a04b720ade205c81a5b3722ec767ab93d0126bbf7415e94330` |

- شاشة الامتحانات أعيد تخطيطها إلى ثلاثة أعمدة على 1536×1024: العمود الرئيسي (طالب + إدخال + تنبيهات + إحصاءات)، عمود كيباد 335px مستقل مثل الحضور مع بطاقة نصيحة، وعمود آخر التسجيلات وقائمة الامتحان. النتيجة المقيسة على التطبيق المبني: `main 988/988` — **بلا أي تمرير رأسي**.
- حقل الكود وحقل الدرجة في صف واحد، والكيباد لم يعد كارتًا ممتدًا أسفل الإدخال.
- المراجع البصرية: مقارنة s10 = 6.20% (الحد 8%)، والبصمة المعتمدة أُعيد تسجيلها ثم `visual:check` = 0.00% لكل الشاشات الست عشرة؛ 125%/150%: 0 مشكلة قص.
- الفحوص: verify = 0 (173 وحدة / 356 تكامل)، QA audit للامتحانات 89 زرًا/0 فشل، e2e الامتحانات والمتابعات 2/2. التفاصيل: `docs/review/EVIDENCE/exams-layout-1.4.2.md`.

## 1.4.1 — مراجعة مستوى الأزرار ونقل الكيباد

**تاريخ البناء:** 2026-12-03 · **الإصدار:** 1.4.1 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`)

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.1-Setup.exe` | 145,818,035 | `73cff1d6435feba02685d0e1e949697e1b8cddc07fda38183525c3c89569cf2a` |
| `release-keygen/Nasaq-Keygen-1.4.1-Setup.exe` | 145,037,695 | `17b03ef01c1fa88f1b449675e6d8bde3d5192df56a5ec9c187c36521228da16c` |

- الكيباد في الامتحانات انتقل إلى العمود الرئيسي بنفس شكل التحصيل والحضور (كارت واسع بجانب معلومات 310px).
- مراجعة مستوى الأزرار: `button.contract.test.ts` جديد (type + اسم وصولي لكل زر)، و`aria-busy` للتحميل، وأسماء للأسهم والأسويچ، وأدوار التابات، ولوحة مفاتيح لصفوف الجداول والأداء، وحراسة تكرار الضغط وإلغاء تأكيد الاستبدال عند تغيير الكود. التفاصيل: `docs/review/EVIDENCE/button-review-1.4.0.md`.
- التحقق على الشجرة: `npm run verify` = 0 (173 وحدة / 356 تكامل)، e2e الامتحانات والمتابعات 2/2، وaudit الشاشات: 15/16 ثم attendance وحدها 1/1 (الفشل الأول عابر: نافذة أُغلقت وسط تشغيل 20 دقيقة).

## 1.4.0 — المتابعات اليومية والأسبوعية

**تاريخ البناء:** 2026-12-03 · **الإصدار:** 1.4.0 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`)

### الملفات المحزومة

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.0-Setup.exe` | 145,818,267 | `106c5e524349121afce95fb7ee49626eb9cd00701fde4c64fd8e988aa5e06972` |
| `release-keygen/Nasaq-Keygen-1.4.0-Setup.exe` | 145,037,552 | `f9b86c52bd8220cc90f57892464a6db07ef9af78c0eb8714b78255e57e47877c` |

البناءات غير موقّعة (لا شهادة توقيع) وتحمل مفتاح الترخيص التطويري، إذن
`npm run package:release` يرفض النشر التجاري حتى دوران المفتاح (`docs/RELEASE_KEY_ROTATION.md`).
التحقق على نفس الشجرة: `npm run verify` = 0 (169 وحدة / 356 تكامل)، `test:e2e:fresh` 8/8،
و`node scripts/run-tz.mjs` 4/4. سجلات الحزم في `artifacts/package-1.4.0*.log`،
البصمات في `artifacts/sha256-1.4.0.txt`.

- شاشة الامتحانات صارت ثلاث تابات: الامتحانات، متابعة يومية، متابعة أسبوعية، بنفس مسار إدخال الكود والدرجة والتصدير.
- صلاحيات مستقلة `followups.view/create/enter/edit`؛ السكرتير يرى ويرصد ويصحح افتراضيًا، والإنشاء للإدارة.
- المتابعات تدخل Score وتحليل الأداء بنسب قابلة للتعديل (60/40 للامتحانات والمتابعات، 50/50 لليومية والأسبوعية)، وتظهر في كارت الأداء وجدول التقارير وشريط بطاقة الطالب.
- بلا حد لعدد المتابعات في اليوم، والامتحانات القديمة تبقى `kind='exam'` فلا يتغيّر أي رقم قائم.
- ترحيل 9: `exams.kind` + فهرس `(kind,date)` + `followup_avg_pct` في جدولي التحليل.

## 1.4.3 — إصلاحات مرحلة 10

**تاريخ البناء:** 2026-12-04 · **الإصدار:** 1.4.3 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`)
**المثبتات (تطويرية غير موقّعة):**

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.3-Setup.exe` | 145,820,291 | `bfd1d6592ef0c76dbb557810eb5fa793dd436043447c4caa64b41ed33c940176` |
| `release-keygen/Nasaq-Keygen-1.4.3-Setup.exe` | 145,037,665 | `6265ebbcdc34e7f5521086b1ae59f4865abf37c15ce0effc6051008103375133` |

**الإصلاحات (ملف المالك `docs/review/تعديلات مرحلة 10.txt`):**

1. التبديل بين تابات الامتحانات/المتابعة اليومية/الأسبوعية يفتح سجل التاب الصحيح (اختيار مستقل لكل تاب + مسح بيانات القناة السابقة في `useQuery`).
2. المتابعات تظهر كسجلات في سجل الطالب تحت «سجل المتابعات» (يومي/أسبوعي)، لا كمتوسط فقط.
3. تعديل أيام المجموعة أو إضافة طالب جديد يملأ قائمة الحصة القادمة بكل أعضاء المجموعة، لا بالطالب الجديد وحده؛ والحصص القادمة المعاد جدولتها تُنظَّف من `session_roster` قبل الحذف.
4. رقم بداية الكود يعمل للطلاب الجدد فور تغييره، مع زر «بدء الترقيم من الرقم المحدد»، وزر «إعادة ترقيم الطلاب الحاليين» (أدمن، معاملة واحدة، مسجّل). «عدد أرقام الكود» للعرض فقط.
5. لا يُعاد استخدام كود طالب محذوف: خط أساس = أعلى كود موجود عند أول تشغيل، وكود المحذوف يبقى محفوظًا.
6. تفاصيل الدفع تعرض الشهر بالعربية واسم المذكرة لدفع المذكرات في السجل والتفاصيل وبطاقة الطالب.
7. واجهة الامتحانات: بطاقة تنبيهات ملوّنة من ثلاثة صفوف تملأ العمود (مثل s10)، شارة نوع السجل والتاريخ في كارت المعلومات، واختيار يعرض الاسم والصف والتاريخ — بلا تمرير (`main 988/988`) ونسبة اختلاف 6.33% عن المرجع.
8. مراجعة شاملة مع اختبارات: 173 وحدة / 366 تكامل، 8/8 e2e على ملف تعريف فارغ، وتصحيح محددات التابات في `journey.spec.ts` من `button` إلى `tab` (الدور الفعلي للتابات).

**السجلات:** `artifacts/verify-phase10.log`, `artifacts/package-1.4.3.log`, `artifacts/package-keygen-1.4.3.log`, `artifacts/sha256-1.4.3.txt`, `artifacts/visual-exams-phase10.log`. التفاصيل: `docs/review/EVIDENCE/phase10-repairs.md`.

## 1.4.4 — كود الطالب المحذوف يعود للاستخدام

**تاريخ البناء:** 2026-12-04 · **الإصدار:** 1.4.4 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`)
**يُصحح:** البند 5 في 1.4.3 (كان يمنع إعادة استخدام الكود)؛ هذا هو السلوك الذي طلبه المالك صراحةً.

**المثبتات (تطويرية غير موقّعة):**

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.4-Setup.exe` | 145,820,914 | `7387b74150b7bd1c9f9a08552651808cce51189f497663990966add7cd377957` |
| `release-keygen/Nasaq-Keygen-1.4.4-Setup.exe` | 145,037,610 | `6b434dd6ab60a4d9bc78815a5038acbe1234494f539aba4505adcc41ada96b08` |

**ما تغيّر في الترقيم:**

- عند الحذف النهائي لطالب يُعاد كوده إلى مقدمة قائمة الترقيم؛ أول طالب جديد يأخذ أول كود فارغ، بما فيه كود المحذوف. مثال المالك: حُذف كود 5 وآخر كود 1200 ← الطالب الجديد يأخذ **5**، ثم يستمر الترقيم بعد أعلى كود حيّ.
- كود الطالب المحذوف يبقى كما هو حتى يُعاد استخدامه فعلًا؛ عندها فقط يُنقل صفه المجهول إلى كود أرشيفي سالب داخليًا، فتبقى مدفوعاته وسجلّه المالي مرتبطة ولا يتعارض قيد UNIQUE. سجل المدفوعات يعرض «—» بدل الكود الأرشيفي.
- «بدء الترقيم من الرقم المحدد» ما زال يعيد العدّاد إلى رقم البداية، و«إعادة ترقيم الطلاب الحاليين» يبقى إجراءً أدمن صريحًا؛ صار يرتّب الطلاب الأحياء 1..n بلا فراغات وينقل صفوف المحذوفين إلى أكواد أرشيفية سالبة.
- رسائل الإعدادات ونموذج الطالب صُححت لتقول إن كود المحذوف يعود متاحًا.

**الفحوص:** `npm run verify` = 0 (173 وحدة / 367 تكامل)، e2e على ملف تعريف فارغ 8/8، والحزمتان بُنيتا بنجاح. السجلات: `artifacts/verify-1.4.4.log`, `artifacts/e2e-1.4.4.log`, `artifacts/package-1.4.4.log`, `artifacts/package-keygen-1.4.4.log`, `artifacts/sha256-1.4.4.txt`.

## 1.4.5 — إصلاح تبديل تابات المتابعات + إعادة تصميم شاشة الامتحانات

**تاريخ البناء:** 2026-12-09 · **الإصدار:** 1.4.5 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`)
**المثبتات (تطويرية غير موقّعة):**

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.5-Setup.exe` | 145,820,058 | `6c9abc76b8b2e0a69cfba65d9b0a705ca2faa2481e791b8b8500f60b7ce5ca8f` |
| `release-keygen/Nasaq-Keygen-1.4.5-Setup.exe` | 145,037,591 | `5b74ff333f157b65de0c0ef0a4ab077347723bff8332bbe2eeb4a06e469b8171` |

**1) تبديل التابات كان يعرض سجلاً قديماً/صفحة بلا واجهة**

- السبب: `useQuery` كان يمسح النتيجة عند تغيّر القناة فقط. تاب اليومي والأسبوعي يتشاركان قناة `followups.roster`، وعند تعطيل الاستعلام أثناء التحميل كانت آخر نتيجة (سجل اليومي) تبقى وتُغذي الشاشة، فيظهر التاب الأسبوعي بسجل اليومي أو بلا واجهة.
- الإصلاح: مسح النتيجة عند تغيّر القناة **أو الحمولة**، ومسحها عند تعطيل الاستعلام. الشاشة الآن تعرض هيكل تحميل، أو خطأ مع «إعادة المحاولة»، أو بطاقة فراغ كاملة بزر إنشاء — لا صفحة فارغة.

**2) شكل شاشة الامتحانات**

- حُذفت بطاقة «تنبيهات» بالكامل (اللوحات الملوّنة المتمددة بلا وظيفة).
- التابات شريط مدمج بعرض المحتوى، وشريط السجل صف واحد بشرائح: النوع، الصف والمجموعة، التاريخ، الدرجة الكاملة، عدد الطلاب.
- بطاقات الملخص صف مضغوط تحت الإدخال. كل عناصر العمل ظاهرة في 1536×1024 بلا تمرير (`main 988/988`)، ونسبة الاختلاف عن المرجع 5.59%.

**3) الاختباران الحقيقيان الجديدان**

- `e2e/fresh/exams-ui.spec.ts` — «تبديل التابات»: من ملف فارغ، إنشاء متابعة من الواجهة، والتأكد أن التاب الأسبوعي الفارغ لا يعرض سجل اليومي، وأن العودة لليومي تُعيد سجلها.
- `e2e/fresh/exams-ui.spec.ts` — «التصميم والإدخال»: إنشاء امتحان من الحوار، إدخال كود ودرجة بـEnter، والتأكد من غياب بطاقة التنبيهات وظهور كل الكتل وبلا تمرير أفقي.

**الفحوص:** `npm run verify` = 0 (173 وحدة / 367 تكامل)، e2e على ملف تعريف فارغ **10/10**، والمراجعة البصرية 5.59% (الحد 8%). السجلات: `artifacts/verify-1.4.5.log`, `artifacts/e2e-1.4.5.log`, `artifacts/visual-exams-redesign.log`, `artifacts/package-1.4.5.log`, `artifacts/package-keygen-1.4.5.log`, `artifacts/sha256-1.4.5.txt`.

---

## 1.4.6 — الشعار الجديد + جرد المميزات (لا زر بلا وظيفة)

**تاريخ البناء:** 2026-12-09 · **الإصدار:** 1.4.6 · **ترحيل قاعدة البيانات:** 9 (`followup-kinds`) — لا تغيير

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.6-Setup.exe` | 146,249,577 | `aa3815b3e90af3cafe7f329ded6cc41b4358921cc5a7623cb7195363b7fbb81f` |
| `release-keygen/Nasaq-Keygen-1.4.6-Setup.exe` | 145,155,066 | `f6671781d95276172786e30fcdfeb3507bf3ff83f3a2dcffc0a11bc455567df9` |

### الشعار (C-065)
- الشعار الرسمي من `reference/logo` صار هو شعار البرنامج: شريط العنوان، القائمة الجانبية (وضعها المفتوح والمطوي)، شاشة الدخول والتهيئة والتفعيل والقفل، شاشة التحميل، كروت الباركود، ومعرض المكونات.
- `scripts/make-logo.mjs` يبني `src/assets/logo-mark.png` (قص تلقائي حول الرمز بهامش 20%) و`build/icon.ico` بكل المقاسات (16…256) من نفس الصورة، فالأيقونة في المثبّت والاختصار وشريط المهام هي الشعار الجديد.
- الواجهة صورة لا نص: لا يعاد رسم الرمز بخط، فلا يظهر مشوّهاً على أي مقاس.

### جرد المميزات (C-066)
- حُذف زر «تصدير» في رأس الأرشيف لأنه كان يعرض رسالة فقط؛ التصدير الحقيقي (Excel/PDF) في عمود «تصدير اليوم».
- أزرار بطاقة الطالب السريعة تعمل: التعديل والدفع والأرشفة من شاشة التنبيهات، والانتقال لشاشة الطلاب من الحضور والأداء.
- شاشة النظام: «طريقة التحديث: يدوي» بدل وعد «مؤجل لإصدار لاحق»، و«الجهاز المرخّص» بمعرف حقيقي بدل «1 / 1».
- فحص شامل: لا يوجد في `src/` أي `onClick` فارغ أو زر يعرض رسالة «سيتم…» بدل العمل.

### الفحوص
- `npm run verify` = 0 (173 وحدة / 367 تكامل).
- e2e على ملف تعريف فارغ **10/10** (`artifacts/e2e-1.4.6.log`).
- المراجعة البصرية: 16 شاشة، كلها داخل الحدود؛ `dashboard` 8.13% بسبب الشعار الجديد (حد خاص 9% في `scripts/visual-thresholds.json`)، والباقي 5.1–5.9% و`barcode` 11.14% (استثناء قديم). الاعتماد الجديد: `e2e/visual/__approved__/` (16 شاشة).
- السجلات: `artifacts/verify-1.4.6.log`, `artifacts/e2e-1.4.6.log`, `artifacts/visual-logo-1.4.6.log`, `artifacts/package-1.4.6.log`, `artifacts/package-keygen-1.4.6.log`, `artifacts/sha256-1.4.6.txt`.

### ملاحظات بناء
- على جهاز البناء يمنع 360 Total Security إنشاء ملف باسم `d3dcompiler_47.dll` (EPERM). قبل `npm run package:keygen` أنشئ الملف داخل `release-keygen/win-unpacked.tmp` باسم مؤقت ثم أعد تسميته (C-067).
- لم تُثبَّت الحزمة على جهاز نظيف في هذه الجولة.

---

## 1.4.7 — الشعار بدون خلفية في الواجهة

**تاريخ البناء:** 2026-12-09 · **الإصدار:** 1.4.7 · **ترحيل قاعدة البيانات:** 9 — لا تغيير

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.7-Setup.exe` | 146,317,690 | `66da11dbdb96aaea20f34b9b1fb5a80315ecfac357df45ea5af80a15c2d9d478` |
| `release-keygen/Nasaq-Keygen-1.4.7-Setup.exe` | 145,155,052 | `8ae474dc1e5febda8e0ce9c98c92c393e6b10bec9d3d5cc7c8c9472ea80c6070` |

- ملف المالك `reference/logo/Code_Generated_Image.png` (شعار بخلفية شفافة) صار شعار الواجهة: شريط العنوان، القائمة الجانبية (مفتوحة ومطوية)، الدخول/التهيئة/التفعيل/القفل، شاشة التحميل، كروت الباركود، معرض المكونات.
- الوضع الداكن يعرض نسخة المربّع الأزرق لأن الشعار الأزرق على خلفية داكنة قليل التباين (C-068).
- `scripts/make-logo.mjs` يقص الشفافية تلقائياً ويكتب `src/assets/logo-mark-transparent.png`، وأيقونة المثبّت تبقى المربّع.
- الفحوص: `npm run verify` = 0 (173 وحدة / 367 تكامل)، e2e على ملف فارغ **10/10**، 16 شاشة داخل الحدود (`dashboard` 8.11% بحد 9% للشعار، والباقي 4.0–6.2%)، `visual:check` = PASS، و`PACKAGED_SMOKE_OK`.
- السجلات: `artifacts/verify-1.4.7.log`, `artifacts/e2e-1.4.7.log`, `artifacts/visual-logo-1.4.7.log`, `artifacts/package-1.4.7.log`, `artifacts/package-keygen-1.4.7.log`, `artifacts/smoke-1.4.7.log`, `artifacts/sha256-1.4.7.txt`.

---

## 1.4.8 — إصلاحات الفحص المتقدم (سرية الأدوار)

**تاريخ البناء:** 2026-12-09 · **الإصدار:** 1.4.8 · **ترحيل قاعدة البيانات:** 9 — لا تغيير

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.8-Setup.exe` | 146,317,723 | `464c63f002e00000df44672855dc2c1d17a18925a2e9c0332ac64b9d52c530de` |
| `release-keygen/Nasaq-Keygen-1.4.8-Setup.exe` | 145,154,957 | `f362bd5105bcb4e63d2446ec8b2fa87a1407fa4cfc43291b7f2a5b85e8e5111c` |

- خمسة تسريبات بين الأدوار أُصلحت (C-069): تصفية «معفي» كانت تعدّد المعفيين للسكرتير؛ «مدفوع» كانت تُسقطهم؛ رسالة `ALREADY_EXEMPT` كانت تكشف الإعفاء؛ قائمة الأشهر كانت تعرض أشهر الإعفاء؛ والبحث بالموبايل كان يُشغَّل براية من الواجهة.
- بعد تسجيل الدخول ينتقل البرنامج إلى الرئيسية بدل بقائه على صفحة إدارية.
- اختبارات جديدة: 25 حالة تكامل (`electron/main/qa/advanced.ipc.int.test.ts`) + سيناريو أدوار في البرنامج الحقيقي (`e2e/fresh/cross-role.spec.ts`). التقرير العربي: `docs/qa/advanced-testing/FINAL_QA_REPORT.md`.
- الفحوص: `npm run verify` = 0 (173 وحدة / 392 تكامل)، e2e على ملف فارغ **11/11**، و`PACKAGED_SMOKE_OK`.
- السجلات: `artifacts/verify-qa.log`, `artifacts/e2e-qa.log`, `artifacts/package-1.4.8.log`, `artifacts/package-keygen-1.4.8.log`, `artifacts/smoke-1.4.8.log`, `artifacts/sha256-1.4.8.txt`.

---

## 1.4.17 — اختبارات شاملة لإدارة الامتحانات وآخر التعديلات (طلب المالك)

**تاريخ البناء:** 2026-12-17 · **الإصدار:** 1.4.17 · **ترحيل قاعدة البيانات:** 13 — لا ترحيل جديد

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.17-Setup.exe` | 146,335,391 | `dcfc765fddcf4031929e531ab56588eef2ad41a9ed59bdb9c6444c194b96db6e` |
| `release-keygen/Nasaq-Keygen-1.4.17-Setup.exe` | 145,155,144 | `ede9a0d45fec0c5873a19ed32702b2b2d6baa1793b16f9c38d1bb31f0bf983bd` |

- **اختبارات إدارة الامتحانات (`electron/main/qa/examsManagement.qa.int.test.ts` — 16 حالة):** فصل الأنواع الثلاثة على كل القنوات ورفض القراءة عبر النوع الخاطئ، فصل سجل الطالب حسب النوع، التحقق من صيغة الوقت (خدمة + IPC، 8 صيغ خاطئة)، صف/مجموعة غير موجودة، مصفوفة حدود الانتهاء (الدقيقة بالضبط، 23:59 مقابل بلا وقت، منتصف الليل، 29 فبراير 2028، حدود السنة)، الامتحان المنتهي يبقى ظاهرًا في القائمة وقابلًا للرؤية والتسجيل والتصحيح (منع التعديل بلا `exams.edit` = `DUPLICATE_SCORE`، ومعه `updated:true`)، الملخص وآخر الدرجات، كود مشترك بين صفين يُحل بصف الامتحان ورفض طالب الصف الآخر، نطاق المجموعة (`GROUP_MISMATCH`) واستبعاد الموقوف، حدود الدرجات على امتحان من 1000 (0، 1000، كسور، NaN، Infinity، تدوير 33.3/66.7)، وحد النجاح 599/600.
- **اختبارات آخر جولة (`electron/main/qa/lastRound.qa.int.test.ts` — 16 حالة):** الملاحظات (1000 حرف بالضبط، 1001 يُحفظ القديم، الأسطر الداخلية، سجل لكل تغيير، أيقونة الأرشيف للملاحظة الحقيقية فقط، ملاحظة لكل صف حضور، حصة منتهية)، Drill Down (حد الشهر بالثانية، استبعاد المدفوع/المصروف الملغى، ترتيب الربح، «متأخر» حضورًا + فلترا الصف/المجموعة، امتحان بلا درجات + نسبة عشرية + النوع الخاطئ، المستحقات = كارت المستحقات، استبعاد المؤرشف، حد شهر المذكرات)، الأداء (تحسن بأصناف مختلفة، نصف عدد فردي، فلاتر مجمعة + إيقاف + ترقيم + ترتيب)، تفاصيل المجموعة (اتجاه شهري، مقارنة بالمجموعات النشطة، أفضل وقت، التعادل بعدد الجلسات، لا حضور = null).
- **e2e حقيقي (`e2e/fresh/exams-time.spec.ts`):** اختفاء المنتهي وإظهاره، تصفير زر الإظهار عند تبديل النوع، إنشاء امتحان بوقت من النموذج، وتسجيل درجة في امتحان منتهٍ وفي متابعة ظاهرة.
- **إصلاح B-058 (P2) — اكتشفه التسلق:** السجل بلا وقت كان ينتهي عند 23:59:59 فيختفي في تلك الثانية بالضبط. صار بلا وقت ينتهي عند منتصف الليل (`00:00:00` من اليوم التالي)، وبوقت ينتهي في الدقيقة المحددة.
- **الفحوص:** `npm run verify` = 0 (**187** وحدة + 1 متروك / **522** تكامل)، e2e على ملف فارغ **16/16**، وتثبيت نظيف لـ1.4.17 + إعادة تشغيل، ثم تثبيت فوق 1.4.14 ببيانات = `PACKAGED_SMOKE_OK` مع `version-1.4.17` و`per-grade-codes-1-1`.
- السجلات: `artifacts/verify-1.4.17.log`, `artifacts/e2e-fresh-1.4.17.log`, `artifacts/package-1.4.17.log`, `artifacts/package-keygen-1.4.17.log`, `artifacts/release-gate-1.4.17.log`, `artifacts/sha256-1.4.17.txt`.

---

## 1.4.16 — إغلاق فجوات التقرير (1–5) + وقت للامتحان والمتابعة (طلب المالك)

**تاريخ البناء:** 2026-12-17 · **الإصدار:** 1.4.16 · **ترحيل قاعدة البيانات:** 12 (`session-notes`) و13 (`exam-time`) — يعملان تلقائيًا عند أول تشغيل

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.16-Setup.exe` | 146,335,723 | `8b8324ab9dd8bb3d59b0916c92a79b55c0217656ca65386fa97ef735a66dbacf` |
| `release-keygen/Nasaq-Keygen-1.4.16-Setup.exe` | 145,155,133 | `8547ea630cf691ef6736159396c49b9b4fb0a48a0c9cfd737ae7144220c64fce` |

- **وقت الامتحان/المتابعة واختفاؤه من قائمة الإدخال (C-078):** حقل وقت اختياري (HH:MM) في نموذج الإنشاء. السجل بلا وقت يبقى ظاهرًا طوال يومه وينتهي 23:59:59، وبوقت ينتهي عند تلك الدقيقة (محليًا). السجل المنتهي يختفي افتراضيًا من قائمة اختيار الامتحان/المتابعة في شاشة إدخال الأكواد والدرجات، مع زر «إظهار المنتهية (N)» لإرجاعه عند الحاجة؛ لا يُحذف أي سجل أو درجة.
- **ملاحظات الحصة — شرح/واجب (C-079، بند الفجوة 3-1/4-1):** عمود `sessions.notes` (حتى 1000 حرف) عبر قناة `sessions.setNotes` بصلاحية `attendance.register` مع تسجيل `sessions.notes`. حقل «ملاحظة الحصة (شرح / واجب)» في شاشة الحضور، وتظهر الملاحظة في رأس تفاصيل الحصة في الأرشيف وفي سجل حضور الطالب بملفه. أيقونة المستند في الأرشيف صارت تعني ملاحظة حقيقية فقط (الإلغاء/التعويض لم يعد يرفعها).
- **Drill Down في التقارير (C-081، بند 3-2):** الضغط على أي كارت/رقم في التقارير يفتح لوحة بالسجلات التي تكوّن الرقم: الإيرادات، المصروفات، صافي الربح، الحضور/الغياب، الطلاب (الكل/جديد/موقوف)، عمليات المذكرات (حجز/دفع/تسليم/الكل)، درجات امتحان أو متابعة، والمستحقات. المبالغ تُصفَّر لمن لا يملك `money_view`.
- **الأداء (C-080 وC-082، بندا 3-3 و3-4):** فلترا «غياب أكثر من N» و«درجة أقل من M»، وترتيب «أعلى تحسن» (متوسط النصف الثاني ناقص الأول حسب التاريخ، بلا درجات في الآخر) مع عمود «التحسن». لوحة المجموعة تعرض «أفضل وقت للحضور»، ورسم الاتجاه الشهري، وجدول مقارنة بكل المجموعات النشطة.
- **صوت شاشة الدخول (بند 3-5):** نغمة نجاح/خطأ عند الدخول وإنشاء الطلب الخاطئ.
- **تذييل الباركود (بند 3-6):** «الأكواد فريدة داخل كل صف وجاهزة للاستخدام».
- **مستثنى بقرار المالك:** بند 6 (متابعة الواجبات والتذكيرات) لأنها موجودة في المتابعات اليومية والأسبوعية.
- **أخطاء ظهرت أثناء الاختبار وأُصلحت:** B-055 (السجل يبقى ظاهرًا في دقيقته بالضبط)، B-056 (رمزَا خطأ بلا رسالة عربية)، B-057 (استعلام Drill Down الحضور كان يفشل بـ«no such column: present»).
- **اختبارات (تسلق الهضبة، C-077):** `services/improvements.int.test.ts` (7)، `services/reportsDrilldown.int.test.ts` (5)، `ipc/improvements.ipc.int.test.ts` (9)، `src/screens/auth/LoginScreen.test.tsx` (3)، وخطوة ملاحظة الحصة في `e2e/fresh/journey.spec.ts`، و`e2e/fresh/improvements.spec.ts` الذي يستخدم الواجهة الحقيقية في Electron (اختفاء المنتهي/إظهاره، لوحات Drill Down، الفلاتر وتفاصيل المجموعة، تذييل الباركود).
- **الفحوص:** `npm run verify` = 0 (**187** وحدة + 1 متروك / **490** تكامل)، e2e على ملف فارغ **15/15**، وتثبيت نظيف لـ1.4.16 + إعادة تشغيل، ثم تثبيت 1.4.16 فوق 1.4.14 ببيانات (ترحيلات 11→13) = `PACKAGED_SMOKE_OK` مع `version-1.4.16` و`per-grade-codes-1-1` و`restart-resume-login`.
- السجلات: `artifacts/package-1.4.16.log`, `artifacts/package-keygen-1.4.16.log`, `artifacts/release-gate-1.4.16.log`, `artifacts/run-1.4.16.sh`, `artifacts/sha256-1.4.16.txt`.

---

## 1.4.15 — ترقيم أكواد الطلاب لكل صف دراسي (طلب المالك)

**تاريخ البناء:** 2026-12-14 · **الإصدار:** 1.4.15 · **ترحيل قاعدة البيانات:** 11 — `student-code-per-grade` (يعمل تلقائيًا عند أول تشغيل)

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.15-Setup.exe` | 146,329,344 | `721d292acd15e32f359173e5720560878943991b32b2bd3d8244c2830fe3391f` |
| `release-keygen/Nasaq-Keygen-1.4.15-Setup.exe` | 145,155,166 | `ce92019a3199ece7616e85bd0c5b825f5d159e00a381088664d7dbfbc57a428f` |

- **كل صف يرقّم طلابه بنفسه (C-076):** «أولى ثانوي» تصل إلى 200، وأول طالب في «ثانية ثانوي» يأخذ 1 أو الرقم المكتوب في «رقم بداية الكود». لكل صف عدّاده الخاص، ولا يتأثر عدّاد صف بإنشاء طالب في صف آخر.
- **الترحيل 11** يعيد بناء جدول الطلاب بقيد `UNIQUE (grade_id, code)` مع الحفاظ على المعرّفات وروابط المدفوعات (يُفحص كل مرجع قبل الحفظ)، ويُهيّئ عدّادًا لكل صف بعد أعلى كود فيه حتى لا يتكرر أي رقم قديم.
- **الرقم مربوط بصفه في كل مكان:** الحضور يقرأ صف حصة المجموعة، والامتحانات صف الامتحان، والتحصيل الصف المختار. رقم مكرر بين صفين دون تحديد الصف يُرفض برسالة عربية بدل فتح الطالب الخطأ. طالب تعويض من صف آخر يظل يظهر في الحصة.
- **الحذف وإعادة الترقيم و«بدء الترقيم»** تعمل داخل كل صف: كود المحذوف يعود متاحًا في صفه وحده، و«إعادة ترقيم الطلاب الحاليين» ترقّم كل صف 1..n.
- **الاستيراد من Excel** يتابع تسلسل صف كل سطر، وبيانات العرض التوضيحي تتبع النمط نفسه.
- **إصلاح B-054 (P2) — ظهر أثناء اختبار التسلق:** نقل طالب إلى صف آخر كان يُبقي كوده القديم، فيفشل الحفظ بخطأ خام إن كان الرقم مستخدمًا في الصف الجديد، أو تنحرف العدادات. صار النقل يأخذ رقمًا من عدّاد الصف الجديد داخل نفس المعاملة ويُسجَّل `codeBefore`/`codeAfter`، ويُرفض تغيير الصف مع مجموعة من الصف القديم (`WRONG_GRADE`).
- **اختبارات الميزة (تسلق الهضبة، C-077):** `electron/main/qa/studentCodes.qa.int.test.ts` (20 حالة: 6 صفوف متداخلة، 60 طالبًا في صف واحد، تغيير البداية وإعادة الضبط وإعادة الترقيم، الأكواد المتشابهة في القوائم والحضور والامتحان والتحصيل، الغياب والتعويض من صف آخر، الحذف المتكرر، 90 طالبًا في 3 صفوف)، `studentCodes.ipc.int.test.ts` (7 حالات على قنوات IPC الحقيقية)، `studentCodesBackup.int.test.ts` (نسخة احتياطية واستعادة)، `services/studentCodes.int.test.ts` (14)، حالة استيراد متداخلة في `studentImport.int.test.ts`، و`e2e/fresh/student-codes.spec.ts`.
- **الفحوص:** `npm run verify` = 0 (181 وحدة + 1 متروك / **470** تكامل)، e2e على ملف فارغ **14/14**، وتثبيت نظيف لـ1.4.15 ثم تثبيت 1.4.15 فوق 1.4.14 مع بيانات = `PACKAGED_SMOKE_OK` مع `per-grade-codes-1-1` (رقم 1 في صفين بعد الترقية) وإعادة تشغيل بلا طلب مفتاح.
- السجلات: `artifacts/verify-1.4.15g.log`, `artifacts/e2e-fresh-1.4.15c.log`, `artifacts/package-1.4.15d.log`, `artifacts/package-keygen-1.4.15b.log`, `artifacts/release-gate-1.4.15d.log`, `artifacts/sha256-1.4.15.txt`.

---

## 1.4.14 — فتح قاعدة البيانات بمفتاح الاستعادة بعد إعادة التثبيت (B-052)

**تاريخ البناء:** 2026-12-14 · **الإصدار:** 1.4.14 · **ترحيل قاعدة البيانات:** 10 — لا تغيير جديد

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.14-Setup.exe` | 146,328,047 | `1a82aa112b41f55f6262c76a595dc031f412ee4032a8696b89ab2018908569f1` |
| `release-keygen/Nasaq-Keygen-1.4.14-Setup.exe` | 145,155,291 | `dee3e741ff6ce6f151e3ba03e48485a8c05dc4d47d1c9e003c7c37726c0a8bbd` |

- **إصلاح B-052 (P0):** إذا تعذّر فك مفتاح قاعدة البيانات المخزَّن، لا يتوقف البرنامج: يعرض شاشة عربية لمفتاح الاستعادة عند الإقلاع، ويفك المفتاح من `nasaq.recovery`، ويعيد تغليفه لهذا التثبيت، ثم يكمل الإقلاع (C-074). مفتاح خاطئ يُرْفَض برسالة عربية ولا يُمس الملف المخزَّن.
- الشاشة تعمل مع الـpreload العادي على صفحة `about:blank` مكتوبة محليًا، ولا تُغلق البرنامج عند فتح نافذتها (`keyUnlockPending`).
- **دليل على النسخة المثبّتة:** تثبيت نظيف ثم تثبيت نفس الحزمة فوق نفسه — البرنامج يفتح على شاشة الدخول بالبيانات القديمة، والتنبيهات باقية (`artifacts/smoke-upgrade-restart-1.4.14c.log`). إغلاق عادي من زر «إغلاق البرنامج» ثم تشغيل جديد يذهب إلى الدخول بلا طلب مفتاح (`restart-fresh-login`, `restart-resume-login`)، وقتل مفاجئ أثناء التشغيل لا يُفقد المفتاح أيضًا (`artifacts/crash-check.log`).
- **فحص جديد في السكربت:** `NASAQ_RESTART_CHECK=1` في `scripts/smoke-packaged.mjs` يغلق البرنامج من زر شريط العنوان ثم يفتحه ويتحقق أنه لا يطلب مفتاح الاستعادة (C-075).
- **اختبارات جديدة:** `electron/main/db/keyring.int.test.ts` (7 حالات: blob غريب، مفتاح صحيح، إدخال بمسافات وحروف صغيرة، مفتاح خاطئ، ملف استعادة مفقود، الوضع غير المشفّر).
- **الفحوص:** `npm run verify` = 0 (181 وحدة + 1 متروك / **426** تكامل)، و`PACKAGED_SMOKE_OK` على النسخة المثبّتة في المسار النظيف ومسار إعادة التثبيت.
- **حزمة Keygen:** بُنيت إلى مجلد إخراج بديل (C-067) ثم نُسخت إلى `release-keygen/`.
- السجلات: `artifacts/verify-1.4.14b.log`, `artifacts/package-1.4.14.log`, `artifacts/package-keygen-1.4.14.log`, `artifacts/smoke-restart-1.4.14.log`, `artifacts/smoke-upgrade-restart-1.4.14c.log`, `artifacts/crash-check.log`, `artifacts/sha256-1.4.14.txt`.

---

## 1.4.12 — بوابة الاعتماد: مفتاح القراءة، حد العرض، والأداء

**تاريخ البناء:** 2026-12-12 · **الإصدار:** 1.4.12 · **ترحيل قاعدة البيانات:** 10 — لا تغيير جديد

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.12-Setup.exe` | 146,326,994 | `f238311bd7955d65b85ac39acc83c8c34b40b0b0bc12605925850c3871fb2e50` |
| `release-keygen/Nasaq-Keygen-1.4.12-Setup.exe` | — لم يُبنَ — | — |

- **إصلاح B-050 (P2):** مفتاح القراءة صار يحمل السبب (`payment-{id}-{month}`, `absence-{id}-{count}`, `returned-{id}-{session}-{makeupAttempts}`)، فالإخفاء لا يخفي شهرًا جديدًا ولا تعويضًا ملغى ولا غيابًا زاد عدده.
- **إصلاح B-051 (P2):** الفلترة بالنوع والأولوية صارت في المخدّم قبل القطع، والعدادات تُحسب على المجموعة الكاملة، والشاشة تعرض «يُعرض أول N من M».
- **إصلاح B-053 (P2):** `buildFirstMonthResolver` كان ينفذ استعلامين لكل طالب (200 ألف استعلام على 100 ألف طالب). صارا استعلامين للجولة كلها: 47.3 ثانية ← 6.5 ثانية عند 100 ألف، وتنبيه الدفع 27.7 ← 1.3 ثانية.
- **إصلاح B-049 (P3):** إزالة الفرع الميت في رسالة تنبيه الدفع (الادعاء السابق بإصلاحه كان خاطئًا).
- **اختبارات جديدة:** `perf/alerts.perf.test.ts` (1k/10k/50k/100k) و`electron/main/qa/alertsRecovery.int.test.ts` (نسخة احتياطية، استعادة، ترقية قاعدة قديمة بلا `alert_reads`، نسخة تالفة)، وتوسيع `qa/alerts.ipc.int.test.ts` لأكثر من 200 تنبيه، وسيناريو e2e كامل مع إعادة تشغيل البرنامج وتبديل الحسابين.
- **الفحوص:** `npm run verify` = 0 (181 وحدة + 1 skip / 419 تكامل)، e2e على ملف فارغ 13/13، `visual:check` = PASS (16 شاشة)، `PACKAGED_SMOKE_OK` على النسخة المجمّعة وعلى **النسخة المثبّتة** (تشمل تنبيه «حضر بعد غياب» وتعليم الكل كمقروء).
- **مانع اعتماد مفتوح B-052 (P0):** إعادة تثبيت أي نسخة فوق نفس المسار تُبطل مفتاح قاعدة البيانات (`safeStorage` مرتبط بالملف التنفيذي)، فيتوقف البرنامج عند الإقلاع. أُعيد إنتاجه مرتين (1.4.11 ← 1.4.12، و1.4.12 ← 1.4.12). لذلك **لا يُعتمد الإصدار للتوزيع** حتى يُعالج بمفتاح استعادة عند الإقلاع أو بطريقة تخزين تصمد أمام التحديث.
- **حزمة Keygen:** لم تُبنَ؛ بناؤها مرفوض على جهاز البناء (EPERM على `d3dcompiler_47.dll`)، وكود الترخيص لم يتغير في هذا الإصدار.

## 1.4.11 — مراجعة نظام التنبيهات: رجوع بعد غياب، غياب متكرر، ومقروء/غير مقروء

**تاريخ البناء:** 2026-12-12 · **الإصدار:** 1.4.11 · **ترحيل قاعدة البيانات:** 10 — `alert-read-state`

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.11-Setup.exe` | 146,326,223 | `1ffe45586f9621d7bdf7781e821d8fc81165328cfe90d2acb2cfe600db1f8822` |
| `release-keygen/Nasaq-Keygen-1.4.11-Setup.exe` | 145,155,091 | `799c26cc6784a1f79329ef27d2d4b225d6861fdd1cf015271446949524bdc6d0` |

- **إصلاح B-046 (P1):** تنبيه «رجوع بعد غياب» لم يكن موجودًا أصلًا، وهو أحد أنواع التنبيهات الخمسة في `SPEC 5.7`. صار يظهر عند حضور الطالب بعد غياب عن الحصة السابقة لمجموعته دون تعويض، بنص يذكر المجموعة وتاريخ الحصة الغائب عنها.
- **إصلاح B-047 (P2):** «غياب متكرر» كان يُحسب بعدد الغيابات في 30 يومًا بدل الحصص المتتالية، وكانت الأولوية تُرفع عند عدد اعتباطي. صار «غياب متكرر» = عدد الحصص المتتالية (حد الإعدادات، افتراضيًا 3) بأولوية عالية، و«غياب عالٍ» = عدد 30 يومًا بأولوية متابعة، مع صف واحد فقط للطالب لا صفين عن الوضع نفسه.
- **إصلاح B-048 (P2):** الإطار النظري يقول إن جرس التنبيهات يحمل **عدد غير المقروء**، ولم تكن هناك حالة قراءة أصلًا (العداد كان يعرض العدد الكلي). أضيفت قراءة لكل مستخدم (`alert_reads`) وقناة `alerts.markRead` وزر «تعليم الكل كمقروء»، فصار العداد للغير مقروء، والإخفاء لا يؤثر على حساب آخر.
- **إصلاح B-049 (P3):** فرع `canMoney` في رسالة تنبيه الدفع كان يعيد النص نفسه في الحالتين (كود ميت).
- **القواعد المثبتة بالاختبار:** لا تنبيه إذا عُوّضت الحصة بتعويض مكتمل، ويعود التنبيه إذا أُلغي التعويض؛ الحصة السابقة تُحدد من جدول المجموعة (تُتخطى الحصة الملغاة، وتُحترم حصتان في يوم واحد بترتيب الوقت)، وانتقال الطالب لمجموعة أخرى لا يولّد تنبيهًا كاذبًا؛ لا تكرار لنفس المعرّف عند تحديث القائمة.
- **الاختبارات:** `npm run verify` = 0 (181 وحدة + 1 skip / 411 تكامل، منها 15 حالة في `dashboard.int.test.ts` و4 حالات IPC في `electron/main/qa/alerts.ipc.int.test.ts`)، `npm run test:e2e:fresh` = 13/13 (منها سيناريو حقيقي جديد `e2e/fresh/alerts.spec.ts`: غياب ثم حضور، ثم دخول السكرتير)، `visual:check` = PASS (16 شاشة بلا إعادة موافقة)، `PACKAGED_SMOKE_OK`.
- **التقرير العربي الكامل:** `docs/qa/alerts-audit/REPORT_AR.md`.
- **لم يُختبر:** استعادة نسخة احتياطية ثم فحص التنبيهات على جهاز ثانٍ، وضغط 100 ألف طالب على قائمة التنبيهات (المرجع السابق في `docs/review/EVIDENCE/stress-100k/`).

## 1.4.10 — قراءة الطابعات وإصلاح مسار الطباعة

**تاريخ البناء:** 2026-12-10 · **الإصدار:** 1.4.10 · **ترحيل قاعدة البيانات:** 9 — لا تغيير

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.10-Setup.exe` | 146,324,065 | `77f964b2565c824c20decbfe81f8d2fa8e717913b373ab16e9befd927ddb28a5` |
| `release-keygen/Nasaq-Keygen-1.4.10-Setup.exe` | 145,155,019 | `db104a32cb3ae6d0a0e61bc688693655765c3cd2bef6ccb84065fdcf0db1148a` |

- **قراءة الطابعات:** قناة قراءة واحدة `printers.list` تقرأ طابعات الويندوز المثبتة (`webContents.getPrintersAsync`) ثم اسم الطابعة الافتراضية من النظام، لأن كروميوم لا يضع علامة الافتراضية على ويندوز. صفحة «الباركود» تعرض القائمة في «خيارات الطباعة ← الطابعة» مع زر «تحديث»، وتوضح عدد الطابعات المثبتة.
- **اختيار الطابعة:** الاختيار يُحفظ على الجهاز (`nasaq.print.printer`)، ويُمرَّر إلى `webContents.print` باسم الجهاز. إذا فُصلت الطابعة المحفوظة يعود البرنامج إلى الطابعة الافتراضية بدل فشل الطباعة.
- **إصلاح B-041:** زر «طباعة» و«تصدير PDF» في الباركود كانا يرسلان 24 بطاقة فقط (الصفحة الظاهرة). صارا يرسلان كل نتائج البحث/الفلتر، بحد 2000 بطاقة مع رسالة توضيحية.
- **إصلاح B-042:** شبكة البطاقات كانت تخرج عن ورق A4 عند 3 أو 4 أعمدة (268–369 مم على عرض 194 مم)، والباركود كان يُمدّ لملء العرض. صار عدد الأعمدة يُقلَّص حسب حجم البطاقة، و`@page { size: A4 }`، والباركود بعرضه الطبيعي.
- **إصلاح B-044:** كشف حضور المجموعة كان يُطبع طوليًا فتُقطع أعمدة، مع أن HTML بحجم A4 عرضي. صار يُمرَّر `landscape` للطابعة.
- **إصلاح B-045:** «طباعة الإيصال» بعد الدفع كان يحفظ PDF فقط رغم اسمه. القناة صارت تأخذ `mode` (`print` يطبع عبر نفس مسار الطباعة، و`pdf` يحفظ)، والحوار فيه «طباعة الإيصال» و«حفظ PDF».
- **إصلاح B-043:** اختبار الـsymlink في `studentPhotos.test.ts` كان يسقط بمهلة 30 ثانية على حساب ويندوز بلا صلاحية symlink (‏`symlinkSync` يحجب ~31 ثانية ثم يرمي EPERM). صار يفحص الصلاحية مرة في عملية فرعية بمهلة 4 ثوان، ويشغّل التأكيد حيث تعمل، ويُعلن skip بسبب واضح حيث لا تعمل.
- **الدليل:** قسم جديد 22 «الطباعة والطابعات» + تحديث قسم 13 (الباركود) بسلوك الطباعة والاختيار.
- **الاختبارات:** `npm run verify` = 0 (181 وحدة + 1 skip / 398 تكامل)، `npm run test:e2e:fresh` = 12/12، `e2e/exports.spec.ts` = 2/2 (منها قراءة الطابعات: 5 طابعات، الافتراضية Microsoft Print to PDF)، `e2e/printers.spec.ts` = 1/1، `visual:check` = PASS (16 شاشة، أعيدت الموافقة على شاشة الباركود بعد إضافة لوحة الطابعة)، `PACKAGED_SMOKE_OK`.
- **لم يُختبر:** الطباعة على ورق حقيقي بطابعة فعلية، واختيار طابعة حرارية/إيصالات، وحفظ PDF من نافذة الحفظ الفعلية. لا توجد طابعة ورقية على جهاز البناء.

## 1.4.9 — تقارير الطالب والمجموعة + Pagination للأداء + الوصولية

**تاريخ البناء:** 2026-12-10 · **الإصدار:** 1.4.9 · **ترحيل قاعدة البيانات:** 9 — لا تغيير

| الملف | الحجم (بايت) | SHA-256 |
| --- | --- | --- |
| `release/Nasaq-Center-1.4.9-Setup.exe` | 146,323,032 | `25ce2845d1a5f65d4f69e4eef1a41dec0b72588f6504b87208c39c60629707b3` |
| `release-keygen/Nasaq-Keygen-1.4.9-Setup.exe` | 145,155,330 | `fa1be947939e165bd42f59ca08c3cba8fc327e875c29a05d9e24bd83fd3e46fc` |

- **كشف حساب الطالب:** من زر إجراءات صف الطالب «كشف حساب الطالب»؛ يعرض بيانات الطالب ومدفوعاته وحضوره ودرجاته لشهر مختار، ويُطبع أو يُحفظ PDF. يبني الكشف من `students.get` فيحترم حجب الفلوس والموبايل للسكرتير.
- **كشف حضور المجموعة:** «إدارة المجموعات ← كشف الحضور»؛ عمود لكل حصة في الشهر ورمز لكل طالب (ح/غ/ت/ع)، مع طباعة وPDF (A4 عرضي) وExcel.
- **أداء شاشة الأداء:** جدول الطلاب أصبح يُفلتر ويُرتّب ويُقسّم صفحات في العملية الرئيسية عبر `performance.students`؛ `performance.data` لم يعد يرسل قائمة الطلاب الكاملة (كانت 39 ميجابايت عند 100 ألف طالب)، ونقاط الـscatter محدودة بـ2000 نقطة.
- **إصلاح B-039:** فلتر «الخطر» في الأداء كان يُقبل في IPC ولا يُطبَّق، فاختيار مستوى خطر لم يكن يغيّر شيئًا. أصبح يفلتر النتائج.
- **إصلاح B-040:** زر إغلاق النافذة صار اسمه «إغلاق البرنامج» بدل «إغلاق» المكرر مع أزرار إغلاق الحوارات.
- **الدليل:** دليل المستخدم تحدّث إلى 1.4.9 وأضيف قسم 21 (كشف الطالب وكشف المجموعة) ومتابعات الامتحانات والخصوصية بين الأدوار.
- **الاختبارات:** `npm run verify` = 0 (175 وحدة / **398** تكامل، منها 4 حالات جديدة لكشف المجموعة و3 لصفحات الأداء)، e2e على ملف فارغ **12/12** (منها `e2e/fresh/reports.spec.ts` الجديد)، و`PACKAGED_SMOKE_OK`.
- **السجلات:** `artifacts/verify-1.4.9.log`, `artifacts/e2e-1.4.9.log`, `artifacts/package-1.4.9.log`, `artifacts/package-keygen-1.4.9.log`, `artifacts/smoke-1.4.9.log`, `artifacts/sha256-1.4.9.txt`.
- **فحوص إضافية:** `npm run test:disaster` = 3/3، `npm run visual:check` = PASS (16 شاشة، فرق 0.00%)، ومصفوفة المناطق الزمنية: TZ=Africa/Cairo ناجح بالكامل. في تشغيل TZ=UTC الأول توقف اختبار الـsymlink في `studentPhotos.test.ts` عند مهلة 30 ثانية بسبب حمل 31 عاملًا؛ نفس الاختبار مرّ منفردًا (6 ثوان) والمجموعة الكاملة مرّت في إعادة التشغيل (175/175). السجل: `artifacts/tz-1.4.9.log`, `artifacts/tz-utc-unit-rerun.log`.
- لم تُختبر الطباعة على طابعة حقيقية، ولا حفظ PDF من نافذة الحفظ الفعلية (اختبار e2e يفتح الكشوف فقط).
