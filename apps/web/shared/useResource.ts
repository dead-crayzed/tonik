import { useEffect, useState, useCallback } from 'react';
import { api, message } from './api';

export function useResource<T>(path: string | null, revision: string | number = 0) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, 'GET', undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ path, data });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setState({ path, error: message(e) });
      });
    return () => controller.abort();
  }, [path, revision, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const valid = state?.path === path;
  return {
    data: valid ? state?.data : undefined,
    error: valid ? state?.error : undefined,
    loading: !!path && !valid,
    retry,
  };
}
