import { useState } from 'react';
import { SeverityBadge } from './Badges';
import { TITLE_MAX_LENGTH } from '../api/incidents';

// [{ depth, services: [...] }] in ascending depth. The API already sorts impacted by
// depth, then name (C5), so each group keeps that order.
function groupByDepth(impacted) {
  const groups = [];
  for (const s of impacted) {
    const last = groups[groups.length - 1];
    if (last && last.depth === s.depth) last.services.push(s);
    else groups.push({ depth: s.depth, services: [s] });
  }
  return groups;
}

// Summary of a simulated failure, with Clear and Declare incident. The parent gives
// it key = failed service id, so the title starts again for each simulated service.
// onDeclare(title) resolves to true when the incident was created.
export default function SimulationPanel({ result, error, onClear, onDeclare }) {
  const { failed, impacted, counts, severity } = result;
  const [title, setTitle] = useState(`${failed.name} failure`);
  const [busy, setBusy] = useState(false);

  async function handleDeclare(event) {
    event.preventDefault();
    setBusy(true);
    const ok = await onDeclare(title.trim());
    if (!ok) setBusy(false); // on success the page navigates away
  }

  return (
    <aside className="panel sim-panel">
      <div className="panel-title">
        <h2>Simulated failure</h2>
        <SeverityBadge severity={severity} />
      </div>

      <p>
        <span className="sim-failed-name">{failed.name}</span>{' '}
        <span className="muted">({failed.criticality})</span> fails.
      </p>

      <div className="sim-counts">
        <div>
          <strong>{counts.total}</strong>
          <span className="muted">services affected (incl. failed)</span>
        </div>
        <div>
          <strong>{counts.critical}</strong>
          <span className="muted">critical</span>
        </div>
      </div>

      <h3>Impacted services</h3>
      {impacted.length === 0 ? (
        <p className="muted">No other service depends on it.</p>
      ) : (
        <ul className="depth-groups">
          {groupByDepth(impacted).map((group) => (
            <li key={group.depth}>
              <span className="depth-label">Depth {group.depth}:</span>{' '}
              {group.services.map((s) => `${s.name} (${s.criticality})`).join(', ')}
            </li>
          ))}
        </ul>
      )}

      <ul className="sim-key">
        <li>
          <span className="swatch sim-failed" /> failed
        </li>
        <li>
          <span className="swatch sim-impacted" /> impacted (depends on it, directly or not)
        </li>
        <li>
          <span className="swatch sim-faded" /> not affected
        </li>
      </ul>

      <button type="button" className="secondary" onClick={onClear}>
        Clear simulation
      </button>

      <form onSubmit={handleDeclare} className="stack">
        <label>
          Incident title
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={TITLE_MAX_LENGTH}
            required
          />
        </label>
        <button type="submit" disabled={busy || !title.trim()}>
          {busy ? 'Declaring…' : 'Declare incident'}
        </button>
      </form>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </aside>
  );
}
