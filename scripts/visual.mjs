#!/usr/bin/env node
// Visual QA capture harness.
//
//   npm run visual                 # capture every screen
//   npm run visual -- students     # capture one screen
//   npm run visual -- --dark       # capture every screen in dark mode
//
// Launches the built Electron app (out/) against a deterministic demo profile,
// logs in as the admin, opens each screen at 1536x1024 and writes
// artifacts/visual/<screen>[-dark].png. Unless --no-compare is given, the
// matching reference image is fed to scripts/visual-compare.mjs which writes
// .diff.png / .overlay.png / .json next to the screenshot.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILE = path.join(ROOT, 'artifacts', 'visual-profile');
const OUT = path.join(ROOT, 'artifacts', 'visual');
const REFS = path.join(ROOT, 'reference', 'images');
const DEVICE_ID = '0123456789abcdef01234567';

/**
 * Screen catalogue. `ref` is the reference image id from
 * docs/spec/IMAGE_INDEX.md, `route` is the hash route, `title` is the h1 that
 * proves the screen rendered. `prepare` runs after navigation and puts the
 * screen in the state shown by the reference image (panels, tabs).
 */
const SCREENS = {
  login: { ref: 's01', title: null },
  dashboard: { ref: 's02', route: 'dashboard', title: 'الرئيسية' },
  students: {
    ref: 's03',
    route: 'students/1',
    title: 'الطلاب',
    prepare: async (page) => {
      await page.getByRole('button', { name: /^طالب/ }).first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    },
  },
  groups: {
    ref: 's04',
    route: 'groups',
    title: 'المجموعات',
    prepare: async (page) => {
      const firstSession = page.locator('section button').first();
      if (await firstSession.count()) {
        await firstSession.click();
        await page.waitForTimeout(250);
      }
    },
  },
  attendance: { ref: 's05', route: 'attendance', title: 'الحضور' },
  archive: { ref: 's06', route: 'archive', title: 'الأرشيف' },
  collection: { ref: 's07', route: 'collection', title: 'التحصيل' },
  payments: { ref: 's07', route: 'payments', title: 'المدفوعات' },
  expenses: { ref: 's08', route: 'expenses', title: 'المصروفات' },
  handouts: { ref: 's09', route: 'handouts', title: 'المذكرات' },
  exams: { ref: 's10', route: 'exams', title: 'الامتحانات' },
  performance: { ref: 's11', route: 'performance', title: 'الأداء' },
  reports: { ref: 's12', route: 'reports', title: 'التقارير' },
  settings: { ref: 's13', route: 'settings', title: 'الإعدادات' },
  system: { ref: 's14', route: 'system', title: 'معلومات النظام' },
  barcode: { ref: 's15', route: 'barcode', title: 'الباركود' },
};

function parseArgs(argv) {
  const screens = [];
  let compare = true;
  let dark = false;
  let scale = 1;
  for (const arg of argv) {
    if (arg === '--no-compare') compare = false;
    else if (arg === '--dark') dark = true;
    else if (arg.startsWith('--scale=')) {
      scale = Number(arg.slice('--scale='.length));
      if (scale !== 1 && scale !== 1.25 && scale !== 1.5) {
        console.error('--scale must be 1, 1.25 or 1.5');
        process.exit(2);
      }
    } else if (arg.startsWith('--')) {
      console.error(`unknown option: ${arg}`);
      process.exit(2);
    } else screens.push(arg);
  }
  return { screens: screens.length ? screens : Object.keys(SCREENS), compare, dark, scale };
}

function electronExecutable() {
  const relative = fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'path.txt'), 'utf8').trim();
  return path.join(ROOT, 'node_modules', 'electron', 'dist', relative);
}

