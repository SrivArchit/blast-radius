import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getErrorMessage } from '../api/client';
import {
  listServices,
  createService,
  updateService,
  deleteService,
  updatePosition,
  addDependency,
  removeDependency,
} from '../api/services';

// The architecture editor's data logic (C8). The API is the only source of truth:
// every change is sent to the API first, and the graph is refetched after it,
// whether it succeeded or failed, so the screen always shows what is stored.
export default function useServices() {
  const [services, setServices] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Several loads can overlap (e.g. two quick drags). Only the newest one's
  // answer is applied, so an older, slower response cannot overwrite a newer one.
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    try {
      const data = await listServices();
      if (thisLoad !== latestLoad.current) return;
      setServices(data.services);
      // The selected service may have just been deleted: close the panel then.
      setSelectedId((id) => (id && data.services.some((s) => s.id === id) ? id : null));
    } catch (err) {
      if (thisLoad === latestLoad.current) setError(getErrorMessage(err));
    } finally {
      if (thisLoad === latestLoad.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Runs one API call, shows its error message if it fails, then always refetches.
  // Resolves to true on success, so forms know whether to clear themselves.
  const mutate = useCallback(
    async (call) => {
      setError('');
      let ok = true;
      try {
        await call();
      } catch (err) {
        ok = false;
        setError(getErrorMessage(err));
      }
      await load();
      return ok;
    },
    [load]
  );

  const actions = useMemo(
    () => ({
      add: (fields) => mutate(() => createService(fields)),
      update: (id, fields) => mutate(() => updateService(id, fields)),
      remove: (id) => mutate(() => deleteService(id)),
      move: (id, position) => mutate(() => updatePosition(id, position)),
      // "sourceId dependsOn targetId"
      connect: (sourceId, targetId) => mutate(() => addDependency(sourceId, targetId)),
      disconnect: (id, depId) => mutate(() => removeDependency(id, depId)),
    }),
    [mutate]
  );

  const selected = services.find((s) => s.id === selectedId) || null;
  const clearError = useCallback(() => setError(''), []);

  return { services, selected, selectedId, setSelectedId, error, clearError, loading, actions };
}
