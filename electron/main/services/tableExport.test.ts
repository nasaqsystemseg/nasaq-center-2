import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildWorkbook } from './tableExport';

async function readBack(input: Parameters<typeof buildWorkbook>[0]) {
  const buffer = await buildWorkbook(input).xlsx.writeBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb.worksheets[0]!;
}

describe('tableExport — Excel workbook', () => {
  it('writes a right-to-left sheet with a styled title and header', async () => {
    const ws = await readBack({
      fileName: 'test.xlsx',
      sheetName: 'المدفوعات',
      title: 'سجل المدفوعات',
      subtitle: 'يناير 2026',
      columns: [
        { header: 'الطالب', key: 'name' },
        { header: 'المبلغ', key: 'amountCents', money: true },
      ],
      rows: [{ name: 'أحمد محمد', amountCents: 125050 }],
    });

    expect(ws.name).toBe('المدفوعات');
    expect(ws.views[0]).toMatchObject({ rightToLeft: true });
    expect(ws.getCell('A1').value).toBe('سجل المدفوعات');
    expect(ws.getCell('A2').value).toBe('يناير 2026');
    expect(ws.getCell('A3').value).toBe('الطالب');
    expect(ws.getCell('B3').value).toBe('المبلغ');
    expect(ws.getCell('A4').value).toBe('أحمد محمد');
    // Piasters are exported as pounds.
    expect(ws.getCell('B4').value).toBe(1250.5);
    expect(ws.getCell('B4').numFmt).toContain('ج.م');
  });

  it('keeps an explicit empty row when there is no data', async () => {
    const ws = await readBack({
      fileName: 'empty.xlsx',
      columns: [{ header: 'الاسم', key: 'name' }],
      rows: [],
    });
    expect(ws.getCell('A2').value).toBe('لا توجد بيانات');
  });

  it('sanitizes booleans and nulls instead of leaking objects', async () => {
    const ws = await readBack({
      fileName: 'types.xlsx',
      columns: [
        { header: 'نشط', key: 'active' },
        { header: 'ملاحظة', key: 'note' },
      ],
      rows: [{ active: true, note: null }],
    });
    expect(ws.getCell('A2').value).toBe('نعم');
    expect(ws.getCell('B2').value).toBeNull();
  });
});
