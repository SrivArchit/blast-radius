const Incident = require('../models/Incident');
const Postmortem = require('../models/Postmortem');
const AppError = require('../utils/AppError');

// One postmortem per resolved incident (C6). It is generated on first access from the
// incident's stored data only, then edited by people; it is never regenerated.

// "1h 25m", or "45m" under an hour. Whole minutes.
function formatDuration(ms) {
  const total = Math.round(ms / 60000);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

// Built by hand, not with Intl, so the stored text never depends on the server's locale.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const utcDate = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const utcTime = (d) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;

// "2 Mar 2026, 09:00 to 10:25 UTC"; across midnight (UTC) both dates are written:
// "2 Mar 2026, 23:50 UTC to 3 Mar 2026, 00:20 UTC".
function formatUtcRange(start, end) {
  if (utcDate(start) === utcDate(end)) {
    return `${utcDate(start)}, ${utcTime(start)} to ${utcTime(end)} UTC`;
  }
  return `${utcDate(start)}, ${utcTime(start)} UTC to ${utcDate(end)}, ${utcTime(end)} UTC`;
}

// Built from stored data only: title, severity, root (with its criticality, so the
// severity can be explained), duration, impacted and critical counts, impacted names,
// timeline length. The critical count is over the impacted services; the root's own
// criticality is stated in the root sentence.
function buildSummary(incident) {
  const impacted = incident.impactSnapshot;
  const critical = impacted.filter((s) => s.criticality === 'critical').length;
  const duration = formatDuration(incident.resolvedAt - incident.startedAt);

  const impactedSentence =
    impacted.length === 0
      ? 'Impacted services: none.'
      : `Impacted services: ${impacted.length} (${critical} critical): ` +
        `${impacted.map((s) => s.name).join(', ')}.`;

  return [
    `${incident.title} (${incident.severity}).`,
    `Root service: ${incident.rootServiceName} (${incident.rootServiceCriticality}).`,
    `Duration: ${duration} (${formatUtcRange(incident.startedAt, incident.resolvedAt)}).`,
    impactedSentence,
    `Timeline: ${incident.timeline.length} entries.`,
  ].join(' ');
}

function toPublicPostmortem(doc) {
  return {
    id: doc._id.toString(),
    incident: doc.incident.toString(),
    summary: doc.summary,
    rootCause: doc.rootCause,
    actionItems: doc.actionItems.map((a) => ({ text: a.text, done: a.done })),
    generatedAt: doc.generatedAt,
    updatedAt: doc.updatedAt,
  };
}

// Get-or-create. 404 if the incident is not the caller's; 409 if it is not resolved.
// The upsert's $setOnInsert only applies when no postmortem exists yet, so a second call
// returns the same document unchanged. The unique index on `incident` makes a second
// document impossible; MongoDB retries a concurrent duplicate upsert by itself.
async function findOrCreate(owner, incidentId, now) {
  const incident = await Incident.findOne({ _id: incidentId, owner });
  if (!incident) throw new AppError(404, 'NOT_FOUND', 'Incident not found');
  if (incident.status !== 'resolved') {
    throw new AppError(409, 'INVALID_STATE', 'Postmortem is available once the incident is resolved');
  }

  return Postmortem.findOneAndUpdate(
    { incident: incident._id },
    {
      $setOnInsert: {
        summary: buildSummary(incident),
        rootCause: '',
        actionItems: [],
        generatedAt: now,
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
}

async function getOrCreatePostmortem(owner, incidentId, now = new Date()) {
  return toPublicPostmortem(await findOrCreate(owner, incidentId, now));
}

// Writable fields (C4): summary, rootCause, actionItems [{ text, done }]. actionItems
// replaces the whole list; each item is rebuilt so nothing else inside it is stored.
async function updatePostmortem(owner, incidentId, { summary, rootCause, actionItems }, now = new Date()) {
  const postmortem = await findOrCreate(owner, incidentId, now);

  const set = { updatedAt: now };
  if (summary !== undefined) set.summary = summary;
  if (rootCause !== undefined) set.rootCause = rootCause;
  if (actionItems !== undefined) {
    set.actionItems = actionItems.map(({ text, done }) => ({ text, done: done ?? false }));
  }

  const updated = await Postmortem.findOneAndUpdate(
    { _id: postmortem._id },
    { $set: set },
    { returnDocument: 'after', runValidators: true }
  );
  return toPublicPostmortem(updated);
}

module.exports = {
  buildSummary,
  formatDuration,
  formatUtcRange,
  getOrCreatePostmortem,
  updatePostmortem,
};
