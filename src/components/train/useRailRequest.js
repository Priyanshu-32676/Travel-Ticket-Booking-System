import { useCallback, useRef, useState } from 'react';
import { requestRailRadar } from '../../services/railRadarService';

export function useRailRequest() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const run = useCallback(async (operation, params) => {
    const id = ++sequence.current;
    setLoading(true);
    setError('');
    setResult(null);
    const response = await requestRailRadar(operation, params);
    if (sequence.current !== id) return null;
    setLoading(false);
    if (response.error) { setError(response.error); return null; }
    setResult(response);
    return response.data;
  }, []);
  return { result, loading, error, run };
}
