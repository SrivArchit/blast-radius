import { useCallback, useRef, useState } from 'react';
import { getErrorMessage } from '../api/client';
import { getBlastRadius } from '../api/services';
import { createIncident } from '../api/incidents';

// "Simulate failure" on the editor: asks the API for a service's blast radius and
// keeps the answer until it is cleared. Nothing is stored (§5: computed on demand).
export default function useSimulation() {
  const [result, setResult] = useState(null); // { failed, impacted, counts, severity }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Each simulate() and clear() bumps the counter; a response is applied only if no
  // newer request or clear happened meanwhile, so a late answer cannot reappear.
  const latest = useRef(0);

  const simulate = useCallback(async (serviceId) => {
    const thisRequest = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const data = await getBlastRadius(serviceId);
      if (thisRequest === latest.current) setResult(data);
    } catch (err) {
      // Drop any earlier result so the error is not shown next to a stale summary.
      if (thisRequest === latest.current) {
        setResult(null);
        setError(getErrorMessage(err));
      }
    } finally {
      if (thisRequest === latest.current) setLoading(false);
    }
  }, []);

  const clear = useCallback(() => {
    latest.current += 1;
    setResult(null);
    setLoading(false);
    setError('');
  }, []);

  // POST /api/incidents for the simulated service. The server computes the blast
  // radius again and freezes it into the incident (C6). Resolves to the new incident,
  // or null after showing the error.
  const declare = useCallback(
    async (title) => {
      if (!result) return null;
      setError('');
      try {
        const data = await createIncident({ rootServiceId: result.failed.id, title });
        return data.incident;
      } catch (err) {
        setError(getErrorMessage(err));
        return null;
      }
    },
    [result]
  );

  return { result, loading, error, simulate, clear, declare };
}
