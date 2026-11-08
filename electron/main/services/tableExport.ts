import ExcelJS from 'exceljs';

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
  /** Amounts are integer piasters; exported as pounds with two decimals. */
  money?: boolean;
}

export interface TableExportInput {
  fileName: string;
  sheetName?: string;
  title?: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
}

const HEADER_FILL = 'FF2563EB';
const TITLE_COLOR = 'FF0F2350';

function cellValue(value: unknown, money: boolean): string | number | null {
  if (value == null) return null;
  if (money && typeof value === 'number') return value / 100;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  return String(value);
}

/**
 * Builds the workbook in memory. Kept free of Electron APIs so it can be
 * unit-tested without a window or a save dialog.
 */
export function buildWorkbook(input: TableExportInput): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'نسق سنتر';
  wb.created = new Date();
  const ws = wb.addWorksheet((input.sheetName ?? 'تقرير').slice(0, 31), {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: input.title ? (input.subtitle ? 3 : 2) : 1 }],
  });

  const columnCount = Math.max(1, input.columns.length);
  input.columns.forEach((col, index) => {
    ws.getColumn(index + 1).width = col.width ?? Math.max(12, Math.min(40, col.header.length + 6));
  });

  if (input.title) {
    ws.mergeCells(1, 1, 1, columnCount);
    const title = ws.getCell(1, 1);
    title.value = input.title;
    title.font = { bold: true, size: 16, color: { argb: TITLE_COLOR } };
    title.alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(1).height = 26;
    if (input.subtitle) {
      ws.mergeCells(2, 1, 2, columnCount);
      const subtitle = ws.getCell(2, 1);
      subtitle.value = input.subtitle;
      subtitle.font = { size: 10, color: { argb: 'FF64748B' } };
      subtitle.alignment = { horizontal: 'right' };
    }
  }

  const headerRowIndex = input.title ? (input.subtitle ? 3 : 2) : 1;
  const headerRow = ws.getRow(headerRowIndex);
  input.columns.forEach((col, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = col.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFD7E1F0' } } };
  });
  headerRow.height = 24;
  headerRow.commit();

  input.rows.forEach((row) => {
    const values = input.columns.map((col) => cellValue(row[col.key], !!col.money));
    const added = ws.addRow(values);
    input.columns.forEach((col, index) => {
      const cell = added.getCell(index + 1);
      cell.alignment = { horizontal: col.money ? 'left' : 'right', vertical: 'middle' };
      if (col.money) cell.numFmt = '#,##0.00 "ج.م"';
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE7EDF7' } } };
    });
  });

  if (input.rows.length === 0) {
    const empty = ws.addRow(['لا توجد بيانات']);
    ws.mergeCells(empty.number, 1, empty.number, columnCount);
    empty.getCell(1).alignment = { horizontal: 'center' };
    empty.getCell(1).font = { italic: true, color: { argb: 'FF64748B' } };
  }

  ws.autoFilter = {
    from: { row: headerRowIndex, column: 1 },
    to: { row: headerRowIndex, column: columnCount },
  };
  return wb;
}

export async function writeWorkbook(input: TableExportInput, targetPath: string): Promise<{ path: string; size: number; rows: number }> {
  const wb = buildWorkbook(input);
  await wb.xlsx.writeFile(targetPath);
  const fs = await import('node:fs');
  return { path: targetPath, size: fs.statSync(targetPath).size, rows: input.rows.length };
}
