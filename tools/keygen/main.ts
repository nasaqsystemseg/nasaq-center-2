import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3-multiple-ciphers';
import {
  APP_LICENSE_PUBLIC_KEY_B64,
  APP_LICENSE_PUBLIC_KEY_FINGERPRINT,
  assertKeyPairMatchesBuild,
  keyPairMatchesBuild,
  createEncryptedKeyFile,
  dateFromDay,
  dayNumber,
  decryptKeyFile,
  expiryDayFromDate,
  formatDeviceId,
  generateActivationKey,
  keyStatus,
  normalizeDeviceId,
  parseImportedKeyFile,
  verifyActivationKey,
  type EncryptedKeyFile,
  type KeyMaterial,
} from './core';

const mainDir = path.dirname(fileURLToPath(import.meta.url));
// Built output lives in tools/keygen/out/main, so the repo root is four levels up.
const projectRoot = path.resolve(mainDir, '../../../..');

app.setName('Nasaq Keygen');
app.setAppUserModelId('com.nasaq.keygen');
if (process.env.NASAQ_KEYGEN_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.NASAQ_KEYGEN_DATA_DIR));
}

interface KeyRow {
  id: number;
  name: string;
  device_id: string;
  activation_key: string;
  created_at: string;
  expiry_date: string;
  notes: string | null;
}

interface KeyRecord {
  id: number;
  name: string;
  deviceId: string;
  activationKey: string;
  createdAt: string;
  expiryDate: string;
  notes: string | null;
  status: string;
  statusLabel: string;
  daysLeft: number;
}

let window: BrowserWindow | null = null;
let db: Database.Database | null = null;
let material: KeyMaterial | null = null;
let keyFilePath = '';
let keyFileSource: 'resources' | 'userData' | null = null;

function resourceKeyPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'keys', 'private-key.enc.json')
    : path.join(projectRoot, 'tools/keygen/keys/private-key.enc.json');
}

function userKeyPath(): string {
  return path.join(app.getPath('userData'), 'keys', 'private-key.enc.json');
}

function allowAnyPair(): boolean {
  return process.env.NASAQ_KEYGEN_UNSAFE_ANY_PAIR === '1';
}

/** The smoke test drives a throwaway pair; a real operator may never do that. */
function assertUsablePair(publicKeyB64: string): void {
  if (!allowAnyPair()) assertKeyPairMatchesBuild(publicKeyB64);
}

function readKeyFilePublicKey(): string | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(keyFilePath, 'utf8')) as { publicKey?: unknown };
    return typeof parsed.publicKey === 'string' ? parsed.publicKey : null;
  } catch {
    return null;
  }
}

function resolveKeyPath(): string {
  const user = userKeyPath();
  if (fs.existsSync(user)) {
    keyFileSource = 'userData';
    return user;
  }
  const resource = resourceKeyPath();
  if (fs.existsSync(resource)) {
    keyFileSource = 'resources';
    return resource;
  }
  keyFileSource = null;
  return user;
}

function openDb(): Database.Database {
  const file = path.join(app.getPath('userData'), 'keygen.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const database = new Database(file);
  database.pragma('journal_mode = WAL');
  database.exec(`
    CREATE TABLE IF NOT EXISTS generated_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      device_id TEXT NOT NULL,
      activation_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      notes TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_generated_keys_name ON generated_keys(name);
    CREATE INDEX IF NOT EXISTS ix_generated_keys_device ON generated_keys(device_id);
  `);
  return database;
}

function toRecord(row: KeyRow, now: Date): KeyRecord {
  const status = keyStatus(row.expiry_date, now);
  return {
    id: row.id,
    name: row.name,
    deviceId: formatDeviceId(row.device_id),
    activationKey: row.activation_key,
    createdAt: row.created_at,
    expiryDate: row.expiry_date,
    notes: row.notes,
    status: status.status,
    statusLabel: status.label,
    daysLeft: status.daysLeft,
  };
}

function requireDb(): Database.Database {
  if (!db) throw new Error('DATABASE_NOT_READY');
  return db;
}

function requireMaterial(): KeyMaterial {
  if (!material) throw new Error('LOCKED');
  return material;
}

function cleanText(value: unknown, field: string, max = 200): string {
  if (typeof value !== 'string') throw new Error(`INVALID_${field}`);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) throw new Error(`INVALID_${field}`);
  return trimmed;
}

function expiryFromInput(days: unknown, manualDate: unknown): number {
  if (typeof manualDate === 'string' && manualDate.trim()) {
    return expiryDayFromDate(manualDate.trim());
  }
  const parsed = Number(days);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) throw new Error('INVALID_DURATION');
  return dayNumber(new Date()) + parsed;
}

