import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../api/client';
import { getSummary } from '../api/analytics';

// GET /api/analytics/summary once per visit to /analytics.
export default function useAnalytics() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getSummary()
      .then((data) => active && setSummary(data))
      .catch((err) => active && setError(getErrorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const clearError = useCallback(() => setError(''), []);

  return { summary, loading, error, clearError };
}
