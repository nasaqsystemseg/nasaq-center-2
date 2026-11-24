import type { IpcRegistry } from './registry';
import { registerCoreHandlers } from './core';
import { registerUserHandlers } from './users';
import { registerStudentHandlers } from './students';
import { registerPaymentHandlers } from './payments';
import { registerOperationsHandlers } from './operations';
import { registerAnalyticsHandlers } from './analytics';
import { registerExportHandlers } from './exports';
import { registerLogoHandlers } from './logo';

/**
 * Single registration point. Every IPC channel must live in one of these
 * modules so the security audit (T-073) can enumerate them.
 */
export function registerHandlers(registry: IpcRegistry): void {
  registerCoreHandlers(registry);
  registerUserHandlers(registry);
  registerStudentHandlers(registry);
  registerPaymentHandlers(registry);
  registerOperationsHandlers(registry);
  registerAnalyticsHandlers(registry);
  registerExportHandlers(registry);
  registerLogoHandlers(registry);
}
