import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from './errors';

/** Minimal data loader: runs `fn` on mount and whenever `deps` change. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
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
        if (id === callId.current) setError(errorMessage(err, 'Could not load data.'));
      } finally {
        if (id === callId.current) setLoading(false);
      }
    },
    [run],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}
