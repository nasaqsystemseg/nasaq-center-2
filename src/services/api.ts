import { useEffect, useRef, useState } from 'react';
import type { Envelope } from '@shared/ipc-types';
import { useAppStore } from '@/store/app';
import { askAdminPassword } from '@/lib/settings';

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Channels whose success changes stored data. Used by `system.instantRefresh`:
 * when it is ON every mounted query reloads after a write; when it is OFF the
 * user refreshes from the header button (which always bumps `dataVersion`).
 */
const WRITE_CHANNEL =
  /\.(create|update|add|register|cancel|delete|remove|archive|move|restore|activate|deactivate|start|end|undo|pay|deliver|reserve|save|reset|set[A-Z]\w*|toggle|reorder|import|printReceipt|unlockAfterHours|createBackup|deleteBackup|updateCategory)(:|$)/;

/** True when this channel already bumped `dataVersion` locally, so the
 * `data:changed` broadcast must not bump it a second time. */
export function isOptimisticWriteChannel(channel: string): boolean {
  return WRITE_CHANNEL.test(channel);
}

async function invokeOnce<T>(channel: string, payload?: unknown): Promise<T> {
  const result = (await window.api.invoke(channel, payload)) as Envelope<T>;
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new ApiError('INTERNAL', 'تعذر الاتصال بالتطبيق');
  }
  if (!result.ok) throw new ApiError(result.error.code, result.error.message);
  if (WRITE_CHANNEL.test(channel) && useAppStore.getState().bootstrap?.settings['system.instantRefresh'] !== false) {
    useAppStore.getState().bumpData();
  }
  return result.data;
}

export async function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  try {
    return await invokeOnce<T>(channel, payload);
  } catch (error) {
    // `general.preventWorkAfterClose`: a secretary who hits the work-window
    // gate can unlock this one action with an admin password, then it retries.
    if (error instanceof ApiError && error.code === 'AFTER_HOURS' && channel !== 'auth.unlockAfterHours') {
      const password = await askAdminPassword(
        'العمل بعد وقت الإغلاق',
        'أدخل كلمة مرور المدير لفتح العملية لمدة 15 دقيقة. لن تُحفظ كلمة المرور.',
      );
      if (password) {
        await invokeOnce('auth.unlockAfterHours', { password });
        return await invokeOnce<T>(channel, payload);
      }
    }
    throw error;
  }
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
  // `system.instantRefresh` ON: every successful write bumps this version and
  // all mounted queries reload. OFF: only the header refresh button bumps it.
  const dataVersion = useAppStore((s) => s.dataVersion);
  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  // A query that switches channel or id must not keep rendering the previous
  // request's rows. This is the exams tabs bug: the daily and weekly tabs share
  // `followups.roster`, so a channel-only guard kept the daily record (and its
  // roster) on screen while the weekly list was empty. Key the hook on the full
  // request instead.
  const requestRef = useRef('');

  useEffect(() => {
    const requestKey = `${channel}|${JSON.stringify(payloadRef.current ?? null)}`;
    if (requestRef.current !== requestKey) {
      requestRef.current = requestKey;
      setData(null);
      setError(null);
    }
    if (!enabled) {
      // A disabled query owns no row: keeping the last result here is what made
      // the weekly tab render the daily roster while its own list was empty.
      setData(null);
      setError(null);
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
  }, [channel, tick, dataVersion, enabled, ...deps]);

  return { data, loading, error, reload: () => setTick((t) => t + 1) };
}
