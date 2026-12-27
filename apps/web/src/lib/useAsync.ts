import { useCallback, useEffect, useState } from 'react';
import { describeError } from '../store/authStore';

/** Loads on mount and whenever `load` changes; answers that arrive out of date are ignored. */
export function useAsync<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let stale = false;
    load().then(
      (value) => { if (!stale) { setData(value); setError(null); } },
      (err: unknown) => { if (!stale) setError(describeError(err)); },
    );
    return () => { stale = true; };
  }, [load, version]);
  return { data, error, reload: useCallback(() => setVersion((v) => v + 1), []) };
}
