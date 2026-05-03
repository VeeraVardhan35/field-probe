import { useCallback, useEffect, useState } from 'react';

const rawBase = import.meta.env.VITE_API_URL || 'http://localhost:5000';
export const API_BASE = String(rawBase).replace(/\/$/, '');

export function useApi(path, options = {}) {
  const { immediate = true } = options;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const request = useCallback(
    async (overridePath = path, requestOptions = {}) => {
      if (!overridePath) return null;
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`${API_BASE}${overridePath}`, {
          headers: { 'Content-Type': 'application/json' },
          ...requestOptions,
        });
        const json = await response.json();
        if (!response.ok) {
          throw new Error(json.error || `Request failed: ${response.status}`);
        }
        setData(json);
        return json;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [path],
  );

  useEffect(() => {
    if (immediate && path) {
      request().catch(() => {});
    }
  }, [immediate, path, request]);

  return { data, error, loading, request };
}
