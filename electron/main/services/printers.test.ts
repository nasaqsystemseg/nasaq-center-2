import { describe, expect, it } from 'vitest';
import { defaultPrinterName, normalizePrinters, resolvePrinterName } from './printers';

describe('printers — spooler list', () => {
  it('keeps the installed printers with their display names', () => {
    const list = normalizePrinters([
      { name: 'HP_LaserJet', displayName: 'HP LaserJet M404', description: 'on USB001', status: 1, isDefault: true },
      { name: 'Microsoft Print to PDF', displayName: 'Microsoft Print to PDF', description: '', status: 1, isDefault: false },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ name: 'HP_LaserJet', displayName: 'HP LaserJet M404', isDefault: true });
    expect(list[1]?.name).toBe('Microsoft Print to PDF');
  });

  it('drops nameless and duplicate entries instead of failing the print', () => {
    const list = normalizePrinters([
      { name: 'XP-80', isDefault: true },
      { name: 'XP-80' },
      { displayName: 'بلا اسم' },
      null,
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'XP-80', displayName: 'XP-80', status: 0, isDefault: true });
  });

  it('returns an empty list for a bad payload', () => {
    expect(normalizePrinters(undefined)).toEqual([]);
    expect(normalizePrinters('printer')).toEqual([]);
  });
});

describe('printers — saved selection', () => {
  const list = normalizePrinters([
    { name: 'HP_LaserJet', displayName: 'HP LaserJet', isDefault: true },
    { name: 'XP-80', displayName: 'XP-80 Receipt' },
  ]);

  it('uses the saved printer name', () => {
    expect(resolvePrinterName(list, 'XP-80')).toBe('XP-80');
  });

  it('matches a display name or a different case', () => {
    expect(resolvePrinterName(list, 'xp-80 receipt')).toBe('XP-80');
    expect(resolvePrinterName(list, 'HP LASERJET')).toBe('HP_LaserJet');
  });

  it('falls back to the default printer when the saved one is gone', () => {
    expect(resolvePrinterName(list, 'Canon-MX')).toBeNull();
    expect(resolvePrinterName(list, '   ')).toBeNull();
    expect(resolvePrinterName(list, null)).toBeNull();
  });

  it('names the default printer, else the first one', () => {
    expect(defaultPrinterName(list)).toBe('HP_LaserJet');
    expect(defaultPrinterName(normalizePrinters([{ name: 'A' }, { name: 'B' }]))).toBe('A');
    expect(defaultPrinterName([])).toBeNull();
  });
});