function generateRecord(input: {
  name: string;
  deviceId: string;
  days?: unknown;
  manualDate?: unknown;
  notes?: string | null;
}): KeyRecord {
  const database = requireDb();
  const keyMaterial = requireMaterial();
  const deviceId = normalizeDeviceId(input.deviceId);
  if (!deviceId) throw new Error('INVALID_DEVICE_ID');
  const name = cleanText(input.name, 'NAME', 120);
  const expiryDay = expiryFromInput(input.days, input.manualDate);
  const issuedDay = dayNumber(new Date());
  if (expiryDay <= issuedDay) throw new Error('INVALID_EXPIRY');
  const next = database.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM generated_keys').get() as { id: number };
  const keyId = next.id & 0xffff;
  const activationKey = generateActivationKey(keyMaterial.privateKey, {
    deviceId,
    issuedDay,
    expiryDay,
    keyId,
  });
  // Self-check: never persist a key that the shipped verifier cannot read.
  const payload = verifyActivationKey(activationKey, keyMaterial.publicKey);
  if (payload.deviceId !== deviceId || payload.expiryDay !== expiryDay) throw new Error('KEY_SELF_CHECK_FAILED');

  const createdAt = new Date().toISOString();
  const expiryDate = dateFromDay(expiryDay);
  const notes = input.notes?.trim() ? input.notes.trim().slice(0, 500) : null;
  const result = database
    .prepare(
      `INSERT INTO generated_keys (name, device_id, activation_key, created_at, expiry_date, notes)
       VALUES (?,?,?,?,?,?)`,
    )
    .run(name, deviceId, activationKey, createdAt, expiryDate, notes);
  const row = database.prepare('SELECT * FROM generated_keys WHERE id=?').get(Number(result.lastInsertRowid)) as KeyRow;
  return toRecord(row, new Date());
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1536,
    height: 1024,
    minWidth: 1280,
    minHeight: 800,
    show: false,
    frame: false,
    backgroundColor: '#F5F8FE',
    title: 'أداة توليد مفاتيح التفعيل — نسق سنتر',
    webPreferences: {
      preload: path.join(mainDir, '../preload/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  window.on('ready-to-show', () => window?.show());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://') && !url.startsWith('http://localhost')) event.preventDefault();
  });
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(path.join(mainDir, '../renderer/index.html'));
}

