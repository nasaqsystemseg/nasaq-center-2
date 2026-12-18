import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchApp, loginAdmin } from './helpers';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'artifacts', 'e2e-exports');

/** The print page reads the printers the computer already has. */
test('lists the printers installed on this computer', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    const result = await page.evaluate(async () => {
      const api = (window as unknown as { api: { invoke: (channel: string, payload: unknown) => Promise<unknown> } }).api;
      return api.invoke('printers.list', undefined);
    });
    expect(result).toMatchObject({ ok: true });
    const printers = (result as { data: { name: string; displayName: string; isDefault: boolean }[] }).data;
    expect(Array.isArray(printers)).toBe(true);
    for (const printer of printers) {
      expect(typeof printer.name).toBe('string');
      expect(printer.name.length).toBeGreaterThan(0);
      expect(typeof printer.isDefault).toBe('boolean');
    }
    console.log(`printers found: ${printers.length}${printers.length ? ` (default: ${printers.find((p) => p.isDefault)?.name ?? '—'})` : ''}`);
  } finally {
    await app.close();
  }
});

/** Print-to-PDF and Excel exports through the real IPC surface. */
test('exports an Arabic PDF and an Excel workbook', async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const pdfPath = path.join(OUT, 'report.pdf');
  const xlsxPath = path.join(OUT, 'table.xlsx');
  const queue = [pdfPath, xlsxPath];

  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    // Replace the native save dialog with a scripted path so the test is headless.
    await app.evaluate(({ dialog }, next) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: next });
    }, queue[0]!);

    const pdf = await page.evaluate(async () => {
      const api = (window as unknown as { api: { invoke: (channel: string, payload: unknown) => Promise<unknown> } }).api;
      return api.invoke('exports.pdf', {
        fileName: 'تقرير تجريبي',
        html: `<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8">
          <body style="font-family: 'IBM Plex Sans Arabic', Tahoma, sans-serif; padding: 24px">
          <h1>تقرير مالي — نسق سنتر</h1>
          <p>إجمالي الاشتراكات: 1,250 ج.م · المصروفات: 300 ج.م</p>
          <table border="1" cellspacing="0" cellpadding="6"><tr><th>الطالب</th><th>المبلغ</th></tr>
          <tr><td>أحمد محمد</td><td>250 ج.م</td></tr></table></body></html>`,
      });
    });
    expect(pdf).toMatchObject({ ok: true, data: { canceled: false } });
    expect(fs.existsSync(pdfPath)).toBe(true);
    const pdfBytes = fs.readFileSync(pdfPath);
    expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdfBytes.length).toBeGreaterThan(1000);

    await app.evaluate(({ dialog }, next) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: next });
    }, queue[1]!);
    const xlsx = await page.evaluate(async () => {
      const api = (window as unknown as { api: { invoke: (channel: string, payload: unknown) => Promise<unknown> } }).api;
      return api.invoke('exports.table', {
        fileName: 'كشف تجريبي',
        sheetName: 'المدفوعات',
        title: 'كشف المدفوعات',
        columns: [
          { header: 'الطالب', key: 'name' },
          { header: 'المبلغ', key: 'amount', money: true },
        ],
        rows: [
          { name: 'أحمد محمد', amount: 125000 },
          { name: 'سارة علي', amount: 90000 },
        ],
      });
    });
    expect(xlsx).toMatchObject({ ok: true, data: { canceled: false } });
    expect(fs.existsSync(xlsxPath)).toBe(true);
    expect(fs.readFileSync(xlsxPath).subarray(0, 2).toString('latin1')).toBe('PK');
  } finally {
    await app.close();
  }
});
