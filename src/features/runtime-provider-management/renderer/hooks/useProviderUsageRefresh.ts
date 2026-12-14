import { useEffect, useRef, useState } from 'react';

const REFRESH_MS = 60_000;
const RETRY_MS = 120_000;
const visible = (): boolean => document.visibilityState !== 'hidden';

type UsageStatus = 'ok' | 'missing-key' | 'unauthorized' | 'rate-limited' | 'unavailable';

export function useProviderUsageRefresh<T extends { status: UsageStatus }>(
  request: () => Promise<T>,
  revision: number
): { snapshot: T | null; loading: boolean; refresh: () => void } {
  const [snapshot, setSnapshot] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    let closed = false;
    let inFlight = false;
    let paused = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clearTimer = (): void => {
      clearTimeout(timer);
      timer = undefined;
    };
    const check = async (): Promise<void> => {
      if (closed || inFlight || !visible()) return;
      clearTimer();
      inFlight = true;
      setLoading(true);
      let nextDelay = RETRY_MS;
      try {
        const result = await request();
        if (closed) return;
        setSnapshot(result);
        paused = result.status === 'missing-key' || result.status === 'unauthorized';
        if (result.status === 'ok') nextDelay = REFRESH_MS;
      } catch {
        if (!closed) setSnapshot(null);
      } finally {
        inFlight = false;
        if (!closed) {
          setLoading(false);
          if (!paused && visible()) {
            timer = setTimeout(() => void check(), nextDelay);
          }
        }
      }
    };

    refreshRef.current = (): void => {
      paused = false;
      void check();
    };
    const onVisibility = (): void => {
      if (!visible()) clearTimer();
      else if (!paused) void check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    setSnapshot(null);
    setLoading(false);
    void check();
    return () => {
      closed = true;
      clearTimer();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [request, revision]);

  return { snapshot, loading, refresh: () => refreshRef.current() };
}
