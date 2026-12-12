import { useState } from 'react';
import { CRITICALITIES } from '../api/services';

// Side panel for the selected service: simulate its failure, rename, change
// criticality, delete, and its dependencies with a Remove button each. The parent
// gives it a key of id + updatedAt, so the form starts again from the stored values
// after a save.
export default function ServicePanel({
  service,
  services,
  onSave,
  onDelete,
  onRemoveDependency,
  onSimulate,
  simulating,
  onClose,
}) {
  const [name, setName] = useState(service.name);
  const [criticality, setCriticality] = useState(service.criticality);
  const [busy, setBusy] = useState(false);

  const byId = new Map(services.map((s) => [s.id, s]));
  const dependencies = service.dependsOn.filter((id) => byId.has(id)).map((id) => byId.get(id));

  async function run(action) {
    setBusy(true);
    await action();
    setBusy(false);
  }

  function handleSave(event) {
    event.preventDefault();
    run(() => onSave(service.id, { name, criticality }));
  }

  function handleDelete() {
    const ok = window.confirm(
      `Delete "${service.name}"? Other services stop depending on it. Past incidents are not changed.`
    );
    if (ok) run(() => onDelete(service.id));
  }

  return (
    <aside className="panel">
      <div className="panel-title">
        <h2>{service.name}</h2>
        <button type="button" className="link-button" onClick={onClose} aria-label="Close panel">
          ×
        </button>
      </div>

      <button type="button" disabled={simulating} onClick={() => onSimulate(service.id)}>
        {simulating ? 'Simulating…' : 'Simulate failure'}
      </button>

      <form onSubmit={handleSave} className="stack">
        <label>
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
          />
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
          Save
        </button>
      </form>

      <h3>Depends on</h3>
      {dependencies.length === 0 ? (
        <p className="muted">No dependencies</p>
      ) : (
        <ul className="dep-list">
          {dependencies.map((dep) => (
            <li key={dep.id}>
              <span>{dep.name}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => onRemoveDependency(service.id, dep.id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <button type="button" className="danger" disabled={busy} onClick={handleDelete}>
        Delete service
      </button>
    </aside>
  );
}
