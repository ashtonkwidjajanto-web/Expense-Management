import { useCallback, useEffect, useRef, useState } from 'react';
import { loadErrorMessage } from './errors';

/**
 * Minimal data loader: runs `fn` on mount and whenever `deps` change. With
 * `refreshOnFocus`, also when the user comes back to the tab. Don't use that on
 * pages with a form, since new data would replace what's being typed.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], { refreshOnFocus = false } = {}) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const callId = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);

  const reload = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      const id = ++callId.current;
      if (!opts.silent) setLoading(true);
      try {
        const result = await run();
        if (id === callId.current) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (id === callId.current) {
          const message = loadErrorMessage(err);
          console.error('Load failed:', message);
          setError(message);
        }
      } finally {
        if (id === callId.current) setLoading(false);
      }
    },
    [run],
  );

  useEffect(() => {
    setData(undefined); // never show one record's data while loading another
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!refreshOnFocus) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void reload({ silent: true });
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refreshOnFocus, reload]);

  return { data, error, loading, reload, setData };
}
