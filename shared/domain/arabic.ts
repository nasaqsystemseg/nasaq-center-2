/**
 * Arabic text normalization used by the search column and shortcut parsing.
 * Removes tashkeel/tatweel, unifies hamza forms, alef maqsura, ta marbuta and
 * Arabic-Indic digits. Latin digits stay 0-9 everywhere.
 */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function normalizeArabic(input: string): string {
  if (!input) return '';
  return normalizeDigits(input)
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Turns "3ث" into "3 ث" and "مج 1" into "مج 1" so shortcut parsing is stable. */
export function normalizeShortcut(input: string): string {
  return normalizeArabic(input).replace(/(\d)([^\d\s])/g, '$1 $2').replace(/([^\d\s])(\d)/g, '$1 $2');
}

export interface SearchShortcut {
  kind: 'code' | 'grade' | 'group' | 'text';
  value: string;
}

/**
 * Detects the documented shortcuts: pure digits = student code; "3ث" = grade;
 * "مج 1" = group; anything else = free text.
 */
export function parseSearchShortcut(raw: string, gradeShortNames: string[] = []): SearchShortcut {
  const q = normalizeShortcut(raw);
  if (!q) return { kind: 'text', value: '' };
  if (/^\d+$/.test(raw.trim())) return { kind: 'code', value: raw.trim() };
  const grade = gradeShortNames.map((g) => normalizeShortcut(g)).find((g) => g === q);
  if (grade) return { kind: 'grade', value: grade };
  if (/^مج\s*\d+$/.test(q)) return { kind: 'group', value: q.replace(/^مج\s*/, '') };
  return { kind: 'text', value: q };
}
