import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getErrorMessage } from '../api/client';
import { getIncident, addUpdate, setStatus, resolveIncident } from '../api/incidents';

// One incident for /incidents/:id. Every write returns the updated incident, which
// replaces the one on screen. After a failed write the message is shown and the
// incident is fetched again, so the page matches what is stored (e.g. after a
// 409 INVALID_STATE because it was resolved in another tab).
export default function useIncident(id) {
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Only the newest load's answer is applied (a quick change of :id, or a refetch).
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    try {
      const data = await getIncident(id);
      if (thisLoad === latestLoad.current) setIncident(data.incident);
    } catch (err) {
      if (thisLoad === latestLoad.current) setError(getErrorMessage(err));
    } finally {
      if (thisLoad === latestLoad.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setIncident(null);
    setError('');
    setLoading(true);
    load();
  }, [load]);

  // Runs one write. Resolves to true on success, so forms know whether to clear.
  const run = useCallback(
    async (call) => {
      setBusy(true);
      setError('');
      try {
        const data = await call();
        setIncident(data.incident);
        return true;
      } catch (err) {
        setError(getErrorMessage(err));
        await load();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load]
  );

  const status = incident?.status;
  const actions = useMemo(
    () => ({
      addUpdate: (message) => run(() => addUpdate(id, message)),
      // open <-> investigating; resolving has its own action.
      toggleStatus: () => run(() => setStatus(id, status === 'open' ? 'investigating' : 'open')),
      resolve: () => run(() => resolveIncident(id)),
    }),
    [id, status, run]
  );

  const clearError = useCallback(() => setError(''), []);

  return { incident, loading, error, clearError, busy, actions };
}
