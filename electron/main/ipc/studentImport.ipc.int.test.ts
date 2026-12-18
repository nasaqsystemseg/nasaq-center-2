import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { createFixture, AT, type Fixture } from '../services/test-fixture';
import { AuthService } from '../services/auth';
import { LicenseService } from '../license/service';
import { updateUser } from '../services/users';
import { IpcRegistry, type AppPaths } from './registry';
import { registerHandlers } from './handlers';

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
  registerHandlers(r);
  auth.current = f.admin;
  return r;
}

const HEADERS = ['الاسم', 'الموبايل', 'الصف', 'المجموعة', 'ملاحظات', 'تاريخ التسجيل'];
const MAPPING = {
  name: 'الاسم',
  phone: 'الموبايل',
  grade: 'الصف',
  group: 'المجموعة',
  notes: 'ملاحظات',
  registeredAt: 'تاريخ التسجيل',
};

function payload(rows: string[][]): { fileName: string; data: string; mapping: typeof MAPPING } {
  return {
    fileName: 'students.csv',
    data: Buffer.from([HEADERS, ...rows].map((row) => row.join(',')).join('\n'), 'utf8').toString('base64'),
    mapping: MAPPING,
  };
}

beforeEach(() => {
  f = createFixture();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-import-'));
  registry = build();
  auth.current = f.admin;
});

afterEach(() => {
  f.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('students.import — IPC surface', () => {
  it('imports through the registry and returns the created codes', async () => {
    const result = await registry.invoke('students.importCommit', payload([['نور الدين', '', 'الصف الأول الثانوي', '', '', '']]));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toMatchObject({ imported: 1, firstCode: 1003, lastCode: 1003 });
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM students').get() as { n: number }).n).toBe(4);
  });

  it('denies preview and commit without students.create', async () => {
    updateUser(f.db, f.admin, 2, { permissions: ['page.students'] }, AT);
    auth.current = f.secretary;
    const preview = await registry.invoke('students.importPreview', payload([['طالب', '', 'الصف الأول الثانوي', '', '', '']]));
    expect(preview.ok === false && preview.error.code).toBe('FORBIDDEN');
    const commit = await registry.invoke('students.importCommit', payload([['طالب', '', 'الصف الأول الثانوي', '', '', '']]));
    expect(commit.ok === false && commit.error.code).toBe('FORBIDDEN');
  });

  it('hides the phone in the preview for a secretary without phone_view', async () => {
    updateUser(f.db, f.admin, 2, { permissions: ['page.students', 'students.create'] }, AT);
    auth.current = f.secretary;
    const result = await registry.invoke(
      'students.importPreview',
      payload([['طالب بموبايل', '01044445555', 'الصف الأول الثانوي', '', '', '']]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      const preview = result.data as { rows: { phone: string | null; phoneHidden: boolean }[] };
      expect(preview.rows[0]?.phone).toBeNull();
      expect(preview.rows[0]?.phoneHidden).toBe(true);
    }
  });

  it('reports row codes, not raw exceptions, and writes nothing on failure', async () => {
    const result = await registry.invoke(
      'students.importCommit',
      payload([['طالب سليم', '', 'الصف الأول الثانوي', '', '', ''], ['طالب خطأ', '', 'صف مجهول', '', '', '']]),
    );
    expect(result.ok === false && result.error.code).toBe('IMPORT_HAS_ERRORS');
    expect((f.db.prepare('SELECT COUNT(*) AS n FROM students').get() as { n: number }).n).toBe(3);
    expect((f.db.prepare("SELECT COUNT(*) AS n FROM logs WHERE action='students.import'").get() as { n: number }).n).toBe(0);
  });

  it('writes the template into the exports folder and it reads back', async () => {
    const result = await registry.invoke('students.importTemplate', undefined);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const { path: templatePath } = result.data as { path: string };
      expect(fs.existsSync(templatePath)).toBe(true);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(templatePath);
      const sheet = workbook.worksheets[0]!;
      expect(sheet.getRow(1).getCell(1).text).toBe('الاسم');
      expect(sheet.getRow(2).getCell(3).text).toBe('الصف الأول الثانوي');
    }
  });
});
