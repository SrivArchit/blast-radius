import { useState } from 'react';
import { UPDATE_MESSAGE_MAX_LENGTH } from '../api/incidents';

// The editing controls of an open or investigating incident: add an update, switch
// open <-> investigating, resolve. The page hides them once the incident is resolved.
export default function IncidentControls({ incident, busy, actions }) {
  const [message, setMessage] = useState('');

  async function handleAddUpdate(event) {
    event.preventDefault();
    const ok = await actions.addUpdate(message.trim());
    if (ok) setMessage('');
  }

  function handleResolve() {
    const ok = window.confirm(
      `Resolve "${incident.title}"? A resolved incident cannot be changed or get new updates; ` +
        'its postmortem becomes available.'
    );
    if (ok) actions.resolve();
  }

  return (
    <section className="card section">
      <h3>Work on this incident</h3>

      <form onSubmit={handleAddUpdate} className="stack">
        <label>
          Add update
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={UPDATE_MESSAGE_MAX_LENGTH}
            placeholder="What changed, what was tried, what is next"
            required
          />
        </label>
        <div className="button-row">
          <button type="submit" disabled={busy || !message.trim()}>
            Add update
          </button>
        </div>
      </form>

      <div className="button-row">
        <button type="button" className="secondary" disabled={busy} onClick={actions.toggleStatus}>
          {incident.status === 'open' ? 'Mark investigating' : 'Mark open'}
        </button>
        <button type="button" className="danger" disabled={busy} onClick={handleResolve}>
          Resolve incident
        </button>
      </div>
    </section>
  );
}
