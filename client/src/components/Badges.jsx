// Small coloured labels. The class names match the values the API sends
// (SEV1 | SEV2 | SEV3, open | investigating | resolved), styled in styles.css.

export function SeverityBadge({ severity }) {
  return <span className={`badge sev-${severity}`}>{severity}</span>;
}

export function StatusBadge({ status }) {
  return <span className={`badge status-${status}`}>{status}</span>;
}
