import type { IpcRegistry } from './registry';
import { registerCoreHandlers } from './core';
import { registerUserHandlers } from './users';
import { registerStudentHandlers } from './students';
import { registerPaymentHandlers } from './payments';
import { registerOperationsHandlers } from './operations';
import { registerAnalyticsHandlers } from './analytics';
import { registerExportHandlers } from './exports';
import { registerPrinterHandlers } from './printers';
import { registerLogoHandlers } from './logo';
import { registerSettingsTransferHandlers } from './settingsTransfer';

/**
 * Single registration point. Every IPC channel must live in one of these
 * modules so the security audit (T-073) can enumerate them.
 */
export function registerHandlers(
  registry: IpcRegistry,
  /** Test-only override for the Electron image decoder (see studentPhotos IPC tests). */
  normalizePhoto?: (buffer: Buffer) => Buffer | Promise<Buffer>,
): void {
  registerCoreHandlers(registry);
  registerUserHandlers(registry);
  registerStudentHandlers(registry, normalizePhoto);
  registerPaymentHandlers(registry);
  registerOperationsHandlers(registry);
  registerAnalyticsHandlers(registry);
  registerExportHandlers(registry);
  registerPrinterHandlers(registry);
  registerLogoHandlers(registry);
  registerSettingsTransferHandlers(registry);
}
