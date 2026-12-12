import { formatDateTime } from '../utils/format';

// Readable names for the stored timeline types (C6).
const TYPE_LABELS = {
  created: 'Created',
  update: 'Update',
  status_change: 'Status change',
  resolved: 'Resolved',
};

// The incident's timeline in stored order (oldest first).
export default function Timeline({ entries }) {
  return (
    <ol className="timeline">
      {entries.map((entry, index) => (
        // Entries have no id and are only ever appended, so the index is stable.
        <li key={index} className={`timeline-${entry.type}`}>
          <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
          <span className="timeline-type">{TYPE_LABELS[entry.type] || entry.type}</span>
          <span>{entry.message}</span>
        </li>
      ))}
    </ol>
  );
}
