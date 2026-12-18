import { expect, test } from '@playwright/test';
import { goTo, launchApp, loginAdmin, screenshot } from './helpers';

/**
 * The barcode page must show the printers the computer really has, and the
 * selection must survive a reload of the page (saved per machine).
 */
test('the barcode page lists the printers installed on this computer', async () => {
  const { app, page } = await launchApp();
  try {
    await loginAdmin(page);
    const printers = await page.evaluate(async () => {
      const api = (window as unknown as { api: { invoke: (channel: string, payload: unknown) => Promise<{ ok: boolean; data?: { name: string; displayName: string; isDefault: boolean }[] }> } }).api;
      const result = await api.invoke('printers.list', undefined);
      return result.data ?? [];
    });

    await goTo(page, 'barcode');
    const summary = page.getByText(/عدد الطابعات المثبتة|لا توجد طابعات مثبتة/);
    await expect(summary).toBeVisible();
    if (printers.length > 0) {
      await expect(summary).toContainText(String(printers.length));
    }

    // Options of the printer select: one per installed printer, plus the
    // "use the system default" placeholder.
    const optionValues = await page.evaluate(() => {
      for (const select of Array.from(document.querySelectorAll('select'))) {
        const placeholders = Array.from(select.options).filter((option) => option.value === '');
        if (placeholders.length === 1 && !select.multiple) {
          const values = Array.from(select.options).map((option) => option.value).filter(Boolean);
          const labels = Array.from(select.options).map((option) => option.textContent ?? '');
          if (labels.some((label) => /الافتراضية|طابعة|PDF|OneNote|Fax|XPS/.test(label)) || values.length === 0) return values;
        }
      }
      return null;
    });
    if (optionValues && printers.length > 0) expect(optionValues).toHaveLength(printers.length);
    await screenshot(page, 'barcode-printers');
  } finally {
    await app.close();
  }
});
