import { contextBridge, ipcRenderer } from 'electron';

type Listener = (payload: unknown) => void;

const api = {
  invoke: (channel: string, payload?: unknown): Promise<unknown> => ipcRenderer.invoke('app:invoke', channel, payload),
  on: (event: string, callback: Listener): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on(event, listener);
    return () => ipcRenderer.removeListener(event, listener);
  },
  window: {
    minimize: (): void => ipcRenderer.send('window:minimize'),
    maximize: (): void => ipcRenderer.send('window:maximize'),
    close: (): void => ipcRenderer.send('window:close'),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
  },
  appInfo: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('app:info'),
};

contextBridge.exposeInMainWorld('api', api);

export type NasaqApi = typeof api;
