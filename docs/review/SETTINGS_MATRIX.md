# SETTINGS MATRIX — settings that exist in the UI/registry but have no runtime effect

Found by scanning `electron/main/services/settings.ts` keys against all non-settings code: the keys below are written by `SettingsScreen.tsx` and stored, but nothing reads them. Decision per key; implement exactly the behavior described; add the ON/OFF test.

## A. Implement (behavior settings)

**Status (T-107, 2026-11-23): implemented — 18/18 keys have the described behaviour and an automated ON/OFF case.** Evidence and the per-key test map: `docs/review/EVIDENCE/T-107.md`. Keys 1–4 and 10–13 are enforced in main (service/IPC tests); keys 5–9 and 14–18 are UI gates backed by component tests, with `system.sounds`, `attendance.soundsEnabled`, `system.confirmSensitive` and `system.instantRefresh` covered in `src/lib/settings.test.ts` and `src/services/api.test.ts`. — task T-100

| Key | UI label | Required behavior |
| --- | --- | --- |
| attendance.allowLate | تسجيل «متأخر» | ON: attendance screen offers «حضر متأخرًا» (status `late`, counts as present, flagged in archive). OFF (default): option hidden, `late` rejected in main. |
| attendance.makeupEnabled | تفعيل التعويض | OFF: an outsider code returns «الطالب غير مسجل في هذه المجموعة» with no makeup button; main rejects makeup registrations. |
| attendance.outsideGroupWarning | تحذير خارج المجموعة | ON (default): warning card with confirm/cancel. OFF: outsider is registered as makeup immediately (still type=makeup, still logged). Requires makeupEnabled. |
| attendance.blockLatePayment | منع حضور المتأخر في الدفع | ON: registration of a student whose payment status is `late` is refused in main with Arabic message; admin may override with password. OFF (default): warning only. |
| attendance.barcodeEnabled | تفعيل الباركود | OFF: hide barcode icon/hint and disable burst-capture heuristics; typing still works. |
| attendance.keypadEnabled | تفعيل الكيباد | OFF: hide the on-screen keypad on attendance/collection/exams; physical keys still work. |
| attendance.soundsEnabled | تفعيل أصوات الحضور | Gates attendance tones together with system.sounds (both must be ON). |
| system.sounds | تشغيل الأصوات | Global switch for every tone (attendance, collection, exams, errors). Replace direct `beep()`/`successTone()` calls with one `playTone(kind)` that checks both settings. |
| collection.payFromAttendance | تسجيل الدفع من الحضور | OFF: «دفع اشتراك» is removed from the attendance operations menu. |
| collection.printReceipt | طباعة الإيصال | ON: after a payment, offer/print an Arabic receipt (printToPDF/print dialog) with receipt number, student, month(s), amount only for users with money_view. OFF (default): none. Unlock the switch (deviation DV-017). |
| collection.exemptionEnabled | تفعيل الإعفاء | OFF: exemption UI hidden; existing exemptions are ignored by the payment-status function until re-enabled (documented), nothing deleted. |
| collection.exemptionType | نوع الإعفاء | Restricts creation to full / percent / both. |
| general.preventWorkAfterClose | منع العمل بعد وقت الإغلاق | ON: outside `center.workStart`–`center.workEnd`, write operations by secretaries are refused with a clear message; admin continues, and may unlock a secretary action with the admin password. OFF (default): nothing. |
| general.liveAlerts | عرض التنبيهات الفورية | ON: new high-priority alerts raise a toast (poll ≤60 s or event-driven). OFF: bell badge only. |
| system.confirmSensitive | تأكيد العمليات الحساسة | ON (default): confirmation popups for archive, session cancel/end, user disable, restore. OFF skips plain confirmations only; cancellations with mandatory reason and data reset are never skippable. |
| system.showHints | إظهار التلميحات | OFF hides helper hints/tooltips (`hint` props) app-wide. |
| system.instantRefresh | التحديث الفوري | ON (default): lists/panels refresh after each write and alerts poll; OFF: manual refresh buttons only. |
| theme.reduceMotion | تقليل الحركة | Adds a root class that disables transitions/animations (panels, popups, toasts, rings). Also honors the OS `prefers-reduced-motion`. |

## B. Implement (formats and identity) — task T-108

**Status (T-108, 2026-11-24): implemented — all seven keys drive real behaviour in main and in the renderer.** Evidence: `docs/review/EVIDENCE/T-108.md`. Timezone is the single source of “now/today” (`zonedNow` → `deps.now`), the two format keys reach lists, receipts and exports, `codeDigits` is display-only through `formatCode`, `greenAtLeastPct`/`passPercent` feed one `scoreChipColor`, and the logo is a real upload copied into the profile that appears on printed barcode cards, the receipt and every export header.

| Key | Required behavior |
| --- | --- |
| general.timezone | Used by every "now/today/month boundary" computation and by display (default Africa/Cairo). Fake-clock tests around midnight and month rollover. |
| general.dateFormat | YYYY/MM/DD (default) or DD/MM/YYYY in tables/exports; long Arabic form in headers. |
| general.timeFormat | 12h with ص/م (default) or 24h everywhere, including exports and PDFs. |
| students.codeDigits | Display zero-padding only (default 4 so 1001 shows as 1001); barcode/search use the real number. |
| exams.greenAtLeastPct | Replaces the hard-coded 85 in the score-color function. |
| center.schoolYear | Shown in report/export/printed headers; default range helper for reports. |
| center.logoPath | Replace the text field with a real upload (PNG/SVG ≤1 MB), preview, copied into the profile folder; used on printed barcode cards («إظهار الشعار») and report/export headers. |

## C. Lock or remove (must not be configurable) — task T-108

**Status (T-108, 2026-11-24): locked — `LOCKED_SETTINGS` in `electron/main/services/settings.ts` carries the reason for each key, `update()` refuses it with `LOCKED_SETTING:<key>`, and the screen shows the value read-only.** Covered by `settings.int.test.ts` and `settings.contract.test.ts`; the reasons are also visible in the UI.

| Key | Decision | Reason |
| --- | --- | --- |
| general.language | Read-only «العربية» | Product is Arabic-only in v1. |
| center.currency | Read-only «جنيه مصري (ج.م)» | DECISIONS D-010; piasters storage. |
| students.duplicatePrevention | Remove switch; always on | Unique codes are a core invariant. |
| system.logActions | Remove switch; audit always on | Spec 4.3: all sensitive operations are logged. |
| archive.retentionDays | Replace by read-only «دائم» | Business records are never deleted (no hard deletes). |

## D. Contract test (regression guard)

`settings.contract.test.ts`: for every key in the registry, assert that some non-settings, non-test source file reads it **or** the key is in `LOCKED_SETTINGS` with a reason string. The test lists offending keys when it fails. Run it in `npm run test`.