/** Seed the deterministic demo profile when it does not exist yet. */
function ensureProfile() {
  const dbFile = path.join(PROFILE, 'nasaq.db');
  if (fs.existsSync(dbFile)) return;
  if (!fs.existsSync(path.join(ROOT, 'out', 'main', 'index.js'))) {
    throw new Error('Missing out/main/index.js — run `npm run build` (or `npm run seed:demo`) first.');
  }
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  console.log('Seeding demo profile for visual QA…');
  const result = spawnSync(electronExecutable(), ['.', '--seed-demo'], {
    cwd: ROOT,
    env: { ...process.env, NASAQ_DATA_DIR: PROFILE, NASAQ_DEVICE_ID: DEVICE_ID },
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error(`Demo seed exited with code ${result.status}`);
}

async function launch(scale) {
  const app = await electron.launch({
    args: ['.', `--force-device-scale-factor=${scale}`],
    cwd: ROOT,
    env: { ...process.env, NASAQ_DATA_DIR: PROFILE, NASAQ_DEVICE_ID: DEVICE_ID },
    timeout: 60_000,
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // Windows display scaling shrinks the CSS viewport: at 150% a 1536×1024
  // window only has 1024×683 CSS pixels. Capturing at the reduced size is what
  // exposes clipped or overflowing layouts; forcing device pixels alone does not.
  const cssWidth = Math.round(1536 / scale);
  const cssHeight = Math.round(1024 / scale);
  await page.setViewportSize({ width: cssWidth, height: cssHeight }).catch(async () => {
    // Some Electron versions refuse setViewportSize; resize the window instead.
    await app.evaluate(
      ({ BrowserWindow }, size) => {
        BrowserWindow.getAllWindows()[0]?.setContentSize(size.w, size.h);
      },
      { w: cssWidth, h: cssHeight },
    );
  });
  await page.waitForTimeout(150);
  const size = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  if (Math.abs(size.w - cssWidth) > 2 || Math.abs(size.h - cssHeight) > 2) {
    throw new Error(`Viewport is ${size.w}x${size.h}, expected ${cssWidth}x${cssHeight} CSS pixels (device scale factor ${scale}).`);
  }
  return { app, page };
}

async function login(page) {
  await page.getByRole('button', { name: 'أدمن' }).click();
  await page.getByLabel('اسم المستخدم').fill('admin');
  await page.getByLabel('كلمة المرور', { exact: true }).fill('admin123');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'الرئيسية' }).waitFor({ timeout: 20_000 });
}

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  // Let data queries finish: skeletons disappear when the query resolves.
  await page
    .waitForFunction(() => document.querySelectorAll('.animate-pulse').length === 0, null, { timeout: 6000 })
    .catch(() => {});
  await page.waitForTimeout(250);
}

async function setTheme(page, mode) {
  await page.evaluate(async (next) => {
    await window.api.invoke('settings.update', { values: { 'theme.mode': next } });
  }, mode);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(400);
}

async function capture(page, name, { dark, compare, scale }) {
  const suffix = `${dark ? '-dark' : ''}${scale === 1 ? '' : `-${Math.round(scale * 100)}`}`;
  const file = path.join(OUT, `${name}${suffix}.png`);
  await page.screenshot({ path: file, animations: 'disabled' });
  console.log(`captured ${path.relative(ROOT, file)}`);
  // A screen that needs scrolling hides controls below the fold: report it.
  // The app scrolls inside <main> (AppShell), not the document, so measure both.
  const scroll = await page.evaluate(() => {
    const main = document.querySelector('main');
    return {
      documentHeight: document.documentElement.scrollHeight,
      viewport: window.innerHeight,
      mainClient: main?.clientHeight ?? null,
      mainScroll: main?.scrollHeight ?? null,
    };
  });
  const mainOverflow = scroll.mainScroll != null && scroll.mainClient != null && scroll.mainScroll > scroll.mainClient + 1;
  console.log(
    `[visual] ${name}${suffix} doc=${scroll.documentHeight}/${scroll.viewport} main=${scroll.mainScroll ?? '?'}/${scroll.mainClient ?? '?'}${mainOverflow ? ' MAIN-OVERFLOW' : ''}`,
  );
  const ref = SCREENS[name].ref;
  // Dark captures are reviewed by eye; the references are light-mode images.
  if (!compare || dark || !ref || scale !== 1) return null;
  const reference = path.join(REFS, `${ref}.png`);
  if (!fs.existsSync(reference)) return null;
  const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'visual-compare.mjs'), file, reference, OUT], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    console.error(result.stderr.trim());
    return null;
  }
  console.log(result.stdout.trim());
  try {
    return JSON.parse(result.stdout.trim().split('\n').at(-1));
  } catch {
    return null;
  }
}

/**
 * Automated clipping guard for display scaling. Windows scaling reduces the CSS
 * viewport, so a fixed-width card can push its controls outside the window or
 * under an `overflow: hidden` ancestor. Intentional horizontal scrollers and
 * ellipsis-truncated labels are excluded; key controls and headings are not.
 */
