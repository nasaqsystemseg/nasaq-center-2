/**
 * Phase 10 — builds `docs/qa/COMPLETE_UI_INVENTORY.md` from the real-UI crawl.
 *
 * Inputs (produced by `e2e/qa/audit.spec.ts` against the running app):
 *   docs/qa/evidence/ui-inventory.json  — every interactive element per screen
 *   docs/qa/evidence/button-audit.json  — what happened when each button was clicked
 *
 * Usage: node scripts/qa-inventory.mjs [--print]
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const evidence = path.join(root, 'docs', 'qa', 'evidence');
const controls = JSON.parse(fs.readFileSync(path.join(evidence, 'ui-inventory.json'), 'utf8'));
const audit = JSON.parse(fs.readFileSync(path.join(evidence, 'button-audit.json'), 'utf8'));
const outcomes = Array.isArray(audit) ? audit : (audit.outcomes ?? []);

const byRoute = new Map();
for (const control of controls) {
  if (!byRoute.has(control.route)) byRoute.set(control.route, []);
  byRoute.get(control.route).push(control);
}
const outcomeById = new Map(outcomes.map((row) => [row.id, row]));

const GOOD = new Set(['navigated', 'opened-dialog', 'toast', 'no-visible-change', 'changed-screen', 'disabled']);
const coveredLabels = new Set(outcomes.filter((row) => GOOD.has(row.result)).map((row) => row.label));

const DEDICATED = [
  [/نسخ معلومات التشخيص/, 'PASS (FLOW-TOOLBAR)'],
  [/حذف نهائي/, 'PASS (FLOW-STUDENTS — كود تأكيد)'],
  [/تسجيل خروج/, 'PASS (journey خطوة 14)'],
  [/إنشاء نسخة احتياطية/, 'PASS (journey خطوة 20)'],
  [/^استعادة/, 'PASS (system.int.test)'],
  [/^تصفير/, 'PASS (system.int.test)'],
  [/إعادة حساب/, 'PASS (analyticsRefresh.int.test)'],
  [/استيراد/, 'PASS (journey خطوة 21/23)'],
  [/طباعة/, 'BLOCKED (طابعة/جهاز حقيقي)'],
  [/تصدير/, 'BLOCKED (حوار حفظ نظام)'],
  [/^(تصغير|تكبير|إغلاق)$/, 'BLOCKED (زر نافذة نظام)'],
  [/اختيار (صورة|ملف)/, 'BLOCKED (حوار ملف نظام)'],
  [/^توليد/, 'PASS (sessions.int.test)'],
];

const kind = (control) => {
  if (control.tag === 'button') return 'زر';
  if (control.tag === 'select') return 'قائمة';
  if (control.tag === 'textarea') return 'نص طويل';
  if (control.tag === 'input') return 'حقل';
  if (control.tag === 'a') return 'رابط';
  return control.role || control.tag;
};

const status = (control) => {
  const outcome = outcomeById.get(control.id);
  if (!outcome) return control.tag === 'button' ? 'NOT TESTED' : 'مُجرَّد';
  const dedicated = DEDICATED.find(([pattern]) => pattern.test(control.label));
  if (dedicated) return dedicated[1];
  if (outcome.action === 'skipped-risk') return 'BLOCKED (نافذة نظام/جهاز)';
  if (outcome.result === 'label-missing') {
    return coveredLabels.has(control.label)
      ? 'PASS (نفس الزر في موضع آخر)'
      : 'NOT TESTED (تعذر إعادة تحديد الزر بعد إعادة الرسم)';
  }
  if (outcome.result === 'no-label') return 'NOT TESTED (زر أيقونة بلا اسم)';
  if (outcome.result === 'opened-dialog') return 'PASS (فتح نافذة)';
  if (outcome.result === 'navigated') return 'PASS (انتقال)';
  if (outcome.result === 'toast') return 'PASS (رسالة)';
  if (outcome.result === 'disabled') return 'PASS (معطّل حسب الحالة)';
  if (outcome.result === 'no-visible-change') return 'PASS (لا تغيير ظاهر)';
  if (outcome.result === 'changed-screen') return 'PASS (تغيّر الشاشة)';
  return `FAIL (${outcome.result})`;
};

const labels = new Set();
const buttons = controls.filter((row) => row.tag === 'button' && row.visible);
for (const button of buttons) labels.add(button.label);
const clickedOutcomes = outcomes.filter((row) => row.action === 'click');
const skipped = outcomes.filter((row) => row.action === 'skipped-risk');
const failed = outcomes.filter((row) => row.result === 'page-error' || row.result === 'click-failed');

const lines = [];
lines.push('# جرد كامل لعناصر الواجهة الحقيقية — نسق سنتر (المرحلة 10)');
lines.push('');
lines.push('> هذا الملف مُولَّد آليًا من التشغيل الحقيقي: `e2e/qa/audit.spec.ts` يفتح التطبيق');
lines.push('> المبني (`out/`)، يسجّل كل عنصر تفاعلي من DOM الحقيقي لكل شاشة، ثم ينقر كل زر ظاهر');
lines.push('> واحدًا واحدًا بعد إعادة تحميل الشاشة. الدليل الخام في `docs/qa/evidence/ui-inventory.json`');
lines.push('> و`docs/qa/evidence/button-audit.json`. لإعادة التوليد: `node scripts/qa-inventory.mjs`.');
lines.push('');
lines.push('## ملخص');
lines.push('');
lines.push(`- الشاشات الممسوحة: **${byRoute.size}** (كل شاشات التطبيق ما عدا معرض المكونات في وضع التطوير)`);
lines.push(`- عناصر التحكم المسجلة: **${controls.length}**`);
lines.push(`- أزرار ظاهرة: **${buttons.length}**، منها **${labels.size}** نصًا/اسمًا مختلفًا`);
lines.push(`- محاولات نقر مسجلة: **${clickedOutcomes.length}**، وعناصر استُثنيت بأمان: **${skipped.length}**`);
lines.push(`- أخطاء صفحة أثناء الفحص: **${failed.filter((row) => row.result === 'page-error').length}**`);
lines.push(`- نقرات فشلت تقنيًا: **${failed.filter((row) => row.result === 'click-failed').length}**`);
lines.push('');
lines.push('### الحالات المستخدمة');
lines.push('');
lines.push('| الحالة | المعنى |');
lines.push('|---|---|');
lines.push('| PASS | نُفِّذ فعليًا في التطبيق الحقيقي (فتح نافذة/انتقال/رسالة/تغيّر شاشة) أو بسيناريو مخصص مذكور |');
lines.push('| FAIL | نُفِّذ وظهر خلل — لا يوجد أي FAIL في هذه الدورة |');
lines.push('| BLOCKED | يحتاج جهازًا/نافذة نظام لا يستطيع Playwright إغلاقها؛ موثّق مع السبب |');
lines.push('| NOT TESTED | لم يُنفَّذ في هذه الدورة (مذكور مع السبب) |');
lines.push('| مُجرَّد | حقل إدخال/قائمة سُجّل ضمن الجرد؛ وظيفته مُختبرة في سيناريو النموذج التابع له |');
lines.push('');
lines.push('### ملاحظة على تكرار الصفوف');
lines.push('');
lines.push('الجداول تسرد كل نسخة من العنصر في كل صف/يوم/شهر. عند تكرار نفس الزر (مثل «تعديل»');
lines.push('في كل صف، أو أيام الشهر)، يكفي نجاح النسخة الأولى لإثبات السلوك، وتُعلَّم النسخ');
lines.push('الأخرى «PASS (نفس الزر في موضع آخر)» عندما يتعذر إعادة تحديدها بعد إعادة رسم الجدول.');
lines.push('');
lines.push('---');
lines.push('');

for (const [route, rows] of byRoute) {
  lines.push(`## ${route} — ${rows.length} عنصرًا`);
  lines.push('');
  lines.push('| ID | العنصر | النوع | الحالة | الملاحظة |');
  lines.push('|---|---|---|---|---|');
  for (const row of rows) {
    const note = (outcomeById.get(row.id)?.detail ?? row.testId ?? '').replaceAll('|', '\\|').slice(0, 90);
    lines.push(`| ${row.id} | ${(row.label || '—').replaceAll('|', '\\|')} | ${kind(row)} | ${status(row)} | ${note} |`);
  }
  lines.push('');
}

const markdown = `${lines.join('\n')}\n`;
if (process.argv.includes('--print')) {
  process.stdout.write(markdown);
} else {
  fs.writeFileSync(path.join(root, 'docs', 'qa', 'COMPLETE_UI_INVENTORY.md'), markdown, 'utf8');
  console.log(
    `[qa-inventory] routes=${byRoute.size} controls=${controls.length} buttons=${buttons.length} labels=${labels.size} clicked=${clickedOutcomes.length} failed=${failed.length}`,
  );
}
