import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { updateUser } from '../services/users';
import { IpcRegistry, type AppPaths } from './registry';
import { registerHandlers } from './handlers';
import { photosDir } from '../services/studentPhotos';

const DEVICE_ID = '0123456789abcdef01234567';
const TEST_KEY = fs.readFileSync(path.resolve('docs/dev/test-license.txt'), 'utf8').trim();
const LICENSE_NOW = new Date(2026, 10, 10, 10, 0, 0);

let f: Fixture;
let dir: string;
let registry: IpcRegistry;
let auth: AuthService;

function paths(root: string): AppPaths {
  return {
    userData: root,
    dbFile: path.join(root, 'nasaq.db'),
    backupsDir: path.join(root, 'backups'),
    logsDir: path.join(root, 'logs'),
    keyFile: path.join(root, 'nasaq.key'),
    recoveryFile: path.join(root, 'nasaq.recovery'),
    exportsDir: path.join(root, 'exports'),
    tempDir: path.join(root, 'temp'),
  };
}

function png(width: number, height: number): Buffer {
  const image = new PNG({ width, height });
  image.data.fill(140);
  return PNG.sync.write(image);
}

/** Stand-in for Electron's decoder: the photo is already normalised here. */
const normalize = (buffer: Buffer) => buffer;

function build(): IpcRegistry {
  auth = new AuthService(f.db, f.settings, () => AT);
  const license = new LicenseService(f.db, () => LICENSE_NOW, DEVICE_ID);
  license.activate(TEST_KEY, 1);
  const r = new IpcRegistry({
    db: f.db,
    auth,
    settings: f.settings,
    license,
    paths: paths(dir),
    dbKey: 'test',
    now: () => AT,
    broadcast: () => {},
    version: '1.0.0',
    recoveryKey: 'recovery',
  });
  registerHandlers(r, normalize);
  auth.current = f.admin;
  return r;
}

async function stage(buffer: Buffer = png(400, 300)): Promise<string> {
  const result = await registry.invoke('students.photoStage', { data: buffer.toString('base64') });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error.code);
  return (result.data as { fileName: string }).fileName;
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-photo-ipc-'));
  registry = build();
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('students.photoStage — IPC surface', () => {
  it('stores a staged PNG under the profile and returns a preview data URL', async () => {
    const result = await registry.invoke('students.photoStage', { data: png(300, 300).toString('base64') });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { fileName: string; dataUrl: string };
      expect(data.fileName).toMatch(/^photo-[a-f0-9]{32}-\d+\.png$/);
      expect(data.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
      expect(fs.existsSync(path.join(photosDir(dir), data.fileName))).toBe(true);
    }
  });

  it('rejects a non-image, an oversized file and a caller without student edit rights', async () => {
    const text = await registry.invoke('students.photoStage', { data: Buffer.from('hello world').toString('base64') });
    expect(text.ok === false && text.error.code).toBe('INVALID_PHOTO_TYPE');

    const big = await registry.invoke('students.photoStage', {
      data: Buffer.concat([png(20, 20), Buffer.alloc(2 * 1024 * 1024)]).toString('base64'),
    });
    expect(big.ok === false && big.error.code).toBe('PHOTO_TOO_LARGE');

    updateUser(f.db, f.admin, 2, { permissions: ['page.students'] }, AT);
    auth.current = f.secretary;
    const denied = await registry.invoke('students.photoStage', { data: png(20, 20).toString('base64') });
    expect(denied.ok === false && denied.error.code).toBe('FORBIDDEN');
  });
});

describe('students photo attach — IPC surface', () => {
  it('attaches a staged photo on create and reads it back as a data URL', async () => {
    const fileName = await stage();
    const created = await registry.invoke('students.create', {
      name: 'طالب بصورة',
      gradeId: 1,
      photoFileName: fileName,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const student = (created.data as { student: { id: number; photoPath: string | null } }).student;
    expect(student.photoPath).toBe(fileName);

    const photo = await registry.invoke('students.photo', { id: student.id });
    expect(photo.ok).toBe(true);
    if (photo.ok) expect((photo.data as { dataUrl: string | null }).dataUrl?.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('replaces and removes the photo, deleting the old file each time', async () => {
    const first = await stage();
    const created = await registry.invoke('students.create', { name: 'طالب صور', gradeId: 1, photoFileName: first });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = (created.data as { student: { id: number } }).student.id;

    const second = await stage(png(500, 500));
    const updated = await registry.invoke('students.update', { id, photoFileName: second });
    expect(updated.ok).toBe(true);
    if (updated.ok) expect((updated.data as { photoPath: string | null }).photoPath).toBe(second);
    expect(fs.existsSync(path.join(photosDir(dir), first))).toBe(false);

    const removed = await registry.invoke('students.update', { id, removePhoto: true });
    expect(removed.ok).toBe(true);
    if (removed.ok) expect((removed.data as { photoPath: string | null }).photoPath).toBeNull();
    expect(fs.existsSync(path.join(photosDir(dir), second))).toBe(false);
    const photo = await registry.invoke('students.photo', { id });
    expect(photo.ok).toBe(true);
    if (photo.ok) expect((photo.data as { dataUrl: string | null }).dataUrl).toBeNull();
  });

  it('refuses a caller-supplied path or traversal instead of storing it', async () => {
    const created = await registry.invoke('students.create', {
      name: 'طالب مسار',
      gradeId: 1,
      photoFileName: '../nasaq.key',
    });
    expect(created.ok === false && created.error.code).toBe('INVALID_PHOTO');

    const update = await registry.invoke('students.update', { id: f.students[0]!.id, photoFileName: 'C:\\Windows\\win.ini' });
    expect(update.ok === false && update.error.code).toBe('INVALID_PHOTO');
    expect((f.db.prepare('SELECT photo_path FROM students WHERE id=?').get(f.students[0]!.id) as { photo_path: string | null }).photo_path).toBeNull();
  });

  it('drops the staged file when the student save fails, so nothing is orphaned silently', async () => {
    const fileName = await stage();
    const failed = await registry.invoke('students.create', { name: 'طالب', gradeId: 999, photoFileName: fileName });
    expect(failed.ok).toBe(false);
    expect(fs.existsSync(path.join(photosDir(dir), fileName))).toBe(false);
  });

  it('exposes the photo name on the attendance card for the initials fallback case', async () => {
    const card = await registry.invoke('attendance.card', { sessionId: f.sessionId, code: 1001 });
    expect(card.ok).toBe(true);
    if (card.ok) expect((card.data as { photoPath: string | null }).photoPath).toBeNull();
  });
});