async function detectOverflow(page, name, scale) {
  if (scale === 1) return [];
  const issues = await page.evaluate(() => {
    const vw = window.innerWidth;
    const found = [];
    const seen = new Set();
    const textOf = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48);
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 1 && rect.height > 1 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
    };
    const scrollable = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (/(auto|scroll)/.test(style.overflowX)) return true;
      }
      return false;
    };
    const clipped = (el) => {
      const rect = el.getBoundingClientRect();
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (style.overflowX === 'hidden' || style.overflowX === 'clip') {
          const outer = p.getBoundingClientRect();
          if (rect.left < outer.left - 2 || rect.right > outer.right + 2) return true;
        }
      }
      return false;
    };
    const add = (entry) => {
      const key = `${entry.kind}|${entry.tag}|${entry.text}|${Math.round(entry.left)}|${Math.round(entry.right)}`;
      if (seen.has(key) || found.length >= 20) return;
      seen.add(key);
      found.push(entry);
    };
    const doc = document.documentElement;
    if (doc.scrollWidth > vw + 2) {
      add({ kind: 'document-horizontal', tag: 'HTML', text: '', left: 0, right: doc.scrollWidth });
    }
    const nodes = document.querySelectorAll('main button, main input, main select, main textarea, main [role="button"], main [data-testid], main h1, main h2, main h3');
    for (const el of nodes) {
      if (!visible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (scrollable(el)) continue;
      if (rect.left < -2 || rect.right > vw + 2) {
        add({ kind: 'outside-viewport', tag: el.tagName, text: textOf(el), left: Math.round(rect.left), right: Math.round(rect.right) });
      } else if (clipped(el)) {
        add({ kind: 'clipped-by-ancestor', tag: el.tagName, text: textOf(el), left: Math.round(rect.left), right: Math.round(rect.right) });
      }
      if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 2) {
        add({ kind: 'button-content-clipped', tag: el.tagName, text: textOf(el), left: Math.round(rect.left), right: Math.round(rect.right) });
      }
    }
    return found;
  });
  return issues.map((issue) => ({ screen: name, scale, ...issue }));
}

async function main() {
  const { screens, compare, dark, scale } = parseArgs(process.argv.slice(2));
  const overflowIssues = [];
  const compareFailures = [];
  for (const name of screens) {
    if (!SCREENS[name]) {
      console.error(`unknown screen "${name}". Known: ${Object.keys(SCREENS).join(', ')}`);
      process.exit(2);
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  ensureProfile();

  const { app, page } = await launch(scale);
  try {
    await login(page);
    // `settings.update` needs an authenticated admin, so the theme is applied
    // after login. Always reset it, otherwise a previous dark run leaks into a
    // light capture. The login screen is then captured by logging out again.
    await setTheme(page, dark ? 'dark' : 'light');
    if (screens.includes('login')) {
      await page.getByRole('button', { name: 'تسجيل خروج' }).click();
      await settle(page);
      const loginIssues = await detectOverflow(page, 'login', scale);
      if (loginIssues.length) {
        overflowIssues.push(...loginIssues);
        for (const issue of loginIssues) console.error(`overflow login@${scale}: ${issue.kind} ${issue.text}`);
      }
      const loginMetrics = await capture(page, 'login', { dark, compare, scale });
      if (loginMetrics && loginMetrics.pass === false) compareFailures.push(loginMetrics);
      await login(page);
    }

    for (const name of screens) {
      if (name === 'login') continue;
      const screen = SCREENS[name];
      await page.evaluate((route) => {
        window.location.hash = `#/${route}`;
      }, screen.route);
      if (screen.title) {
        await page.getByRole('heading', { level: 1, name: screen.title }).waitFor({ timeout: 20_000 });
      }
      await settle(page);
      if (screen.prepare) await screen.prepare(page);
      await settle(page);
      const issues = await detectOverflow(page, name, scale);
      if (issues.length) {
        overflowIssues.push(...issues);
        for (const issue of issues) console.error(`overflow ${name}@${scale}: ${issue.kind} ${issue.text}`);
      }
      const metrics = await capture(page, name, { dark, compare, scale });
      if (metrics && metrics.pass === false) compareFailures.push(metrics);
    }
  } finally {
    await app.close();
  }

  if (scale !== 1) {
    const file = path.join(OUT, `overflow-${Math.round(scale * 100)}.json`);
    fs.writeFileSync(file, JSON.stringify({ scale, generatedAt: new Date().toISOString(), issues: overflowIssues }, null, 2));
    console.log(`overflow report: ${path.relative(ROOT, file)} (${overflowIssues.length} issue(s))`);
    if (overflowIssues.length) process.exitCode = 1;
  }
  if (compareFailures.length) {
    console.error(`visual guard failed for: ${compareFailures.map((m) => `${m.name} ${(m.mismatchRatio * 100).toFixed(2)}% > ${(m.limit * 100).toFixed(0)}%`).join(', ')}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
