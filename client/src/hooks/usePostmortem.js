import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../api/client';
import { getPostmortem, updatePostmortem } from '../api/incidents';

// The postmortem of a resolved incident. Loaded only when `enabled` (the incident is
// resolved): the first GET creates it on the server (C6), and an unresolved incident
// would get 409 INVALID_STATE.
export default function usePostmortem(incidentId, enabled) {
  const [postmortem, setPostmortem] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setPostmortem(null);
    setError('');
    setJustSaved(false);
    if (!enabled) return undefined;

    let active = true;
    setLoading(true);
    getPostmortem(incidentId)
      .then((data) => active && setPostmortem(data.postmortem))
      .catch((err) => active && setError(getErrorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [incidentId, enabled]);

  // PUT summary, rootCause and the whole actionItems list. Resolves to true on success.
  const save = useCallback(
    async (fields) => {
      setSaving(true);
      setError('');
      setJustSaved(false);
      try {
        const data = await updatePostmortem(incidentId, fields);
        setPostmortem(data.postmortem);
        setJustSaved(true);
        return true;
      } catch (err) {
        setError(getErrorMessage(err));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [incidentId]
  );

  return { postmortem, loading, error, saving, justSaved, save };
}
