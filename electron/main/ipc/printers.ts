import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BrowserWindow } from 'electron';
import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { normalizePrinters, type PrinterInfo } from '../services/printers';

export type PrinterReader = () => Promise<PrinterInfo[]>;

const run = promisify(execFile);

/**
 * Chromium reports printers without a default flag on Windows, so ask the
 * spooler which one Windows itself would use.
 */
async function windowsDefaultPrinter(): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await run(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-CimInstance Win32_Printer | Where-Object { $_.Default -eq $true } | Select-Object -First 1).Name',
      ],
      { timeout: 4000, windowsHide: true },
    );
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Reads the printers installed on this computer. Chromium exposes the Windows
 * spooler, so the list is the same one the print dialog shows.
 */
export async function readSystemPrinters(): Promise<PrinterInfo[]> {
  const open = BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed());
  let temp: BrowserWindow | null = null;
  let win = BrowserWindow.getFocusedWindow() ?? open[0] ?? null;
  if (!win) {
    temp = new BrowserWindow({
      show: false,
      width: 480,
      height: 320,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    await temp.loadURL('about:blank');
    win = temp;
  }
  try {
    const list = normalizePrinters(await win.webContents.getPrintersAsync());
    if (list.length === 0 || list.some((printer) => printer.isDefault)) return list;
    const defaultName = await windowsDefaultPrinter();
    if (!defaultName) return list;
    const folded = defaultName.toLocaleLowerCase();
    return list.map((printer) => ({
      ...printer,
      isDefault: printer.name.toLocaleLowerCase() === folded || printer.displayName.toLocaleLowerCase() === folded,
    }));
  } finally {
    if (temp && !temp.isDestroyed()) temp.destroy();
  }
}

const printerOutput = z.array(
  z.object({
    name: z.string(),
    displayName: z.string(),
    description: z.string(),
    status: z.number(),
    isDefault: z.boolean(),
  }),
);

export function registerPrinterHandlers(registry: IpcRegistry, readPrinters: PrinterReader = readSystemPrinters): void {
  // Reading the printer list is a print-page capability; it changes nothing, so
  // it stays available in read-only licence mode.
  registry.add('printers.list', {
    input: z.unknown().optional(),
    output: printerOutput,
    permission: 'page.barcode',
    readOnlyAllowed: true,
    handler: async (): Promise<z.infer<typeof printerOutput>> => {
      try {
        return await readPrinters();
      } catch (error) {
        // An empty spooler or a driver error must not break the page: the user
        // still gets the system print dialog with the default printer.
        console.warn('[printers] list failed:', error);
        return [];
      }
    },
  });
}
