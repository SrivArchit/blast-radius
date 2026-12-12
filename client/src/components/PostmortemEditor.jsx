import { useState } from 'react';
import {
  ACTION_ITEM_TEXT_MAX_LENGTH,
  MAX_ACTION_ITEMS,
  POSTMORTEM_TEXT_MAX_LENGTH,
} from '../api/incidents';
import { formatDateTime } from '../utils/format';

// Postmortem form. Every change stays in this form until Save, which sends summary,
// rootCause and the whole actionItems list in one PUT. The parent gives it
// key = postmortem.updatedAt, so after a save it starts again from the stored values.
export default function PostmortemEditor({ postmortem, saving, justSaved, error, onSave }) {
  const [summary, setSummary] = useState(postmortem.summary);
  const [rootCause, setRootCause] = useState(postmortem.rootCause);
  const [items, setItems] = useState(postmortem.actionItems);
  const [newItem, setNewItem] = useState('');
  const [dirty, setDirty] = useState(false);

  function change(setter) {
    return (value) => {
      setter(value);
      setDirty(true);
    };
  }
  const editSummary = change(setSummary);
  const editRootCause = change(setRootCause);
  const editItems = change(setItems);

  function handleAdd(event) {
    event.preventDefault();
    const text = newItem.trim();
    if (!text || items.length >= MAX_ACTION_ITEMS) return;
    editItems([...items, { text, done: false }]);
    setNewItem('');
  }

  function toggleDone(index) {
    editItems(items.map((item, i) => (i === index ? { ...item, done: !item.done } : item)));
  }

  function removeItem(index) {
    editItems(items.filter((_, i) => i !== index));
  }

  function handleSave(event) {
    event.preventDefault();
    onSave({ summary, rootCause, actionItems: items });
  }

  const full = items.length >= MAX_ACTION_ITEMS;

  return (
    <section className="card section">
      <h3>Postmortem</h3>
      <p className="muted">
        Generated {formatDateTime(postmortem.generatedAt)} · last saved{' '}
        {formatDateTime(postmortem.updatedAt)}
      </p>

      <form onSubmit={handleSave} className="stack">
        <label>
          Summary
          <textarea
            rows={5}
            value={summary}
            onChange={(e) => editSummary(e.target.value)}
            maxLength={POSTMORTEM_TEXT_MAX_LENGTH}
          />
        </label>

        <label>
          Root cause
          <textarea
            rows={4}
            value={rootCause}
            onChange={(e) => editRootCause(e.target.value)}
            maxLength={POSTMORTEM_TEXT_MAX_LENGTH}
            placeholder="Why did it happen?"
          />
        </label>

        <div className="stack">
          <strong>Action items</strong>
          {items.length === 0 ? (
            <p className="muted">No action items yet.</p>
          ) : (
            <ul className="action-items">
              {items.map((item, index) => (
                // Items have no id; the list is only changed through this form.
                <li key={index}>
                  <label>
                    <input type="checkbox" checked={item.done} onChange={() => toggleDone(index)} />
                    <span className={item.done ? 'done-text' : undefined}>{item.text}</span>
                  </label>
                  <button type="button" className="danger" onClick={() => removeItem(index)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="add-item-row">
            <input
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={(e) => {
                // Enter adds the item instead of submitting (saving) the whole form.
                if (e.key === 'Enter') handleAdd(e);
              }}
              maxLength={ACTION_ITEM_TEXT_MAX_LENGTH}
              placeholder={full ? `At most ${MAX_ACTION_ITEMS} items` : 'New action item'}
              disabled={full}
            />
            <button
              type="button"
              className="secondary"
              onClick={handleAdd}
              disabled={full || !newItem.trim()}
            >
              Add
            </button>
          </div>
        </div>

        <div className="button-row">
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save postmortem'}
          </button>
          {dirty && <span className="muted">Unsaved changes</span>}
          {justSaved && !dirty && <span className="success-note">Saved.</span>}
        </div>
      </form>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
