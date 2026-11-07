/** Money is always integer piasters (1 EGP = 100 piasters). Formatting happens only at the UI edge. */

export const CURRENCY = 'ج.م';

export function formatNumber(value: number, minimumFractionDigits = 0): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits,
    maximumFractionDigits: 2,
    useGrouping: true,
  }).format(value);
}

export interface FormatMoneyOptions {
  withCurrency?: boolean;
  /** Show piasters even when .00 */
  forceDecimals?: boolean;
}

export function formatMoney(cents: number, options: FormatMoneyOptions = {}): string {
  const { withCurrency = true, forceDecimals = false } = options;
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const egp = safe / 100;
  const hasFraction = safe % 100 !== 0;
  const text = formatNumber(egp, forceDecimals || hasFraction ? 2 : 0);
  return withCurrency ? `${text} ${CURRENCY}` : text;
}

/** Parses user input like "1,250", "1250.5", "١٢٥٠" into integer piasters. Returns null when invalid. */
export function parseMoneyToCents(input: string): number | null {
  if (input == null) return null;
  const latin = String(input)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[,\s٬]/g, '')
    .replace(/[٫]/g, '.')
    .trim();
  if (!/^\d+(\.\d{1,2})?$/.test(latin)) return null;
  const [whole, frac = ''] = latin.split('.');
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}

export function sumCents(values: number[]): number {
  return values.reduce((acc, value) => acc + (Number.isFinite(value) ? Math.round(value) : 0), 0);
}

/** Applies a percentage discount (0-100) to an integer cent amount, rounding to the nearest piaster. */
export function applyPercent(cents: number, percent: number): number {
  const p = Math.min(100, Math.max(0, percent));
  return Math.round((cents * (100 - p)) / 100);
}
