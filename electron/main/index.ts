import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDatabase, migrate, type DB } from './db/connection';
import { KeyUnlockRequiredError, loadOrCreateDatabaseKey, unlockDatabaseKey } from './db/keyring';
import { seedDefaults } from './db/seedDefaults';
import { applyPendingRestore, runDailyBackupIfDue } from './services/system';
import { SettingsService } from './services/settings';
import { AuthService } from './services/auth';
import { LicenseService } from './license/service';
import { IpcRegistry, type AppDeps, type AppPaths } from './ipc/registry';
import { registerHandlers } from './ipc/handlers';
import { zonedNow } from '../../shared/domain/timezone';
import { LICENSE_PUBLIC_KEY_B64 } from './license/publicKey';
import { AnalyticsRefreshScheduler } from './services/analyticsRefresh';
import { integrityMessage, verifyIntegrity, type IntegrityFailure } from './services/integrity';

const mainDir = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged;
const projectRoot = path.resolve(mainDir, '../..');

app.setName('Nasaq Center');
app.setAppUserModelId('com.nasaq.center');

let mainWindow: BrowserWindow | null = null;
let db: DB | null = null;
let registry: IpcRegistry | null = null;
let auth: AuthService | null = null;
let autoLockTimer: NodeJS.Timeout | null = null;
let backupTimer: NodeJS.Timeout | null = null;
let analyticsRefresh: AnalyticsRefreshScheduler | null = null;
let backupRunning = false;
// True while the recovery-key window is the only window: closing it must not
// quit the app, because the unlock handler relaunches the normal bootstrap.
let keyUnlockPending = false;

function buildPaths(): AppPaths {
  // NASAQ_DATA_DIR lets e2e/visual/soak runs use an isolated profile instead of
  // the user's real center data.
  const userData = process.env.NASAQ_DATA_DIR ? path.resolve(process.env.NASAQ_DATA_DIR) : app.getPath('userData');
  return {
    userData,
    dbFile: path.join(userData, 'nasaq.db'),
    backupsDir: path.join(userData, 'backups'),
    logsDir: path.join(userData, 'logs'),
    keyFile: path.join(userData, 'nasaq.key'),
    recoveryFile: path.join(userData, 'nasaq.recovery'),
    exportsDir: path.join(app.getPath('documents'), 'NasaqCenter', 'Exports'),
    tempDir: path.join(userData, 'temp'),
  };
}

function broadcast(event: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(event, payload);
}

function createWindow(): void {
  // The normal window exists again, so closing the last window may quit.
  keyUnlockPending = false;
  mainWindow = new BrowserWindow({
    width: 1536,
    height: 1024,
    minWidth: 1280,
    minHeight: 720,
    show: false,
    frame: false,
    backgroundColor: '#F5F8FE',
    title: 'نسق سنتر',
    webPreferences: {
      preload: path.join(mainDir, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.on('ready-to-show', () => mainWindow?.show());
  mainWindow.on('maximize', () => broadcast('window:maximized', { maximized: true }));
  mainWindow.on('unmaximize', () => broadcast('window:maximized', { maximized: false }));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    // Packaged builds never need remote navigation; only the dev server does.
    const allowed = url.startsWith('file://') || (isDev && url.startsWith('http://localhost'));
    if (!allowed) event.preventDefault();
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(mainDir, '../renderer/index.html'));
  }
}

function registerWindowIpc(): void {
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    build: process.env.BUILD_ID ?? 'dev',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    packaged: app.isPackaged,
  }));
}

/**
 * Shown instead of the app when the packaged files do not match the build
 * manifest (T-109). It is a plain data-URL page on purpose: the renderer bundle
 * is one of the files under suspicion, so nothing from `out/renderer` is loaded.
 */
