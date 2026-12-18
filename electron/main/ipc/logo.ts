import { dialog } from 'electron';
import { z } from 'zod';
import type { IpcRegistry } from './registry';
import { removeLogoFiles, storeLogo } from '../services/logo';

const output = z.object({
  canceled: z.boolean(),
  fileName: z.string().nullable(),
  dataUrl: z.string().nullable(),
});

/**
 * `center.logoPath` stores only the file name inside the profile folder. The
 * renderer never supplies a path: the main process owns the dialog and the copy,
 * so a crafted value cannot point outside the profile.
 */
export function registerLogoHandlers(registry: IpcRegistry): void {
  registry.add('settings.uploadLogo', {
    input: z.unknown().optional(),
    output,
    permission: 'settings.manage',
    write: true,
    // Owner report 9: the file dialog is async, so this handler must own its
    // own execution. Wrapped in the registry's synchronous transaction it
    // returned a Promise, failed output validation and answered INTERNAL even
    // though the logo had already been stored.
    manualTransaction: true,
    handler: async (ctx): Promise<z.infer<typeof output>> => {
      const picked = await dialog.showOpenDialog({
        title: 'اختيار شعار السنتر',
        properties: ['openFile'],
        filters: [{ name: 'صور (PNG أو JPG أو SVG)', extensions: ['png', 'jpg', 'jpeg', 'svg'] }],
      });
      if (picked.canceled || picked.filePaths.length === 0) return { canceled: true, fileName: null, dataUrl: null };
      const stored = storeLogo(ctx.paths.userData, picked.filePaths[0]!);
      ctx.settings.update({ 'center.logoPath': stored.fileName }, ctx.user?.id ?? null);
      ctx.broadcast('settings:changed', { 'center.logoPath': stored.fileName });
      return { canceled: false, fileName: stored.fileName, dataUrl: stored.dataUrl };
    },
  });

  registry.add('settings.removeLogo', {
    input: z.unknown().optional(),
    output,
    permission: 'settings.manage',
    write: true,
    handler: (ctx): z.infer<typeof output> => {
      removeLogoFiles(ctx.paths.userData);
      ctx.settings.update({ 'center.logoPath': '' }, ctx.user?.id ?? null);
      ctx.broadcast('settings:changed', { 'center.logoPath': '' });
      return { canceled: false, fileName: null, dataUrl: null };
    },
  });
}
