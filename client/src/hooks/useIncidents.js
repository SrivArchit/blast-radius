import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../api/client';
import { listIncidents } from '../api/incidents';

// The incident list for /incidents, in the server's order (newest first).
export default function useIncidents() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    listIncidents()
      .then((data) => active && setIncidents(data.incidents))
      .catch((err) => active && setError(getErrorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const clearError = useCallback(() => setError(''), []);

  return { incidents, loading, error, clearError };
}
