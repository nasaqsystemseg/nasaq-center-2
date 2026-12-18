import { BrowserWindow, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { writeWorkbook, type TableExportInput } from '../services/tableExport';
import { resolvePrinterName } from '../services/printers';
import { readSystemPrinters } from './printers';

const cell = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);

const tableInput = z.object({
  fileName: z.string().min(1).max(120),
  sheetName: z.string().max(31).optional(),
  title: z.string().max(200).optional(),
  subtitle: z.string().max(300).optional(),
  columns: z
    .array(
      z.object({
        header: z.string().min(1).max(80),
        key: z.string().min(1).max(80),
        width: z.number().min(6).max(80).optional(),
        money: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(40),
  rows: z.array(z.record(z.string(), cell)).max(20_000),
});

const pdfInput = z.object({
  html: z.string().min(20).max(8_000_000),
  fileName: z.string().min(1).max(120),
  landscape: z.boolean().optional(),
  /** Printer chosen on the print screen; ignored when it is no longer installed. */
  deviceName: z.string().max(255).nullish(),
});

const printOutput = z.object({ printed: z.boolean(), failureReason: z.string().nullable() });

const output = z.object({ canceled: z.boolean(), path: z.string().nullable() });

/** Never let a renderer-provided name escape the exports directory. */
function safeFileName(name: string, extension: string): string {
  const base = path
    .basename(name)
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const withoutExt = base.replace(/\.(xlsx|pdf)$/i, '');
  return `${withoutExt || 'تقرير'}${extension}`;
}

async function savePath(defaultPath: string, extension: 'xlsx' | 'pdf'): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    defaultPath,
    filters:
      extension === 'xlsx'
        ? [{ name: 'Excel', extensions: ['xlsx'] }]
        : [{ name: 'PDF', extensions: ['pdf'] }],
  });
  return result.canceled || !result.filePath ? null : result.filePath;
}

export async function renderPdf(
  paths: { tempDir: string; exportsDir: string },
  html: string,
  fileName: string,
  landscape: boolean,
): Promise<{ canceled: boolean; path: string | null }> {
  fs.mkdirSync(paths.tempDir, { recursive: true });
  fs.mkdirSync(paths.exportsDir, { recursive: true });
  const target = await savePath(path.join(paths.exportsDir, safeFileName(fileName, '.pdf')), 'pdf');
  if (!target) return { canceled: true, path: null };

  const tempFile = path.join(paths.tempDir, `print-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tempFile, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 1600,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  });
  try {
    await win.loadFile(tempFile);
    // Give Chromium one frame to finish Arabic text shaping before printing.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      landscape,
      pageSize: 'A4',
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
    });
    fs.writeFileSync(target, pdf);
    return { canceled: false, path: target };
  } finally {
    if (!win.isDestroyed()) win.destroy();
    fs.rmSync(tempFile, { force: true });
  }
}

export async function printHtml(
  paths: { tempDir: string; exportsDir: string },
  html: string,
  landscape: boolean,
  requestedPrinter: string | null | undefined,
): Promise<{ printed: boolean; failureReason: string | null }> {
  fs.mkdirSync(paths.tempDir, { recursive: true });
  const tempFile = path.join(paths.tempDir, `print-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tempFile, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 1600,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  });
  try {
    await win.loadFile(tempFile);
    // One frame for Arabic shaping and the embedded barcode images.
    await new Promise((resolve) => setTimeout(resolve, 300));
    // Preselect the printer the user picked on screen. When the name is stale
    // (printer uninstalled, other computer) print to the system default instead
    // of failing with an invalid-device error.
    let deviceName: string | null = null;
    if (requestedPrinter) {
      try {
        deviceName = resolvePrinterName(await readSystemPrinters(), requestedPrinter);
      } catch {
        deviceName = null;
      }
    }
    return await new Promise((resolve) => {
      win.webContents.print(
        { printBackground: true, landscape, ...(deviceName ? { deviceName } : {}) },
        (success, failureReason) =>
          resolve({ printed: success, failureReason: failureReason ? String(failureReason) : null }),
      );
    });
  } finally {
    if (!win.isDestroyed()) win.destroy();
    fs.rmSync(tempFile, { force: true });
  }
}

export function registerExportHandlers(registry: IpcRegistry): void {
  registry.add('exports.table', {
    input: tableInput,
    output,
    permission: 'reports.export',
    readOnlyAllowed: true,
    handler: async (ctx, input): Promise<z.infer<typeof output>> => {
      fs.mkdirSync(ctx.paths.exportsDir, { recursive: true });
      const target = await savePath(path.join(ctx.paths.exportsDir, safeFileName(input.fileName, '.xlsx')), 'xlsx');
      if (!target) return { canceled: true, path: null };
      const result = await writeWorkbook(input as TableExportInput, target);
      return { canceled: false, path: result.path };
    },
  });

  registry.add('exports.pdf', {
    input: pdfInput,
    output,
    permission: 'reports.export',
    readOnlyAllowed: true,
    handler: (ctx, input) => renderPdf(ctx.paths, input.html, input.fileName, !!input.landscape),
  });

  registry.add('exports.barcodePdf', {
    input: pdfInput,
    output,
    permission: 'page.barcode',
    readOnlyAllowed: true,
    handler: (ctx, input) => renderPdf(ctx.paths, input.html, input.fileName, !!input.landscape),
  });

  // Owner report 8: printing goes through the main process (a real print
  // dialog for the same HTML) instead of an off-screen iframe in the renderer,
  // which Chromium may print blank.
  registry.add('exports.print', {
    input: pdfInput,
    output: printOutput,
    permission: 'page.barcode',
    readOnlyAllowed: true,
    handler: (ctx, input) => printHtml(ctx.paths, input.html, !!input.landscape, input.deviceName),
  });

  // The same print dialog for reports (student statement, group sheet). Kept
  // separate from `exports.print` so a secretary with the barcode page cannot
  // print a report they may not export.
  registry.add('exports.printReport', {
    input: pdfInput,
    output: printOutput,
    permission: 'reports.export',
    readOnlyAllowed: true,
    handler: (ctx, input) => printHtml(ctx.paths, input.html, !!input.landscape, input.deviceName),
  });
}
