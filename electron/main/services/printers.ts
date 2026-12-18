/**
 * Printer discovery helpers.
 *
 * The list itself comes from Chromium (`webContents.getPrintersAsync`), which
 * reads the Windows spooler. Everything here is pure so the rules (dedupe,
 * display name, default flag, saved printer that was uninstalled) are testable
 * without a real printer.
 */

export interface PrinterInfo {
  /** System name passed back to `webContents.print({ deviceName })`. */
  name: string;
  displayName: string;
  description: string;
  /** Chromium printer status code: 0 unknown, 1 idle, 2 busy, 3 printing. */
  status: number;
  isDefault: boolean;
}

/** Normalises whatever Chromium returns and drops nameless or duplicate rows. */
export function normalizePrinters(raw: unknown): PrinterInfo[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: PrinterInfo[] = [];
  for (const item of list) {
    const row = (item ?? {}) as Partial<Record<keyof PrinterInfo, unknown>>;
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const displayName = typeof row.displayName === 'string' && row.displayName.trim() ? row.displayName.trim() : name;
    out.push({
      name,
      displayName,
      description: typeof row.description === 'string' ? row.description : '',
      status: typeof row.status === 'number' && Number.isFinite(row.status) ? row.status : 0,
      isDefault: row.isDefault === true,
    });
  }
  // A saved selection is matched by name, so a printer that vanished from the
  // spooler must fall back to the system default instead of failing the print.
  return out;
}

/** The printer name to hand to `webContents.print`, or null for the default. */
export function resolvePrinterName(printers: PrinterInfo[], requested: string | null | undefined): string | null {
  const wanted = (requested ?? '').trim();
  if (!wanted) return null;
  const exact = printers.find((p) => p.name === wanted);
  if (exact) return exact.name;
  const folded = wanted.toLocaleLowerCase();
  const loose = printers.find((p) => p.name.toLocaleLowerCase() === folded || p.displayName.toLocaleLowerCase() === folded);
  return loose ? loose.name : null;
}

/** The label the UI shows: the printer the dialog will use first. */
export function defaultPrinterName(printers: PrinterInfo[]): string | null {
  return printers.find((p) => p.isDefault)?.name ?? printers[0]?.name ?? null;
}
