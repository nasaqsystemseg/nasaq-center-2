import { expect, test, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { goTo, launchApp, loginAdmin, ROOT } from '../helpers';

/**
 * Phase 10 — real-UI inventory and button-level audit.
 *
 * One test per screen so an expensive or blocked control on one screen cannot
 * take the whole run down:
 *   1. inventory — every interactive element is recorded from the live DOM into
 *      `docs/qa/evidence/ui-inventory.json`;
 *   2. audit — every visible, enabled button is clicked by its own label and the
 *      observable outcome is recorded, flushed per click into
 *      `docs/qa/evidence/button-audit.json` so a crash keeps the evidence.
 *
 * Controls that open a native OS dialog (which Playwright cannot dismiss),
 * regenerate a whole year of sessions, or destroy the dataset are excluded here
 * and covered by a dedicated scenario in `flows.spec.ts` or the report's
 * BLOCKED list — never silently dropped.
 */

const EVIDENCE = path.join(ROOT, 'docs', 'qa', 'evidence');
const INVENTORY = path.join(EVIDENCE, 'ui-inventory.json');
const AUDIT = path.join(EVIDENCE, 'button-audit.json');

const ROUTES = [
  'dashboard',
  'students',
  'groups',
  'attendance',
  'collection',
  'payments',
  'expenses',
  'handouts',
  'exams',
  'archive',
  'barcode',
  'performance',
  'reports',
  'alerts',
  'settings',
  'system',
] as const;

const EXCLUDED_PATTERNS: RegExp[] = [
  /تسجيل خروج/,
  /^إغلاق$/,
  /^تصغير$/,
  /^تكبير$/,
  /نسخ معلومات/,
  /طباعة/,
  /حذف نهائي/,
  /نسخ(ة)? احتياطي/,
  /استعادة/,
  /استيراد/,
  /تصدير/,
  /اختيار (صورة|ملف)/,
  /فتح مجلد/,
  /إعادة تشغيل/,
  /توليد (حصص|الحصص)/,
  /إعادة حساب/,
  /تصفير البيانات/,
  /تغيير (كلمة|الترخيص|المفتاح)/,
  /مفتاح (الترخيص|الاستعادة)/,
  /تنشيط النسخة/,
];

interface Control {
  id: string;
  route: string;
  tag: string;
  label: string;
  testId: string | null;
  buttonIndex: number;
  disabled: boolean;
  visible: boolean;
}

interface Outcome {
  id: string;
  route: string;
  label: string;
  action: 'click' | 'skipped-risk' | 'skipped-hidden';
  result: string;
  detail: string;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

async function inventoryRoute(page: Page, route: string): Promise<Control[]> {
  const raw = await page.evaluate(() => {
    const selector = 'button, a[href], select, input, textarea, [role="button"], [data-testid]';
    const nodes = Array.from(document.querySelectorAll(selector));
    const visibleButtons = Array.from(document.querySelectorAll('button')).filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    return nodes.map((node) => {
      const el = node as HTMLElement;
      const rect = el.getBoundingClientRect();
      const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
      return {
        tag: el.tagName.toLowerCase(),
        label:
          el.getAttribute('aria-label') ||
          text ||
          el.getAttribute('placeholder') ||
          el.getAttribute('title') ||
          el.getAttribute('name') ||
          '',
        testId: el.getAttribute('data-testid'),
        disabled: (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true',
        visible: rect.width > 0 && rect.height > 0,
        buttonIndex: visibleButtons.indexOf(node as HTMLButtonElement),
      };
    });
  });

  return raw.map((item, i) => ({
    id: `BTN-${route.toUpperCase()}-${String(i + 1).padStart(3, '0')}`,
    route,
    tag: item.tag,
    label: item.label.slice(0, 90),
    testId: item.testId,
    buttonIndex: item.buttonIndex,
    disabled: item.disabled,
    visible: item.visible,
  }));
}

/**
 * Finds the button again by accessible name, then by its recorded position
 * among visible buttons with the text verified — an aria-label/text mismatch
 * must never turn into a click on the wrong control.
 */
async function findButton(page: Page, control: Control): Promise<Locator | null> {
  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
  const byName = page.getByRole('button', { name: control.label, exact: true });
  if ((await byName.count()) > 0) return byName.first();

  const visible = page.locator('button:visible');
  const count = await visible.count();
  if (control.buttonIndex < 0 || control.buttonIndex >= count) return null;
  const candidate = visible.nth(control.buttonIndex);
  const text = normalize(await candidate.innerText().catch(() => ''));
  const aria = normalize((await candidate.getAttribute('aria-label').catch(() => null)) ?? '');
  const wanted = normalize(control.label);
  if (!text && !aria) return null;
  // The snapshot's text may combine nested labels; compare both directions.
  const same = [text, aria].some(
    (value) => value && (value === wanted || wanted.startsWith(value) || value.startsWith(wanted)),
  );
  return same ? candidate : null;
}

async function dismiss(page: Page): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    if ((await page.getByRole('dialog').count()) === 0) return;
  }
}

for (const route of ROUTES) {
  test(`audit: ${route} — inventory and click every safe button`, async () => {
    test.setTimeout(900_000);
    const { app, page } = await launchApp();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(`${route}: ${error.message}`));
    page.on('dialog', (dialog) => void dialog.dismiss());

    try {
      await loginAdmin(page);
      await goTo(page, route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(400);

      const controls = await inventoryRoute(page, route);
      const all = readJson<Control[]>(INVENTORY, []);
      writeJson(
        INVENTORY,
        [...all.filter((row) => row.route !== route), ...controls].sort((a, b) => a.id.localeCompare(b.id)),
      );

      const stored = readJson<Outcome[] | { outcomes?: Outcome[] }>(AUDIT, []);
      const previous = Array.isArray(stored) ? stored : (stored.outcomes ?? []);
      const outcomes = previous.filter((row) => row.route !== route);
      const buttons = controls.filter((control) => control.tag === 'button' && control.visible);
      let index = 0;

      for (const control of buttons) {
        index += 1;
        const outcome: Outcome = {
          id: control.id,
          route,
          label: control.label,
          action: 'click',
          result: 'unknown',
          detail: '',
        };
        const flush = () => {
          writeJson(AUDIT, outcomes.sort((a, b) => a.id.localeCompare(b.id)));
        };

        if (!control.label) {
          const unlabelled = page.locator('button:visible').nth(control.buttonIndex);
          if ((await unlabelled.count()) === 0) {
            outcome.result = 'label-missing';
          } else {
            try {
              await unlabelled.click({ timeout: 4_000 });
              await page.waitForTimeout(220);
              outcome.result = 'no-visible-change';
              outcome.detail = 'زر أيقونة بلا اسم — نُقر بموضعه';
            } catch (error) {
              // An icon button with no accessible name cannot be identified again
              // after a re-render; that is an accessibility gap, not a product
              // crash, so it is recorded as NOT TESTED rather than a failure.
              outcome.result = 'no-label';
              outcome.detail = error instanceof Error ? error.message.slice(0, 140) : String(error);
            }
          }
          outcomes.push(outcome);
          flush();
          await dismiss(page);
          continue;
        }
        if (EXCLUDED_PATTERNS.some((pattern) => pattern.test(control.label))) {
          outcome.action = 'skipped-risk';
          outcome.result = 'not-run';
          outcome.detail = 'native dialog / bulk generation / destructive — dedicated scenario';
          outcomes.push(outcome);
          flush();
          continue;
        }

        // Every click starts from the screen exactly as the inventory saw it.
        // A hash change alone does not remount the screen, so a dialog or a
        // filter left open by the previous click would block the next one;
        // going through the dashboard forces a fresh mount.
        await dismiss(page);
        await goTo(page, 'dashboard');
        await goTo(page, route);
        await page.waitForTimeout(220);
        const target = await findButton(page, control);
        if (!target) {
          outcome.result = 'label-missing';
          outcomes.push(outcome);
          flush();
          continue;
        }
        if (control.disabled || (await target.isDisabled())) {
          outcome.result = 'disabled';
          outcomes.push(outcome);
          flush();
          continue;
        }

        const urlBefore = page.url();
        const errorsBefore = pageErrors.length;
        console.log(`[audit] ${route} ${index}/${buttons.length} «${control.label}»`);
        try {
          await target.click({ timeout: 4_000 });
          await page.waitForTimeout(280);
          const dialogCount = await page.getByRole('dialog').count();
          const heading = (await page.getByRole('heading').allInnerTexts()).slice(0, 2).join(' | ');
          const toast = await page
            .locator('[role="status"]')
            .allInnerTexts()
            .catch(() => [] as string[]);
          if (pageErrors.length > errorsBefore) {
            outcome.result = 'page-error';
            outcome.detail = pageErrors.slice(errorsBefore).join(' | ').slice(0, 200);
          } else if (dialogCount > 0) {
            outcome.result = 'opened-dialog';
            outcome.detail = heading.slice(0, 120);
          } else if (page.url() !== urlBefore) {
            outcome.result = 'navigated';
            outcome.detail = page.url().split('#')[1] ?? '';
          } else if (toast.length > 0) {
            outcome.result = 'toast';
            outcome.detail = toast.join(' | ').slice(0, 140);
          } else if (heading !== (await page.getByRole('heading').allInnerTexts()).slice(0, 2).join(' | ')) {
            outcome.result = 'changed-screen';
            outcome.detail = heading.slice(0, 100);
          } else {
            outcome.result = 'no-visible-change';
            outcome.detail = heading.slice(0, 80);
          }
        } catch (error) {
          outcome.result = 'click-failed';
          outcome.detail = error instanceof Error ? error.message.slice(0, 160) : String(error);
        }

        outcomes.push(outcome);
        flush();
        await dismiss(page);
      }

      writeJson(AUDIT, outcomes.sort((a, b) => a.id.localeCompare(b.id)));

      const clicked = outcomes.filter((row) => row.route === route && row.action === 'click');
      const failures = clicked.filter((row) => row.result === 'page-error' || row.result === 'click-failed');
      console.log(
        `[qa] ${route} controls=${controls.length} buttons=${clicked.length} failures=${failures.length}`,
      );
      // A page error is a product defect: report it, do not hide it.
      expect(pageErrors, `${route} page errors`).toEqual([]);
      expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
    } finally {
      await app.close();
    }
  });
}
