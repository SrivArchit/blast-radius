// Display helpers shared by the incident and analytics pages.

// A date from the API (ISO string) in the browser's locale and time zone; '—' when absent.
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString();
}

// Whole minutes between two dates as "1h 25m", or "45m" under an hour; the same
// format the server uses in the postmortem summary. '—' when either date is missing.
export function formatDuration(start, end) {
  if (!start || !end) return '—';
  const total = Math.round((new Date(end) - new Date(start)) / 60000);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}