function showIntegrityFailure(failure: IntegrityFailure): void {
  console.error('[integrity] startup refused:', failure);
  const message = integrityMessage(failure);
  const code = failure.code + ('file' in failure ? `:${failure.file}` : '');
  const escape = (value: string): string =>
    value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <title>تعذر تشغيل نسق سنتر</title>
  <style>
    html, body { height: 100%; margin: 0; }
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; background: #FEF2F2; color: #7F1D1D;
           display: flex; align-items: center; justify-content: center; }
    .box { max-width: 520px; padding: 28px 32px; background: #fff; border: 1px solid #FECACA;
           border-radius: 12px; text-align: center; }
    h1 { margin: 0 0 12px; font-size: 20px; }
    p { margin: 0 0 10px; font-size: 14px; line-height: 1.7; color: #991B1B; }
    .hint { color: #475569; }
    code { display: inline-block; margin-top: 6px; padding: 6px 10px; border-radius: 6px;
           background: #F1F5F9; color: #334155; font-size: 12px; direction: ltr; }
  </style></head><body><div class="box">
    <h1>تعذر تشغيل نسق سنتر</h1>
    <p>${escape(message)}</p>
    <p class="hint">أعد تثبيت التطبيق من ملف التثبيت الرسمي، ولا تشغّله من نسخة معدّلة.</p>
    <code>${escape(code)}</code>
  </div></body></html>`;
  const failureWindow = new BrowserWindow({
    width: 620,
    height: 380,
    resizable: false,
    frame: false,
    show: false,
    backgroundColor: '#FEF2F2',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  failureWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  failureWindow.once('ready-to-show', () => failureWindow.show());
  failureWindow.on('closed', () => app.quit());
}

/**
 * Opens the database key, or shows the recovery-key screen when the stored key
 * cannot be unwrapped after a reinstall or update (B-052). The centre's data is
 * untouched; the screen only asks for the key shown at first setup.
 */
function loadDatabaseKey(paths: AppPaths): { key: string; recoveryKey: string | null } | null {
  try {
    return loadOrCreateDatabaseKey(paths.keyFile, paths.recoveryFile);
  } catch (error) {
    if (error instanceof KeyUnlockRequiredError) {
      console.warn('[keyring] stored key cannot be unwrapped; asking for the recovery key');
      showKeyUnlock(paths);
      return null;
    }
    throw error;
  }
}

function showKeyUnlock(paths: AppPaths): void {
  const hasRecoveryFile = fs.existsSync(paths.recoveryFile);
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <title>فتح قاعدة البيانات - نسق سنتر</title>
  <style>
    html, body { height: 100%; margin: 0; }
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; background: #F8FAFC; color: #0F172A;
           display: flex; align-items: center; justify-content: center; }
    .box { width: 520px; padding: 28px 32px; background: #fff; border: 1px solid #E2E8F0;
           border-radius: 12px; }
    h1 { margin: 0 0 10px; font-size: 19px; }
    p { margin: 0 0 12px; font-size: 14px; line-height: 1.7; color: #475569; }
    label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 600; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; font-size: 15px; direction: ltr;
            text-align: center; letter-spacing: 1px; border: 1px solid #CBD5E1; border-radius: 8px; }
    input:focus { outline: 2px solid #0F766E; outline-offset: 1px; }
    button { margin-top: 14px; width: 100%; padding: 11px 16px; font-size: 15px; font-weight: 600;
             color: #fff; background: #0F766E; border: 0; border-radius: 8px; cursor: pointer; }
    button:disabled { background: #94A3B8; cursor: default; }
    .error { min-height: 22px; margin: 10px 0 0; font-size: 13px; color: #B91C1C; }
    .hint { font-size: 12px; color: #64748B; margin-top: 14px; }
  </style></head><body><div class="box">
    <h1>افتح قاعدة البيانات</h1>
    <p>تعذر فتح قاعدة البيانات بمفتاح هذا التثبيت، وهذا يحدث بعد تحديث البرنامج أو إعادة تثبيته. بيانات السنتر سليمة ولم تُفقد.</p>
    <p>أدخل مفتاح الاستعادة الذي ظهر مرة واحدة عند تهيئة البرنامج.</p>
    <label for="key">مفتاح الاستعادة</label>
    <input id="key" type="text" dir="ltr" autocomplete="off" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-..." autofocus>
    <button id="submit" type="button">فتح البرنامج</button>
    <p class="error" id="error"></p>
    <p class="hint">${hasRecoveryFile ? 'إن لم يكن لديك المفتاح، يمكنك استعادة آخر نسخة احتياطية من داخل البرنامج بعد الفتح.' : 'لا يوجد ملف استعادة في هذا المجلد. أعد النسخة الاحتياطية من مجلد آخر، أو تواصل مع الدعم.'}</p>
  </div>
  <script>
    var input = document.getElementById('key');
    var button = document.getElementById('submit');
    var error = document.getElementById('error');
    var busy = false;
    function submit() {
      if (busy) return;
      var value = input.value.trim();
      if (!value) { error.textContent = 'أدخل مفتاح الاستعادة أولًا.'; return; }
      busy = true; button.disabled = true; error.textContent = 'جارٍ التحقق...';
      window.api.invoke('app.unlockRecovery', { key: value }).then(function (result) {
        if (result && result.ok) { error.style.color = '#0F766E'; error.textContent = 'تم الفتح، يجري تشغيل البرنامج...'; return; }
        busy = false; button.disabled = false;
        error.style.color = '#B91C1C';
        error.textContent = (result && result.error && result.error.message) || 'تعذر التحقق من المفتاح.';
        input.focus(); input.select();
      }).catch(function () {
        busy = false; button.disabled = false;
        error.textContent = 'تعذر إرسال المفتاح، أعد المحاولة.';
      });
    }
    button.addEventListener('click', submit);
    input.addEventListener('keydown', function (event) { if (event.key === 'Enter') submit(); });
  </script>
  </body></html>`;
  const unlockWindow = new BrowserWindow({
    width: 620,
    height: 520,
    resizable: false,
    backgroundColor: '#F8FAFC',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(mainDir, '../preload/index.cjs'),
    },
  });

  const messages: Record<string, string> = {
    INVALID_RECOVERY_KEY: 'مفتاح الاستعادة غير صحيح. راجع الحروف والأرقام.',
    NO_RECOVERY_FILE: 'لا يوجد ملف استعادة في هذا المجلد، فلا يمكن التحقق من المفتاح.',
    UNSUPPORTED_ENCRYPTION: 'هذا الجهاز لا يدعم تشفير المفتاح.',
  };

  let unlockDone = false;
  keyUnlockPending = true;
  ipcMain.removeHandler('app:invoke');
  ipcMain.handle('app:invoke', async (_event, channel: string, payload: { key?: string }) => {
    if (channel !== 'app.unlockRecovery') {
      return { ok: false, error: { code: 'NOT_READY', message: 'البرنامج لم يفتح بعد' } };
    }
    try {
      unlockDatabaseKey(paths.keyFile, paths.recoveryFile, String(payload?.key ?? ''));
      unlockDone = true;
      ipcMain.removeHandler('app:invoke');
      // `keyUnlockPending` stays true until createWindow() runs, otherwise the
      // empty window list would quit the app before the main window opens.
      unlockWindow.destroy();
      void bootstrap();
      return { ok: true, data: { unlocked: true } };
    } catch (error) {
      const code = (error as Error).message;
      console.error('[keyring] recovery key rejected:', code);
      return { ok: false, error: { code, message: messages[code] ?? 'مفتاح الاستعادة غير صحيح. راجع الحروف والأرقام.' } };
    }
  });
  unlockWindow.on('closed', () => {
    if (!unlockDone) app.quit();
  });
  // The page is written into about:blank instead of a data: URL: the preload
  // bridge stays available and no network request is made.
  unlockWindow.webContents.once('did-finish-load', () => {
    void unlockWindow.webContents.executeJavaScript(
      `document.open();document.write(${JSON.stringify(html)});document.close();`,
    );
    unlockWindow.show();
  });
  void unlockWindow.loadURL('about:blank');
}

async function bootstrap(): Promise<void> {
  // Packaged builds must match the build manifest before any user data is touched.
  // Development runs from `out/` and has no manifest.
  if (app.isPackaged) {
    const integrity = verifyIntegrity({ appDir: app.getAppPath(), publicKeyB64: LICENSE_PUBLIC_KEY_B64 });
    if (!integrity.ok) {
      showIntegrityFailure(integrity.failure);
      return;
    }
  }

  const paths = buildPaths();
  fs.mkdirSync(paths.userData, { recursive: true });
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  fs.mkdirSync(paths.logsDir, { recursive: true });
  fs.mkdirSync(paths.exportsDir, { recursive: true });
  fs.mkdirSync(paths.tempDir, { recursive: true });

  // A restore requested from the UI is applied before the database is opened.
  applyPendingRestore(paths);

  const key = loadDatabaseKey(paths);
  if (!key) return;
  db = openDatabase({ file: paths.dbFile, key: key.key });
  migrate(db);

  const settings = new SettingsService(db, () => centerNow());
  seedDefaults(db, settings);
  auth = new AuthService(db, settings);
  const license = new LicenseService(db);

  // `general.timezone` drives every "now / today / month boundary" computation.
  function centerNow(): Date {
    return zonedNow(settings.getString('general.timezone'));
  }

  // Debounced analytics refresh: writes mark the affected students and the
  // tables are recomputed a few seconds later, never on the entry path.
  analyticsRefresh = new AnalyticsRefreshScheduler({ db, settings, now: () => centerNow() });

  // Mutable so the soak run can simulate an app restart by swapping db/services.
  const deps: AppDeps = {
    db,
    auth,
    settings,
    license,
    paths,
    dbKey: key.key,
    now: () => centerNow(),
    broadcast,
    version: app.getVersion(),
    recoveryKey: key.recoveryKey,
    afterWrite: (channel, input) => analyticsRefresh?.notifyFromWrite(channel, input),
    // A simulated restart closes the connection the scheduler is bound to.
    onRestart: () => analyticsRefresh?.dispose(),
  };
  registry = new IpcRegistry(deps);
  registerHandlers(registry);

  ipcMain.handle('app:invoke', async (_event, channel: string, payload: unknown) => {
    if (!registry) return { ok: false, error: { code: 'INTERNAL', message: 'التطبيق لم يجهز بعد' } };
    return registry.invoke(channel, payload);
  });

  registerWindowIpc();

  const seedFlag = process.argv.includes('--seed-demo');
  if (seedFlag) {
    const { seedDemo } = await import('./seed/demo');
    await seedDemo({ db, settings, license, paths, version: app.getVersion() });
    app.quit();
    return;
  }

  // Headless four-week simulation used by `npm run soak` (T-076).
  const soakFlag = process.argv.includes('--soak');
  if (soakFlag) {
    const { runSoak } = await import('./soak');
    try {
      if (license.status().status === 'not_activated') {
        const licenseFile = path.resolve(projectRoot, 'docs', 'dev', 'test-license.txt');
        license.activate(fs.readFileSync(licenseFile, 'utf8').trim(), null);
      }
      const result = await runSoak(deps, registry);
      deps.db.close();
      process.stdout.write(`SOAK_RESULT:${JSON.stringify(result)}\n`);
      app.exit(result.ok ? 0 : 1);
    } catch (error) {
      try {
        deps.db.close();
      } catch {
        // already closed
      }
      process.stdout.write(`SOAK_RESULT:${JSON.stringify({ ok: false, errors: [String(error)] })}\n`);
      app.exit(1);
    }
    return;
  }

  // Auto-lock on idle (default 15 minutes).
  autoLockTimer = setInterval(() => {
    if (auth?.shouldAutoLock()) {
      auth.lock();
      broadcast('auth:locked', {});
    }
  }, 10_000);
  autoLockTimer.unref?.();

  // Close sessions left running on a previous day (after 04:00 local time).
  try {
    const { closeOrphanSessionsOnStartup } = await import('./services/sessions');
    closeOrphanSessionsOnStartup(db, centerNow());
  } catch (error) {
    console.error('orphan session check failed', error);
  }

  // Keep the next 28 days of regular sessions filled, even when nobody edits a group.
  try {
    const { ensureSessionsAhead } = await import('./services/groups');
    const created = ensureSessionsAhead(db, settings, centerNow(), 28);
    if (created > 0) console.log(`[sessions] generated ${created} upcoming sessions`);
  } catch (error) {
    console.error('session generator failed', error);
  }

  // Daily backup scheduler: checks every minute, runs at most once per day.
  const checkBackup = async () => {
    if (backupRunning || !db) return;
    backupRunning = true;
    try {
      const result = await runDailyBackupIfDue({ db, settings, paths, now: centerNow, dbKey: key.key });
      if (result.ran && result.entry) broadcast('backup:created', result.entry);
    } catch (error) {
      console.error('daily backup failed', error);
      try {
        settings.update({ 'backup.lastStatus': 'failed' }, null);
      } catch {
        // ignore secondary failure
      }
    } finally {
      backupRunning = false;
    }
  };
  void checkBackup();
  backupTimer = setInterval(() => void checkBackup(), 60_000);
  backupTimer.unref?.();

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

// Isolated runs (e2e, visual, soak) must also own their Chromium userData:
// the single-instance lock is per userData, so without this an installed copy
// running on the same machine makes the test launch quit immediately.
if (process.env.NASAQ_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.NASAQ_DATA_DIR));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      // Student photo capture (T-113) needs the camera; no other permission is
      // granted, and only the app's own window may ask.
      session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        callback(permission === 'media' && webContents === mainWindow?.webContents);
      });
      session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
        return permission === 'media' && webContents === mainWindow?.webContents;
      });
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        const headers = details.responseHeaders ?? {};
        // Production is fully offline: only the app origin may be contacted.
        // Vite's dev server (HMR over ws) exists solely in development.
        const connect = isDev ? "'self' ws://localhost:* http://localhost:*" : "'self'";
        headers['Content-Security-Policy'] = [
          `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connect}`,
        ];
        callback({ responseHeaders: headers });
      });
      await bootstrap();
    } catch (error) {
      console.error('Fatal startup error', error);
      if (process.argv.includes('--seed-demo')) {
        app.exit(1);
        return;
      }
      dialog.showErrorBox('تعذر تشغيل نسق سنتر', `حدث خطأ أثناء فتح قاعدة البيانات.\n${(error as Error).message}`);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (keyUnlockPending) return;
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (autoLockTimer) clearInterval(autoLockTimer);
    if (backupTimer) clearInterval(backupTimer);
    try {
      // Do not lose a refresh that was waiting for its debounce window.
      analyticsRefresh?.flush();
    } catch (error) {
      console.error('analytics flush on quit failed', error);
    }
    analyticsRefresh?.dispose();
    try {
      db?.close();
    } catch {
      // ignore close errors on shutdown
    }
  });
}

export { projectRoot, isDev };
