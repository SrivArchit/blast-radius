import { useState } from 'react';
import { CRITICALITIES } from '../api/services';

// A new service goes to the right of the rightmost node, so new nodes don't
// pile up on top of each other at (0, 0).
function nextPosition(services) {
  if (services.length === 0) return { x: 0, y: 0 };
  return { x: Math.max(...services.map((s) => s.position.x)) + 220, y: 0 };
}

export default function AddServiceForm({ services, onAdd }) {
  const [name, setName] = useState('');
  const [criticality, setCriticality] = useState('low');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    const ok = await onAdd({ name, criticality, position: nextPosition(services) });
    setBusy(false);
    if (ok) {
      setName('');
      setCriticality('low');
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card stack">
      <h2>Add service</h2>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
      </label>
      <label>
        Criticality
        <select value={criticality} onChange={(e) => setCriticality(e.target.value)}>
          {CRITICALITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={busy}>
        Add service
      </button>
    </form>
  );
}
