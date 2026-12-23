'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

const EVERY_MS = 4000;

/**
 * Loads a path and keeps it fresh while the tab is visible. While a new path is
 * loading, `data` is still the previous answer and `current` is false.
 */
export function usePolled<T>(path: string | null, onSignedOut: () => void) {
  const [answer, setAnswer] = useState<{ path: string; data: T } | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    if (!path) return;
    try {
      const data = await api<T>('GET', path);
      if (request === latest.current) setAnswer({ path, data }); // ignore a slower, older answer
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSignedOut();
    }
  }, [path, onSignedOut]);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, EVERY_MS);
    return () => clearInterval(timer);
  }, [reload]);

  return { data: answer?.data ?? null, current: answer?.path === path, reload };
}
