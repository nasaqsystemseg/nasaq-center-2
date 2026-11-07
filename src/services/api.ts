import { useEffect, useRef, useState } from 'react';
import type { Envelope } from '@shared/ipc-types';

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  const result = (await window.api.invoke(channel, payload)) as Envelope<T>;
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new ApiError('INTERNAL', 'تعذر الاتصال بالتطبيق');
  }
  if (!result.ok) throw new ApiError(result.error.code, result.error.message);
  return result.data;
}

export async function tryInvoke<T>(channel: string, payload?: unknown): Promise<{ data: T | null; error: ApiError | null }> {
  try {
    return { data: await invoke<T>(channel, payload), error: null };
  } catch (error) {
    return { data: null, error: error instanceof ApiError ? error : new ApiError('INTERNAL', String(error)) };
  }
}

export function useQuery<T>(channel: string, payload?: unknown, deps: unknown[] = [], enabled = true): {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);
  const payloadRef = useRef(payload);
  payloadRef.current = payload;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    invoke<T>(channel, payloadRef.current)
      .then((result) => {
        if (!alive) return;
        setData(result);
        setError(null);
      })
      .catch((err: ApiError) => {
        if (!alive) return;
        setError(err);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [channel, tick, enabled, ...deps]);

  return { data, loading, error, reload: () => setTick((t) => t + 1) };
}
