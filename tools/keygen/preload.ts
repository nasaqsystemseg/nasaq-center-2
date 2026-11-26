import { contextBridge, ipcRenderer } from 'electron';

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return (await ipcRenderer.invoke(channel, ...args)) as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.includes('Error: ') ? message.split('Error: ').pop()!.trim() : message;
    throw new Error(code.split('\n')[0] ?? 'INTERNAL');
  }
}

contextBridge.exposeInMainWorld('keygen', {
  status: () => call('keygen:status'),
  unlock: (passphrase: string) => call('keygen:unlock', passphrase),
  createKey: (passphrase: string) => call('keygen:create-key', passphrase),
  importKey: () => call('keygen:import-key'),
  backupKey: () => call('keygen:backup-key'),
  generate: (input: Record<string, unknown>) => call('keygen:generate', input),
  list: (input?: Record<string, unknown>) => call('keygen:list', input),
  renew: (input: Record<string, unknown>) => call('keygen:renew', input),
  remove: (id: number) => call('keygen:delete', id),
  saveNsqlic: (input: { key: string; name?: string }) => call('keygen:save-nsqlic', input),
  exportLog: () => call('keygen:export-log'),
  window: (action: 'minimize' | 'maximize' | 'close') => ipcRenderer.send('keygen:window', action),
  isMaximized: () => call<boolean>('keygen:is-maximized'),
});
