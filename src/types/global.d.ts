export interface NasaqApi {
  invoke(channel: string, payload?: unknown): Promise<unknown>;
  on(event: string, callback: (payload: unknown) => void): () => void;
  window: {
    minimize(): void;
    maximize(): void;
    close(): void;
    isMaximized(): Promise<boolean>;
  };
  appInfo(): Promise<Record<string, unknown>>;
}

declare global {
  interface Window {
    api: NasaqApi;
  }
}

export {};