function registerIpc(): void {
  ipcMain.handle('keygen:status', () => {
    const keyFilePublicKey = readKeyFilePublicKey();
    return {
      hasKey: fs.existsSync(keyFilePath),
      unlocked: !!material,
      publicKey: material?.publicKeyB64 ?? null,
      keyFilePublicKey,
      keyMatchesBuild: keyFilePublicKey ? keyPairMatchesBuild(keyFilePublicKey) : null,
      appPublicKey: APP_LICENSE_PUBLIC_KEY_B64,
      appKeyFingerprint: APP_LICENSE_PUBLIC_KEY_FINGERPRINT,
      allowNewPair: allowAnyPair(),
      keyFileSource,
      dbPath: db ? path.join(app.getPath('userData'), 'keygen.db') : null,
      version: app.getVersion(),
    };
  });

  ipcMain.handle('keygen:unlock', (_event, passphrase: unknown) => {
    if (typeof passphrase !== 'string' || passphrase.length < 1) throw new Error('INVALID_PASSPHRASE');
    const file = JSON.parse(fs.readFileSync(keyFilePath, 'utf8')) as EncryptedKeyFile;
    const next = decryptKeyFile(file, passphrase);
    if (file.publicKey && file.publicKey !== next.publicKeyB64) throw new Error('KEY_FILE_MISMATCH');
    // Refuse to open a pair that could only produce keys this build rejects.
    assertUsablePair(next.publicKeyB64);
    material = next;
    return { publicKey: next.publicKeyB64, appKeyFingerprint: APP_LICENSE_PUBLIC_KEY_FINGERPRINT };
  });

  ipcMain.handle('keygen:create-key', (_event, passphrase: unknown) => {
    if (typeof passphrase !== 'string' || passphrase.length < 8) throw new Error('WEAK_PASSPHRASE');
    // A fresh pair cannot have its public half inside the installed app, so
    // every key it signed would be refused. Import the shipped pair instead.
    if (!allowAnyPair()) throw new Error('NEW_PAIR_DISABLED');
    if (fs.existsSync(keyFilePath)) throw new Error('KEY_ALREADY_EXISTS');
    const created = createEncryptedKeyFile(passphrase);
    fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });
    fs.writeFileSync(keyFilePath, JSON.stringify(created.file, null, 2), { mode: 0o600 });
    keyFileSource = 'userData';
    material = created.material;
    return { publicKey: created.material.publicKeyB64, path: keyFilePath };
  });

  ipcMain.handle('keygen:import-key', async () => {
    const result = await dialog.showOpenDialog(window!, {
      title: 'استيراد مفتاح خاص مشفّر',
      filters: [{ name: 'Encrypted key', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true, path: null, publicKey: null };
    const source = result.filePaths[0];
    const file = parseImportedKeyFile(fs.readFileSync(source, 'utf8'));
    // Fail before touching the profile: a mismatched file is the exact cause
    // of "the key does not activate" reports (B-022).
    assertUsablePair(file.publicKey);
    const target = userKeyPath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    keyFilePath = target;
    keyFileSource = 'userData';
    material = null;
    return { canceled: false, path: target, publicKey: file.publicKey };
  });

  ipcMain.handle('keygen:backup-key', async () => {
    if (!fs.existsSync(keyFilePath)) throw new Error('KEY_NOT_FOUND');
    const result = await dialog.showSaveDialog(window!, {
      title: 'نسخة احتياطية من المفتاح الخاص',
      defaultPath: 'nasaq-keygen-private-key.enc.json',
      filters: [{ name: 'Encrypted key', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true, path: null };
    fs.copyFileSync(keyFilePath, result.filePath);
    return { canceled: false, path: result.filePath };
  });

  ipcMain.handle('keygen:generate', (_event, input: Record<string, unknown>) => {
    if (!input || typeof input !== 'object') throw new Error('INVALID_INPUT');
    assertUsablePair(requireMaterial().publicKeyB64);
    return generateRecord({
      name: String(input.name ?? ''),
      deviceId: String(input.deviceId ?? ''),
      days: input.days,
      manualDate: input.manualDate,
      notes: input.notes == null ? null : String(input.notes),
    });
  });

  ipcMain.handle('keygen:list', (_event, input: Record<string, unknown> | undefined) => {
    const database = requireDb();
    const search = typeof input?.search === 'string' ? input.search.trim() : '';
    const status = typeof input?.status === 'string' ? input.status : 'all';
    const rows = database.prepare('SELECT * FROM generated_keys ORDER BY created_at DESC, id DESC').all() as KeyRow[];
    const now = new Date();
    const normalized = search.toLowerCase().replace(/[\s-]/g, '');
    return rows
      .map((row) => toRecord(row, now))
      .filter((row) => {
        if (normalized) {
          const haystack = `${row.name} ${row.deviceId}`.toLowerCase().replace(/[\s-]/g, '');
          if (!haystack.includes(normalized)) return false;
        }
        if (status !== 'all' && row.status !== status) return false;
        return true;
      });
  });

  ipcMain.handle('keygen:renew', (_event, input: Record<string, unknown>) => {
    const id = Number(input?.id);
    if (!Number.isInteger(id)) throw new Error('INVALID_INPUT');
    assertUsablePair(requireMaterial().publicKeyB64);
    const row = requireDb().prepare('SELECT * FROM generated_keys WHERE id=?').get(id) as KeyRow | undefined;
    if (!row) throw new Error('NOT_FOUND');
    return generateRecord({
      name: row.name,
      deviceId: row.device_id,
      days: input.days,
      manualDate: input.manualDate,
      notes: row.notes,
    });
  });

  ipcMain.handle('keygen:delete', (_event, id: unknown) => {
    const parsed = Number(id);
    if (!Number.isInteger(parsed)) throw new Error('INVALID_INPUT');
    const result = requireDb().prepare('DELETE FROM generated_keys WHERE id=?').run(parsed);
    return { deleted: result.changes > 0 };
  });

  ipcMain.handle('keygen:save-nsqlic', async (_event, input: { key?: string; name?: string }) => {
    const key = String(input?.key ?? '').trim();
    if (!key.startsWith('NSQ1-')) throw new Error('INVALID_KEY');
    const safeName = String(input?.name ?? 'license').replace(/[\\/:*?"<>|]/g, '-').slice(0, 60) || 'license';
    const result = await dialog.showSaveDialog(window!, {
      title: 'حفظ ملف التفعيل',
      defaultPath: `${safeName}.nsqlic`,
      filters: [{ name: 'Nasaq license', extensions: ['nsqlic'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true, path: null };
    fs.writeFileSync(result.filePath, `${key}\n`, 'utf8');
    return { canceled: false, path: result.filePath };
  });

  ipcMain.handle('keygen:export-log', async () => {
    const rows = requireDb().prepare('SELECT * FROM generated_keys ORDER BY created_at DESC').all() as KeyRow[];
    const result = await dialog.showSaveDialog(window!, {
      title: 'تصدير سجل المفاتيح',
      defaultPath: 'nasaq-generated-keys.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true, path: null, rows: rows.length };
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const header = ['id', 'name', 'device_id', 'activation_key', 'created_at', 'expiry_date', 'notes'].join(',');
    const lines = rows.map((row) =>
      [row.id, row.name, row.device_id, row.activation_key, row.created_at, row.expiry_date, row.notes ?? '']
        .map((value) => escape(String(value)))
        .join(','),
    );
    fs.writeFileSync(result.filePath, `\uFEFF${header}\n${lines.join('\n')}\n`, 'utf8');
    return { canceled: false, path: result.filePath, rows: rows.length };
  });

  ipcMain.on('keygen:window', (_event, action: string) => {
    if (!window) return;
    if (action === 'minimize') window.minimize();
    else if (action === 'maximize') {
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
    } else if (action === 'close') window.close();
  });

  ipcMain.handle('keygen:is-maximized', () => window?.isMaximized() ?? false);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(() => {
    keyFilePath = resolveKeyPath();
    db = openDb();
    registerIpc();
    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    try {
      db?.close();
    } catch {
      // ignore close errors on shutdown
    }
  });
}
